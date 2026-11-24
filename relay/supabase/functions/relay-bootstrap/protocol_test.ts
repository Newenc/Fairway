import {
  decodeRideParticipants,
  encodeGetRide,
  participantRole,
  parseHexQuantity,
  verifiedEthereumWallet,
  type AuthIdentityUser,
} from "./protocol.ts";

function equal(actual: unknown, expected: unknown): void {
  if (Object.is(actual, expected)) return;
  if (typeof actual === "object" && actual !== null && typeof expected === "object" && expected !== null) {
    const actualKeys = Object.keys(actual).sort();
    const expectedKeys = Object.keys(expected).sort();
    if (actualKeys.length === expectedKeys.length && actualKeys.every((key, index) => key === expectedKeys[index])) {
      for (const key of actualKeys) equal((actual as Record<string, unknown>)[key], (expected as Record<string, unknown>)[key]);
      return;
    }
  }
  throw new Error(`expected ${String(expected)}, received ${String(actual)}`);
}

function rejects(run: () => unknown, label: string): void {
  let rejected = false;
  try { run(); } catch { rejected = true; }
  if (!rejected) throw new Error(`expected rejection: ${label}`);
}

const passenger = "0x1111111111111111111111111111111111111111";
const driver = "0x2222222222222222222222222222222222222222";

function user(overrides: Partial<AuthIdentityUser["identities"] extends Array<infer I> | undefined ? I : never> = {}): AuthIdentityUser {
  return {
    id: "123e4567-e89b-12d3-a456-426614174000",
    identities: [{
      provider: "web3",
      identity_data: {
        sub: `web3:ethereum:${passenger}`,
        custom_claims: { address: passenger, chain: "ethereum" },
      },
      ...overrides,
    }],
  };
}

Deno.test("wallet comes only from the verified Web3 identity", () => {
  equal(verifiedEthereumWallet(user()), passenger);
  equal(verifiedEthereumWallet({ ...user(), user_metadata: { address: driver } } as AuthIdentityUser), passenger);
  rejects(() => verifiedEthereumWallet({ ...user(), identities: [] }), "missing identity");
  rejects(() => verifiedEthereumWallet({ id: "123e4567-e89b-12d3-a456-426614174000", identities: [] }), "metadata-only identity");
});

Deno.test("identity subject and chain must agree with the address", () => {
  const mismatch = user({ identity_data: { sub: `web3:ethereum:${driver}`, custom_claims: { address: passenger, chain: "ethereum" } } });
  rejects(() => verifiedEthereumWallet(mismatch), "subject mismatch");
  const wrongChain = user({ identity_data: { sub: `web3:ethereum:${passenger}`, custom_claims: { address: passenger, chain: "solana" } } });
  rejects(() => verifiedEthereumWallet(wrongChain), "chain mismatch");
});

Deno.test("getRide calldata and first static tuple words decode exactly", () => {
  equal(encodeGetRide(25), `0x7c7b0ff4${(25).toString(16).padStart(64, "0")}`);
  const word = (address: string) => address.slice(2).padStart(64, "0");
  const result = `0x${word(passenger)}${"00".repeat(32)}${word(driver)}${"00".repeat(64)}`;
  equal(decodeRideParticipants(result), { passenger, driver, accepted: true });
  rejects(() => decodeRideParticipants("0x1234"), "short result");
});

Deno.test("only an accepted onchain driver gains driver access", () => {
  const riders = decodeRideParticipants(`0x${passenger.slice(2).padStart(64, "0")}${"00".repeat(32)}${"00".repeat(64)}`);
  equal(participantRole(passenger, riders), "passenger");
  equal(participantRole(driver, riders), null);
  equal(participantRole(driver, { ...riders, driver, accepted: true }), "driver");
  equal(participantRole("0x3333333333333333333333333333333333333333", { ...riders, driver, accepted: true }), null);
});

Deno.test("block quantities are strict hexadecimal", () => {
  equal(parseHexQuantity("0x1a"), 26n);
  rejects(() => parseHexQuantity("26"), "decimal block");
  rejects(() => parseHexQuantity("0x"), "empty block");
});
