import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";
import type { IgnitionModuleBuilder } from "@nomicfoundation/ignition-core";

// Base Sepolia USDC (Circle).
const BASE_SEPOLIA_USDC = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";

// Amounts use the token's 6 decimals; durations are in seconds.
// Defaults are the real-world values from docs/contract-spec.md.
export function rideConfig(m: IgnitionModuleBuilder) {
  const deployer = m.getAccount(0);
  return {
    arbiter: m.getParameter("arbiter", deployer),
    treasury: m.getParameter("treasury", deployer),
    feeBps: m.getParameter("feeBps", 1_000),
    minDriverNet: m.getParameter("minDriverNet", 9_000_000),
    driverBond: m.getParameter("driverBond", 3_000_000),
    disputeBond: m.getParameter("disputeBond", 2_000_000),
    cancelFee: m.getParameter("cancelFee", 7_200_000),
    waitFeePerMinute: m.getParameter("waitFeePerMinute", 700_000),
    acceptWindow: m.getParameter("acceptWindow", 5 * 60),
    freeCancelWindow: m.getParameter("freeCancelWindow", 2 * 60),
    freeWait: m.getParameter("freeWait", 2 * 60),
    noShowWait: m.getParameter("noShowWait", 7 * 60),
    challengeWindow: m.getParameter("challengeWindow", 24 * 60 * 60),
    ruleWindow: m.getParameter("ruleWindow", 72 * 60 * 60),
    maxRideDuration: m.getParameter("maxRideDuration", 3 * 60 * 60),
    maxEta: m.getParameter("maxEta", 20 * 60),
  };
}

export default buildModule("RideModule", (m) => {
  const token = m.getParameter("token", BASE_SEPOLIA_USDC);
  const ride = m.contract("Ride", [token, rideConfig(m)]);
  return { ride };
});
