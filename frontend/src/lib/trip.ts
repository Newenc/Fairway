import type { Address } from "viem";

// Where a ride starts and ends, kept in the passenger's browser only: the
// app needs it to measure progress, and it never goes on chain or to the relay.

export interface Point {
  lat: number;
  lng: number;
}

export interface Trip {
  pickup: Point;
  destination: Point;
}

const KEY = "fairway:trip:";

/** Stored under the ride's voucher key address, known before the order is sent. */
export function saveTrip(voucherKey: Address, trip: Trip): void {
  try {
    localStorage.setItem(KEY + voucherKey.toLowerCase(), JSON.stringify(trip));
  } catch {
    // Storage blocked: createVoucherKey already refused the order in that case.
  }
}

export function loadTrip(voucherKey: Address): Trip | undefined {
  try {
    const raw = localStorage.getItem(KEY + voucherKey.toLowerCase());
    if (!raw) return undefined;
    const { pickup, destination } = JSON.parse(raw) as Trip;
    const ok = (p: Point) => Number.isFinite(p?.lat) && Number.isFinite(p?.lng);
    return ok(pickup) && ok(destination) ? { pickup, destination } : undefined;
  } catch {
    return undefined;
  }
}

/** Straight-line distance in metres. */
export function metresBetween(from: Point, to: Point): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(to.lat - from.lat);
  const dLng = rad(to.lng - from.lng);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(from.lat)) * Math.cos(rad(to.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(a));
}

/** Within this distance of the destination the ride counts as arrived: phone GPS is not more precise. */
export const ARRIVAL_METRES = 100;

/** Share of the trip done, from how much closer to the destination the position is than the pickup was. */
export function progressOf(trip: Trip, position: Point): { progress: number; arrived: boolean } {
  const total = metresBetween(trip.pickup, trip.destination);
  const remaining = metresBetween(position, trip.destination);
  const arrived = remaining <= ARRIVAL_METRES;
  if (total <= ARRIVAL_METRES) return { progress: arrived ? 1 : 0, arrived };
  return { progress: Math.min(1, Math.max(0, 1 - remaining / total)), arrived };
}

/** A point on the straight line from pickup to destination, for the simulated position. */
export function pointAlong(trip: Trip, fraction: number): Point {
  return {
    lat: trip.pickup.lat + (trip.destination.lat - trip.pickup.lat) * fraction,
    lng: trip.pickup.lng + (trip.destination.lng - trip.pickup.lng) * fraction,
  };
}
