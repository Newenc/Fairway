import { decodeEventLog, type Address, type Hex, type PublicClient } from "viem";
import { rideAbi } from "./ride.abi";
import { CHAIN } from "./wagmi";

// The public Base Sepolia RPC caps eth_getLogs at 200 blocks, so on Base Sepolia
// the logs come from Blockscout's indexer, which serves the whole range in one call.
const LOGS_API = CHAIN.id === 84532 ? "https://base-sepolia.blockscout.com/api" : null;
const PAGE = 1000;

type LogClient = Pick<PublicClient, "getLogs"> & {
  getBlock(args: { blockNumber: bigint }): Promise<{ timestamp: bigint }>;
};

type RawLog = { blockNumber: bigint; logIndex: number; txHash: Hex; timestamp?: number; topics: Hex[]; data: Hex };

type Decoded = ReturnType<typeof decodeEventLog<typeof rideAbi>>;
export type RideEvent = Decoded & { blockNumber: bigint; txHash: Hex; timestamp?: number };

export type Outcome = "open" | "paid" | "cancelled" | "no-show" | "disputed" | "ruled";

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

async function blockscoutLogs(address: Address, fromBlock: bigint): Promise<RawLog[]> {
  const logs: RawLog[] = [];
  let from = fromBlock;
  for (;;) {
    const url = `${LOGS_API}?module=logs&action=getLogs&address=${address}&fromBlock=${from}&toBlock=latest`;
    const body = await (await fetch(url)).json();
    if (!Array.isArray(body.result)) {
      if (body.message === "No logs found") return logs;
      throw new Error(`Blockscout: ${body.message ?? "bad response"}`);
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
  const raw = LOGS_API ? await blockscoutLogs(rideAddress, fromBlock) : await rpcLogs(client, rideAddress, fromBlock);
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
  if (last.eventName === "Disputed") return { outcome: "disputed" };
  if (last.eventName === "Ruled") return { outcome: "ruled" };
  return { outcome: "open" };
}
