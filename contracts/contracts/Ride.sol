// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title Fairway ride escrow
/// @notice Holds each ride's fare until the ride is settled, confirmed or timed out. No arbiter:
///         the passenger's app signs vouchers during the ride and the driver settles with the last one.
/// @dev See docs/contract-spec.md for the expected behaviour of every function.
contract Ride is ReentrancyGuard, EIP712 {
    using SafeERC20 for IERC20;

    enum Status {
        None,
        Requested,
        Accepted,
        Arrived,
        InProgress,
        Claimed,
        Completed,
        Cancelled
    }

    enum ClaimKind {
        None,
        NoShow
    }

    /// @dev Set once in the constructor; there is no setter.
    struct Config {
        address treasury;
        uint16 feeBps;
        uint16 trancheBps;
        uint256 minDriverNet;
        uint256 driverBond;
        uint256 cancelFee;
        uint256 waitFeePerMinute;
        uint32 acceptWindow;
        uint32 freeCancelWindow;
        uint32 freeWait;
        uint32 noShowWait;
        uint32 challengeWindow;
        uint32 maxRideDuration;
        uint32 maxEta;
    }

    /// @dev Field order packs the struct: requestRide writes 7 slots, the timestamps of a ride share one.
    struct RideData {
        address passenger;
        bytes5 pickupZone;
        address driver;
        Status status;
        ClaimKind claim;
        uint64 acceptedAt;
        uint256 fare;
        uint256 driverNet;
        uint256 maxWaitFee;
        uint256 waitFee;
        bytes32 pickupCommit;
        address voucherKey;
        uint64 requestedAt;
        uint32 distance;
        uint64 arriveDeadline;
        uint64 arrivedAt;
        uint64 startedAt;
        uint64 claimedAt;
    }

    uint16 public constant MAX_FEE_BPS = 1_500;
    bytes32 public constant VOUCHER_TYPEHASH = keccak256("Voucher(uint256 rideId,uint256 amount)");
    /// @dev Nobody holds this key: what is credited to it stays in the contract forever.
    address public constant BURN = 0x000000000000000000000000000000000000dEaD;

    IERC20 public immutable token;
    Config private _config;

    uint256 public rideCount;
    mapping(uint256 rideId => RideData) private _rides;
    mapping(address account => uint256) public owed;

    /// @dev pickupZone is a 5-character geohash (about 5 km), indexed so drivers can filter by zone.
    ///      voucherKey is the key the passenger's app uses to sign this ride's vouchers.
    event RideRequested(
        uint256 indexed rideId,
        address indexed passenger,
        bytes5 indexed pickupZone,
        uint256 fare,
        uint256 driverNet,
        uint256 maxWaitFee,
        uint32 distance,
        address voucherKey
    );
    event RideAccepted(uint256 indexed rideId, address indexed driver, uint64 arriveDeadline);
    event DriverArrived(uint256 indexed rideId, uint64 arrivedAt);
    event RideStarted(uint256 indexed rideId, uint64 startedAt);
    event RideCompleted(uint256 indexed rideId, uint256 toDriver, uint256 fee, uint256 refund);
    event RideCancelled(uint256 indexed rideId, address indexed by, uint256 toDriver, uint256 refund);
    event Claimed(uint256 indexed rideId, ClaimKind kind);
    event Withdrawn(address indexed account, uint256 amount);

    error ZeroAddress();
    error FeeTooHigh(uint16 feeBps);
    error BadTranche(uint16 trancheBps);
    error NetBelowMinimum(uint256 driverNet, uint256 minimum);
    error NetAboveFare(uint256 driverNet, uint256 fare);
    error WrongStatus(Status expected, Status actual);
    error WrongClaim(ClaimKind expected, ClaimKind actual);
    error NotPassenger(address caller);
    error NotDriver(address caller);
    error TooEarly(uint64 availableAt);
    error TooLate(uint64 deadline);
    error EtaTooLong(uint32 eta, uint32 maximum);
    error PassengerCannotAccept();
    error BadPickupSecret();
    error AmountAboveFare(uint256 amount, uint256 fare);
    error BadVoucher();
    error NothingOwed();
    error NotImplemented();

    constructor(IERC20 token_, Config memory config_) EIP712("Fairway", "1") {
        if (address(token_) == address(0) || config_.treasury == address(0)) revert ZeroAddress();
        if (config_.feeBps > MAX_FEE_BPS) revert FeeTooHigh(config_.feeBps);
        if (config_.trancheBps == 0 || config_.trancheBps > 10_000) revert BadTranche(config_.trancheBps);
        token = token_;
        _config = config_;
    }

    function getConfig() external view returns (Config memory) {
        return _config;
    }

    function getRide(uint256 rideId) external view returns (RideData memory) {
        return _rides[rideId];
    }

    // Passenger

    /// @param pickupZone 5-character geohash of the pickup area, never the exact address.
    /// @param distance Ride distance in metres, shown to drivers before they accept.
    /// @param voucherKey Address of the key created by the passenger's app for this ride only.
    function requestRide(
        uint256 fare,
        uint256 driverNet,
        uint256 maxWaitFee,
        bytes32 pickupCommit,
        bytes5 pickupZone,
        uint32 distance,
        address voucherKey
    ) external returns (uint256 rideId) {
        if (voucherKey == address(0)) revert ZeroAddress();
        Config storage c = _config;
        if (driverNet < c.minDriverNet) revert NetBelowMinimum(driverNet, c.minDriverNet);
        if (driverNet + _fee(fare) > fare) revert NetAboveFare(driverNet, fare);

        rideId = ++rideCount;
        RideData storage r = _rides[rideId];
        r.passenger = msg.sender;
        r.status = Status.Requested;
        r.fare = fare;
        r.driverNet = driverNet;
        r.maxWaitFee = maxWaitFee;
        r.pickupCommit = pickupCommit;
        r.voucherKey = voucherKey;
        r.pickupZone = pickupZone;
        r.distance = distance;
        r.requestedAt = uint64(block.timestamp);

        token.safeTransferFrom(msg.sender, address(this), fare + maxWaitFee);
        emit RideRequested(rideId, msg.sender, pickupZone, fare, driverNet, maxWaitFee, distance, voucherKey);
    }

    /// @notice Before acceptance the passenger gets everything back. After acceptance see _cancelAccepted.
    function cancel(uint256 rideId) external {
        RideData storage r = _rides[rideId];
        if (r.status == Status.Requested) return _cancelRequested(rideId, r);
        if (r.status == Status.Accepted) return _cancelAccepted(rideId, r);
        revert WrongStatus(Status.Requested, r.status);
    }

    /// @notice The passenger confirms the dropoff and pays the full fare in one transaction,
    /// e.g. when their app was closed during the ride. Credits as in _payCompleted.
    function confirmDropoff(uint256 rideId) external {
        RideData storage r = _rides[rideId];
        _requireStatus(r, Status.InProgress);
        if (msg.sender != r.passenger) revert NotPassenger(msg.sender);
        _settle(rideId, r, r.fare, Status.Completed);
    }

    // Driver

    /// @param eta Seconds the driver promises to reach the pickup in, capped by maxEta.
    function acceptRide(uint256 rideId, uint32 eta) external {
        RideData storage r = _rides[rideId];
        _requireStatus(r, Status.Requested);
        if (msg.sender == r.passenger) revert PassengerCannotAccept();
        Config storage c = _config;
        uint64 deadline = r.requestedAt + c.acceptWindow;
        if (block.timestamp >= deadline) revert TooLate(deadline);
        if (eta > c.maxEta) revert EtaTooLong(eta, c.maxEta);

        uint64 arriveDeadline = uint64(block.timestamp) + eta;
        r.driver = msg.sender;
        r.status = Status.Accepted;
        r.acceptedAt = uint64(block.timestamp);
        r.arriveDeadline = arriveDeadline;

        token.safeTransferFrom(msg.sender, address(this), c.driverBond);
        emit RideAccepted(rideId, msg.sender, arriveDeadline);
    }

    /// @dev Only the driver's word; inflated waiting time is bounded by maxWaitFee.
    function markArrived(uint256 rideId) external {
        RideData storage r = _rides[rideId];
        _requireStatus(r, Status.Accepted);
        if (msg.sender != r.driver) revert NotDriver(msg.sender);
        if (block.timestamp >= r.arriveDeadline) revert TooLate(r.arriveDeadline);

        r.status = Status.Arrived;
        r.arrivedAt = uint64(block.timestamp);
        emit DriverArrived(rideId, r.arrivedAt);
    }

    function startRide(uint256 rideId, bytes32 pickupSecret) external {
        RideData storage r = _rides[rideId];
        _requireStatus(r, Status.Arrived);
        if (msg.sender != r.driver) revert NotDriver(msg.sender);
        if (keccak256(abi.encode(pickupSecret)) != r.pickupCommit) revert BadPickupSecret();

        Config storage c = _config;
        uint256 waited = block.timestamp - r.arrivedAt;
        if (waited > c.freeWait) {
            uint256 fee = ((waited - c.freeWait) * c.waitFeePerMinute) / 60;
            r.waitFee = fee > r.maxWaitFee ? r.maxWaitFee : fee;
        }

        r.startedAt = uint64(block.timestamp);
        r.status = Status.InProgress;
        emit RideStarted(rideId, r.startedAt);
    }

    /// @notice Settle with the last cumulative voucher signed by the ride's voucher key.
    function settle(uint256 rideId, uint256 amount, bytes calldata signature) external {
        RideData storage r = _rides[rideId];
        _requireStatus(r, Status.InProgress);
        if (msg.sender != r.driver) revert NotDriver(msg.sender);
        if (amount > r.fare) revert AmountAboveFare(amount, r.fare);

        bytes32 structHash = keccak256(abi.encode(VOUCHER_TYPEHASH, rideId, amount));
        (address signer, ECDSA.RecoverError error,) =
            ECDSA.tryRecoverCalldata(_hashTypedDataV4(structHash), signature);
        if (error != ECDSA.RecoverError.NoError || signer != r.voucherKey) revert BadVoucher();

        _settle(rideId, r, amount, Status.Completed);
    }

    /// @notice The passenger never came: after noShowWait the driver claims the cancel fee.
    /// Nothing moves yet: the passenger can contest within challengeWindow, otherwise
    /// finalize pays it (_payNoShow). No waiting fee on top.
    function claimNoShow(uint256 rideId) external {
        RideData storage r = _rides[rideId];
        _requireStatus(r, Status.Arrived);
        if (msg.sender != r.driver) revert NotDriver(msg.sender);
        uint64 availableAt = r.arrivedAt + _config.noShowWait;
        if (block.timestamp < availableAt) revert TooEarly(availableAt);

        r.status = Status.Claimed;
        r.claim = ClaimKind.NoShow;
        r.claimedAt = uint64(block.timestamp);
        emit Claimed(rideId, ClaimKind.NoShow);
    }

    // Anyone, once a deadline has passed

    /// @notice No driver accepted within acceptWindow: anyone can close the ride, the passenger gets everything back.
    function expire(uint256 rideId) external {
        RideData storage r = _rides[rideId];
        _requireStatus(r, Status.Requested);
        uint64 deadline = r.requestedAt + _config.acceptWindow;
        if (block.timestamp < deadline) revert TooEarly(deadline);

        _refundRequested(rideId, r);
    }

    /// @notice The driver missed arriveDeadline: the passenger gets everything back plus the driver's bond.
    function driverLate(uint256 rideId) external {
        RideData storage r = _rides[rideId];
        _requireStatus(r, Status.Accepted);
        if (block.timestamp < r.arriveDeadline) revert TooEarly(r.arriveDeadline);

        uint256 refund = r.fare + r.maxWaitFee + _config.driverBond;
        r.status = Status.Cancelled;
        owed[r.passenger] += refund;
        emit RideCancelled(rideId, msg.sender, 0, refund);
    }

    /// @notice The driver never ended the ride: settle zero, charge the waiting fee and burn one tranche.
    function abandon(uint256 rideId) external {
        RideData storage r = _rides[rideId];
        _requireStatus(r, Status.InProgress);
        Config storage c = _config;
        uint64 availableAt = r.startedAt + c.maxRideDuration;
        if (block.timestamp < availableAt) revert TooEarly(availableAt);

        _settle(rideId, r, 0, Status.Cancelled);
    }

    /// @notice The passenger says they were at the pickup. No arbiter can tell who is right, so
    /// lying must not pay: the cancel fee and the driver's bond are burned, and the passenger
    /// gets the rest of what they locked. An absent passenger pays the cancel fee either way;
    /// a driver who invents a no-show loses the bond.
    function contestNoShow(uint256 rideId) external {
        RideData storage r = _rides[rideId];
        _requireStatus(r, Status.Claimed);
        if (r.claim != ClaimKind.NoShow) revert WrongClaim(ClaimKind.NoShow, r.claim);
        if (msg.sender != r.passenger) revert NotPassenger(msg.sender);
        Config storage c = _config;
        uint64 deadline = r.claimedAt + c.challengeWindow;
        if (block.timestamp >= deadline) revert TooLate(deadline);

        uint256 locked = r.fare + r.maxWaitFee;
        uint256 fee = c.cancelFee > locked ? locked : c.cancelFee;
        uint256 refund = locked - fee;
        r.status = Status.Cancelled;
        owed[BURN] += fee + c.driverBond;
        owed[r.passenger] += refund;
        emit RideCancelled(rideId, msg.sender, 0, refund);
    }

    /// @notice The claim was not contested within challengeWindow: it executes.
    function finalize(uint256 rideId) external {
        RideData storage r = _rides[rideId];
        _requireStatus(r, Status.Claimed);
        uint64 availableAt = r.claimedAt + _config.challengeWindow;
        if (block.timestamp < availableAt) revert TooEarly(availableAt);

        if (r.claim != ClaimKind.NoShow) revert WrongClaim(ClaimKind.NoShow, r.claim);
        _payNoShow(rideId, r);
    }

    // Internal

    function _cancelRequested(uint256 rideId, RideData storage r) private {
        if (msg.sender != r.passenger) revert NotPassenger(msg.sender);
        _refundRequested(rideId, r);
    }

    /// @dev Passenger: free within freeCancelWindow, then cancelFee to the driver; bond back either way.
    /// Driver: the passenger gets everything back plus the bond.
    function _cancelAccepted(uint256 rideId, RideData storage r) private {
        Config storage c = _config;
        uint256 locked = r.fare + r.maxWaitFee;
        uint256 toDriver = 0;
        uint256 refund = 0;
        if (msg.sender == r.driver) {
            refund = locked + c.driverBond;
        } else if (msg.sender == r.passenger) {
            uint256 fee = block.timestamp < r.acceptedAt + c.freeCancelWindow ? 0 : c.cancelFee;
            if (fee > locked) fee = locked;
            refund = locked - fee;
            toDriver = fee + c.driverBond;
            owed[r.driver] += toDriver;
        } else {
            revert NotPassenger(msg.sender);
        }
        r.status = Status.Cancelled;
        owed[r.passenger] += refund;
        emit RideCancelled(rideId, msg.sender, toDriver, refund);
    }

    /// @dev Nothing was locked but the passenger's fare + maxWaitFee: all of it goes back.
    function _refundRequested(uint256 rideId, RideData storage r) private {
        uint256 refund = r.fare + r.maxWaitFee;
        r.status = Status.Cancelled;
        owed[r.passenger] += refund;
        emit RideCancelled(rideId, msg.sender, 0, refund);
    }

    /// @dev Shared by settle, confirmDropoff and abandon. Only integer shares of the fare move;
    /// rounding dust stays with the passenger, so every credit is conserved.
    function _settle(uint256 rideId, RideData storage r, uint256 amount, Status finalStatus) private {
        uint256 fee = _fee(r.fare);
        uint256 driverFare = _share(r.driverNet, amount, r.fare);
        uint256 feeShare = _share(fee, amount, r.fare);
        uint256 burned = amount < r.fare
            ? Math.min(Math.mulDiv(r.fare, _config.trancheBps, 10_000), r.fare - amount)
            : 0;
        uint256 toDriver = driverFare + r.waitFee + _config.driverBond;
        uint256 refund = r.fare + r.maxWaitFee - driverFare - r.waitFee - feeShare - burned;

        r.status = finalStatus;
        owed[r.driver] += toDriver;
        owed[_config.treasury] += feeShare;
        owed[BURN] += burned;
        owed[r.passenger] += refund;
        if (finalStatus == Status.Completed) emit RideCompleted(rideId, toDriver, feeShare, refund);
        else emit RideCancelled(rideId, msg.sender, toDriver, refund);
    }

    /// @dev Driver: cancelFee (capped at what is locked) + bond. Passenger: the rest.
    function _payNoShow(uint256 rideId, RideData storage r) private {
        uint256 locked = r.fare + r.maxWaitFee;
        uint256 fee = _config.cancelFee > locked ? locked : _config.cancelFee;
        uint256 toDriver = fee + _config.driverBond;
        uint256 refund = locked - fee;
        r.status = Status.Cancelled;
        owed[r.driver] += toDriver;
        owed[r.passenger] += refund;
        emit RideCancelled(rideId, msg.sender, toDriver, refund);
    }

    function _requireStatus(RideData storage r, Status expected) private view {
        if (r.status != expected) revert WrongStatus(expected, r.status);
    }

    function _fee(uint256 fare) private view returns (uint256) {
        return (fare * _config.feeBps) / 10_000;
    }

    function _share(uint256 value, uint256 amount, uint256 fare) private pure returns (uint256) {
        return fare == 0 ? 0 : Math.mulDiv(value, amount, fare);
    }

    // Payouts

    function withdraw() external nonReentrant {
        uint256 amount = owed[msg.sender];
        if (amount == 0) revert NothingOwed();
        owed[msg.sender] = 0;
        token.safeTransfer(msg.sender, amount);
        emit Withdrawn(msg.sender, amount);
    }
}
