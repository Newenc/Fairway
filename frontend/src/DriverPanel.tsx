import { useCallback, useEffect, useRef, useState } from "react";
import { hexToString, type Address, type Hex } from "viem";
import { useAccount, usePublicClient, useReadContract, useWatchContractEvent } from "wagmi";
import { getAccount } from "wagmi/actions";
import { CHAIN, config as wagmiConfig } from "./lib/wagmi";
import { RIDE_ADDRESS, TOKEN_ADDRESS, ride, token } from "./lib/ride";
import { recentRides } from "./lib/recentRides";
import { reason } from "./lib/tx";
import { useTx } from "./lib/useTx";
import { TxStatus } from "./TxStatus";
import { SecretScanner } from "./SecretScanner";
import { Actions, Button, Chip, Note, Status } from "./ui";
import { km, usdc } from "./ui/format";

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

export function DriverPanel() {
  const { address, chainId } = useAccount();
  const publicClient = usePublicClient({ chainId: CHAIN.id });
  const config = useReadContract({ ...ride, functionName: "getConfig", query: { enabled: !!RIDE_ADDRESS } });
  const tx = useTx();
  const [rides, setRides] = useState<DriverRide[]>([]);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState<string>();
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
      const block = await publicClient.getBlock();
      const latest = (await recentRides(publicClient, rideAddress)).map(({ id, data }) => {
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
      });
      if (currentRefresh === refreshId.current) {
        setRides(latest);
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

  const canAct = !!address && chainId === CHAIN.id && !!RIDE_ADDRESS && !!TOKEN_ADDRESS && !!publicClient && !tx.busy;

  // Every driver action goes through the shared transaction hook, then reloads the list.
  async function send<const call extends Parameters<typeof tx.send>[1]>(label: string, request: call, expectedAccount?: Address): Promise<boolean> {
    if (!canAct) return false;
    const receipt = await tx.send(label, request, { from: expectedAccount });
    if (receipt) await refresh();
    return !!receipt;
  }

  async function accept(id: bigint) {
    if (!publicClient || !address || !RIDE_ADDRESS || !TOKEN_ADDRESS || !canAct) return;
    const rideAddress = RIDE_ADDRESS;
    const tokenAddress = TOKEN_ADDRESS;
    const eta = Math.round(etaMinutes * 60);
    const maxEta = Number(config.data?.maxEta ?? 0);
    // An ETA of 0 makes markArrived impossible and loses the bond to driverLate.
    if (!Number.isInteger(eta) || eta < 60 || eta > maxEta) {
      tx.fail("Accept ride", `ETA must be between 1 and ${maxEta / 60} minutes.`);
      return;
    }
    try {
      const config = await publicClient.readContract({ ...ride, address: rideAddress, functionName: "getConfig" });
      const allowance = await publicClient.readContract({ ...token, address: tokenAddress, functionName: "allowance", args: [address, rideAddress] });
      if (allowance < config.driverBond) {
        const approved = await send("Bond approval", { ...token, address: tokenAddress, functionName: "approve", args: [rideAddress, config.driverBond] }, address);
        if (!approved) return;
        const active = getAccount(wagmiConfig);
        if (active.address?.toLowerCase() !== address.toLowerCase() || active.chainId !== CHAIN.id) {
          tx.fail("Accept ride", "Wallet or network changed after approval. Reconnect before accepting.");
          return;
        }
        const updated = await publicClient.readContract({ ...token, address: tokenAddress, functionName: "allowance", args: [active.address, rideAddress] });
        if (updated < config.driverBond) return;
      }
      await send("Accept ride", { ...ride, address: rideAddress, functionName: "acceptRide", args: [id, eta] }, address);
    } catch (error) {
      tx.fail("Accept ride", reason(error));
    }
  }

  const chainNow = chainClock ? chainClock.seconds + Math.floor((now * 1000 - chainClock.observedAt) / 1000) : now;
  const open = rides.filter((item) => item.status === 1 && config.data && BigInt(chainNow) < item.requestedAt + BigInt(config.data.acceptWindow));
  const expired = rides.filter((item) => item.status === 1 && config.data && BigInt(chainNow) >= item.requestedAt + BigInt(config.data.acceptWindow));
  const mine = rides.filter((item) => address && item.driver.toLowerCase() === address.toLowerCase() && (item.status === 2 || item.status === 3));

  async function startRide(id: bigint, value: string) {
    if (!/^0x[0-9a-fA-F]{64}$/.test(value) || !RIDE_ADDRESS) return;
    await send("Start ride", { ...ride, address: RIDE_ADDRESS, functionName: "startRide", args: [id, value as Hex] }, address);
  }

  if (!address) return <Status sub="Connect a wallet to accept rides.">Ready to drive?</Status>;
  const maxEtaMinutes = Number(config.data?.maxEta ?? 0) / 60;

  return (
    <>
      <Status sub={loading ? "Reading the rides..." : `${open.length} request${open.length === 1 ? "" : "s"} waiting for a driver.`}>
        {mine.length > 0 ? "Your pickup" : "Open requests"}
      </Status>
      {chainId !== CHAIN.id && <Note>Switch your wallet to {CHAIN.name} to drive.</Note>}
      {listError && <p className="hint bad" role="alert">{listError}</p>}
      <TxStatus state={tx.state} />

      {mine.length > 0 && (
        <ul className="list">
          {mine.map((item) => {
            const key = item.id.toString();
            const secret = secrets[key] ?? "";
            return (
              <li key={key}>
                <div className="item-head">
                  <span>Ride {key}, zone {item.zone}</span>
                  <Chip kind="wait">{item.status === 2 ? "On your way" : "Waiting at the pickup"}</Chip>
                </div>
                {item.status === 2 && (
                  <div className="item-actions">
                    <Button
                      kind="go"
                      disabled={!canAct || BigInt(chainNow) >= item.arriveDeadline}
                      onClick={() => { if (RIDE_ADDRESS) void send("Mark arrived", { ...ride, address: RIDE_ADDRESS, functionName: "markArrived", args: [item.id] }, address); }}
                    >
                      I'm at the pickup
                    </Button>
                    <Button
                      kind="danger"
                      disabled={!canAct}
                      onClick={() => { if (RIDE_ADDRESS) void send("Cancel ride", { ...ride, address: RIDE_ADDRESS, functionName: "cancel", args: [item.id] }, address); }}
                    >
                      Cancel ride{config.data ? `, costs your ${usdc(config.data.driverBond)} bond` : ""}
                    </Button>
                  </div>
                )}
                {item.status === 3 && (
                  <div className="item-actions">
                    <SecretScanner
                      disabled={!canAct}
                      onSecret={(value) => {
                        setSecrets((current) => ({ ...current, [key]: value }));
                        void startRide(item.id, value);
                      }}
                    />
                    <label className="field">
                      Or paste the pickup code
                      <input
                        type="text"
                        autoComplete="off"
                        spellCheck={false}
                        placeholder="0x followed by 64 characters"
                        value={secret}
                        onChange={(event) => setSecrets((current) => ({ ...current, [key]: event.target.value.trim() }))}
                      />
                    </label>
                    <Button disabled={!canAct || !/^0x[0-9a-fA-F]{64}$/.test(secret)} onClick={() => void startRide(item.id, secret)}>
                      Start ride
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {mine.length > 0 && <h2 className="title">Open requests</h2>}
      <label className="field">
        Minutes you need to reach a pickup
        <input type="number" min="1" max={maxEtaMinutes} step="1" value={etaMinutes} onChange={(event) => setEtaMinutes(Number(event.target.value))} />
      </label>
      {!loading && open.length === 0 && <p className="hint">No request right now. New ones appear here by themselves.</p>}
      {expired.length > 0 && <p className="hint">{expired.length} older request{expired.length === 1 ? " has" : "s have"} expired.</p>}
      <ul className="list">
        {open.map((item) => (
          <li key={item.id.toString()}>
            <div className="item-head">
              <span>You earn {usdc(item.driverNet)}</span>
              <span>{km(item.distance)}</span>
            </div>
            <p className="hint">Ride {item.id.toString()}, pickup zone {item.zone}.</p>
            <div className="item-actions">
              <Button
                kind="go"
                disabled={!canAct || !config.data || address.toLowerCase() === item.passenger.toLowerCase()}
                onClick={() => void accept(item.id)}
              >
                Accept{config.data ? `, lock a ${usdc(config.data.driverBond)} bond` : ""}
              </Button>
            </div>
          </li>
        ))}
      </ul>

      <Actions>
        <Button onClick={() => void refresh()} disabled={loading || !RIDE_ADDRESS}>Refresh rides</Button>
      </Actions>
    </>
  );
}
