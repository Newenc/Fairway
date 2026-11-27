import { afterEach, beforeEach, expect, test, vi } from "vitest";
import ride7 from "./fixtures/blockscout-ride7.json";

vi.mock("../src/lib/wagmi", () => ({ CHAIN: { id: 84532 } }));

const RIDE = "0x2448119b4C7748AFDa57C9703f8b1B2a01F716c6";
const PASSENGER = "0x7939723e059fBf212ebdC57Cc50EF0c953e32f5A";
const client = { getLogs: vi.fn(), getBlock: vi.fn() };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const refused = () => json({ message: "Too many requests" }, 429);
const v1 = (items: typeof ride7.items) => ({
  result: items.map((l) => ({
    blockNumber: `0x${l.block_number.toString(16)}`,
    logIndex: `0x${l.index.toString(16)}`,
    transactionHash: l.transaction_hash,
    timeStamp: "0x6928e0d7",
    topics: l.topics,
    data: l.data,
  })),
});

async function load() {
  vi.resetModules();
  return (await import("../src/lib/history")).rideHistory;
}

beforeEach(() => vi.useFakeTimers({ now: 1_000_000 }));
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

test("a ride is rebuilt from the indexer's v2 logs", async () => {
  const fetch = vi.fn(async () => json(ride7));
  vi.stubGlobal("fetch", fetch);
  const rides = await (await load())(client as never, RIDE, 63123792n, PASSENGER, 30000n);
  expect(rides).toHaveLength(1);
  expect(rides[0]).toMatchObject({ id: 7n, role: "passenger", outcome: "paid", fare: 100000n, amount: 100000n });
  expect(String(fetch.mock.calls[0][0])).toContain("/api/v2/addresses/");
});

test("screens polling together share one indexer call", async () => {
  const fetch = vi.fn(async () => json(ride7));
  vi.stubGlobal("fetch", fetch);
  const history = await load();
  await Promise.all([1, 2, 3].map(() => history(client as never, RIDE, 63123792n, PASSENGER, 30000n)));
  await history(client as never, RIDE, 63123792n, PASSENGER, 30000n);
  expect(fetch).toHaveBeenCalledTimes(1);
});

test("a refused v2 call falls back to the older logs API", async () => {
  const fetch = vi.fn(async (url: string) => (url.includes("/api/v2/") ? refused() : json(v1(ride7.items))));
  vi.stubGlobal("fetch", fetch);
  const rides = await (await load())(client as never, RIDE, 63123792n, PASSENGER, 30000n);
  expect(rides[0]).toMatchObject({ id: 7n, outcome: "paid" });
});

test("when the indexer refuses every call, the last good history stays", async () => {
  const fetch = vi.fn(async () => json(ride7));
  vi.stubGlobal("fetch", fetch);
  const history = await load();
  await history(client as never, RIDE, 63123792n, PASSENGER, 30000n);
  fetch.mockImplementation(async () => refused());
  vi.advanceTimersByTime(60_000);
  const rides = await history(client as never, RIDE, 63123792n, PASSENGER, 30000n);
  expect(rides[0]).toMatchObject({ id: 7n, outcome: "paid" });
});

test("with no earlier copy, a refused indexer is reported", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => refused()));
  await expect((await load())(client as never, RIDE, 63123792n, PASSENGER, 30000n)).rejects.toThrow("Blockscout: Too many requests");
});
