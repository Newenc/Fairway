import { useEffect, useMemo, useState } from "react";
import { formatUnits, parseAbiItem, parseEventLogs, stringToHex, type Address } from "viem";
import { useAccount, usePublicClient, useReadContract, useWatchContractEvent } from "wagmi";
import { CHAIN } from "./lib/wagmi";
import { DEPLOY_BLOCK, RIDE_ADDRESS, STATUS, TOKEN_ADDRESS, ride, token } from "./lib/ride";
import { rideAbi } from "./lib/ride.abi";
import { short } from "./lib/tx";
import { useTx, type Tx } from "./lib/useTx";
import { useChainNow } from "./lib/useChainNow";
import { PLACES, distanceMetres, geohash, parsePlace, quote } from "./lib/fare";
import { drawPickupSecret, pickupCommit, saveSecret } from "./lib/pickupSecret";
import { TxStatus } from "./TxStatus";
import { PickupQr } from "./PickupQr";

const requestedEvent = parseAbiItem(
  "event RideRequested(uint256 indexed rideId, address indexed passenger, bytes5 indexed pickupZone, uint256 fare, uint256 driverNet, uint256 maxWaitFee, uint32 distance)",
);

// Completed, Cancelled, Resolved: nothing left to do on the ride itself.
const FINAL = new Set([7, 8, 9]);

const usdc = (amount: bigint) => `${Number(formatUnits(amount, 6)).toFixed(2)} USDC`;
const clock = (seconds: bigint) =>
  new Date(Number(seconds) * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const countdown = (seconds: bigint) => {
  const s = Number(seconds > 0n ? seconds : 0n);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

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
      const latest = await client.getBlockNumber();
      const recent = latest >= 10_000n ? latest - 9_999n : 0n;
      const logs = await client.getLogs({
        address: rideAddress,
        event: requestedEvent,
        args: { passenger: address },
        fromBlock: recent > DEPLOY_BLOCK ? recent : DEPLOY_BLOCK,
        toBlock: latest,
      });
      for (const log of [...logs].reverse()) {
        const id = log.args.rideId;
        if (id === undefined) continue;
        const r = await client.readContract({ ...ride, address: rideAddress, functionName: "getRide", args: [id] });
        if (!FINAL.has(r.status)) {
          if (!stopped) setRideId(id);
          return;
        }
      }
    })()
      .catch(() => {})
      .finally(() => {
        if (!stopped) setLookedUp(address);
      });
    return () => {
      stopped = true;
    };
  }, [client, address]);

  return (
    <section>
      <h2>Passenger</h2>
      {!address && <p>Connect a passenger wallet to order a ride.</p>}
      {address && chainId !== CHAIN.id && <p className="bad">Switch to {CHAIN.name} to order.</p>}
      {address &&
        (rideId !== undefined ? (
          <RideView id={rideId} tx={tx} onNewRide={() => { tx.reset(); setRideId(undefined); }} />
        ) : lookedUp === address ? (
          <OrderForm address={address} tx={tx} onOrdered={setRideId} />
        ) : (
          <p>Looking for your current ride...</p>
        ))}
      <TxStatus state={tx.state} />
      {address && <Refund address={address} tx={tx} />}
    </section>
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
    if (!client || !pickup || !zone || !fare || distance === undefined || !RIDE_ADDRESS || !TOKEN_ADDRESS) return;
    const rideAddress = RIDE_ADDRESS;
    const tokenAddress = TOKEN_ADDRESS;

    // The secret is drawn and saved before anything is signed: losing it means the ride can never start.
    const secret = drawPickupSecret();
    if (!saveSecret(secret)) {
      tx.fail("Order", "This browser cannot store the pickup secret (private window or blocked storage), so the ride could never start.");
      return;
    }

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
        args: [fare.fare, fare.driverNet, fare.maxWaitFee, pickupCommit(secret), stringToHex(zone, { size: 5 }), distance],
      },
      { from: address },
    );
    if (!receipt) return;
    const [requested] = parseEventLogs({ abi: rideAbi, logs: receipt.logs, eventName: "RideRequested" });
    if (requested) onOrdered(requested.args.rideId);
  }

  return (
    <form className="order" onSubmit={(event) => { event.preventDefault(); void order(); }}>
      <datalist id="places">
        {PLACES.map((place) => <option key={place.name} value={place.name} />)}
      </datalist>

      <label>
        Pickup
        <span className="row">
          <input list="places" value={pickupText} onChange={(event) => setPickupText(event.target.value)} placeholder="A place, or lat, lng" autoComplete="off" />
          <button type="button" onClick={locate} disabled={locating || !("geolocation" in navigator)}>
            {locating ? "Locating..." : "Use my location"}
          </button>
        </span>
      </label>
      {locateError && <p className="hint bad">{locateError}</p>}
      {pickupText && !pickup && <p className="hint bad">Pick a place from the list or type coordinates, e.g. 48.8156, 2.3631.</p>}

      <label>
        Destination
        <input list="places" value={destinationText} onChange={(event) => setDestinationText(event.target.value)} placeholder="A place, or lat, lng" autoComplete="off" />
      </label>
      {destinationText && !destination && <p className="hint bad">Pick a place from the list or type coordinates.</p>}
      {tooShort && <p className="hint bad">Pickup and destination are too close.</p>}

      {settings.error && <p className="bad">Could not read the contract settings: {settings.error.message}</p>}
      {fare && settings.data && distance !== undefined && !tooShort && (
        <>
          <dl className="quote">
            <dt>Distance</dt>
            <dd>≈ {(distance / 1000).toFixed(1)} km</dd>
            <dt>Fare</dt>
            <dd>{usdc(fare.fare)}</dd>
            <dt>Waiting fee, at most</dt>
            <dd>
              {usdc(fare.maxWaitFee)}
              <small>
                {usdc(settings.data.waitFeePerMinute)} per minute once the driver has waited {settings.data.freeWait / 60} min.
                Whatever is not used comes back to you.
              </small>
            </dd>
            <dt>You lock now</dt>
            <dd><strong>{usdc(fare.total)}</strong></dd>
            <dt>Your driver earns</dt>
            <dd>
              {usdc(fare.driverNet)}
              <small>the fare minus the {settings.data.feeBps / 100}% platform fee ({usdc(fare.fee)})</small>
            </dd>
            <dt>Public on chain</dt>
            <dd>
              zone <code>{zone}</code> (about 5 km) and the distance
              <small>never your exact address</small>
            </dd>
          </dl>
          <p className="hint">Until a driver accepts, you can cancel and get all {usdc(fare.total)} back.</p>
        </>
      )}

      {balance.data !== undefined && (
        <p className={fare && !enoughUsdc ? "hint bad" : "hint"}>
          Your wallet: {usdc(balance.data)}
          {fare && !enoughUsdc && ` — not enough for the ${usdc(fare.total)} to lock.`}
        </p>
      )}
      <button type="submit" className="primary" disabled={!fare || tooShort || !enoughUsdc || tx.busy}>
        Order{fare && !tooShort ? ` · lock ${usdc(fare.total)}` : ""}
      </button>
      {fare && !tooShort && <p className="hint">Your wallet asks you to approve USDC, then to order.</p>}
    </form>
  );
}

function RideView({ id, tx, onNewRide }: { id: bigint; tx: Tx; onNewRide: () => void }) {
  const { address } = useAccount();
  const settings = useReadContract({ ...ride, functionName: "getConfig" });
  const data = useReadContract({ ...ride, functionName: "getRide", args: [id], query: { refetchInterval: 8_000 } });
  const now = useChainNow();
  // Any event of the contract may concern this ride: refetch it right away instead of waiting for the next poll.
  useWatchContractEvent({ ...ride, enabled: !!RIDE_ADDRESS, onLogs: () => { void data.refetch(); } });

  const r = data.data;
  if (data.error) return <p className="bad">Could not read ride #{id.toString()}: {data.error.message}</p>;
  if (!r || !settings.data || !RIDE_ADDRESS) return <p>Loading ride #{id.toString()}...</p>;
  const rideAddress = RIDE_ADDRESS;
  const status = STATUS[r.status] ?? "Unknown";
  const expiresAt = r.requestedAt + BigInt(settings.data.acceptWindow);
  const freeUntil = r.arrivedAt + BigInt(settings.data.freeWait);
  const freeCancelUntil = r.acceptedAt + BigInt(settings.data.freeCancelWindow);
  const locked = r.fare + r.maxWaitFee;
  const cancelFee = settings.data.cancelFee < locked ? settings.data.cancelFee : locked;
  const action = (label: string, functionName: "cancel" | "driverLate") =>
    tx.send(label, { ...ride, address: rideAddress, functionName, args: [id] }, { from: address });

  return (
    <div className="ride">
      <h3>
        Ride #{id.toString()} <span className={`badge badge-${status.toLowerCase()}`}>{status}</span>
      </h3>

      {r.status === 1 && (
        <>
          <p>Waiting for a driver...</p>
          {now < expiresAt ? (
            <p className="hint">
              The request expires at {clock(expiresAt)} (in {countdown(expiresAt - now)}) if nobody accepts.
            </p>
          ) : (
            <p className="hint bad">No driver accepted in time. Cancel to get your money back.</p>
          )}
          <button type="button" disabled={tx.busy} onClick={() => void action("Cancel", "cancel")}>
            Cancel ride and get {usdc(r.fare + r.maxWaitFee)} back
          </button>
        </>
      )}

      {r.status === 2 && (
        <>
          <p>Driver {short(r.driver)} accepted and must arrive before {clock(r.arriveDeadline)}.</p>
          {now < r.arriveDeadline ? (
            <>
              <p className="hint">Arriving within {countdown(r.arriveDeadline - now)}.</p>
              <button type="button" disabled={tx.busy} onClick={() => void action("Cancel", "cancel")}>
                {now < freeCancelUntil
                  ? `Cancel for free until ${clock(freeCancelUntil)}`
                  : `Cancel and pay the driver ${usdc(cancelFee)}`}
              </button>
            </>
          ) : (
            <>
              <p className="bad">Your driver is late.</p>
              <button type="button" disabled={tx.busy} onClick={() => void action("Driver late", "driverLate")}>
                Get my money back + the driver's {usdc(settings.data.driverBond)} bond
              </button>
            </>
          )}
        </>
      )}

      {r.status === 3 && (
        <>
          <p><strong>Your driver is here.</strong> Show them this code so they can start the ride.</p>
          <p className="hint">
            Waiting is free until {clock(freeUntil)}, then {usdc(settings.data.waitFeePerMinute)} per minute, at most{" "}
            {usdc(r.maxWaitFee)}.
          </p>
          <PickupQr commit={r.pickupCommit} />
        </>
      )}

      {r.status === 4 && (
        <>
          <p>Ride in progress since {clock(r.startedAt)}.</p>
          <p className="hint">Waiting fee charged: {usdc(r.waitFee)}.</p>
        </>
      )}

      {(r.status === 5 || r.status === 6) && <p>This ride is {status.toLowerCase()}.</p>}

      {FINAL.has(r.status) && (
        <>
          <p>This ride is {status.toLowerCase()}.</p>
          <button type="button" onClick={onNewRide}>Order a new ride</button>
        </>
      )}

      <dl className="quote">
        <dt>Distance</dt>
        <dd>≈ {(r.distance / 1000).toFixed(1)} km</dd>
        <dt>Fare</dt>
        <dd>{usdc(r.fare)}</dd>
        <dt>Locked</dt>
        <dd>{usdc(r.fare + r.maxWaitFee)}</dd>
        <dt>Your driver earns</dt>
        <dd>{usdc(r.driverNet)}</dd>
      </dl>
    </div>
  );
}

function Refund({ address, tx }: { address: Address; tx: Tx }) {
  const owed = useReadContract({ ...ride, functionName: "owed", args: [address], query: { refetchInterval: 8_000 } });
  if (!owed.data || !RIDE_ADDRESS) return null;
  const rideAddress = RIDE_ADDRESS;
  return (
    <div className="refund">
      <p>The contract owes you <strong>{usdc(owed.data)}</strong>.</p>
      <button
        type="button"
        disabled={tx.busy}
        onClick={() => void tx.send("Withdraw", { ...ride, address: rideAddress, functionName: "withdraw", args: [] }, { from: address })}
      >
        Withdraw to my wallet
      </button>
    </div>
  );
}
