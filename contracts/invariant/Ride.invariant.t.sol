// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {Ride} from "../contracts/Ride.sol";
import {MockUSDC} from "../contracts/test/MockUSDC.sol";
import {RideHandler} from "./RideHandler.sol";

/// @notice Properties that must hold after any sequence of calls. Run with `npm run test:invariant` in contracts/.
contract RideInvariantTest is Test {
    Ride internal ride;
    MockUSDC internal usdc;
    RideHandler internal handler;
    address internal treasury = makeAddr("treasury");

    function setUp() public {
        usdc = new MockUSDC();
        // Real-world defaults from docs/contract-spec.md.
        ride = new Ride(
            usdc,
            Ride.Config({
                treasury: treasury,
                feeBps: 1_000,
                trancheBps: 500,
                minDriverNet: 9_000_000,
                driverBond: 3_000_000,
                cancelFee: 7_200_000,
                waitFeePerMinute: 700_000,
                acceptWindow: 5 minutes,
                freeCancelWindow: 2 minutes,
                freeWait: 2 minutes,
                noShowWait: 7 minutes,
                challengeWindow: 24 hours,
                maxRideDuration: 3 hours,
                maxEta: 20 minutes
            })
        );

        address[] memory actors = new address[](4);
        for (uint256 i; i < actors.length; i++) actors[i] = makeAddr(string.concat("actor", vm.toString(i)));
        handler = new RideHandler(ride, usdc, actors);
        targetContract(address(handler));
    }

    /// @dev USDC still held for a ride that is not settled: the passenger's lock, plus the bond once accepted.
    function _locked(Ride.RideData memory r, uint256 bond) internal pure returns (uint256) {
        if (r.status == Ride.Status.Requested) return r.fare + r.maxWaitFee;
        if (r.status >= Ride.Status.Accepted && r.status <= Ride.Status.Claimed) return r.fare + r.maxWaitFee + bond;
        return 0;
    }

    function _owedTotal() internal view returns (uint256 total) {
        for (uint256 i; i < handler.actorCount(); i++) total += ride.owed(handler.actors(i));
        total += ride.owed(treasury);
        // Burned amounts stay in the contract for ever: a debt nobody can collect.
        total += ride.owed(ride.BURN());
    }

    /// The contract holds exactly what it owes plus what open rides lock: no USDC is created, lost or stuck.
    function invariant_balanceEqualsDebts() public view {
        uint256 bond = ride.getConfig().driverBond;
        uint256 locked;
        for (uint256 id = 1; id <= ride.rideCount(); id++) locked += _locked(ride.getRide(id), bond);
        assertEq(usdc.balanceOf(address(ride)), _owedTotal() + locked);
    }

    /// Nobody holds the burn address, so nothing ever leaves through it.
    function invariant_burnedStaysInContract() public view {
        assertEq(usdc.balanceOf(ride.BURN()), 0);
    }

    /// Burned amounts are still an internal debt, so they stay available to the balance invariant.
    function invariant_burnDebtStaysReserved() public view {
        assertLe(ride.owed(ride.BURN()), usdc.balanceOf(address(ride)));
    }

    /// Every ride stays within the bounds its passenger agreed to.
    function invariant_rideBounds() public view {
        uint16 feeBps = ride.getConfig().feeBps;
        for (uint256 id = 1; id <= ride.rideCount(); id++) {
            Ride.RideData memory r = ride.getRide(id);
            assertLe(r.waitFee, r.maxWaitFee, "waitFee above maxWaitFee");
            assertLe(r.driverNet + (r.fare * feeBps) / 10_000, r.fare, "net + fee above fare");
            assertTrue(r.driver != r.passenger, "passenger is the driver");
        }
    }
}
