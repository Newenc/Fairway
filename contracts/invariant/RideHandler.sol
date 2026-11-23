// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {Ride} from "../contracts/Ride.sol";
import {MockUSDC} from "../contracts/test/MockUSDC.sol";

/// @notice Drives Ride with random calls from a few actors, on random rides, with random time jumps.
/// Reverts are expected (wrong status, too early...) and ignored: the invariants check what did go through.
contract RideHandler is Test {
    Ride public immutable ride;
    address[] public actors;
    mapping(uint256 rideId => bytes32) public secretOf;

    constructor(Ride ride_, MockUSDC usdc, address[] memory actors_) {
        ride = ride_;
        actors = actors_;
        for (uint256 i; i < actors_.length; i++) {
            usdc.mint(actors_[i], 1e15);
            vm.prank(actors_[i]);
            usdc.approve(address(ride_), type(uint256).max);
        }
    }

    function actorCount() external view returns (uint256) {
        return actors.length;
    }

    function _actor(uint256 seed) private view returns (address) {
        return actors[seed % actors.length];
    }

    /// @dev 0 when no ride exists yet. Mostly one of the last 3 rides, so a ride can go through its whole
    /// lifecycle before the next one is requested; sometimes any older ride.
    function _ride(uint256 seed) private view returns (uint256) {
        uint256 count = ride.rideCount();
        if (count == 0) return 0;
        if (seed % 4 == 0) return 1 + ((seed >> 2) % count);
        return count - ((seed >> 2) % (count < 3 ? count : 3));
    }

    function _driver(uint256 id) private view returns (address) {
        return ride.getRide(id).driver;
    }

    function requestRide(uint256 actorSeed, uint256 fare, uint256 net, uint256 maxWait) external {
        Ride.Config memory c = ride.getConfig();
        fare = bound(fare, c.minDriverNet * 2, 500e6);
        net = bound(net, c.minDriverNet, fare - (fare * c.feeBps) / 10_000);
        maxWait = bound(maxWait, 0, 50e6);
        bytes32 secret = keccak256(abi.encode(actorSeed, ride.rideCount()));

        vm.prank(_actor(actorSeed));
        uint256 id =
            ride.requestRide(fare, net, maxWait, keccak256(abi.encode(secret)), bytes5("u09tv"), 8_000, address(0xBEEF));
        secretOf[id] = secret;
    }

    function cancel(uint256 rideSeed, uint256 who) external {
        uint256 id = _ride(rideSeed);
        if (id == 0) return;
        Ride.RideData memory r = ride.getRide(id);
        // The passenger, the driver or a stranger.
        address caller = who % 3 == 0 ? r.passenger : who % 3 == 1 ? r.driver : _actor(who);
        vm.prank(caller);
        try ride.cancel(id) {} catch {}
    }

    function acceptRide(uint256 rideSeed, uint256 actorSeed, uint256 eta) external {
        uint256 id = _ride(rideSeed);
        if (id == 0) return;
        eta = bound(eta, 0, ride.getConfig().maxEta);
        vm.prank(_actor(actorSeed));
        try ride.acceptRide(id, uint32(eta)) {} catch {}
    }

    function markArrived(uint256 rideSeed) external {
        uint256 id = _ride(rideSeed);
        if (id == 0) return;
        vm.prank(_driver(id));
        try ride.markArrived(id) {} catch {}
    }

    function startRide(uint256 rideSeed, bool wrongSecret) external {
        uint256 id = _ride(rideSeed);
        if (id == 0) return;
        vm.prank(_driver(id));
        try ride.startRide(id, wrongSecret ? bytes32("wrong") : secretOf[id]) {} catch {}
    }

    function claimCompleted(uint256 rideSeed, bytes32 traceRoot) external {
        uint256 id = _ride(rideSeed);
        if (id == 0) return;
        vm.prank(_driver(id));
        try ride.claimCompleted(id, traceRoot) {} catch {}
    }

    function expire(uint256 rideSeed, uint256 actorSeed) external {
        uint256 id = _ride(rideSeed);
        if (id == 0) return;
        vm.prank(_actor(actorSeed));
        try ride.expire(id) {} catch {}
    }

    function driverLate(uint256 rideSeed, uint256 actorSeed) external {
        uint256 id = _ride(rideSeed);
        if (id == 0) return;
        vm.prank(_actor(actorSeed));
        try ride.driverLate(id) {} catch {}
    }

    function abandon(uint256 rideSeed, uint256 actorSeed) external {
        uint256 id = _ride(rideSeed);
        if (id == 0) return;
        vm.prank(_actor(actorSeed));
        try ride.abandon(id) {} catch {}
    }

    function claimNoShow(uint256 rideSeed) external {
        uint256 id = _ride(rideSeed);
        if (id == 0) return;
        vm.prank(_driver(id));
        try ride.claimNoShow(id) {} catch {}
    }

    function contestNoShow(uint256 rideSeed, uint256 who) external {
        uint256 id = _ride(rideSeed);
        if (id == 0) return;
        // Mostly the passenger; sometimes someone who has no right to contest.
        vm.prank(who % 4 == 0 ? _actor(who) : ride.getRide(id).passenger);
        try ride.contestNoShow(id) {} catch {}
    }

    function confirmDropoff(uint256 rideSeed, uint256 who) external {
        uint256 id = _ride(rideSeed);
        if (id == 0) return;
        vm.prank(who % 4 == 0 ? _actor(who) : ride.getRide(id).passenger);
        try ride.confirmDropoff(id) {} catch {}
    }

    function finalize(uint256 rideSeed, uint256 actorSeed) external {
        uint256 id = _ride(rideSeed);
        if (id == 0) return;
        vm.prank(_actor(actorSeed));
        try ride.finalize(id) {} catch {}
    }

    function withdraw(uint256 seed) external {
        // One seed in actors.length + 1 withdraws for the treasury.
        uint256 i = seed % (actors.length + 1);
        vm.prank(i == actors.length ? ride.getConfig().treasury : actors[i]);
        try ride.withdraw() {} catch {}
    }

    /// @dev Short steps cross the minute-scale windows (accept, arrive, wait, cancel).
    function warp(uint256 seconds_) external {
        vm.warp(block.timestamp + bound(seconds_, 1, 10 minutes));
    }

    /// @dev Long steps cross the hour-scale windows (maxRideDuration, challengeWindow).
    function warpLong(uint256 seconds_) external {
        vm.warp(block.timestamp + bound(seconds_, 1 hours, 30 hours));
    }
}
