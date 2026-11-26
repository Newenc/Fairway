import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { parseEventLogs, stringToHex, type Abi, type Address } from "viem";
import { useAccount, usePublicClient, useReadContract, useWatchContractEvent } from "wagmi";
import { CHAIN } from "./lib/wagmi";
import { DEPLOY_BLOCK, RIDE_ADDRESS, TOKEN_ADDRESS, ride, token } from "./lib/ride";
import { rideAbi } from "./lib/ride.abi";
import { short } from "./lib/tx";
import { useTx, type Tx } from "./lib/useTx";
import { useChainNow } from "./lib/useChainNow";
import { PLACES, distanceMetres, geohash, parsePlace, quote, waitFeeAt } from "./lib/fare";
import { drawPickupSecret, pickupCommit, saveSecret } from "./lib/pickupSecret";
import { createVoucherKey } from "./lib/voucherKey";
import { saveTrip } from "./lib/trip";
import { CAN_SIMULATE, useVouchers } from "./lib/useVouchers";
import { rideHistory } from "./lib/history";
import { recentRides } from "./lib/recentRides";
import { TxStatus } from "./TxStatus";
import { RelayPanel } from "./RelayPanel";
import { PickupQr } from "./PickupQr";
import { Actions, Amount, Button, Icon, Note, Road, Row, Rows, Status } from "./ui";
import { amountOnly, clock, countdown, km, sentence, usdc } from "./ui/format";

// Completed, Cancelled: nothing left to do on the ride itself.
const COMPLETED = 6;
const FINAL = new Set([COMPLETED, 7]);

export function PassengerPanel() {
  const { address, chainId } = useAccount();
  const client = usePublicClient({ chainId: CHAIN.id });
  const tx = useTx();
  const [rideId, setRideId] = useState<bigint>();
  const [lookedUp, setLookedUp] = useState<Address>();

  // After a reload or on another device, find the passenger's latest unfinished ride on chain.
  useEffect(() => {
    setRideId(undefined);
    setLookedUp(undefined);
    if (!client || !address || !RIDE_ADDRESS) return;
    const rideAddress = RIDE_ADDRESS;
    let stopped = false;
    (async () => {
      const rides = await recentRides(client, rideAddress);
      const mine = rides
        .filter(({ data }) => data.passenger.toLowerCase() === address.toLowerCase() && !FINAL.has(data.status))
        .sort((a, b) => (a.id > b.id ? -1 : 1))[0];
      if (mine && !stopped) setRideId(mine.id);
    })()
      .catch(() => {})
      .finally(() => {
        if (!stopped) setLookedUp(address);
      });
    return () => {
      stopped = true;
    };
  }, [client, address]);

  if (!address) return <Status sub="Connect a wallet to order a ride.">Where to?</Status>;

  return (
    <>
      {chainId !== CHAIN.id && <Note>Switch your wallet to {CHAIN.name} to order.</Note>}
      {rideId !== undefined ? (
        <RideView key={`${address}:${rideId}`} id={rideId} tx={tx} onNewRide={() => { tx.reset(); setRideId(undefined); }} />
      ) : lookedUp === address ? (
        <OrderForm address={address} tx={tx} onOrdered={setRideId} />
      ) : (
        <Status sub="Looking for your current ride...">One moment</Status>
      )}
      <TxStatus state={tx.state} />
      <Refund address={address} tx={tx} />
    </>
  );
}

function OrderForm({ address, tx, onOrdered }: { address: Address; tx: Tx; onOrdered: (rideId: bigint) => void }) {
  const client = usePublicClient({ chainId: CHAIN.id });
  const settings = useReadContract({ ...ride, functionName: "getConfig" });
  const balance = useReadContract({ ...token, functionName: "balanceOf", args: [address], query: { enabled: !!TOKEN_ADDRESS } });
  const [pickupText, setPickupText] = useState("");
  const [destinationText, setDestinationText] = useState("");
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string>();

  const pickup = parsePlace(pickupText);
  const destination = parsePlace(destinationText);
  const distance = pickup && destination ? distanceMetres(pickup, destination) : undefined;
  const tooShort = distance !== undefined && distance < 200;
  const fare = useMemo(
    () => (distance !== undefined && settings.data ? quote(distance, settings.data) : undefined),
    [distance, settings.data],
  );
  const zone = pickup ? geohash(pickup.lat, pickup.lng) : undefined;
  const enoughUsdc = fare !== undefined && balance.data !== undefined && balance.data >= fare.total;

  function locate() {
    setLocating(true);
    setLocateError(undefined);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setPickupText(`${position.coords.latitude.toFixed(5)}, ${position.coords.longitude.toFixed(5)}`);
        setLocating(false);
      },
      (error) => {
        setLocateError(error.message || "Location unavailable.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  async function order() {
    if (!client || !pickup || !destination || !zone || !fare || distance === undefined || !RIDE_ADDRESS || !TOKEN_ADDRESS) return;
    const rideAddress = RIDE_ADDRESS;
    const tokenAddress = TOKEN_ADDRESS;

    // The secret is drawn and saved before anything is signed: losing it means the ride can never start.
    const secret = drawPickupSecret();
    if (!saveSecret(secret)) {
      tx.fail("Order", "This browser cannot store the pickup code (private window or blocked storage), so the ride could never start.");
      return;
    }
    // Same for the key that will sign this ride's payment vouchers.
    const voucherKey = createVoucherKey();
    if (!voucherKey) {
      tx.fail("Order", "This browser cannot store the ride's payment key (private window or blocked storage).");
      return;
    }
    // Pickup and destination stay in this browser: the app measures the ride's progress from them.
    saveTrip(voucherKey, {
      pickup: { lat: pickup.lat, lng: pickup.lng },
      destination: { lat: destination.lat, lng: destination.lng },
    });

    let allowance: bigint;
    try {
      allowance = await client.readContract({ ...token, address: tokenAddress, functionName: "allowance", args: [address, rideAddress] });
    } catch {
      tx.fail("Order", "Could not read your USDC allowance. Check the network and try again.");
      return;
    }
    if (allowance < fare.total) {
      const approved = await tx.send(
        "Approve USDC",
        { ...token, address: tokenAddress, functionName: "approve", args: [rideAddress, fare.total] },
        { from: address },
      );
      if (!approved) return;
    }

    const receipt = await tx.send(
      "Order",
      {
        ...ride,
        address: rideAddress,
        functionName: "requestRide",
        args: [fare.fare, fare.driverNet, fare.maxWaitFee, pickupCommit(secret), stringToHex(zone, { size: 5 }), distance, voucherKey],
      },
      { from: address },
    );
    if (!receipt) return;
    const [requested] = parseEventLogs({ abi: rideAbi, logs: receipt.logs, eventName: "RideRequested" });
    if (requested) onOrdered(requested.args.rideId);
  }

  const ready = fare !== undefined && settings.data !== undefined && distance !== undefined && !tooShort;

  return (
    <form className="order" onSubmit={(event) => { event.preventDefault(); void order(); }}>
      <Status sub="The fare is locked in the contract and paid as the ride goes.">Where to?</Status>
      <datalist id="places">
        {PLACES.map((place) => <option key={place.name} value={place.name} />)}
      </datalist>

      <label className="field">
        Pickup
        <span className="field-row">
          <input list="places" value={pickupText} onChange={(event) => setPickupText(event.target.value)} placeholder="A place, or lat, lng" autoComplete="off" />
          <Button small onClick={locate} disabled={locating || !("geolocation" in navigator)}>
            <Icon name="locate" />{locating ? "Locating..." : "Use my location"}
          </Button>
        </span>
      </label>
      {locateError && <p className="hint bad">{locateError}</p>}
      {pickupText && !pickup && <p className="hint bad">Pick a place from the list or type coordinates, for example 48.8156, 2.3631.</p>}

      <label className="field">
        Destination
        <input list="places" value={destinationText} onChange={(event) => setDestinationText(event.target.value)} placeholder="A place, or lat, lng" autoComplete="off" />
      </label>
      {destinationText && !destination && <p className="hint bad">Pick a place from the list or type coordinates.</p>}
      {tooShort && <p className="hint bad">Pickup and destination are too close.</p>}

      {settings.error && <p className="hint bad">Could not read the contract settings: {settings.error.message}</p>}
      {ready && (
        <>
          <Amount value={amountOnly(fare.fare)} label={`USDC for ${km(distance)}`} />
          <Rows>
            <Row label="Waiting fee, at most">
              {usdc(fare.maxWaitFee)}
              <small>
                {usdc(settings.data.waitFeePerMinute)} per minute once the driver has waited {settings.data.freeWait / 60} min. What is not used comes back to you.
              </small>
            </Row>
            <Row label="You lock now">{usdc(fare.total)}</Row>
            <Row label="Your driver earns">
              {usdc(fare.driverNet)}
              <small>the fare minus the {settings.data.feeBps / 100}% platform fee ({usdc(fare.fee)})</small>
            </Row>
            <Row label="Public on chain">
              zone {zone} (about 5 km) and the distance
              <small>never your exact address</small>
            </Row>
          </Rows>
          <p className="hint">Until a driver accepts, you can cancel and get all {usdc(fare.total)} back.</p>
        </>
      )}

      {balance.data !== undefined && (
        <p className={fare && !enoughUsdc ? "hint bad" : "hint"}>
          Your wallet holds {usdc(balance.data)}
          {fare && !enoughUsdc ? `, not enough to lock ${usdc(fare.total)}.` : "."}
        </p>
      )}
      <Actions>
        <Button kind="go" type="submit" disabled={!ready || !enoughUsdc || tx.busy}>
          {ready ? `Order ride, lock ${usdc(fare.total)}` : "Order ride"}
        </Button>
      </Actions>
      {ready && <p className="hint">Your wallet asks you to approve USDC, then to order.</p>}
    </form>
  );
}

// Ride.ClaimKind
const CLAIM_NO_SHOW = 1;
// contestNoShow ships with #17: the button appears as soon as the regenerated ABI has it.
const CAN_CONTEST = (rideAbi as Abi).some((item) => item.type === "function" && item.name === "contestNoShow");

function RideView({ id, tx, onNewRide }: { id: bigint; tx: Tx; onNewRide: () => void }) {
  const { address } = useAccount();
  const settings = useReadContract({ ...ride, functionName: "getConfig" });
  const data = useReadContract({ ...ride, functionName: "getRide", args: [id], query: { refetchInterval: 8_000 } });
  const now = useChainNow();
  // Any event of the contract may concern this ride: refetch it right away instead of waiting for the next poll.
  useWatchContractEvent({ ...ride, enabled: !!RIDE_ADDRESS, onLogs: () => { void data.refetch(); } });

  const r = data.data;
  if (data.error) return <Status sub={data.error.message}>Could not read ride {id.toString()}</Status>;
  if (!r || !settings.data || !RIDE_ADDRESS) return <Status sub={`Reading ride ${id.toString()}...`}>One moment</Status>;
  const config = settings.data;
  const rideAddress = RIDE_ADDRESS;
  const expiresAt = r.requestedAt + BigInt(config.acceptWindow);
  const freeUntil = r.arrivedAt + BigInt(config.freeWait);
  const noShowAt = r.arrivedAt + BigInt(config.noShowWait);
  const freeCancelUntil = r.acceptedAt + BigInt(config.freeCancelWindow);
  const payableAt = r.claimedAt + BigInt(config.challengeWindow);
  const locked = r.fare + r.maxWaitFee;
  const cancelFee = config.cancelFee < locked ? config.cancelFee : locked;
  const send = (label: string, functionName: "cancel" | "driverLate" | "confirmDropoff") =>
    tx.send(label, { ...ride, address: rideAddress, functionName, args: [id] }, { from: address });

  const details = (
    <>
      <Amount value={amountOnly(locked)} label="USDC locked" />
      <Rows>
        <Row label="Fare">{usdc(r.fare)}</Row>
        <Row label="Waiting fee, at most">{usdc(r.maxWaitFee)}</Row>
        <Row label="Your driver earns">{usdc(r.driverNet)}</Row>
        <Row label="Distance">{km(r.distance)}</Row>
      </Rows>
    </>
  );

  if (r.status === 1) {
    const open = now < expiresAt;
    return (
      <>
        <Status sub={open ? `The request ends at ${clock(expiresAt)} if nobody accepts.` : "Cancel to get your money back."}>
          {open ? "Looking for a driver" : "No driver accepted in time"}
        </Status>
        {open && <Note>{countdown(expiresAt - now)} left for a driver to accept.</Note>}
        {details}
        <Actions>
          <Button kind={open ? "quiet" : "go"} disabled={tx.busy} onClick={() => void send("Cancel", "cancel")}>
            Cancel ride and get {usdc(locked)} back
          </Button>
        </Actions>
      </>
    );
  }

  if (r.status === 2) {
    const late = now >= r.arriveDeadline;
    const free = now < freeCancelUntil;
    return (
      <>
        <Status sub={`Driver ${short(r.driver)} must arrive before ${clock(r.arriveDeadline)}.`}>
          {late ? "Your driver is late" : "Driver on the way"}
        </Status>
        {!late && <Note>Must arrive within {countdown(r.arriveDeadline - now)}.</Note>}
        {details}
        <RelayPanel rideId={id} passenger={r.passenger} driver={r.driver} status={r.status} voucherKey={r.voucherKey} />
        <Actions>
          {late ? (
            <Button kind="go" disabled={tx.busy} onClick={() => void send("Driver late", "driverLate")}>
              Get {usdc(locked)} back and the driver's {usdc(config.driverBond)} bond
            </Button>
          ) : (
            <Button kind={free ? "quiet" : "danger"} disabled={tx.busy} onClick={() => void send("Cancel", "cancel")}>
              {free ? `Cancel for free until ${clock(freeCancelUntil)}` : `Cancel ride, costs ${usdc(cancelFee)}`}
            </Button>
          )}
        </Actions>
      </>
    );
  }

  if (r.status === 3) {
    const waitSoFar = waitFeeAt(now, r.arrivedAt, config.freeWait, config.waitFeePerMinute, r.maxWaitFee);
    const capped = waitSoFar >= r.maxWaitFee;
    return (
      <>
        <Status sub="Show your code to the driver to start the ride.">Driver waiting at the pickup</Status>
        <Amount value={amountOnly(waitSoFar)} label="USDC waiting fee so far" />
        <Note>
          {now < freeUntil
            ? `Waiting is free for ${countdown(freeUntil - now)} more, until ${clock(freeUntil)}. Then ${usdc(config.waitFeePerMinute)} per minute.`
            : capped
              ? `Capped at ${usdc(r.maxWaitFee)}: it will not grow any more.`
              : `Growing by ${usdc(config.waitFeePerMinute)} per minute, ${usdc(r.maxWaitFee)} at most.`}
        </Note>
        <Rows>
          <Row label="Free waiting until">{clock(freeUntil)}</Row>
          <Row label="No-show can be reported from">
            {clock(noShowAt)}
            {now < noShowAt && ` (in ${countdown(noShowAt - now)})`}
          </Row>
        </Rows>
        <PickupQr commit={r.pickupCommit} />
        <RelayPanel rideId={id} passenger={r.passenger} driver={r.driver} status={r.status} voucherKey={r.voucherKey} />
      </>
    );
  }

  if (r.status === 4) {
    return (
      <>
      <RelayPanel rideId={id} passenger={r.passenger} driver={r.driver} status={r.status} voucherKey={r.voucherKey} />
      <OnTheRide
        rideAddress={rideAddress}
        id={id}
        passenger={r.passenger}
        fare={r.fare}
        waitFee={r.waitFee}
        startedAt={r.startedAt}
        endsBy={r.startedAt + BigInt(config.maxRideDuration)}
        now={now}
        voucherKey={r.voucherKey}
        trancheBps={config.trancheBps}
        tx={tx}
        onArrived={() => void send("Confirm drop-off", "confirmDropoff")}
      />
      </>
    );
  }

  if (r.status === 5 && r.claim === CLAIM_NO_SHOW) {
    const open = now < payableAt;
    return (
      <>
        <Status sub={`Your driver says you did not come. They get ${usdc(cancelFee)} at ${clock(payableAt)} unless you contest.`}>
          Your driver reported a no-show
        </Status>
        {open && <Note>{countdown(payableAt - now)} left to contest.</Note>}
        <Rows>
          <Row label="Cancel fee claimed">{usdc(cancelFee)}</Row>
          <Row label="Back to you either way">{usdc(locked - cancelFee)}</Row>
        </Rows>
        {open && (
          <>
            <p className="hint bad" role="note">
              Contesting does not give you the {usdc(cancelFee)} back: it is destroyed and goes to no one. Your driver also loses
              their {usdc(config.driverBond)} bond. Contest only if you really were at the pickup.
            </p>
            <Actions>
              {CAN_CONTEST ? (
                <Button
                  kind="danger"
                  disabled={tx.busy}
                  onClick={() => void tx.send("Contest", { address: rideAddress, abi: rideAbi as Abi, functionName: "contestNoShow", args: [id] }, { from: address })}
                >
                  Contest: destroy the {usdc(cancelFee)} cancel fee
                </Button>
              ) : (
                <Note>Contesting is not available on this version of the contract yet.</Note>
              )}
            </Actions>
          </>
        )}
      </>
    );
  }

  if (r.status === 5) {
    return (
      <>
        <Status sub={`Paid at ${clock(payableAt)} unless it is contested.`}>The driver asked to be paid</Status>
        {now < payableAt && <Note>{countdown(payableAt - now)} before the payment goes through.</Note>}
        {details}
      </>
    );
  }

  return <ClosedRide id={id} passenger={r.passenger} driverBond={config.driverBond} locked={locked} onNewRide={onNewRide} />;
}

function ClosedRide({ id, passenger, driverBond, locked, onNewRide }: { id: bigint; passenger: Address; driverBond: bigint; locked: bigint; onNewRide: () => void }) {
  const client = usePublicClient({ chainId: CHAIN.id });
  const history = useQuery({
    queryKey: ["closedRide", CHAIN.id, RIDE_ADDRESS, id.toString(), passenger, driverBond.toString()],
    queryFn: () => rideHistory(client!, RIDE_ADDRESS!, DEPLOY_BLOCK, passenger, driverBond),
    enabled: !!client && !!RIDE_ADDRESS,
    retry: 2,
  });
  const entry = history.data?.find((item) => item.id === id);
  const event = entry?.events.findLast((item) => item.eventName === "RideCompleted" || item.eventName === "RideCancelled");
  return <>
    <Status sub={`Ride ${id.toString()} is closed.`}>{entry?.outcome === "paid" ? "Ride paid" : "Ride closed"}</Status>
    {event && (event.eventName === "RideCompleted" || event.eventName === "RideCancelled") ? <Rows>
      <Row label="Driver credit, including bond">{usdc(event.args.toDriver)}</Row>
      {event.eventName === "RideCompleted" && <Row label="Platform fee">{usdc(event.args.fee)}</Row>}
      <Row label="Back to you">{usdc(event.args.refund)}</Row>
      <Row label="Your total cost">{usdc(locked - event.args.refund)}</Row>
    </Rows> : <p className="hint">{history.error ? "Payment details are unavailable. Your credits can still be withdrawn below." : "Reading the final payment from the contract events…"}</p>}
    <Actions><Button kind="go" onClick={onNewRide}>Order a new ride</Button></Actions>
  </>;
}

interface OnTheRideProps {
  rideAddress: Address;
  id: bigint;
  passenger: Address;
  fare: bigint;
  waitFee: bigint;
  startedAt: bigint;
  /** startedAt + maxRideDuration: after it anyone can abandon the ride. */
  endsBy: bigint;
  now: bigint;
  voucherKey: Address;
  trancheBps: number;
  tx: Tx;
  onArrived: () => void;
}

/** The ride pays itself: the app signs one more tranche each time the car gets closer to the destination. */
function OnTheRide({ rideAddress, id, passenger, fare, waitFee, startedAt, endsBy, now, voucherKey, trancheBps, tx, onArrived }: OnTheRideProps) {
  const { address, chainId } = useAccount();
  const active = address?.toLowerCase() === passenger.toLowerCase() && chainId === CHAIN.id;
  const pay = useVouchers({ rideAddress, rideId: id, passenger, fare, voucherKey, trancheBps, active });
  const done = pay.signedAmount >= fare;

  return (
    <>
      <Status
        sub={
          pay.cannotSign
            ? "This browser cannot pay this ride as it goes."
            : pay.paused
              ? "Signing is stopped. Your driver can cash the last voucher."
              : `Started at ${clock(startedAt)}. You pay as the car gets closer.`
        }
      >
        {done ? "You have arrived" : "On the ride"}
      </Status>
      <Road signed={pay.tranches} total={pay.totalTranches} />
      <Amount value={amountOnly(pay.signedAmount)} label={`of ${usdc(fare)} signed`} />
      <Rows>
        <Row label="Fare not yet signed">{usdc(fare - pay.signedAmount)}</Row>
        <Row label="Waiting fee charged">{usdc(waitFee)}</Row>
        <Row label="Ride must end by">
          {clock(endsBy)}
          {now < endsBy && endsBy - now < 3_600n && ` (in ${countdown(endsBy - now)})`}
        </Row>
      </Rows>

      {pay.cannotSign && (
        <Note>Open Fairway in the browser you ordered from, or confirm the drop-off with your wallet at the destination.</Note>
      )}
      {pay.gpsError && <p className="hint bad" role="alert">{sentence(pay.gpsError)} Payments wait until your location is back.</p>}
      {pay.delivered === false && <p className="hint">The relay is not connected: your driver cannot see these payments yet.</p>}

      {CAN_SIMULATE && !pay.cannotSign && (
        pay.simulated === undefined ? (
          <div className="item-actions">
            <Button small onClick={() => pay.setSimulated(0)}>Simulate the trip instead of using GPS</Button>
          </div>
        ) : (
          <label className="field">
            Simulated position: {Math.round(pay.simulated * 100)}% of the way
            <input type="range" min="0" max="100" step="1" value={Math.round(pay.simulated * 100)} onChange={(event) => pay.setSimulated(Number(event.target.value) / 100)} />
          </label>
        )
      )}

      <p className="hint">
        "I've arrived" pays the full {usdc(fare)} fare and the {usdc(waitFee)} waiting fee in one wallet transaction. The
        rest of what you locked comes back to you.
      </p>
      <Actions>
        <Button kind="go" disabled={tx.busy} onClick={onArrived}>
          I've arrived, pay the full fare
        </Button>
        {now >= endsBy && <Button kind="danger" disabled={tx.busy} onClick={() => void tx.send("End timed-out ride", { ...ride, address: rideAddress, functionName: "abandon", args: [id] }, { from: address })}>
          End timed-out ride, refund all but one tranche
        </Button>}
        {!pay.cannotSign && !done && (
          pay.paused ? (
            <Button onClick={() => pay.setPaused(false)}>Resume paying</Button>
          ) : (
            <Button kind="danger" onClick={() => pay.setPaused(true)}>Stop paying</Button>
          )
        )}
      </Actions>
    </>
  );
}

function Refund({ address, tx }: { address: Address; tx: Tx }) {
  const owed = useReadContract({ ...ride, functionName: "owed", args: [address], query: { refetchInterval: 8_000 } });
  if (!owed.data || !RIDE_ADDRESS) return null;
  const rideAddress = RIDE_ADDRESS;
  return (
    <>
      <h2 className="title">Money waiting for you</h2>
      <Rows>
        <Row label="The contract owes you">{usdc(owed.data)}</Row>
      </Rows>
      <div className="item-actions">
        <Button
          disabled={tx.busy}
          onClick={() => void tx.send("Withdraw", { ...ride, address: rideAddress, functionName: "withdraw", args: [] }, { from: address })}
        >
          Withdraw {usdc(owed.data)} to my wallet
        </Button>
      </div>
    </>
  );
}
