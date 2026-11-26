import { useCallback, useEffect, useRef, useState } from "react";
import { hexToString, type Address, type Hex } from "viem";
import { useAccount, usePublicClient, useReadContract, useWatchContractEvent } from "wagmi";
import { getAccount } from "wagmi/actions";
import { DriverBalance } from "./DriverBalance";
import { DriverRide } from "./DriverRide";
import { TxStatus } from "./TxStatus";
import { currentPoint, loadDriverRoute, saveDriverRoute } from "./lib/driverRoute";
import { canDriverAct, type DriverRideData, type NoShowOutcome } from "./lib/driver";
import { rideHistory } from "./lib/history";
import { recentRides } from "./lib/recentRides";
import { DEPLOY_BLOCK, RIDE_ADDRESS, TOKEN_ADDRESS, ride, token } from "./lib/ride";
import { reason } from "./lib/tx";
import { useTx } from "./lib/useTx";
import { CHAIN, config as wagmiConfig } from "./lib/wagmi";
import { Actions, Button, Chip, Icon, Note, Status } from "./ui";
import { km, usdc } from "./ui/format";

export function DriverPanel() {
  const { address, chainId } = useAccount();
  const publicClient = usePublicClient({ chainId: CHAIN.id });
  const settings = useReadContract({ ...ride, functionName: "getConfig", query: { enabled: !!RIDE_ADDRESS } });
  const tx = useTx();
  const [rides, setRides] = useState<DriverRideData[]>([]);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState<string>();
  const [etaMinutes, setEtaMinutes] = useState(5);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1_000));
  const [chainClock, setChainClock] = useState<{ seconds: number; observedAt: number }>();
  const [noShowOutcomes, setNoShowOutcomes] = useState<Record<string, NoShowOutcome>>({});
  const refreshId = useRef(0);
  const loadedOnce = useRef(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Math.floor(Date.now() / 1_000)), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  const refresh = useCallback(async () => {
    if (!publicClient || !RIDE_ADDRESS) return;
    const currentRefresh = ++refreshId.current;
    const rideAddress = RIDE_ADDRESS;
    if (!loadedOnce.current) setLoading(true);
    try {
      const block = await publicClient.getBlock();
      const latest = (await recentRides(publicClient, rideAddress)).map(({ id, data }) => ({
        id,
        passenger: data.passenger,
        status: data.status,
        claim: data.claim,
        driver: data.driver,
        zone: hexToString(data.pickupZone),
        distance: data.distance,
        fare: data.fare,
        driverNet: data.driverNet,
        maxWaitFee: data.maxWaitFee,
        waitFee: data.waitFee,
        voucherKey: data.voucherKey,
        arriveDeadline: data.arriveDeadline,
        requestedAt: data.requestedAt,
        arrivedAt: data.arrivedAt,
        startedAt: data.startedAt,
        claimedAt: data.claimedAt,
      } satisfies DriverRideData));
      if (currentRefresh === refreshId.current) {
        setRides(latest);
        setChainClock({ seconds: Number(block.timestamp), observedAt: Date.now() });
        setListError(undefined);
        loadedOnce.current = true;
      }
    } catch (error) {
      if (currentRefresh === refreshId.current) setListError(reason(error));
    } finally {
      if (currentRefresh === refreshId.current) setLoading(false);
    }
  }, [publicClient]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 8_000);
    return () => {
      refreshId.current += 1;
      window.clearInterval(timer);
    };
  }, [refresh]);

  // One watcher catches every Ride event. The poll above still updates when an
  // event is missed, so deadlines do not depend on a reliable log stream.
  useWatchContractEvent({ ...ride, enabled: !!RIDE_ADDRESS, onLogs: () => { void refresh(); } });

  const canWrite = !!address && chainId === CHAIN.id && !!RIDE_ADDRESS && !!publicClient && !tx.busy;

  async function send<const call extends Parameters<typeof tx.send>[1]>(
    label: string,
    request: call,
    expectedAccount?: Address,
  ): Promise<boolean> {
    if (!canWrite) return false;
    const receipt = await tx.send(label, request, { from: expectedAccount });
    if (receipt) await refresh();
    return !!receipt;
  }

  async function accept(id: bigint) {
    if (!publicClient || !address || !RIDE_ADDRESS || !TOKEN_ADDRESS || !canWrite) return;
    const rideAddress = RIDE_ADDRESS;
    const tokenAddress = TOKEN_ADDRESS;
    const eta = Math.round(etaMinutes * 60);
    const maxEta = Number(settings.data?.maxEta ?? 0);
    if (!Number.isInteger(eta) || eta < 60 || eta > maxEta) {
      tx.fail("Accept ride", `ETA must be between 1 and ${maxEta / 60} minutes.`);
      return;
    }
    try {
      const contract = await publicClient.readContract({ ...ride, address: rideAddress, functionName: "getConfig" });
      const allowance = await publicClient.readContract({ ...token, address: tokenAddress, functionName: "allowance", args: [address, rideAddress] });
      if (allowance < contract.driverBond) {
        const approved = await send("Bond approval", {
          ...token,
          address: tokenAddress,
          functionName: "approve",
          args: [rideAddress, contract.driverBond],
        }, address);
        if (!approved) return;
        const active = getAccount(wagmiConfig);
        if (active.address?.toLowerCase() !== address.toLowerCase() || active.chainId !== CHAIN.id) {
          tx.fail("Accept ride", "Wallet or network changed after approval. Reconnect before accepting.");
          return;
        }
        const updated = await publicClient.readContract({ ...token, address: tokenAddress, functionName: "allowance", args: [active.address, rideAddress] });
        if (updated < contract.driverBond) return;
      }
      await send("Accept ride", { ...ride, address: rideAddress, functionName: "acceptRide", args: [id, eta] }, address);
    } catch (error) {
      tx.fail("Accept ride", reason(error));
    }
  }

  async function markArrived(item: DriverRideData) {
    if (!address || !RIDE_ADDRESS) return;
    const done = await send("Mark arrived", { ...ride, address: RIDE_ADDRESS, functionName: "markArrived", args: [item.id] }, address);
    if (!done) return;
    const route = loadDriverRoute(RIDE_ADDRESS, item.id);
    if (route.pickup) return;
    const pickup = await currentPoint();
    if (pickup) saveDriverRoute(RIDE_ADDRESS, item.id, { ...route, pickup });
  }

  const chainNow = chainClock ? chainClock.seconds + Math.floor((now * 1_000 - chainClock.observedAt) / 1_000) : now;
  const open = rides.filter((item) => item.status === 1 && settings.data && BigInt(chainNow) < item.requestedAt + BigInt(settings.data.acceptWindow));
  const expired = rides.filter((item) => item.status === 1 && settings.data && BigInt(chainNow) >= item.requestedAt + BigInt(settings.data.acceptWindow));
  const mine = address
    ? rides.filter((item) =>
        item.driver.toLowerCase() === address.toLowerCase()
        && (item.status === 2 || item.status === 3 || item.status === 4 || item.status === 5 || (item.status === 7 && item.claim === 1)),
      )
    : [];

  const closedNoShowKey = mine.filter((item) => item.status === 7 && item.claim === 1).map((item) => item.id.toString()).join(",");
  useEffect(() => {
    if (!publicClient || !address || !RIDE_ADDRESS || !settings.data || !closedNoShowKey) {
      setNoShowOutcomes({});
      return;
    }
    let stopped = false;
    const rideAddress = RIDE_ADDRESS;
    const bond = settings.data.driverBond;
    (async () => {
      const history = await rideHistory(publicClient, rideAddress, DEPLOY_BLOCK, address, bond);
      const next: Record<string, NoShowOutcome> = {};
      for (const entry of history) {
        const claimed = entry.events.some((event) => event.eventName === "Claimed" && event.args.kind === 1);
        const cancelled = entry.events.findLast((event) => event.eventName === "RideCancelled");
        if (claimed && cancelled?.eventName === "RideCancelled") {
          next[entry.id.toString()] = cancelled.args.toDriver === 0n ? "contested" : "paid";
        }
      }
      if (!stopped) setNoShowOutcomes(next);
    })().catch(() => {
      if (!stopped) setNoShowOutcomes({});
    });
    return () => { stopped = true; };
  }, [publicClient, address, settings.data?.driverBond, closedNoShowKey]);

  function startRide(item: DriverRideData, value: string) {
    if (!address || !RIDE_ADDRESS || !/^0x[0-9a-fA-F]{64}$/.test(value)) return;
    const rideAddress = RIDE_ADDRESS;
    void send("Start ride", { ...ride, address: rideAddress, functionName: "startRide", args: [item.id, value as Hex] }, address)
      .then(async (done) => {
        if (!done) return;
        const route = loadDriverRoute(rideAddress, item.id);
        if (route.pickup) return;
        const pickup = await currentPoint();
        if (pickup) saveDriverRoute(rideAddress, item.id, { ...route, pickup });
      });
  }

  if (!address) return <Status sub="Connect a wallet to accept rides.">Ready to drive?</Status>;
  const rideAddress = RIDE_ADDRESS;
  const maxEtaMinutes = Number(settings.data?.maxEta ?? 0) / 60;
  const driverConfig = settings.data;

  return (
    <>
      <Status sub={loading ? "Reading the rides..." : `${open.length} request${open.length === 1 ? "" : "s"} waiting for a driver.`}>
        {mine.length > 0 ? "Your active ride" : "Open requests"}
      </Status>
      {chainId !== CHAIN.id && <Note>Switch your wallet to {CHAIN.name} to drive.</Note>}
      {listError && <p className="hint bad" role="alert">{listError}</p>}
      <TxStatus state={tx.state} />

      {mine.length > 0 && driverConfig && rideAddress && (
        <ul className="list">
          {mine.map((item) => (
            <DriverRide
              key={`${address}:${item.id}`}
              ride={item}
              rideAddress={rideAddress}
              config={driverConfig}
              now={BigInt(chainNow)}
              canAct={canDriverAct({ address, rideDriver: item.driver, chainId, expectedChainId: CHAIN.id, ready: canWrite })}
              tx={tx}
              outcome={noShowOutcomes[item.id.toString()]}
              onMarkArrived={() => { void markArrived(item); }}
              onCancel={() => { if (RIDE_ADDRESS) void send("Cancel ride", { ...ride, address: RIDE_ADDRESS, functionName: "cancel", args: [item.id] }, address); }}
              onStart={(secret) => startRide(item, secret)}
              onClaimNoShow={() => { if (RIDE_ADDRESS) void send("Report no-show", { ...ride, address: RIDE_ADDRESS, functionName: "claimNoShow", args: [item.id] }, address); }}
              onFinalize={() => { if (RIDE_ADDRESS) void send("Finalize no-show", { ...ride, address: RIDE_ADDRESS, functionName: "finalize", args: [item.id] }, address); }}
              onSettle={(amount, signature) => {
                if (RIDE_ADDRESS) void send("Get paid", { ...ride, address: RIDE_ADDRESS, functionName: "settle", args: [item.id, amount, signature] }, address);
              }}
            />
          ))}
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
              <Chip kind="wait">Waiting for a driver</Chip>
              <Button
                kind="go"
                disabled={!canWrite || !TOKEN_ADDRESS || !settings.data || address.toLowerCase() === item.passenger.toLowerCase()}
                onClick={() => void accept(item.id)}
              >
                Accept{settings.data ? `, lock a ${usdc(settings.data.driverBond)} bond` : ""}
              </Button>
            </div>
          </li>
        ))}
      </ul>

      <DriverBalance
        address={address}
        canAct={canWrite}
        tx={tx}
        onWithdraw={() => { if (RIDE_ADDRESS) void send("Withdraw", { ...ride, address: RIDE_ADDRESS, functionName: "withdraw", args: [] }, address); }}
      />

      <Actions>
        <Button onClick={() => void refresh()} disabled={loading || !RIDE_ADDRESS}><Icon name="refresh" />Refresh rides</Button>
      </Actions>
    </>
  );
}
