import { BaseError, ContractFunctionRevertedError, UserRejectedRequestError } from "viem";
import { CHAIN } from "./wagmi";

/** The decoded custom error, e.g. WrongStatus(2, 1), or the shortest readable message. */
export function reason(error: unknown): string {
  if (!(error instanceof BaseError)) return String(error);
  const reverted = error.walk((e) => e instanceof ContractFunctionRevertedError);
  if (reverted instanceof ContractFunctionRevertedError && reverted.data) {
    const { errorName, args = [] } = reverted.data;
    return `${errorName}(${args.map(String).join(", ")})`;
  }
  return error.shortMessage;
}

export function isRejection(error: unknown): boolean {
  return error instanceof BaseError && error.walk((e) => e instanceof UserRejectedRequestError) !== null;
}

export const EXPLORER = CHAIN.id === 84532 ? "https://sepolia.basescan.org" : null;

export function short(address: string | undefined): string {
  if (!address) return "...";
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}
