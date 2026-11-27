import { decodeEventLog, type Address, type Hex, type PublicClient } from "viem";
import { rideAbi } from "./ride.abi";
import { CHAIN } from "./wagmi";

// The public Base Sepolia RPC caps eth_getLogs at 200 blocks, so on Base Sepolia
// the logs come from Blockscout's indexer. Its v2 API has the larger anonymous
// quota; the older logs API is the fallback.
const BLOCKSCOUT = CHAIN.id === 84532 ? "https://base-sepolia.blockscout.com" : null;
const PAGE = 1000;
const FRESH_MS = 20_000;

type LogClient = Pick<PublicClient, "getLogs"> & {
  getBlock(args: { blockNumber: bigint }): Promise<{ timestamp: bigint }>;
};

type RawLog = { blockNumber: bigint; logIndex: number; txHash: Hex; timestamp?: number; topics: Hex[]; data: Hex };

type Decoded = ReturnType<typeof decodeEventLog<typeof rideAbi>>;
export type RideEvent = Decoded & { blockNumber: bigint; txHash: Hex; timestamp?: number };

export type Outcome = "open" | "paid" | "cancelled" | "no-show";

export type HistoryRide = {
  id: bigint;
  role: "passenger" | "driver";
  passenger: Address;
  driver?: Address;
  fare: bigint;
  requestedAt?: number;
  outcome: Outcome;
  /** Once settled: what the passenger paid, or what the driver earned on top of the bond. */
  amount?: bigint;
  events: RideEvent[];
};

async function blockscoutJson(url: string) {
  const response = await fetch(url);
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`Blockscout: ${body?.message ?? `HTTP ${response.status}`}`);
  return body;
}

/** Newest first, 50 per page. */
async function blockscoutV2Logs(address: Address, fromBlock: bigint): Promise<RawLog[]> {
  const logs: RawLog[] = [];
  let query = "";
  for (;;) {
    const body = await blockscoutJson(`${BLOCKSCOUT}/api/v2/addresses/${address}/logs${query}`);
    if (!Array.isArray(body?.items)) throw new Error("Blockscout: bad response");
    for (const l of body.items as Record<string, unknown>[]) {
      logs.push({
        blockNumber: BigInt(l.block_number as number),
        logIndex: Number(l.index),
        txHash: l.transaction_hash as Hex,
        timestamp: Math.floor(Date.parse(l.block_timestamp as string) / 1000) || undefined,
        topics: (l.topics as (Hex | null)[]).filter((t): t is Hex => t !== null),
        data: l.data as Hex,
      });
    }
    const next = body.next_page_params as Record<string, string | number> | null;
    const reachedStart = logs.length > 0 && logs[logs.length - 1].blockNumber < fromBlock;
    if (!next || reachedStart) return logs.filter((l) => l.blockNumber >= fromBlock);
    query = `?${new URLSearchParams(Object.entries(next).map(([key, value]) => [key, String(value)]))}`;
  }
}

async function blockscoutV1Logs(address: Address, fromBlock: bigint): Promise<RawLog[]> {
  const logs: RawLog[] = [];
  let from = fromBlock;
  for (;;) {
    const body = await blockscoutJson(`${BLOCKSCOUT}/api?module=logs&action=getLogs&address=${address}&fromBlock=${from}&toBlock=latest`);
    if (!Array.isArray(body?.result)) {
      if (body?.message === "No logs found") return logs;
      throw new Error(`Blockscout: ${body?.message ?? "bad response"}`);
    }
    const page: RawLog[] = body.result.map((l: Record<string, string | null | (string | null)[]>) => ({
      blockNumber: BigInt(l.blockNumber as string),
      logIndex: Number(l.logIndex),
      txHash: l.transactionHash as Hex,
      timestamp: Number(l.timeStamp),
      topics: (l.topics as (Hex | null)[]).filter((t): t is Hex => t !== null),
      data: l.data as Hex,
    }));
    if (page.length < PAGE) return [...logs, ...page];
    // A full page may stop mid-block: keep the blocks before its last one and fetch that one again.
    const last = page[page.length - 1].blockNumber;
    if (last === from) throw new Error("Blockscout: too many logs in one block");
    logs.push(...page.filter((l) => l.blockNumber < last));
    from = last;
  }
}

// Every screen shares one copy of the logs, so polling stays far below the
// indexer's quota, and a refused call falls back to the last good copy.
const cache = new Map<string, { at: number; logs: RawLog[]; pending?: Promise<RawLog[]> }>();

async function blockscoutLogs(address: Address, fromBlock: bigint): Promise<RawLog[]> {
  const key = `${address}:${fromBlock}`;
  const known = cache.get(key);
  if (known?.pending) return known.pending;
  if (known && Date.now() - known.at < FRESH_MS) return known.logs;
  const pending = blockscoutV2Logs(address, fromBlock)
    .catch(() => blockscoutV1Logs(address, fromBlock))
    .then((logs) => {
      cache.set(key, { at: Date.now(), logs });
      return logs;
    })
    .catch((error: unknown) => {
      if (!known) {
        cache.delete(key);
        throw error;
      }
      cache.set(key, { at: Date.now(), logs: known.logs });
      return known.logs;
    });
  cache.set(key, { at: known?.at ?? 0, logs: known?.logs ?? [], pending });
  return pending;
}

async function rpcLogs(client: LogClient, address: Address, fromBlock: bigint): Promise<RawLog[]> {
  const logs = await client.getLogs({ address, fromBlock, toBlock: "latest" });
  const times = new Map<bigint, number>();
  for (const block of new Set(logs.map((l) => l.blockNumber))) {
    times.set(block, Number((await client.getBlock({ blockNumber: block })).timestamp));
  }
  return logs.map((l) => ({
    blockNumber: l.blockNumber,
    logIndex: l.logIndex,
    txHash: l.transactionHash,
    timestamp: times.get(l.blockNumber),
    topics: l.topics as Hex[],
    data: l.data,
  }));
}

function decode(logs: RawLog[]): RideEvent[] {
  const events: RideEvent[] = [];
  for (const log of logs) {
    try {
      const decoded = decodeEventLog({ abi: rideAbi, topics: log.topics as [Hex, ...Hex[]], data: log.data });
      events.push({ ...decoded, blockNumber: log.blockNumber, txHash: log.txHash, timestamp: log.timestamp });
    } catch {
      // Not a Ride event (or an older ABI): skip it.
    }
  }
  return events;
}

/** Every ride the wallet took part in, rebuilt only from Ride events, newest first. */
export async function rideHistory(
  client: LogClient,
  rideAddress: Address,
  fromBlock: bigint,
  wallet: Address,
  driverBond: bigint,
) {
  const raw = [...(BLOCKSCOUT ? await blockscoutLogs(rideAddress, fromBlock) : await rpcLogs(client, rideAddress, fromBlock))];
  raw.sort((a, b) => (a.blockNumber === b.blockNumber ? a.logIndex - b.logIndex : a.blockNumber < b.blockNumber ? -1 : 1));

  const byRide = new Map<bigint, RideEvent[]>();
  for (const event of decode(raw)) {
    if (!("rideId" in event.args)) continue;
    const id = event.args.rideId;
    byRide.set(id, [...(byRide.get(id) ?? []), event]);
  }

  const me = wallet.toLowerCase();
  const rides: HistoryRide[] = [];
  for (const [id, events] of byRide) {
    const requested = events.find((e) => e.eventName === "RideRequested");
    if (requested?.eventName !== "RideRequested") continue;
    const accepted = events.find((e) => e.eventName === "RideAccepted");
    const driver = accepted?.eventName === "RideAccepted" ? accepted.args.driver : undefined;
    const passenger = requested.args.passenger;
    const role = passenger.toLowerCase() === me ? "passenger" : driver?.toLowerCase() === me ? "driver" : null;
    if (!role) continue;

    const locked = requested.args.fare + requested.args.maxWaitFee;
    const { outcome, amount } = settle(events, role, role === "passenger" ? locked : driverBond);
    rides.push({ id, role, passenger, driver, fare: requested.args.fare, requestedAt: requested.timestamp, outcome, amount, events });
  }
  return rides.sort((a, b) => (a.id > b.id ? -1 : 1));
}

/** `deposit` is what the wallet put in: fare + maxWaitFee for the passenger, the bond for the driver. */
function settle(events: RideEvent[], role: HistoryRide["role"], deposit: bigint): { outcome: Outcome; amount?: bigint } {
  const last = events[events.length - 1];
  const noShow = events.some((e) => e.eventName === "Claimed" && e.args.kind === 1);
  if (last.eventName === "RideCompleted" || last.eventName === "RideCancelled") {
    const amount = role === "passenger" ? deposit - last.args.refund : last.args.toDriver - deposit;
    const outcome = last.eventName === "RideCompleted" ? "paid" : noShow ? "no-show" : "cancelled";
    return { outcome, amount };
  }
  return { outcome: "open" };
}
