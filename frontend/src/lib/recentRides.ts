import type { Address, PublicClient } from "viem";
import { ride } from "./ride";

// Public RPCs cap eth_getLogs (Base Sepolia: 200 blocks), so recent rides are read
// by id from rideCount down instead of from RideRequested logs.
export async function recentRides(client: Pick<PublicClient, "readContract">, rideAddress: Address, limit = 30) {
  const contract = { ...ride, address: rideAddress };
  const count = await client.readContract({ ...contract, functionName: "rideCount" });
  const ids: bigint[] = [];
  for (let id = count; id > 0n && ids.length < limit; id--) ids.push(id);
  return Promise.all(
    ids.map(async (id) => ({ id, data: await client.readContract({ ...contract, functionName: "getRide", args: [id] }) })),
  );
}
