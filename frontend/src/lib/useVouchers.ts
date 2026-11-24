import { useEffect, useMemo, useRef, useState } from "react";
import type { Address } from "viem";
import { sendRelayMessage } from "./relay";
import { loadVoucherKey } from "./voucherKey";
import { loadTrip, pointAlong, progressOf, type Point } from "./trip";
import { amountFor, loadLastVoucher, saveLastVoucher, signVoucher, trancheCount, tranchesOf, verifyVoucher, type Voucher } from "./voucher";

/** A simulated position can stand in for the GPS: in development, or with ?simulate in the address. */
export const CAN_SIMULATE = import.meta.env.DEV || new URLSearchParams(window.location.search).has("simulate");

interface Options {
  rideAddress: Address;
  rideId: bigint;
  passenger: Address;
  fare: bigint;
  voucherKey: Address;
  trancheBps: number;
  /** Only while the ride is in progress. */
  active: boolean;
}

/**
 * Pays a ride tranche by tranche, by itself: follows the passenger's position,
 * and signs a voucher each time the car got one more tranche closer to the
 * destination. Positions never leave this browser; only signed amounts do.
 */
export function useVouchers({ rideAddress, rideId, passenger, fare, voucherKey, trancheBps, active }: Options) {
  const privateKey = useMemo(() => loadVoucherKey(voucherKey), [voucherKey]);
  const trip = useMemo(() => loadTrip(voucherKey), [voucherKey]);
  const [voucher, setVoucher] = useState<Voucher>();
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    let stopped = false;
    setVoucher(undefined);
    setRestored(false);
    const saved = loadLastVoucher(rideAddress, rideId);
    void (async () => {
      const valid = saved && saved.amount >= 0n && saved.amount <= fare && await verifyVoucher(saved, rideAddress, voucherKey);
      if (!stopped) {
        setVoucher(valid ? saved : undefined);
        setRestored(true);
      }
    })();
    return () => { stopped = true; };
  }, [rideAddress, rideId, fare, voucherKey]);
  const [gps, setGps] = useState<Point>();
  const [gpsError, setGpsError] = useState<string>();
  const [simulated, setSimulated] = useState<number>();
  const [paused, setPaused] = useState(false);
  const [delivered, setDelivered] = useState<boolean>();
  const signing = useRef(false);

  // The passenger's own GPS, only while the ride is in progress.
  useEffect(() => {
    if (!active || paused || !trip || simulated !== undefined) return;
    if (!("geolocation" in navigator)) {
      setGpsError("This browser has no location service.");
      return;
    }
    const watch = navigator.geolocation.watchPosition(
      (position) => {
        setGps({ lat: position.coords.latitude, lng: position.coords.longitude });
        setGpsError(undefined);
      },
      (error) => setGpsError(error.message || "Location unavailable."),
      { enableHighAccuracy: true, maximumAge: 5_000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [active, paused, trip, simulated]);

  // Keep the screen on: a locked phone stops the GPS, and the vouchers with it.
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    let stopped = false;
    const acquire = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock.request("screen").then((sentinel) => {
        if (stopped) void sentinel.release();
        else lock = sentinel;
      }).catch(() => {});
    };
    acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release();
    };
  }, [active]);

  const position = trip && simulated !== undefined ? pointAlong(trip, simulated) : gps;
  const target = trip && position ? amountFor(fare, trancheBps, ...spread(progressOf(trip, position))) : undefined;
  const signedAmount = voucher?.amount ?? 0n;

  // Sign when the position is worth more than the last voucher. The amount is
  // measured from a remaining distance, so one voucher catches up after a pause.
  useEffect(() => {
    if (!active || !restored || paused || !privateKey || !target || target.amount <= signedAmount || signing.current) return;
    signing.current = true;
    let stopped = false;
    signVoucher(privateKey, rideAddress, rideId, target.amount)
      .then((signed) => {
        signing.current = false;
        if (stopped) return;
        saveLastVoucher(rideAddress, signed);
        setVoucher((last) => (!last || signed.amount > last.amount ? signed : last));
      })
      .catch(() => { signing.current = false; });
    return () => { stopped = true; signing.current = false; };
  }, [active, restored, paused, privateKey, target?.amount, signedAmount, rideAddress, rideId]);

  // Delivery is independent from signing. A failed relay or a backgrounded
  // phone retries the highest voucher without signing or prompting the wallet.
  useEffect(() => {
    if (!active || !restored || !voucher) return;
    let stopped = false;
    let sending = false;
    let acknowledged = false;
    setDelivered(undefined);
    const deliver = async () => {
      if (stopped || sending || acknowledged) return;
      sending = true;
      const ok = await sendVoucher(voucher, passenger);
      sending = false;
      if (!stopped) {
        acknowledged = ok;
        setDelivered(ok);
      }
    };
    void deliver();
    const timer = window.setInterval(() => { void deliver(); }, 8_000);
    const resume = () => { if (document.visibilityState === "visible") void deliver(); };
    document.addEventListener("visibilitychange", resume);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [active, restored, voucher, passenger]);

  return {
    /** Amount signed so far and the tranches it covers, to draw the road. */
    signedAmount,
    tranches: tranchesOf(signedAmount, fare, trancheBps),
    totalTranches: trancheCount(trancheBps),
    paused,
    setPaused,
    /** This browser cannot sign: it did not order the ride, or its storage was cleared. */
    cannotSign: !privateKey || !trip,
    gpsError: simulated === undefined ? gpsError : undefined,
    /** undefined until a voucher was sent; false when the relay did not take it. */
    delivered,
    simulated,
    setSimulated,
  };
}

const spread = ({ progress, arrived }: { progress: number; arrived: boolean }) => [progress, arrived] as const;

/**
 * Hands the voucher to the driver through the relay (relay/README.md, kind "voucher").
 * The relay only carries it: it cannot forge or change a signed amount.
 */
async function sendVoucher(voucher: Voucher, _sender: Address): Promise<boolean> {
  try {
    await sendRelayMessage(voucher.rideId, "voucher", JSON.stringify({ amount: voucher.amount.toString(), signature: voucher.signature }));
    return true;
  } catch {
    return false;
  }
}
