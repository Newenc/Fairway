import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";
import { rideConfig } from "./Ride.js";

// Local node only: a mock USDC, funded test accounts, and Ride wired to it.
export default buildModule("LocalRideModule", (m) => {
  const usdc = m.contract("MockUSDC");

  for (let i = 0; i < 3; i++) {
    m.call(usdc, "mint", [m.getAccount(i), 1_000_000_000n], { id: `mint_${i}` });
  }

  const ride = m.contract("Ride", [usdc, rideConfig(m)]);
  return { usdc, ride };
});
