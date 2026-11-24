import type { Address } from "viem";
import { trancheCount, tranchesOf, verifyVoucher, type Voucher } from "./voucher";

/** ClaimKind.NoShow. The contract has no other claim kind after #23. */
export const NO_SHOW = 1;

export interface DriverConfig {
  feeBps: number;
  driverBond: bigint;
  cancelFee: bigint;
  waitFeePerMinute: bigint;
  trancheBps: number;
  acceptWindow: number;
  freeWait: number;
  noShowWait: number;
  challengeWindow: number;
  maxEta: number;
}

export interface DriverRideData {
  id: bigint;
  passenger: Address;
  status: number;
  claim: number;
  driver: Address;
  zone: string;
  distance: number;
  fare: bigint;
  driverNet: bigint;
  maxWaitFee: bigint;
  waitFee: bigint;
  voucherKey: Address;
  arriveDeadline: bigint;
  requestedAt: bigint;
  arrivedAt: bigint;
  startedAt: bigint;
  claimedAt: bigint;
}

export type NoShowOutcome = "paid" | "contested";

export type VoucherRejection =
  | "malformed"
  | "wrong-ride"
  | "out-of-range"
  | "bad-signature"
  | "missing-key";

export type VoucherCheck =
  | { ok: true; voucher: Voucher }
  | { ok: false; reason: VoucherRejection };

type Json = Record<string, unknown>;

const SIGNATURE = /^0x[0-9a-f]{130}$/i;
const UINT = /^\d+$/;

function object(value: unknown): Json | undefined {
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return undefined;
    }
  }
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Json : undefined;
}

/** Parse only. Authenticity is checked by validateDriverVoucher before the voucher is trusted. */
export function parseDriverVoucher(body: unknown, expectedRideId: bigint, fare: bigint): VoucherCheck {
  const value = object(body);
  if (!value) return { ok: false, reason: "malformed" };

  if (value.rideId !== undefined) {
    const rawRide = typeof value.rideId === "bigint" ? value.rideId.toString() : value.rideId;
    if (typeof rawRide !== "string" || !UINT.test(rawRide) || BigInt(rawRide) !== expectedRideId) {
      return { ok: false, reason: "wrong-ride" };
    }
  }

  const rawAmount = typeof value.amount === "bigint" ? value.amount.toString() : value.amount;
  if (typeof rawAmount !== "string" || !UINT.test(rawAmount) || typeof value.signature !== "string" || !SIGNATURE.test(value.signature)) {
    return { ok: false, reason: "malformed" };
  }

  const amount = BigInt(rawAmount);
  if (amount > fare) return { ok: false, reason: "out-of-range" };
  return { ok: true, voucher: { rideId: expectedRideId, amount, signature: value.signature as `0x${string}` } };
}

/** Range checks first, then the EIP-712 signature against this ride's voucher key. */
export async function validateDriverVoucher(
  candidate: Voucher,
  context: { rideId: bigint; fare: bigint; rideAddress: Address; voucherKey: Address },
): Promise<VoucherCheck> {
  if (candidate.rideId !== context.rideId) return { ok: false, reason: "wrong-ride" };
  if (candidate.amount < 0n || candidate.amount > context.fare) return { ok: false, reason: "out-of-range" };
  if (!SIGNATURE.test(candidate.signature)) return { ok: false, reason: "malformed" };
  if (context.voucherKey === "0x0000000000000000000000000000000000000000") return { ok: false, reason: "missing-key" };
  return await verifyVoucher(candidate, context.rideAddress, context.voucherKey)
    ? { ok: true, voucher: candidate }
    : { ok: false, reason: "bad-signature" };
}

export async function checkDriverVoucher(
  body: unknown,
  context: { rideId: bigint; fare: bigint; rideAddress: Address; voucherKey: Address },
): Promise<VoucherCheck> {
  const parsed = parseDriverVoucher(body, context.rideId, context.fare);
  return parsed.ok ? validateDriverVoucher(parsed.voucher, context) : parsed;
}

export function rejectionMessage(reason: VoucherRejection): string {
  switch (reason) {
    case "wrong-ride": return "A payment voucher for another ride was ignored.";
    case "out-of-range": return "A payment voucher above the fare was ignored.";
    case "bad-signature": return "A payment voucher with an invalid signature was ignored.";
    case "missing-key": return "This ride has no voucher key, so signed payments cannot be trusted.";
    case "malformed": return "A malformed payment voucher was ignored.";
  }
}

export interface SettlementPreview {
  driver: bigint;
  platform: bigint;
  burned: bigint;
  passengerRefund: bigint;
}

/** The payout split shown before settle. It follows Ride.sol's integer arithmetic. */
export function settlementPreview({
  fare,
  driverNet,
  maxWaitFee,
  waitFee,
  driverBond,
  feeBps,
  trancheBps,
  amount,
}: {
  fare: bigint;
  driverNet: bigint;
  maxWaitFee: bigint;
  waitFee: bigint;
  driverBond: bigint;
  feeBps: number;
  trancheBps: number;
  amount: bigint;
}): SettlementPreview {
  const signed = amount < 0n ? 0n : amount > fare ? fare : amount;
  const driverFare = fare === 0n ? 0n : (driverNet * signed) / fare;
  const platformAtFullFare = (fare * BigInt(feeBps)) / 10_000n;
  const platform = fare === 0n ? 0n : (platformAtFullFare * signed) / fare;
  const tranche = (fare * BigInt(trancheBps)) / 10_000n;
  const room = fare - signed;
  const burned = signed === fare ? 0n : tranche < room ? tranche : room;
  const driver = driverFare + waitFee + driverBond;
  const locked = fare + maxWaitFee;
  const refunded = locked - driverFare - waitFee - platform - burned;
  return { driver, platform, burned, passengerRefund: refunded > 0n ? refunded : 0n };
}

/** How many tranches the driver's route has passed beyond the passenger's latest voucher. */
export function trancheLag(amount: bigint, fare: bigint, trancheBps: number, progress: number): number {
  const expected = Math.ceil(Math.min(1, Math.max(0, progress)) * trancheCount(trancheBps));
  return Math.max(0, expected - tranchesOf(amount, fare, trancheBps));
}

export function isNoShow(ride: Pick<DriverRideData, "status" | "claim">): boolean {
  return (ride.status === 5 || ride.status === 7) && ride.claim === NO_SHOW;
}

/** A wallet change cannot leave another account in control of the previous driver's ride. */
export function canDriverAct({
  address,
  rideDriver,
  chainId,
  expectedChainId,
  ready,
}: {
  address?: Address;
  rideDriver: Address;
  chainId?: number;
  expectedChainId: number;
  ready: boolean;
}): boolean {
  return !!address && ready && chainId === expectedChainId && address.toLowerCase() === rideDriver.toLowerCase();
}
