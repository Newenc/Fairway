import { useEffect, useState } from "react";
import type { Address, Hex } from "viem";
import { settlementPreview, trancheLag, type DriverConfig, type DriverRideData } from "./lib/driver";
import { currentPoint, formatPoint, parsePoint } from "./lib/driverRoute";
import { useDriverRoute } from "./lib/useDriverRoute";
import { useDriverVouchers } from "./lib/useDriverVouchers";
import { trancheCount, tranchesOf } from "./lib/voucher";
import type { Tx } from "./lib/useTx";
import { Actions, Amount, Button, Icon, Note, Road, Row, Rows, Status } from "./ui";
import { amountOnly, usdc } from "./ui/format";

export function DriverVoucher({
  ride,
  rideAddress,
  config,
  canAct,
  tx,
  onSettle,
}: {
  ride: DriverRideData;
  rideAddress: Address;
  config: DriverConfig;
  canAct: boolean;
  tx: Tx;
  onSettle: (amount: bigint, signature: Hex) => void;
}) {
  const vouchers = useDriverVouchers({
    rideAddress,
    rideId: ride.id,
    fare: ride.fare,
    voucherKey: ride.voucherKey,
    active: ride.status === 4,
  });
  const route = useDriverRoute({ rideAddress, rideId: ride.id, active: ride.status === 4 });
  const signed = vouchers.voucher?.amount ?? 0n;
  const totalTranches = trancheCount(config.trancheBps);
  const signedTranches = tranchesOf(signed, ride.fare, config.trancheBps);
  const payout = settlementPreview({
    fare: ride.fare,
    driverNet: ride.driverNet,
    maxWaitFee: ride.maxWaitFee,
    waitFee: ride.waitFee,
    driverBond: config.driverBond,
    feeBps: config.feeBps,
    trancheBps: config.trancheBps,
    amount: signed,
  });
  const lag = route.progress ? trancheLag(signed, ride.fare, config.trancheBps, route.progress.progress) : 0;

  return (
    <section aria-label={`Payment for ride ${ride.id}`}>
      <Status sub="The passenger's app signs the fare as the ride progresses. Only the last valid voucher is used.">
        On the ride
      </Status>
      <Road signed={signedTranches} total={totalTranches} />
      <Amount value={amountOnly(signed)} label={`of ${usdc(ride.fare)} signed`} />
      <Rows>
        <Row label="You receive when you get paid">{usdc(payout.driver)}</Row>
        <Row label="Waiting fee included">{usdc(ride.waitFee)}</Row>
        <Row label="Bond returned">{usdc(config.driverBond)}</Row>
        <Row label={payout.burned > 0n ? "Destroyed if you settle now" : "Destroyed"}>
          {payout.burned > 0n ? `${usdc(payout.burned)} goes to no one` : "Nothing"}
        </Row>
      </Rows>

      {!vouchers.ready && <p className="hint">Checking the last saved payment...</p>}
      {vouchers.ready && !vouchers.voucher && (
        <p className="hint">Waiting for a voucher signed by this ride's passenger app. Keep the private channel connected.</p>
      )}
      {vouchers.relayError && (
        <p className="hint">Live vouchers need the private channel above. The last verified voucher stays available after a reload.</p>
      )}
      {vouchers.rejection && <p className="hint bad" role="alert">{vouchers.rejection}</p>}
      {lag > 2 && route.progress && (
        <Note>Payments are {lag} tranches behind your route. Ask the passenger to reopen the app.</Note>
      )}

      <DriverRouteEditor
        rideAddress={rideAddress}
        rideId={ride.id}
        route={route.route}
        progress={route.progress?.progress}
        locationError={route.locationError}
        saved={route.saved}
        onSave={route.setRoute}
      />

      <Actions>
        <Button
          kind="go"
          disabled={!canAct || tx.busy || !vouchers.voucher || ride.status !== 4}
          onClick={() => {
            if (vouchers.voucher) onSettle(vouchers.voucher.amount, vouchers.voucher.signature);
          }}
        >
          Get paid {usdc(payout.driver)}
        </Button>
      </Actions>
    </section>
  );
}

function DriverRouteEditor({
  rideAddress,
  rideId,
  route,
  progress,
  locationError,
  saved,
  onSave,
}: {
  rideAddress: Address;
  rideId: bigint;
  route: { pickup?: { lat: number; lng: number }; destination?: { lat: number; lng: number } };
  progress?: number;
  locationError?: string;
  saved: boolean;
  onSave: (route: { pickup?: { lat: number; lng: number }; destination?: { lat: number; lng: number } }) => boolean;
}) {
  const [pickup, setPickup] = useState(() => formatPoint(route.pickup));
  const [destination, setDestination] = useState(() => formatPoint(route.destination));
  const [error, setError] = useState<string>();
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    setPickup(formatPoint(route.pickup));
    setDestination(formatPoint(route.destination));
  }, [rideAddress, rideId, route.pickup?.lat, route.pickup?.lng, route.destination?.lat, route.destination?.lng]);

  function save() {
    const start = parsePoint(pickup);
    const end = parsePoint(destination);
    if (!start || !end) {
      setError("Enter both coordinates as latitude, longitude. Example: 48.8566, 2.3522.");
      return;
    }
    if (onSave({ pickup: start, destination: end })) setError(undefined);
    else setError("This browser could not store the route coordinates.");
  }

  async function useCurrentPosition() {
    setLocating(true);
    const point = await currentPoint();
    if (point) setPickup(formatPoint(point));
    else setError("Your location is unavailable. Enter the pickup coordinates instead.");
    setLocating(false);
  }

  return (
    <details>
      <summary className="hint">Route progress check, kept on this device</summary>
      <p className="hint">
        Coordinates are used only on this phone to warn when payment falls behind. They are never sent to the relay.
      </p>
      <label className="field">
        Pickup latitude, longitude
        <input value={pickup} onChange={(event) => setPickup(event.target.value)} inputMode="decimal" autoComplete="off" placeholder="48.8566, 2.3522" />
      </label>
      <div className="item-actions">
        <Button small disabled={locating} onClick={() => void useCurrentPosition()}>
          <Icon name="locate" />{locating ? "Reading your location..." : "Use my position as pickup"}
        </Button>
      </div>
      <label className="field">
        Destination latitude, longitude
        <input value={destination} onChange={(event) => setDestination(event.target.value)} inputMode="decimal" autoComplete="off" placeholder="48.8738, 2.2950" />
      </label>
      <div className="item-actions">
        <Button small onClick={save}>Save route on this device</Button>
      </div>
      {saved && progress !== undefined && <p className="hint">Route progress: {Math.round(progress * 100)}%.</p>}
      {locationError && <p className="hint">Location is unavailable, so the route warning is paused. {locationError}</p>}
      {error && <p className="hint bad" role="alert">{error}</p>}
    </details>
  );
}
