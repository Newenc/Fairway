Deno.env.set("SUPABASE_URL", "https://relay-test.supabase.co");
Deno.env.set("SUPABASE_ANON_KEY", "test-anon-key");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");
Deno.env.set("RELAY_ALLOWED_ORIGIN", "https://fairway.test");
Deno.env.set("RELAY_CHAIN_ID", "31337");
Deno.env.set("RELAY_CONTRACT_ADDRESS", "0x4444444444444444444444444444444444444444");
Deno.env.set("RELAY_RPC_URL", "https://rpc.fairway.test");

const { handler } = await import("./index.ts");

const origin = "https://fairway.test";
const rideId = 25;
const userId = "123e4567-e89b-12d3-a456-426614174000";
const passenger = "0x1111111111111111111111111111111111111111";
const driver = "0x2222222222222222222222222222222222222222";
const outsider = "0x3333333333333333333333333333333333333333";
const contract = "0x4444444444444444444444444444444444444444";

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

type Calls = { auth: number; chain: number; call: number; write: number };
type StubOptions = {
  user?: Record<string, unknown> | null;
  chainId?: number;
  passenger?: string;
  driver?: string;
  writeFails?: boolean;
  calls: Calls;
};

function word(address: string): string {
  return address.slice(2).padStart(64, "0");
}

function web3User(address = passenger): Record<string, unknown> {
  return {
    id: userId,
    identities: [{
      provider: "web3",
      identity_data: {
        sub: `web3:ethereum:${address}`,
        custom_claims: { address, chain: "ethereum", network: "31337" },
      },
    }],
  };
}

function mockFetch(options: StubOptions): void {
  globalThis.fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const request = input instanceof Request ? input : new Request(input, init);
    const url = new URL(request.url);
    if (url.pathname === "/auth/v1/user") {
      options.calls.auth++;
      if (!options.user) return new Response(JSON.stringify({ message: "bad jwt" }), { status: 401 });
      return new Response(JSON.stringify({ user: options.user }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url.pathname === "/rest/v1/rpc/relay_record_membership") {
      options.calls.write++;
      return options.writeFails
        ? new Response(JSON.stringify({ message: "write failed", code: "XX000" }), {
          status: 500,
          headers: { "content-type": "application/json" },
        })
        : new Response(JSON.stringify("driver"), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (url.origin === new URL(Deno.env.get("RELAY_RPC_URL")!).origin) {
      const body = await request.json() as { method: string; id: number };
      const reply = (result: unknown) => new Response(JSON.stringify({ jsonrpc: "2.0", id: body.id, result }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
      if (body.method === "eth_chainId") {
        options.calls.chain++;
        return reply(`0x${(options.chainId ?? 31337).toString(16)}`);
      }
      if (body.method === "eth_blockNumber") return reply("0x10");
      if (body.method === "eth_call") {
        options.calls.call++;
        const ride = `0x${word(options.passenger ?? passenger)}${"00".repeat(32)}${word(options.driver ?? "0x0000000000000000000000000000000000000000")}`;
        return reply(ride);
      }
    }
    return new Response("not found", { status: 404 });
  };
}

function relayRequest(body: unknown = { chainId: 31337, contractAddress: contract, rideId }, headers: Record<string, string> = {}): Request {
  return new Request("https://relay-test.supabase.co/functions/v1/relay-bootstrap", {
    method: "POST",
    headers: {
      Origin: origin,
      Authorization: "Bearer test-jwt",
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

async function withFetch(options: StubOptions, run: () => Promise<void>): Promise<void> {
  const originalFetch = globalThis.fetch;
  mockFetch(options);
  try {
    await run();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

Deno.test("rejects a missing session before making outbound calls", async () => {
  const calls: Calls = { auth: 0, chain: 0, call: 0, write: 0 };
  await withFetch({ user: web3User(), calls }, async () => {
    const response = await handler(relayRequest(undefined, { Authorization: "" }));
    equal(response.status, 401);
    equal(calls, { auth: 0, chain: 0, call: 0, write: 0 });
  });
});

Deno.test("rejects an unapproved browser origin before auth", async () => {
  const calls: Calls = { auth: 0, chain: 0, call: 0, write: 0 };
  await withFetch({ user: web3User(), calls }, async () => {
    const response = await handler(relayRequest(undefined, { Origin: "https://attacker.test" }));
    equal(response.status, 403);
    equal(calls.auth, 0);
  });
});

Deno.test("metadata-only identity cannot grant access", async () => {
  const calls: Calls = { auth: 0, chain: 0, call: 0, write: 0 };
  const user = { id: userId, identities: [], user_metadata: { address: passenger } };
  await withFetch({ user, calls }, async () => {
    const response = await handler(relayRequest());
    equal(response.status, 403);
    equal(calls, { auth: 1, chain: 0, call: 0, write: 0 });
  });
});

Deno.test("the RPC chain id must match the configured chain", async () => {
  const calls: Calls = { auth: 0, chain: 0, call: 0, write: 0 };
  await withFetch({ user: web3User(), chainId: 84532, calls }, async () => {
    const response = await handler(relayRequest());
    equal(response.status, 502);
    equal(calls, { auth: 1, chain: 1, call: 0, write: 0 });
  });
});

Deno.test("an onchain outsider is rejected without a membership write", async () => {
  const calls: Calls = { auth: 0, chain: 0, call: 0, write: 0 };
  await withFetch({ user: web3User(outsider), passenger, driver, calls }, async () => {
    const response = await handler(relayRequest());
    equal(response.status, 403);
    equal(calls, { auth: 1, chain: 1, call: 1, write: 0 });
  });
});

Deno.test("an accepted onchain driver records membership through the service RPC", async () => {
  const calls: Calls = { auth: 0, chain: 0, call: 0, write: 0 };
  await withFetch({ user: web3User(driver), passenger, driver, calls }, async () => {
    const response = await handler(relayRequest());
    equal(response.status, 200);
    const body = await response.json() as { role: string; wallet: string; block: number };
    equal(body.role, "driver");
    equal(body.wallet, driver);
    equal(body.block, 16);
    equal(calls, { auth: 1, chain: 1, call: 1, write: 1 });
  });
});

Deno.test("a service membership write failure does not return success", async () => {
  const calls: Calls = { auth: 0, chain: 0, call: 0, write: 0 };
  await withFetch({ user: web3User(), passenger, driver, writeFails: true, calls }, async () => {
    const response = await handler(relayRequest());
    equal(response.status, 500);
    equal(calls, { auth: 1, chain: 1, call: 1, write: 1 });
  });
});
