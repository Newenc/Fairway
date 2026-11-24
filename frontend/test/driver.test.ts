import { beforeEach, expect, test } from "vitest";
import { privateKeyToAccount } from "viem/accounts";
import { canDriverAct, checkDriverVoucher, parseDriverVoucher, settlementPreview, trancheLag } from "../src/lib/driver";
import { loadDriverRoute, parsePoint, saveDriverRoute } from "../src/lib/driverRoute";
import { signVoucher } from "../src/lib/voucher";

const key = `0x${"11".repeat(32)}` as const;
const account = privateKeyToAccount(key);
const rideAddress = `0x${"22".repeat(20)}` as const;
const otherAddress = `0x${"33".repeat(20)}` as const;

beforeEach(() => localStorage.clear());

test("driver accepts only the right ride, an in-range amount and a genuine signature", async () => {
  const signed = await signVoucher(key, rideAddress, 12n, 14_000_000n);
  const context = { rideId: 12n, fare: 20_000_000n, rideAddress, voucherKey: account.address };

  expect(await checkDriverVoucher(JSON.stringify({ amount: signed.amount.toString(), signature: signed.signature }), context)).toEqual({ ok: true, voucher: signed });
  expect(parseDriverVoucher({ rideId: "13", amount: "1", signature: signed.signature }, 12n, 20_000_000n)).toEqual({ ok: false, reason: "wrong-ride" });
  expect(parseDriverVoucher({ amount: "20000001", signature: signed.signature }, 12n, 20_000_000n)).toEqual({ ok: false, reason: "out-of-range" });
  expect(await checkDriverVoucher({ amount: "15000000", signature: signed.signature }, context)).toEqual({ ok: false, reason: "bad-signature" });
  expect(await checkDriverVoucher(JSON.stringify({ amount: "14000000", signature: `0x${"00".repeat(65)}` }), context)).toEqual({ ok: false, reason: "bad-signature" });
});

test("settlement preview uses feeBps and leaves a lower driver net's difference to the passenger", () => {
  const preview = settlementPreview({
    fare: 20_000_000n,
    driverNet: 17_000_000n,
    maxWaitFee: 7_000_000n,
    waitFee: 0n,
    driverBond: 3_000_000n,
    feeBps: 1_000,
    trancheBps: 500,
    amount: 10_000_000n,
  });
  expect(preview.platform).toBe(1_000_000n);
  expect(preview.driver).toBe(11_500_000n);
  expect(preview.burned).toBe(1_000_000n);

  const partial = settlementPreview({ fare: 20_000_000n, driverNet: 18_000_000n, maxWaitFee: 7_000_000n, waitFee: 2_100_000n, driverBond: 3_000_000n, feeBps: 1_000, trancheBps: 500, amount: 14_000_000n });
  expect(partial).toEqual({ driver: 17_700_000n, platform: 1_400_000n, burned: 1_000_000n, passengerRefund: 9_900_000n });
  const nineteen = settlementPreview({ fare: 20_000_000n, driverNet: 18_000_000n, maxWaitFee: 7_000_000n, waitFee: 2_100_000n, driverBond: 3_000_000n, feeBps: 1_000, trancheBps: 500, amount: 19_000_000n });
  expect(nineteen.burned).toBe(1_000_000n);
  expect(nineteen.passengerRefund).toBe(4_900_000n);
  expect(nineteen.platform).toBe(1_900_000n);
  expect(settlementPreview({ fare: 20_000_000n, driverNet: 18_000_000n, maxWaitFee: 7_000_000n, waitFee: 2_100_000n, driverBond: 3_000_000n, feeBps: 1_000, trancheBps: 500, amount: 20_000_000n }).burned).toBe(0n);
});

test("route coordinates stay scoped to chain, contract and ride, and lag needs more than two tranches", () => {
  expect(parsePoint("48.8566, 2.3522")).toEqual({ lat: 48.8566, lng: 2.3522 });
  expect(parsePoint("91, 2")).toBeUndefined();
  saveDriverRoute(rideAddress, 12n, { pickup: { lat: 48, lng: 2 }, destination: { lat: 49, lng: 2 } });
  expect(loadDriverRoute(rideAddress, 12n).destination).toEqual({ lat: 49, lng: 2 });
  expect(loadDriverRoute(otherAddress, 12n)).toEqual({});
  expect(localStorage.key(0)).toContain(":31337:");
  expect(trancheLag(14_000_000n, 20_000_000n, 500, 0.8)).toBe(2);
  expect(trancheLag(14_000_000n, 20_000_000n, 500, 0.81)).toBe(3);
});

test("a wallet switch revokes the old driver's actions", () => {
  expect(canDriverAct({ address: account.address, rideDriver: account.address, chainId: 31337, expectedChainId: 31337, ready: true })).toBe(true);
  expect(canDriverAct({ address: otherAddress, rideDriver: account.address, chainId: 31337, expectedChainId: 31337, ready: true })).toBe(false);
  expect(canDriverAct({ address: account.address, rideDriver: account.address, chainId: 84532, expectedChainId: 31337, ready: true })).toBe(false);
});
