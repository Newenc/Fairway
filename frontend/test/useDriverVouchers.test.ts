import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { privateKeyToAccount } from "viem/accounts";
import { saveLastVoucher, signVoucher } from "../src/lib/voucher";
import { useDriverVouchers } from "../src/lib/useDriverVouchers";

const relay = vi.hoisted(() => ({ get: vi.fn(), subscribe: vi.fn() }));
vi.mock("../src/lib/relay", () => ({
  getRelayMessages: relay.get,
  subscribeRelayMessages: relay.subscribe,
}));

const key = `0x${"11".repeat(32)}` as const;
const account = privateKeyToAccount(key);
const rideAddress = `0x${"22".repeat(20)}` as const;
const passenger = `0x${"33".repeat(20)}` as const;
const options = { rideAddress, rideId: 12n, fare: 20_000_000n, voucherKey: account.address, active: true };

function message(id: number, body: string) {
  return { id, rideId: 12n, chainId: 31337, contractAddress: rideAddress, sender: passenger, kind: "voucher" as const, body, createdAt: "2026-01-01T00:00:00Z" };
}

beforeEach(() => {
  localStorage.clear();
  relay.get.mockReset();
  relay.subscribe.mockReset();
  relay.subscribe.mockReturnValue(() => {});
});
afterEach(cleanup);

test("a missing relay does not remove a valid persisted voucher or crash", async () => {
  const voucher = await signVoucher(key, rideAddress, 12n, 14_000_000n);
  saveLastVoucher(rideAddress, voucher);
  relay.get.mockRejectedValue(new Error("relay not configured"));
  relay.subscribe.mockImplementation(() => { throw new Error("relay not configured"); });

  const { result } = renderHook(() => useDriverVouchers(options));
  await waitFor(() => expect(result.current.ready).toBe(true));
  expect(result.current.voucher?.amount).toBe(14_000_000n);
  await waitFor(() => expect(result.current.relayError).toBe("relay not configured"));
});

test("only the highest voucher with a real signature is trusted", async () => {
  const low = await signVoucher(key, rideAddress, 12n, 18_000_000n);
  const high = await signVoucher(key, rideAddress, 12n, 19_000_000n);
  const forged = { amount: "20000000", signature: `0x${"00".repeat(65)}` };
  relay.get.mockResolvedValue([
    message(1, JSON.stringify(forged)),
    message(2, JSON.stringify({ amount: low.amount.toString(), signature: low.signature })),
    message(3, JSON.stringify({ amount: high.amount.toString(), signature: high.signature })),
  ]);

  const { result } = renderHook(() => useDriverVouchers(options));
  await waitFor(() => expect(result.current.voucher?.amount).toBe(19_000_000n));
  expect(result.current.rejected).toBeGreaterThan(0);
  expect(result.current.voucher?.signature).toBe(high.signature);
});
