const ADDRESS = /^0x[0-9a-f]{40}$/;
const HEX_QUANTITY = /^0x[0-9a-f]+$/i;
const GET_RIDE_SELECTOR = "0x7c7b0ff4"; // getRide(uint256)

export interface AuthIdentityUser {
  id: string;
  identities?: Array<{
    provider?: string;
    identity_data?: {
      sub?: unknown;
      custom_claims?: {
        address?: unknown;
        chain?: unknown;
      };
    };
  }>;
}

export interface RideParticipants {
  passenger: string;
  driver: string;
  accepted: boolean;
}

/**
 * Reads only the server-returned Web3 identity. No user-editable user_metadata
 * or client-supplied sender is considered.
 */
export function verifiedEthereumWallet(user: AuthIdentityUser): string {
  const web3 = (user.identities ?? []).filter((identity) => identity.provider === "web3");
  if (web3.length !== 1) throw new Error("expected exactly one Web3 identity");

  const data = web3[0].identity_data;
  const address = data?.custom_claims?.address;
  const chain = data?.custom_claims?.chain;
  const subject = data?.sub;
  if (typeof address !== "string") throw new Error("Web3 identity has no wallet address");
  const wallet = address.toLowerCase();
  if (!ADDRESS.test(wallet)) throw new Error("Web3 identity has an invalid wallet address");
  if (chain !== "ethereum") throw new Error("Web3 identity is not Ethereum SIWE");
  if (typeof subject !== "string" || !subject.toLowerCase().endsWith(`:${wallet}`)) {
    throw new Error("Web3 identity subject does not match its wallet address");
  }
  return wallet;
}

export function encodeGetRide(rideId: number): string {
  return `${GET_RIDE_SELECTOR}${rideId.toString(16).padStart(64, "0")}`;
}

/** Decodes the first three static RideData fields: passenger, pickupZone, driver. */
export function decodeRideParticipants(value: unknown): RideParticipants {
  if (typeof value !== "string" || !value.startsWith("0x")) throw new Error("getRide returned no ABI data");
  const body = value.slice(2);
  if (!/^[0-9a-f]+$/i.test(body) || body.length < 64 * 3) throw new Error("getRide returned malformed ABI data");

  const passenger = `0x${body.slice(24, 64)}`.toLowerCase();
  const driver = `0x${body.slice(64 * 2 + 24, 64 * 3)}`.toLowerCase();
  if (!ADDRESS.test(passenger) || !ADDRESS.test(driver)) throw new Error("getRide returned invalid participant addresses");
  return { passenger, driver, accepted: driver !== "0x0000000000000000000000000000000000000000" };
}

export function participantRole(wallet: string, riders: RideParticipants): "passenger" | "driver" | null {
  const address = wallet.toLowerCase();
  if (address === riders.passenger) return "passenger";
  if (riders.accepted && address === riders.driver) return "driver";
  return null;
}

export function parseHexQuantity(value: unknown): bigint {
  if (typeof value !== "string" || !HEX_QUANTITY.test(value)) throw new Error("invalid hexadecimal quantity");
  return BigInt(value);
}
