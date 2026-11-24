import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { privateKeyToAccount } from "viem/accounts";
import { saveTrip } from "../src/lib/trip";
import { useVouchers } from "../src/lib/useVouchers";
import { signVoucher } from "../src/lib/voucher";

vi.mock("../src/lib/relay", () => ({ sendRelayMessage: vi.fn() }));
import { sendRelayMessage } from "../src/lib/relay";
const send = vi.mocked(sendRelayMessage);
const key = `0x${"11".repeat(32)}` as const;
const account = privateKeyToAccount(key);
const rideAddress = `0x${"22".repeat(20)}` as const;
const passenger = `0x${"33".repeat(20)}` as const;
const options = { rideAddress, rideId: 12n, passenger, fare: 20_000_000n, voucherKey: account.address, trancheBps: 500, active: true };

beforeEach(() => {
  localStorage.clear();
  send.mockReset();
  send.mockResolvedValue(undefined as never);
  localStorage.setItem(`fairway:voucher:${account.address.toLowerCase()}`, key);
  saveTrip(account.address, { pickup: { lat: 48, lng: 2 }, destination: { lat: 49, lng: 2 } });
  Object.defineProperty(navigator, "geolocation", { configurable: true, value: { watchPosition: vi.fn(() => 1), clearWatch: vi.fn() } });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

test("GPS advances while delivery fails: the next cumulative voucher still signs", async () => {
  send.mockRejectedValue(new Error("offline"));
  const { result } = renderHook(() => useVouchers(options));
  act(() => result.current.setSimulated(0.72));
  await waitFor(() => expect(result.current.signedAmount).toBe(14_000_000n));
  await waitFor(() => expect(result.current.delivered).toBe(false));
  act(() => result.current.setSimulated(0.96));
  await waitFor(() => expect(result.current.signedAmount).toBe(19_000_000n));
  act(() => result.current.setSimulated(0.2));
  expect(result.current.signedAmount).toBe(19_000_000n);
  send.mockResolvedValue(undefined as never);
  await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
  await waitFor(() => expect(result.current.delivered).toBe(true));
  expect(send.mock.calls.at(-1)?.[2]).toContain('"amount":"19000000"');
  send.mockClear();
  await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
  expect(send).not.toHaveBeenCalled();
});

test("forged persisted amount cannot block valid passenger signing", async () => {
  const signature = (await signVoucher(key, rideAddress, 12n, 1_000_000n)).signature;
  localStorage.setItem(`fairway:voucher-last:31337:${rideAddress}:12`, JSON.stringify({ amount: "20000000", signature }));
  const { result } = renderHook(() => useVouchers(options));
  act(() => result.current.setSimulated(0.72));
  await waitFor(() => expect(result.current.signedAmount).toBe(14_000_000n));
});

test("stop paying prevents further signatures and missing key offers fallback", async () => {
  const { result, unmount } = renderHook(() => useVouchers(options));
  act(() => { result.current.setPaused(true); result.current.setSimulated(1); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
  expect(result.current.signedAmount).toBe(0n);
  expect(send).not.toHaveBeenCalled();
  unmount();
  localStorage.clear();
  const missing = renderHook(() => useVouchers(options));
  expect(missing.result.current.cannotSign).toBe(true);
});
