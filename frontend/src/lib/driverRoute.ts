import type { Address } from "viem";
import { CHAIN } from "./wagmi";
import type { Point } from "./trip";

export interface DriverRoute {
  pickup?: Point;
  destination?: Point;
}

const PREFIX = "fairway:driver-route:";

function key(rideAddress: Address, rideId: bigint): string {
  return `${PREFIX}${CHAIN.id}:${rideAddress.toLowerCase()}:${rideId}`;
}

export function validPoint(value: unknown): value is Point {
  if (!value || typeof value !== "object") return false;
  const point = value as Partial<Point>;
  return typeof point.lat === "number" && Number.isFinite(point.lat) && point.lat >= -90 && point.lat <= 90
    && typeof point.lng === "number" && Number.isFinite(point.lng) && point.lng >= -180 && point.lng <= 180;
}

/** "48.8566, 2.3522" as a point. Coordinates stay on this device. */
export function parsePoint(value: string): Point | undefined {
  const parts = value.trim().split(/\s*[,;]\s*/);
  if (parts.length !== 2 || parts.some((part) => part === "")) return undefined;
  const lat = Number(parts[0]);
  const lng = Number(parts[1]);
  const point = { lat, lng };
  return validPoint(point) ? point : undefined;
}

export function formatPoint(point: Point | undefined): string {
  return point ? `${point.lat}, ${point.lng}` : "";
}

export function loadDriverRoute(rideAddress: Address, rideId: bigint): DriverRoute {
  try {
    const raw = localStorage.getItem(key(rideAddress, rideId));
    if (!raw) return {};
    const value = JSON.parse(raw) as DriverRoute;
    return {
      pickup: validPoint(value.pickup) ? value.pickup : undefined,
      destination: validPoint(value.destination) ? value.destination : undefined,
    };
  } catch {
    return {};
  }
}

export function saveDriverRoute(rideAddress: Address, rideId: bigint, route: DriverRoute): boolean {
  try {
    localStorage.setItem(key(rideAddress, rideId), JSON.stringify(route));
    return true;
  } catch {
    return false;
  }
}

/** A one-off local position for the route start. It is never sent to the relay. */
export function currentPoint(): Promise<Point | undefined> {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) {
      resolve(undefined);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ lat: position.coords.latitude, lng: position.coords.longitude }),
      () => resolve(undefined),
      { enableHighAccuracy: true, maximumAge: 5_000, timeout: 10_000 },
    );
  });
}
