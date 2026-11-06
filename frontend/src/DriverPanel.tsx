import { useCallback, useEffect, useRef, useState } from "react";
import { formatUnits, hexToString, parseAbiItem, zeroAddress, type Address, type Hex } from "viem";
import {
  useAccount,
  usePublicClient,
  useReadContract,
  useWatchContractEvent,
  useWriteContract,
} from "wagmi";
import { getAccount } from "wagmi/actions";
import { CHAIN, config as wagmiConfig } from "./lib/wagmi";
import { DEPLOY_BLOCK, RIDE_ADDRESS, TOKEN_ADDRESS, ride, token } from "./lib/ride";
import { EXPLORER, isRejection, reason } from "./lib/tx";
import { SecretScanner } from "./SecretScanner";

const requestedEvent = parseAbiItem(
  "event RideRequested(uint256 indexed rideId, address indexed passenger, bytes5 indexed pickupZone, uint256 fare, uint256 driverNet, uint256 maxWaitFee, uint32 distance)",
);

interface DriverRide {
  id: bigint;
  passenger: Address;
  status: number;
  driver: Address;
  zone: string;
  distance: number;
  driverNet: bigint;
  arriveDeadline: bigint;
  requestedAt: bigint;
}

type TxStatus = { label: string; hash?: Hex };

export function DriverPanel() {
  const { address, chainId } = useAccount();
  const publicClient = usePublicClient({ chainId: CHAIN.id });
  const config = useReadContract({ ...ride, functionName: "getConfig", query: { enabled: !!RIDE_ADDRESS } });
  const { writeContractAsync } = useWriteContract();
  const [rides, setRides] = useState<DriverRide[]>([]);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [txStatus, setTxStatus] = useState<TxStatus>();
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [etaMinutes, setEtaMinutes] = useState(5);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  const [chainClock, setChainClock] = useState<{ seconds: number; observedAt: number }>();
  const refreshId = useRef(0);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Math.floor(Date.now() / 1000)), 5_000);
    return () => window.clearInterval(timer);
  }, []);

  const refresh = useCallback(async () => {
    if (!publicClient || !RIDE_ADDRESS) return;
    const currentRefresh = ++refreshId.current;
    const rideAddress = RIDE_ADDRESS;
    setLoading(true);
    try {
      // Pickup is time-bound. A bounded window avoids an unbounded eth_getLogs
      // query on Base Sepolia's public RPC while covering active requests.
      const block = await publicClient.getBlock();
      const recentStart = block.number >= 10_000n ? block.number - 9_999n : 0n;
      const logs = await publicClient.getLogs({
        address: rideAddress,
        event: requestedEvent,
        fromBlock: recentStart > DEPLOY_BLOCK ? recentStart : DEPLOY_BLOCK,
        toBlock: block.number,
      });
      const uniqueIds = [...new Set(logs.map((log) => log.args.rideId).filter((id): id is bigint => id !== undefined))];
      const latest = await Promise.all(uniqueIds.map(async (id) => {
        const data = await publicClient.readContract({ ...ride, address: rideAddress, functionName: "getRide", args: [id] });
        return {
          id,
          passenger: data.passenger,
          status: data.status,
          driver: data.driver,
          zone: hexToString(data.pickupZone),
          distance: data.distance,
          driverNet: data.driverNet,
          arriveDeadline: data.arriveDeadline,
          requestedAt: data.requestedAt,
        } satisfies DriverRide;
      }));
      if (currentRefresh === refreshId.current) {
        setRides(latest.reverse());
        setChainClock({ seconds: Number(block.timestamp), observedAt: Date.now() });
        setListError(undefined);
      }
    } catch (error) {
      if (currentRefresh === refreshId.current) setListError(reason(error));
    } finally {
      if (currentRefresh === refreshId.current) setLoading(false);
    }
  }, [publicClient]);

  useEffect(() => {
    void refresh();
    return () => { refreshId.current += 1; };
  }, [refresh]);
  useWatchContractEvent({ ...ride, eventName: "RideRequested", enabled: !!RIDE_ADDRESS, onLogs: () => { void refresh(); } });
  useWatchContractEvent({ ...ride, eventName: "RideAccepted", enabled: !!RIDE_ADDRESS, onLogs: () => { void refresh(); } });
  useWatchContractEvent({ ...ride, eventName: "DriverArrived", enabled: !!RIDE_ADDRESS, onLogs: () => { void refresh(); } });
  useWatchContractEvent({ ...ride, eventName: "RideStarted", enabled: !!RIDE_ADDRESS, onLogs: () => { void refresh(); } });

  const canAct = !!address && chainId === CHAIN.id && !!RIDE_ADDRESS && !!TOKEN_ADDRESS && !!publicClient && !busy;

  async function send(label: string, run: () => Promise<Hex>, expectedAccount?: Address): Promise<boolean> {
    if (!publicClient || !canAct) return false;
    const active = getAccount(wagmiConfig);
    if (active.chainId !== CHAIN.id || (expectedAccount && active.address?.toLowerCase() !== expectedAccount.toLowerCase())) {
      setTxStatus({ label: "Wallet or network changed. Recheck the connection before continuing." });
      return false;
    }
    setBusy(true);
    setTxStatus({ label: "Confirm in your wallet" });
    try {
      const hash = await run();
      setTxStatus({ label: `${label}: pending`, hash });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error("Transaction reverted");
      setTxStatus({ label: `${label}: confirmed`, hash });
      await refresh();
      return true;
    } catch (error) {
      setTxStatus({ label: isRejection(error) ? "Cancelled" : `${label}: ${reason(error)}` });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function accept(id: bigint) {
    if (!publicClient || !address || !RIDE_ADDRESS || !TOKEN_ADDRESS || !canAct) return;
    const rideAddress = RIDE_ADDRESS;
    const tokenAddress = TOKEN_ADDRESS;
    const eta = Math.round(etaMinutes * 60);
    const maxEta = Number(config.data?.maxEta ?? 0);
    if (!Number.isInteger(eta) || eta < 0 || eta > maxEta) {
      setTxStatus({ label: `ETA must be between 0 and ${maxEta / 60} minutes.` });
      return;
    }
    try {
      const config = await publicClient.readContract({ ...ride, address: rideAddress, functionName: "getConfig" });
      const allowance = await publicClient.readContract({ ...token, address: tokenAddress, functionName: "allowance", args: [address, rideAddress] });
      if (allowance < config.driverBond) {
        const approved = await send("Bond approval", () => writeContractAsync({ ...token, address: tokenAddress, functionName: "approve", args: [rideAddress, config.driverBond] }), address);
        if (!approved) return;
        const active = getAccount(wagmiConfig);
        if (active.address?.toLowerCase() !== address.toLowerCase() || active.chainId !== CHAIN.id) {
          setTxStatus({ label: "Wallet or network changed after approval. Reconnect before accepting." });
          return;
        }
        const updated = await publicClient.readContract({ ...token, address: tokenAddress, functionName: "allowance", args: [active.address, rideAddress] });
        if (updated < config.driverBond) return;
      }
      await send("Accept ride", () => writeContractAsync({ ...ride, address: rideAddress, functionName: "acceptRide", args: [id, eta] }), address);
    } catch (error) {
      setTxStatus({ label: reason(error) });
    }
  }

  const chainNow = chainClock ? chainClock.seconds + Math.floor((now * 1000 - chainClock.observedAt) / 1000) : now;
  const open = rides.filter((item) => item.status === 1 && config.data && BigInt(chainNow) < item.requestedAt + BigInt(config.data.acceptWindow));
  const expired = rides.filter((item) => item.status === 1 && config.data && BigInt(chainNow) >= item.requestedAt + BigInt(config.data.acceptWindow));
  const mine = rides.filter((item) => address && item.driver.toLowerCase() === address.toLowerCase() && (item.status === 2 || item.status === 3));

  async function startRide(id: bigint, value: string) {
    if (!/^0x[0-9a-fA-F]{64}$/.test(value)) return;
    await send("Start ride", () => writeContractAsync({ ...ride, address: RIDE_ADDRESS ?? zeroAddress, functionName: "startRide", args: [id, value as Hex] }), address);
  }

  return (
    <section>
      <h2>Driver</h2>
      {!address && <p>Connect a driver wallet to accept a ride.</p>}
      {address && chainId !== CHAIN.id && <p className="bad">Switch to {CHAIN.name} to send transactions.</p>}
      <button type="button" onClick={() => void refresh()} disabled={loading || !RIDE_ADDRESS}>Refresh rides</button>
      {loading && <p>Loading rides...</p>}
      {listError && <p className="bad" role="alert">{listError}</p>}
      {txStatus && <p role="status">{txStatus.label}{txStatus.hash && EXPLORER && <> · <a href={`${EXPLORER}/tx/${txStatus.hash}`} target="_blank" rel="noreferrer">Transaction</a></>}</p>}

      <h3>Open requests</h3>
      {!loading && open.length === 0 && <p>No open requests available.</p>}
      {expired.length > 0 && <p>{expired.length} request{expired.length === 1 ? " has" : "s have"} expired and cannot be accepted.</p>}
      <label>ETA (minutes) <input type="number" min="0" max={Number(config.data?.maxEta ?? 0) / 60} step="1" value={etaMinutes} onChange={(event) => setEtaMinutes(Number(event.target.value))} /></label>
      <ul className="ride-list">
        {open.map((item) => <li key={item.id.toString()}>
          <strong>Ride #{item.id.toString()}</strong> · zone {item.zone} · {(item.distance / 1000).toFixed(1)} km · driver net {formatUnits(item.driverNet, 6)} USDC
          <button type="button" disabled={!canAct || !config.data || (address?.toLowerCase() === item.passenger.toLowerCase())} onClick={() => void accept(item.id)}>Accept</button>
        </li>)}
      </ul>

      <h3>My pickups</h3>
      {mine.length === 0 && <p>No ride awaiting your arrival or pickup.</p>}
      <ul className="ride-list">
        {mine.map((item) => <li key={item.id.toString()}>
          <strong>Ride #{item.id.toString()}</strong> · {item.status === 2 ? "Accepted" : "Arrived"} · zone {item.zone}
          {item.status === 2 && <button type="button" disabled={!canAct || BigInt(chainNow) >= item.arriveDeadline} onClick={() => void send("Mark arrived", () => writeContractAsync({ ...ride, address: RIDE_ADDRESS ?? zeroAddress, functionName: "markArrived", args: [item.id] }), address)}>I'm here</button>}
          {item.status === 3 && <>
            <SecretScanner disabled={!canAct} onSecret={(value) => {
              setSecrets((current) => ({ ...current, [item.id.toString()]: value }));
              void startRide(item.id, value);
            }} />
            <label>Pickup secret <input type="text" autoComplete="off" spellCheck={false} placeholder="0x followed by 64 hex characters" value={secrets[item.id.toString()] ?? ""} onChange={(event) => setSecrets((current) => ({ ...current, [item.id.toString()]: event.target.value.trim() }))} /></label>
            <button type="button" disabled={!canAct || !/^0x[0-9a-fA-F]{64}$/.test(secrets[item.id.toString()] ?? "")} onClick={() => void startRide(item.id, secrets[item.id.toString()] ?? "")}>Start ride</button>
          </>}
        </li>)}
      </ul>
    </section>
  );
}
