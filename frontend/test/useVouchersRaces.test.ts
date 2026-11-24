import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { privateKeyToAccount } from "viem/accounts";
import { useVouchers } from "../src/lib/useVouchers";
import { saveTrip } from "../src/lib/trip";

vi.mock("../src/lib/relay", () => ({ sendRelayMessage: vi.fn().mockResolvedValue({}) }));
const key = `0x${"11".repeat(32)}` as const;
const account = privateKeyToAccount(key);
const contract = `0x${"22".repeat(20)}` as const;
const props = { rideAddress: contract, rideId: 12n, passenger: account.address, fare: 20_000_000n, voucherKey: account.address, trancheBps: 500, active: true };
beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(`fairway:voucher:${account.address.toLowerCase()}`, key);
  saveTrip(account.address, { pickup: { lat: 48, lng: 2 }, destination: { lat: 49, lng: 2 } });
  Object.defineProperty(navigator, "geolocation", { configurable: true, value: { watchPosition: vi.fn(() => 1), clearWatch: vi.fn() } });
});
afterEach(cleanup);

test("a burst of advancing positions catches up without waiting for another GPS event", async () => {
  const { result } = renderHook(() => useVouchers(props));
  act(() => result.current.setSimulated(0.2));
  await act(async () => { result.current.setSimulated(0.4); await Promise.resolve(); result.current.setSimulated(0.92); });
  await waitFor(() => expect(result.current.signedAmount).toBe(18_000_000n));
});

test("a changed ride never inherits the previous ride's signed amount", async () => {
  const view = renderHook((options) => useVouchers(options), { initialProps: props });
  act(() => view.result.current.setSimulated(0.72));
  await waitFor(() => expect(view.result.current.signedAmount).toBe(14_000_000n));
  view.rerender({ ...props, rideId: 13n, active: false });
  await waitFor(() => expect(view.result.current.signedAmount).toBe(0n));
  expect(localStorage.getItem(`fairway:voucher-last:31337:${contract}:13`)).toBeNull();
});
