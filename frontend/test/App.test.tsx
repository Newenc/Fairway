import { createElement } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import App from "../src/App";

const mocks = vi.hoisted(() => ({
  domain: ["0x0f", "Fairway", "1", 31337n, `0x${"22".repeat(20)}`, `0x${"00".repeat(32)}`, []] as unknown[],
  domainError: undefined as Error | undefined,
}));
vi.mock("../src/lib/wagmi", () => ({ CHAIN: { id: 31337, name: "Hardhat" } }));
vi.mock("../src/lib/ride", () => ({ RIDE_ADDRESS: `0x${"22".repeat(20)}`, ride: {} }));
vi.mock("../src/lib/supabase", () => ({ supabase: null }));
vi.mock("../src/lib/tx", () => ({ EXPLORER: "", short: (s: string) => s }));
vi.mock("../src/PassengerPanel", () => ({ PassengerPanel: () => "passenger-actions" }));
vi.mock("../src/DriverPanel", () => ({ DriverPanel: () => "driver-actions" }));
vi.mock("../src/HistoryPanel", () => ({ HistoryPanel: () => "history-actions" }));
vi.mock("wagmi", () => ({
  useAccount: () => ({ address: undefined }),
  useConnect: () => ({ connect: vi.fn(), connectors: [] }),
  useDisconnect: () => ({ disconnect: vi.fn() }),
  useSwitchChain: () => ({ switchChain: vi.fn(), isPending: false }),
  useReadContract: ({ functionName }: { functionName: string }) => functionName === "eip712Domain"
    ? { data: mocks.domain, error: mocks.domainError, isPending: false }
    : { data: {}, isPending: false },
}));
beforeEach(() => { localStorage.clear(); mocks.domainError = undefined; mocks.domain[3] = 31337n; });
afterEach(cleanup);

test("a compatible EIP-712 deployment exposes the ride actions", () => {
  render(createElement(App));
  expect(screen.getByText("passenger-actions")).toBeTruthy();
});

test("an older contract without EIP-712 cannot expose funding actions", () => {
  mocks.domainError = new Error("function selector unknown");
  render(createElement(App));
  expect(screen.getByText("Contract out of date")).toBeTruthy();
  expect(screen.queryByText("passenger-actions")).toBeNull();
});

test("a signature domain for another chain cannot expose funding actions", () => {
  mocks.domain[3] = 84532n;
  render(createElement(App));
  expect(screen.getByText("Contract out of date")).toBeTruthy();
  expect(screen.queryByText("passenger-actions")).toBeNull();
});
