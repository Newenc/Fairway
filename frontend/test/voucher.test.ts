import { beforeEach, expect, test } from "vitest";
import { privateKeyToAccount } from "viem/accounts";
import { amountFor, loadLastVoucher, saveLastVoucher, signVoucher, verifyVoucher } from "../src/lib/voucher";

const key = `0x${"11".repeat(32)}` as const;
const account = privateKeyToAccount(key);
const contract = `0x${"22".repeat(20)}` as const;
const otherContract = `0x${"33".repeat(20)}` as const;
beforeEach(() => localStorage.clear());

test("a real EIP-712 voucher is bound to its key, amount, ride and contract", async () => {
  const voucher = await signVoucher(key, contract, 12n, 14_000_000n);
  expect(await verifyVoucher(voucher, contract, account.address)).toBe(true);
  expect(await verifyVoucher({ ...voucher, amount: 15_000_000n }, contract, account.address)).toBe(false);
  expect(await verifyVoucher({ ...voucher, rideId: 13n }, contract, account.address)).toBe(false);
  expect(await verifyVoucher(voucher, otherContract, account.address)).toBe(false);
  expect(await verifyVoucher(voucher, contract, otherContract)).toBe(false);
});

test("reload persistence isolates contracts and rides and rejects corrupted data", async () => {
  const voucher = await signVoucher(key, contract, 12n, 14_000_000n);
  saveLastVoucher(contract, voucher);
  expect(loadLastVoucher(contract, 12n)).toEqual(voucher);
  expect(loadLastVoucher(contract, 13n)).toBeUndefined();
  expect(loadLastVoucher(otherContract, 12n)).toBeUndefined();
  const storageKey = localStorage.key(0)!;
  expect(storageKey).toContain(":31337:");
  localStorage.setItem(storageKey, JSON.stringify({ amount: "-1", signature: voucher.signature }));
  expect(loadLastVoucher(contract, 12n)).toBeUndefined();
  localStorage.setItem(storageKey, JSON.stringify({ amount: "14000000", signature: "bad" }));
  expect(loadLastVoucher(contract, 12n)).toBeUndefined();
});

test("GPS catch-up signs cumulative tranches and the full fare only at arrival", () => {
  expect(amountFor(20_000_000n, 500, 0.049, false).amount).toBe(0n);
  expect(amountFor(20_000_000n, 500, 0.72, false).amount).toBe(14_000_000n);
  expect(amountFor(20_000_000n, 500, 1, false).amount).toBe(19_000_000n);
  expect(amountFor(20_000_000n, 500, 0.97, true).amount).toBe(20_000_000n);
});
