// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Ride} from "../Ride.sol";

interface ITokenReceiver {
    function onTokenReceived() external;
}

/// @notice Test-only token that calls back opted-in receivers on every transfer, like an ERC-777 hook.
contract HookToken is ERC20 {
    mapping(address account => bool) public hooked;

    constructor() ERC20("Hook USDC", "hUSDC") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function setHook(address account) external {
        hooked[account] = true;
    }

    function _update(address from, address to, uint256 value) internal override {
        super._update(from, to, value);
        if (hooked[to]) ITokenReceiver(to).onTokenReceived();
    }
}

/// @notice Test-only passenger that tries to withdraw twice by re-entering withdraw from the token hook.
contract ReentrantPassenger is ITokenReceiver {
    Ride public immutable ride;
    bool private _attacking;
    bool public reentered;
    bytes public reentryError;

    constructor(Ride ride_) {
        ride = ride_;
    }

    function request(uint256 fare, uint256 driverNet, uint256 maxWaitFee, bytes32 pickupCommit) external {
        IERC20(address(ride.token())).approve(address(ride), fare + maxWaitFee);
        ride.requestRide(fare, driverNet, maxWaitFee, pickupCommit, bytes5("u09tv"), 8_000, address(this));
    }

    function cancel(uint256 rideId) external {
        ride.cancel(rideId);
    }

    function attack() external {
        _attacking = true;
        ride.withdraw();
        _attacking = false;
    }

    function onTokenReceived() external {
        if (!_attacking || msg.sender != address(ride.token())) return;
        _attacking = false;
        try ride.withdraw() {
            reentered = true;
        } catch (bytes memory err) {
            reentryError = err;
        }
    }
}
