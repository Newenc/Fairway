// Copies Ride's ABI from the Hardhat artifact into src/lib/ride.abi.ts.
// Run after every contract change: npm run abi
import { readFileSync, writeFileSync } from "node:fs";

const artifactPath =
  process.argv[2] ?? new URL("../../contracts/artifacts/contracts/Ride.sol/Ride.json", import.meta.url);

const { abi, contractName } = JSON.parse(readFileSync(artifactPath, "utf8"));
const out = `// Generated from ${contractName}'s artifact by scripts/abi.mjs; do not edit.
export const rideAbi = ${JSON.stringify(abi, null, 2)} as const;
`;
writeFileSync(new URL("../src/lib/ride.abi.ts", import.meta.url), out);
console.log(`wrote ${abi.length} ABI entries for ${contractName} to src/lib/ride.abi.ts`);
