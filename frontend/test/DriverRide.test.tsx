import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { Address } from "viem";
import { DriverRide } from "../src/DriverRide";
import type { DriverConfig, DriverRideData } from "../src/lib/driver";

vi.mock("../src/RelayPanel", () => ({ RelayPanel: () => null }));
vi.mock("../src/SecretScanner", () => ({ SecretScanner: () => null }));
vi.mock("../src/DriverVoucher", () => ({ DriverVoucher: () => null }));

afterEach(cleanup);

const address = `0x${"44".repeat(20)}` as Address;
const passenger = `0x${"55".repeat(20)}` as Address;
const config: DriverConfig = {
  feeBps: 1_000,
  driverBond: 3_000_000n,
  cancelFee: 100_000_000n,
  waitFeePerMinute: 700_000n,
  trancheBps: 500,
  acceptWindow: 120,
  freeWait: 120,
  noShowWait: 420,
  challengeWindow: 3_600,
  maxEta: 1_800,
};

function ride(status: number, overrides: Partial<DriverRideData> = {}): DriverRideData {
  return {
    id: 12n,
    passenger,
    status,
    claim: 0,
    driver: address,
    zone: "u09tv",
    distance: 2_400,
    fare: 20_000_000n,
    driverNet: 18_000_000n,
    maxWaitFee: 7_000_000n,
    waitFee: 0n,
    voucherKey: passenger,
    arriveDeadline: 2_000n,
    requestedAt: 900n,
    arrivedAt: 1_000n,
    startedAt: 0n,
    claimedAt: 0n,
    ...overrides,
  };
}

const tx = { state: { phase: "idle" }, busy: false, send: vi.fn(), fail: vi.fn(), reset: vi.fn() } as never;
const handlers = {
  onMarkArrived: vi.fn(), onCancel: vi.fn(), onStart: vi.fn(), onClaimNoShow: vi.fn(),
  onFinalize: vi.fn(), onSettle: vi.fn(),
};

test("arrival shows the live waiting fee and enables the capped no-show claim exactly at its deadline", () => {
  const { rerender } = render(<DriverRide ride={ride(3)} rideAddress={address} config={config} now={1_349n} canAct tx={tx} {...handlers} />);
  expect(screen.getByText("2.6717 USDC")).toBeTruthy();
  const early = screen.getByRole("button", { name: /No-show claim in/ });
  expect((early as HTMLButtonElement).disabled).toBe(true);

  rerender(<DriverRide ride={ride(3)} rideAddress={address} config={config} now={1_420n} canAct tx={tx} {...handlers} />);
  const ready = screen.getByRole("button", { name: "Passenger no-show, claim the 27.00 USDC fee" });
  expect((ready as HTMLButtonElement).disabled).toBe(false);
});

test("finalize is gated by the challenge deadline and a contested event shows both destroyed amounts", () => {
  const claimed = ride(5, { claim: 1, claimedAt: 2_000n });
  const { rerender } = render(<DriverRide ride={claimed} rideAddress={address} config={config} now={5_599n} canAct tx={tx} {...handlers} />);
  expect((screen.getByRole("button", { name: "Waiting for the challenge window" }) as HTMLButtonElement).disabled).toBe(true);

  rerender(<DriverRide ride={claimed} rideAddress={address} config={config} now={5_600n} canAct tx={tx} {...handlers} />);
  expect((screen.getByRole("button", { name: "Get no-show fee 30.00 USDC" }) as HTMLButtonElement).disabled).toBe(false);

  rerender(<DriverRide ride={ride(7, { claim: 1, claimedAt: 2_000n })} rideAddress={address} config={config} now={5_600n} canAct tx={tx} outcome="contested" {...handlers} />);
  expect(screen.getByText("No-show claim contested")).toBeTruthy();
  expect(screen.getByText("27.00 USDC")).toBeTruthy();
  expect(screen.getByText("3.00 USDC")).toBeTruthy();
});
