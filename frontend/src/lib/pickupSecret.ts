import { keccak256, toHex, type Hex } from "viem";

// The passenger's half of the pickup proof (docs/contract-spec.md, "Pickup proof").
// Only keccak256(secret) goes on chain; the secret stays in this browser until
// the passenger shows it as a QR code to the driver.

const KEY = "fairway:pickup:";
const SECRET = /^0x[0-9a-f]{64}$/i;

export function drawPickupSecret(): Hex {
  return toHex(crypto.getRandomValues(new Uint8Array(32)));
}

/** keccak256(abi.encode(secret)): for a bytes32, abi.encode is the 32 bytes themselves. */
export function pickupCommit(secret: Hex): Hex {
  return keccak256(secret);
}

/**
 * Stored under its commit, before the order is even sent: a reload while the
 * transaction is pending loses nothing, and any ride finds its secret through
 * the pickupCommit it stores on chain.
 */
export function saveSecret(secret: Hex): boolean {
  try {
    localStorage.setItem(KEY + pickupCommit(secret), secret);
    return localStorage.getItem(KEY + pickupCommit(secret)) === secret;
  } catch {
    return false;
  }
}

export function loadSecret(commit: Hex): Hex | undefined {
  try {
    const secret = localStorage.getItem(KEY + commit.toLowerCase()) ?? localStorage.getItem(KEY + commit);
    return secret && SECRET.test(secret) && pickupCommit(secret as Hex) === commit ? (secret as Hex) : undefined;
  } catch {
    return undefined;
  }
}
