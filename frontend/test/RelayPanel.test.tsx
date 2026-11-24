import { createElement } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { RelayPanel } from "../src/RelayPanel";

const mocks = vi.hoisted(() => ({ read: vi.fn(), send: vi.fn(), login: vi.fn(), subscribe: vi.fn(), address: `0x${"11".repeat(20)}` }));
vi.mock("wagmi", () => ({ useAccount: () => ({ address: mocks.address }) }));
vi.mock("../src/lib/supabase", () => ({ supabase: {} }));
vi.mock("../src/lib/relay", () => ({ getRelayMessages: mocks.read, sendRelayMessage: mocks.send, requestRelaySession: mocks.login, subscribeRelayMessages: mocks.subscribe }));

const props = { rideId: 12n, passenger: mocks.address as `0x${string}`, driver: `0x${"22".repeat(20)}` as const, status: 2 };
beforeEach(() => {
  mocks.read.mockReset().mockResolvedValue([{ id: 1, kind: "chat", sender: props.driver, body: "At gate B" }]);
  mocks.login.mockReset().mockResolvedValue({});
  mocks.send.mockReset().mockResolvedValue({});
  mocks.subscribe.mockReset().mockReturnValue(() => {});
});
afterEach(cleanup);

test("wallet signing only occurs after an explicit channel connection", async () => {
  render(createElement(RelayPanel, props));
  expect(mocks.login).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Connect private channel" }));
  await screen.findByText("At gate B");
  expect(mocks.login).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByLabelText("Message before pickup"), { target: { value: "Coming now" } });
  fireEvent.click(screen.getByRole("button", { name: "Send message" }));
  await waitFor(() => expect(mocks.send).toHaveBeenCalledWith(12n, "chat", "Coming now"));
});

test("chat disappears at pickup while the payment channel remains available", async () => {
  const view = render(createElement(RelayPanel, props));
  fireEvent.click(screen.getByRole("button", { name: "Connect private channel" }));
  await screen.findByText("At gate B");
  view.rerender(createElement(RelayPanel, { ...props, status: 4 }));
  expect(screen.queryByText("At gate B")).toBeNull();
  expect(screen.queryByLabelText("Message before pickup")).toBeNull();
  expect(screen.getByText(/Private payment channel connected/)).toBeTruthy();
});

test("relay failure is visible and does not submit an on-chain transaction", async () => {
  mocks.login.mockRejectedValue(new Error("Relay offline"));
  render(createElement(RelayPanel, props));
  fireEvent.click(screen.getByRole("button", { name: "Connect private channel" }));
  await screen.findByRole("alert");
  expect(screen.getByRole("alert").textContent).toContain("On-chain pickup and payment remain available");
  expect(mocks.send).not.toHaveBeenCalled();
});
