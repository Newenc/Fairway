import { beforeEach, expect, test, vi } from "vitest";
import { getRelayMessages, requestRelaySession, sendRelayMessage } from "../src/lib/relay";

const testState = vi.hoisted(() => {
  const auth = {
    getSession: vi.fn(),
    getUser: vi.fn(),
    signOut: vi.fn(),
    signInWithWeb3: vi.fn(),
  };
  const query = {
    select: vi.fn(),
    insert: vi.fn(),
    eq: vi.fn(),
    order: vi.fn(),
    single: vi.fn(),
  };
  const client = {
    auth,
    from: vi.fn(() => query),
    functions: { invoke: vi.fn() },
    channel: vi.fn(),
    removeChannel: vi.fn(),
  };
  return {
    auth,
    query,
    client,
    connection: { isConnected: true, address: undefined as `0x${string}` | undefined, chainId: 31337, connector: {} },
    wallet: { signMessage: vi.fn() },
    getWalletClient: vi.fn(),
  };
});

vi.mock("wagmi/actions", () => ({
  getConnection: () => testState.connection,
  getWalletClient: testState.getWalletClient,
}));
vi.mock("../src/lib/wagmi", () => ({
  CHAIN: { id: 31337, name: "Hardhat" },
  config: {},
}));
vi.mock("../src/lib/ride", () => ({ RIDE_ADDRESS: "0x4444444444444444444444444444444444444444" }));
vi.mock("../src/lib/supabase", () => ({ supabase: testState.client }));

const walletA = "0x1111111111111111111111111111111111111111" as const;
const walletB = "0x2222222222222222222222222222222222222222" as const;
const contract = "0x4444444444444444444444444444444444444444";
const userIdA = "aaaaaaaa-e89b-42d3-a456-426614174000";
const userIdB = "bbbbbbbb-e89b-42d3-a456-426614174000";

const session = (userId: string) => ({ user: { id: userId } });
const user = (wallet: string) => ({
  id: userIdA,
  identities: [{ provider: "web3", identity_data: { custom_claims: { address: wallet } } }],
});
const row = {
  id: 9,
  ride_id: 25,
  chain_id: 31337,
  contract_address: contract,
  sender: walletB,
  kind: "chat",
  body: "Meet at the north entrance.",
  created_at: "2026-11-24T10:00:00.000Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  testState.connection = { isConnected: true, address: walletB, chainId: 31337, connector: { id: "injected" } };
  testState.getWalletClient.mockResolvedValue(testState.wallet);
  testState.wallet.signMessage.mockResolvedValue(`0x${"11".repeat(65)}`);
  testState.query.select.mockReturnValue(testState.query);
  testState.query.insert.mockReturnValue(testState.query);
  testState.query.eq.mockReturnValue(testState.query);
  testState.query.order.mockResolvedValue({ data: [row], error: null });
  testState.query.single.mockResolvedValue({ data: row, error: null });
  testState.client.functions.invoke.mockResolvedValue({ data: { role: "driver" }, error: null });
});

test("explicit login replaces another wallet session and signs with the selected wagmi connector", async () => {
  testState.auth.getSession.mockResolvedValue({ data: { session: session(userIdA) }, error: null });
  testState.auth.getUser
    .mockResolvedValueOnce({ data: { user: user(walletA) }, error: null })
    .mockResolvedValueOnce({ data: { user: { ...user(walletB), id: userIdB } }, error: null });
  testState.auth.signOut.mockResolvedValue({ error: null });
  testState.auth.signInWithWeb3.mockResolvedValue({
    data: { session: session(userIdB), user: { id: userIdB } },
    error: null,
  });

  const result = await requestRelaySession();

  expect(result).toEqual({ userId: userIdB, wallet: walletB });
  expect(testState.auth.signOut).toHaveBeenCalledWith({ scope: "local" });
  expect(testState.getWalletClient).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
    account: walletB,
    chainId: 31337,
    connector: testState.connection.connector,
    assertChainId: true,
  }));
  expect(testState.wallet.signMessage).toHaveBeenCalledOnce();
  expect(testState.auth.signInWithWeb3).toHaveBeenCalledWith(expect.objectContaining({
    chain: "ethereum",
    message: expect.stringContaining(walletB),
    signature: `0x${"11".repeat(65)}`,
  }));
});

test("reads reject a session for another wallet without signing out or prompting", async () => {
  testState.auth.getSession.mockResolvedValue({ data: { session: session(userIdA) }, error: null });
  testState.auth.getUser.mockResolvedValue({ data: { user: user(walletA) }, error: null });

  await expect(getRelayMessages(25n)).rejects.toThrow("different wallet");

  expect(testState.auth.signOut).not.toHaveBeenCalled();
  expect(testState.auth.signInWithWeb3).not.toHaveBeenCalled();
  expect(testState.getWalletClient).not.toHaveBeenCalled();
  expect(testState.client.functions.invoke).not.toHaveBeenCalled();
});

test("reads bootstrap chain-verified membership and decode scoped rows", async () => {
  testState.auth.getSession.mockResolvedValue({ data: { session: session(userIdB) }, error: null });
  testState.auth.getUser.mockResolvedValue({ data: { user: { ...user(walletB), id: userIdB } }, error: null });

  await expect(getRelayMessages(25n)).resolves.toEqual([{
    id: 9,
    rideId: 25n,
    chainId: 31337,
    contractAddress: contract,
    sender: walletB,
    kind: "chat",
    body: "Meet at the north entrance.",
    createdAt: "2026-11-24T10:00:00.000Z",
  }]);

  expect(testState.client.functions.invoke).toHaveBeenCalledWith("relay-bootstrap", {
    body: { chainId: 31337, contractAddress: contract, rideId: 25 },
  });
  expect(testState.query.eq).toHaveBeenCalledWith("contract_address", contract);
  expect(testState.getWalletClient).not.toHaveBeenCalled();
});

test("sends omit sender and return the database-assigned wallet", async () => {
  testState.auth.getSession.mockResolvedValue({ data: { session: session(userIdB) }, error: null });
  testState.auth.getUser.mockResolvedValue({ data: { user: { ...user(walletB), id: userIdB } }, error: null });

  await expect(sendRelayMessage(25n, "voucher", "{\"amount\":\"100\"}")).resolves.toMatchObject({
    rideId: 25n,
    sender: walletB,
  });

  const inserted = testState.query.insert.mock.calls[0][0];
  expect(inserted).toEqual({
    ride_id: 25,
    chain_id: 31337,
    contract_address: contract,
    kind: "voucher",
    body: "{\"amount\":\"100\"}",
  });
  expect(inserted).not.toHaveProperty("sender");
  expect(testState.auth.signInWithWeb3).not.toHaveBeenCalled();
  expect(testState.getWalletClient).not.toHaveBeenCalled();
});
