import { afterEach, expect, test, vi } from "vitest";

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

test("a phone's local-chain metadata and read transport use the configured laptop RPC", async () => {
  vi.stubEnv("VITE_LOCAL_RPC_URL", "http://192.168.1.10:8545");
  vi.resetModules();
  const { config, hardhat } = await import("../src/lib/wagmi");
  expect(hardhat.rpcUrls.default.http[0]).toBe("http://192.168.1.10:8545");
  expect(config.getClient({ chainId: 31337 }).transport.url).toBe("http://192.168.1.10:8545");
});

test("the default local read transport remains the loopback node", async () => {
  vi.stubEnv("VITE_LOCAL_RPC_URL", "");
  vi.resetModules();
  const { config, hardhat } = await import("../src/lib/wagmi");
  expect(hardhat.rpcUrls.default.http[0]).toBe("http://127.0.0.1:8545");
  expect(config.getClient({ chainId: 31337 }).transport.url).toBe("http://127.0.0.1:8545");
});
