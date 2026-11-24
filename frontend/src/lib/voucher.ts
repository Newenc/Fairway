import { recoverTypedDataAddress, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { CHAIN } from "./wagmi";

// Payment vouchers (docs/contract-spec.md, "Pay as you go"). The passenger's app
// signs "for this ride I owe this much so far" with the ride's own key; the
// driver settles on chain with the last one. Signing is free and off chain.

export interface Voucher {
  rideId: bigint;
  /** Share of the fare owed so far, cumulative, at most the fare. */
  amount: bigint;
  signature: Hex;
}

const TYPES = {
  Voucher: [
    { name: "rideId", type: "uint256" },
    { name: "amount", type: "uint256" },
  ],
} as const;

/** Must match the EIP712 domain of Ride.sol: a voucher is only valid for this contract on this chain. */
function domain(rideAddress: Address) {
  return { name: "Fairway", version: "1", chainId: CHAIN.id, verifyingContract: rideAddress } as const;
}

export async function signVoucher(privateKey: Hex, rideAddress: Address, rideId: bigint, amount: bigint): Promise<Voucher> {
  const signature = await privateKeyToAccount(privateKey).signTypedData({
    domain: domain(rideAddress),
    types: TYPES,
    primaryType: "Voucher",
    message: { rideId, amount },
  });
  return { rideId, amount, signature };
}

/** True when the voucher was signed by the ride's voucherKey. The driver's app checks this before trusting one. */
export async function verifyVoucher(voucher: Voucher, rideAddress: Address, voucherKey: Address): Promise<boolean> {
  try {
    const signer = await recoverTypedDataAddress({
      domain: domain(rideAddress),
      types: TYPES,
      primaryType: "Voucher",
      message: { rideId: voucher.rideId, amount: voucher.amount },
      signature: voucher.signature,
    });
    return signer.toLowerCase() === voucherKey.toLowerCase();
  } catch {
    return false;
  }
}

/** How many tranches a fare has: 20 for a trancheBps of 500. */
export function trancheCount(trancheBps: number): number {
  return Math.max(1, Math.floor(10_000 / trancheBps));
}

/**
 * The amount to sign for a progress between 0 and 1: one tranche per step
 * reached, and the whole fare once arrived.
 */
export function amountFor(fare: bigint, trancheBps: number, progress: number, arrived: boolean): { amount: bigint; tranches: number } {
  const count = trancheCount(trancheBps);
  if (arrived) return { amount: fare, tranches: count };
  const tranches = Math.min(count - 1, Math.max(0, Math.floor(progress * count)));
  return { amount: (fare * BigInt(trancheBps) * BigInt(tranches)) / 10_000n, tranches };
}

/** Tranches covered by an amount already signed, to draw the road. */
export function tranchesOf(amount: bigint, fare: bigint, trancheBps: number): number {
  if (fare === 0n) return 0;
  if (amount >= fare) return trancheCount(trancheBps);
  return Number((amount * 10_000n) / (fare * BigInt(trancheBps)));
}

const LAST = "fairway:voucher-last:";

/** The last voucher signed for a ride survives a reload, so the signed amount never goes down. */
export function saveLastVoucher(rideAddress: Address, voucher: Voucher): void {
  try {
    localStorage.setItem(`${LAST}${CHAIN.id}:${rideAddress.toLowerCase()}:${voucher.rideId}`, JSON.stringify({ amount: voucher.amount.toString(), signature: voucher.signature }));
  } catch {
    // Storage blocked: the voucher still went to the driver.
  }
}

export function loadLastVoucher(rideAddress: Address, rideId: bigint): Voucher | undefined {
  try {
    const raw = localStorage.getItem(`${LAST}${CHAIN.id}:${rideAddress.toLowerCase()}:${rideId}`);
    if (!raw) return undefined;
    const { amount, signature } = JSON.parse(raw) as { amount: string; signature: Hex };
    if (typeof amount !== "string" || !/^\d+$/.test(amount) || typeof signature !== "string" || !/^0x[0-9a-f]{130}$/i.test(signature)) return undefined;
    return { rideId, amount: BigInt(amount), signature };
  } catch {
    return undefined;
  }
}
