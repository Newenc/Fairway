import { formatUnits } from "viem";

/** 18000000n -> "18.00 USDC". Testnet amounts are tiny, so up to 4 decimals are kept. */
export function usdc(amount: bigint): string {
  return `${amountOnly(amount)} USDC`;
}

export function amountOnly(amount: bigint): string {
  return Number(formatUnits(amount, 6)).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

/** A chain timestamp as a local time of day. */
export function clock(seconds: bigint): string {
  return new Date(Number(seconds) * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/** Seconds left as m:ss, never negative. */
export function countdown(seconds: bigint): string {
  const s = Number(seconds > 0n ? seconds : 0n);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function km(metres: number): string {
  return `${(metres / 1000).toFixed(1)} km`;
}
