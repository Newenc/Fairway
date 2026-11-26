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

/** Time left, never negative: m:ss under an hour, "23 h 59 min" above. */
export function countdown(seconds: bigint): string {
  const s = Number(seconds > 0n ? seconds : 0n);
  if (s >= 3_600) return `${Math.floor(s / 3_600)} h ${String(Math.floor((s % 3_600) / 60)).padStart(2, "0")} min`;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function km(metres: number): string {
  return `${(metres / 1000).toFixed(1)} km`;
}

/** A message from a wallet, browser or service, closed with a full stop so the next sentence reads apart. */
export function sentence(text: string): string {
  const trimmed = text.trim();
  return /[.!?…]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}
