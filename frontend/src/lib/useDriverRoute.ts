import { useEffect, useState } from "react";
import type { Address } from "viem";
import { loadDriverRoute, saveDriverRoute, type DriverRoute } from "./driverRoute";
import { progressOf, type Point } from "./trip";

/** Watches the driver's own location only after both local route ends are known. */
export function useDriverRoute({
  rideAddress,
  rideId,
  active,
}: {
  rideAddress: Address;
  rideId: bigint;
  active: boolean;
}) {
  const [route, setRouteState] = useState<DriverRoute>(() => loadDriverRoute(rideAddress, rideId));
  const [position, setPosition] = useState<Point>();
  const [locationError, setLocationError] = useState<string>();
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const loaded = loadDriverRoute(rideAddress, rideId);
    setRouteState(loaded);
    setPosition(undefined);
    setLocationError(undefined);
    setSaved(!!loaded.pickup && !!loaded.destination);
  }, [rideAddress, rideId]);

  useEffect(() => {
    if (!active || !route.pickup || !route.destination) {
      setPosition(undefined);
      return;
    }
    if (!("geolocation" in navigator)) {
      setLocationError("This browser has no location service.");
      return;
    }
    const watch = navigator.geolocation.watchPosition(
      (current) => {
        setPosition({ lat: current.coords.latitude, lng: current.coords.longitude });
        setLocationError(undefined);
      },
      (error) => setLocationError(error.message || "Location unavailable."),
      { enableHighAccuracy: true, maximumAge: 5_000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [active, route.pickup?.lat, route.pickup?.lng, route.destination?.lat, route.destination?.lng]);

  const progress = route.pickup && route.destination && position
    ? progressOf({ pickup: route.pickup, destination: route.destination }, position)
    : undefined;

  function setRoute(next: DriverRoute): boolean {
    const ok = saveDriverRoute(rideAddress, rideId, next);
    if (ok) {
      setRouteState(next);
      setSaved(true);
    }
    return ok;
  }

  return { route, setRoute, progress, locationError, saved };
}
