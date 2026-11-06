import { useCallback, useEffect, useState } from "react";
import { formatUnits, hexToString, parseAbiItem, zeroAddress, type Address, type Hex } from "viem";
import {
  useAccount,
  usePublicClient,
  useReadContract,
  useWatchContractEvent,
  useWriteContract,
} from "wagmi";
import { CHAIN } from "./lib/wagmi";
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

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Math.floor(Date.now() / 1000)), 5_000);
    return () => window.clearInterval(timer);
  }, []);

  const refresh = useCallback(async () => {
    if (!publicClient || !RIDE_ADDRESS) return;
    const rideAddress = RIDE_ADDRESS;
    setLoading(true);
    try {
      const logs = await publicClient.getLogs({
        address: rideAddress,
        event: requestedEvent,
        fromBlock: DEPLOY_BLOCK,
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
      setRides(latest.reverse());
      setListError(undefined);
    } catch (error) {
      setListError(reason(error));
    } finally {
      setLoading(false);
    }
  }, [publicClient]);

  useEffect(() => { void refresh(); }, [refresh]);
  useWatchContractEvent({ ...ride, eventName: "RideRequested", enabled: !!RIDE_ADDRESS, onLogs: () => { void refresh(); } });
  useWatchContractEvent({ ...ride, eventName: "RideAccepted", enabled: !!RIDE_ADDRESS, onLogs: () => { void refresh(); } });
  useWatchContractEvent({ ...ride, eventName: "DriverArrived", enabled: !!RIDE_ADDRESS, onLogs: () => { void refresh(); } });
  useWatchContractEvent({ ...ride, eventName: "RideStarted", enabled: !!RIDE_ADDRESS, onLogs: () => { void refresh(); } });

  const canAct = !!address && chainId === CHAIN.id && !!RIDE_ADDRESS && !!TOKEN_ADDRESS && !!publicClient && !busy;

  async function send(label: string, run: () => Promise<Hex>) {
    if (!publicClient || !canAct) return;
    setBusy(true);
    setTxStatus({ label: "Confirm in your wallet" });
    try {
      const hash = await run();
      setTxStatus({ label: `${label}: pending`, hash });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error("Transaction reverted");
      setTxStatus({ label: `${label}: confirmed`, hash });
      await refresh();
    } catch (error) {
      setTxStatus({ label: isRejection(error) ? "Cancelled" : `${label}: ${reason(error)}` });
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
        await send("Bond approval", () => writeContractAsync({ ...token, address: tokenAddress, functionName: "approve", args: [rideAddress, config.driverBond] }));
        // A cancelled or failed approval must not continue to acceptRide.
        const updated = await publicClient.readContract({ ...token, address: tokenAddress, functionName: "allowance", args: [address, rideAddress] });
        if (updated < config.driverBond) return;
      }
      await send("Accept ride", () => writeContractAsync({ ...ride, address: rideAddress, functionName: "acceptRide", args: [id, eta] }));
    } catch (error) {
      setTxStatus({ label: reason(error) });
    }
  }

  const open = rides.filter((item) => item.status === 1);
  const mine = rides.filter((item) => address && item.driver.toLowerCase() === address.toLowerCase() && (item.status === 2 || item.status === 3));

  async function startRide(id: bigint, value: string) {
    if (!/^0x[0-9a-fA-F]{64}$/.test(value)) return;
    await send("Start ride", () => writeContractAsync({ ...ride, address: RIDE_ADDRESS ?? zeroAddress, functionName: "startRide", args: [id, value as Hex] }));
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
      {!loading && open.length === 0 && <p>No open requests yet.</p>}
      <label>ETA (minutes) <input type="number" min="0" max={Number(config.data?.maxEta ?? 0) / 60} step="1" value={etaMinutes} onChange={(event) => setEtaMinutes(Number(event.target.value))} /></label>
      <ul className="ride-list">
        {open.map((item) => <li key={item.id.toString()}>
          <strong>Ride #{item.id.toString()}</strong> · zone {item.zone} · {(item.distance / 1000).toFixed(1)} km · driver net {formatUnits(item.driverNet, 6)} USDC
          <button type="button" disabled={!canAct || !config.data || (address?.toLowerCase() === item.passenger.toLowerCase()) || BigInt(now) >= item.requestedAt + BigInt(config.data.acceptWindow)} onClick={() => void accept(item.id)}>Accept</button>
        </li>)}
      </ul>

      <h3>My pickups</h3>
      {mine.length === 0 && <p>No ride awaiting your arrival or pickup.</p>}
      <ul className="ride-list">
        {mine.map((item) => <li key={item.id.toString()}>
          <strong>Ride #{item.id.toString()}</strong> · {item.status === 2 ? "Accepted" : "Arrived"} · zone {item.zone}
          {item.status === 2 && <button type="button" disabled={!canAct || BigInt(now) >= item.arriveDeadline} onClick={() => void send("Mark arrived", () => writeContractAsync({ ...ride, address: RIDE_ADDRESS ?? zeroAddress, functionName: "markArrived", args: [item.id] }))}>I'm here</button>}
          {item.status === 3 && <>
            <SecretScanner onSecret={(value) => {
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
