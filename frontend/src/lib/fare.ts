// Fare estimate computed in the browser: no backend, no map API.

export interface Place {
  name: string;
  lat: number;
  lng: number;
}

/** Suggestions for the demo. Any "lat, lng" pair is accepted too. */
export const PLACES: Place[] = [
  { name: "Epitech Paris, Le Kremlin-Bicêtre", lat: 48.8156, lng: 2.3631 },
  { name: "Gare de Lyon", lat: 48.8443, lng: 2.3744 },
  { name: "Gare du Nord", lat: 48.8809, lng: 2.3553 },
  { name: "Bastille", lat: 48.8532, lng: 2.3692 },
  { name: "Louvre", lat: 48.8606, lng: 2.3376 },
  { name: "Eiffel Tower", lat: 48.8584, lng: 2.2945 },
  { name: "Sacré-Cœur, Montmartre", lat: 48.8867, lng: 2.3431 },
  { name: "La Défense", lat: 48.8918, lng: 2.238 },
  { name: "Orly Airport", lat: 48.7262, lng: 2.3652 },
  { name: "Charles de Gaulle Airport", lat: 49.0097, lng: 2.5479 },
];

/** A place from the list (case-insensitive) or "lat, lng" coordinates. */
export function parsePlace(text: string): Place | undefined {
  const trimmed = text.trim();
  const known = PLACES.find((place) => place.name.toLowerCase() === trimmed.toLowerCase());
  if (known) return known;
  const match = trimmed.match(/^(-?\d+(?:\.\d+)?)\s*[,;]\s*(-?\d+(?:\.\d+)?)$/);
  if (!match) return undefined;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return undefined;
  return { name: trimmed, lat, lng };
}

/** Roads are longer than a straight line; 1.3 is a common city detour factor. */
const ROAD_FACTOR = 1.3;

/** Estimated road distance in metres, rounded to 10 m. */
export function distanceMetres(from: Place, to: Place): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(to.lat - from.lat);
  const dLng = rad(to.lng - from.lng);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(from.lat)) * Math.cos(rad(to.lat)) * Math.sin(dLng / 2) ** 2;
  const straight = 2 * 6_371_000 * Math.asin(Math.sqrt(a));
  return Math.round((straight * ROAD_FACTOR) / 10) * 10;
}

const BASE32 = "0123456789bcdefghjkmnpqrstuvwxyz";

/** Standard geohash. 5 characters is a cell of about 5 km: the only location that goes on chain. */
export function geohash(lat: number, lng: number, precision = 5): string {
  let latRange = [-90, 90];
  let lngRange = [-180, 180];
  let hash = "";
  let bits = 0;
  let value = 0;
  let evenBit = true;
  while (hash.length < precision) {
    const range = evenBit ? lngRange : latRange;
    const coordinate = evenBit ? lng : lat;
    const mid = (range[0] + range[1]) / 2;
    value <<= 1;
    if (coordinate >= mid) {
      value |= 1;
      range[0] = mid;
    } else {
      range[1] = mid;
    }
    if (evenBit) lngRange = range;
    else latRange = range;
    evenBit = !evenBit;
    if (++bits === 5) {
      hash += BASE32[value];
      bits = 0;
      value = 0;
    }
  }
  return hash;
}

// Prices scale with the contract's minDriverNet, so a testnet deployment with
// smaller amounts gets matching quotes. With the real 9 USDC minimum:
// 2.50 USDC pickup charge, 1.20 USDC per km, fares rounded up to 0.10 USDC.
const pricing = (minDriverNet: bigint) => ({
  base: (minDriverNet * 5n) / 18n,
  perKm: (minDriverNet * 2n) / 15n,
  step: minDriverNet / 90n || 1n,
});
// The passenger pre-pays up to 10 minutes of waiting, refunded if unused.
const WAIT_MINUTES = 10n;

export interface FareConfig {
  feeBps: number;
  minDriverNet: bigint;
  waitFeePerMinute: bigint;
}

export interface Quote {
  fare: bigint;
  fee: bigint;
  driverNet: bigint;
  maxWaitFee: bigint;
  total: bigint;
}

const roundUp = (value: bigint, step: bigint) => ((value + step - 1n) / step) * step;

/**
 * base + per km, never below what pays the driver the legal minimum net.
 * The driver gets the whole fare minus the platform fee, computed exactly as Ride.sol does.
 */
export function quote(distance: number, config: FareConfig): Quote {
  const fee = (fare: bigint) => (fare * BigInt(config.feeBps)) / 10_000n;
  const price = pricing(config.minDriverNet);
  let fare = roundUp(price.base + (price.perKm * BigInt(distance)) / 1000n, price.step);
  while (fare - fee(fare) < config.minDriverNet) fare += price.step;
  const maxWaitFee = config.waitFeePerMinute * WAIT_MINUTES;
  return { fare, fee: fee(fare), driverNet: fare - fee(fare), maxWaitFee, total: fare + maxWaitFee };
}

/**
 * The waiting fee startRide would charge at `now`, computed exactly as Ride.sol does:
 * free for `freeWait` seconds after arrival, then `perMinute` prorated by the second, capped.
 */
export function waitFeeAt(now: bigint, arrivedAt: bigint, freeWait: number, perMinute: bigint, cap: bigint): bigint {
  const waited = now > arrivedAt ? now - arrivedAt : 0n;
  if (waited <= BigInt(freeWait)) return 0n;
  const fee = ((waited - BigInt(freeWait)) * perMinute) / 60n;
  return fee > cap ? cap : fee;
}
