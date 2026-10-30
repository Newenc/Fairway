import { erc20Abi } from "viem";
import { CHAIN } from "./wagmi";
import { rideAbi } from "./ride.abi";

export const RIDE_ADDRESS = import.meta.env.VITE_RIDE_ADDRESS as `0x${string}` | undefined;
export const TOKEN_ADDRESS = import.meta.env.VITE_TOKEN_ADDRESS as `0x${string}` | undefined;
export const DEPLOY_BLOCK = BigInt(import.meta.env.VITE_RIDE_DEPLOY_BLOCK || 0);

// Spread into every wagmi call: { ...ride, functionName: "getRide", args: [id] }.
export const ride = { address: RIDE_ADDRESS, abi: rideAbi, chainId: CHAIN.id } as const;
export const token = { address: TOKEN_ADDRESS, abi: erc20Abi, chainId: CHAIN.id } as const;

// Mirrors Ride.Status.
export const STATUS = [
  "None",
  "Requested",
  "Accepted",
  "Arrived",
  "InProgress",
  "Claimed",
  "Disputed",
  "Completed",
  "Cancelled",
  "Resolved",
] as const;
