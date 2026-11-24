import {
  BaseError,
  ChainMismatchError,
  ContractFunctionRevertedError,
  InsufficientFundsError,
  UserRejectedRequestError,
  formatUnits,
} from "viem";
import { rideAbi } from "./ride.abi";
import { STATUS } from "./ride";

type RideErrorName = Extract<(typeof rideAbi)[number], { type: "error" }>["name"];

const usdc = (value: unknown) => `${formatUnits(BigInt(value as bigint), 6)} USDC`;
const time = (value: unknown) =>
  new Date(Number(value) * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const status = (value: unknown) => STATUS[Number(value)] ?? `status ${String(value)}`;

/**
 * One sentence per custom error of Ride.sol. Typed against the ABI: when the
 * contract gains an error, TypeScript fails here until it has a sentence.
 */
const RIDE_ERRORS: Record<RideErrorName, (args: readonly unknown[]) => string> = {
  AmountAboveFare: () => "The signed payment is above this ride’s fare.",
  BadVoucher: () => "This payment voucher is invalid for the ride, contract or network.",
  InvalidShortString: () => "The contract metadata is invalid.",
  StringTooLong: () => "The contract metadata is too long.",
  BadPickupSecret: () => "Wrong pickup secret: scan the passenger's QR code again.",
  BadTranche: ([trancheBps]) => `A tranche of ${Number(trancheBps) / 100}% of the fare is not allowed.`,
  EtaTooLong: ([, maximum]) => `ETA too long: ${Number(maximum) / 60} minutes at most.`,
  FeeTooHigh: ([feeBps]) => `Platform fee of ${Number(feeBps) / 100}% is above the 15% cap.`,
  NetAboveFare: ([driverNet, fare]) =>
    `The driver cannot earn ${usdc(driverNet)} on a ${usdc(fare)} fare once the platform fee is taken.`,
  NetBelowMinimum: ([driverNet, minimum]) =>
    `The driver would earn ${usdc(driverNet)}, below the ${usdc(minimum)} minimum per ride.`,
  NotDriver: () => "Only the driver who accepted this ride can do this.",
  NotImplemented: () => "This action is not available in this version of the contract yet.",
  NotPassenger: () => "Only the passenger who ordered this ride can do this.",
  NothingOwed: () => "Nothing to withdraw: this account is owed 0 USDC.",
  PassengerCannotAccept: () => "You cannot accept your own ride.",
  ReentrancyGuardReentrantCall: () => "The contract refused a nested call.",
  SafeERC20FailedOperation: () => "The USDC transfer failed.",
  TooEarly: ([availableAt]) => `Too early: available at ${time(availableAt)}.`,
  TooLate: ([deadline]) => `Too late: the deadline was ${time(deadline)}.`,
  WrongClaim: () => "This ride has no no-show claim to execute or contest.",
  WrongStatus: ([expected, actual]) =>
    Number(actual) === 0
      ? "This ride does not exist."
      : `This ride is ${status(actual)}; this action needs it to be ${status(expected)}.`,
  ZeroAddress: () => "An address is missing in the contract settings.",
};

// The token's own errors are not in Ride's ABI: OpenZeppelin ERC20 (MockUSDC) by selector,
// Circle's USDC by revert string.
const TOKEN_ERRORS: Record<string, string> = {
  "0xe450d38c": "Not enough USDC in your wallet.",
  "0xfb8f41b2": "USDC spending is not approved for this amount.",
};

export function isRejection(error: unknown): boolean {
  return error instanceof BaseError && error.walk((e) => e instanceof UserRejectedRequestError) !== null;
}

/** A sentence a user understands, for any error thrown while sending a transaction. */
export function explain(error: unknown): string {
  if (!(error instanceof BaseError)) return error instanceof Error ? error.message : String(error);

  const reverted = error.walk((e) => e instanceof ContractFunctionRevertedError);
  if (reverted instanceof ContractFunctionRevertedError) {
    const name = reverted.data?.errorName;
    if (name && name in RIDE_ERRORS) return RIDE_ERRORS[name as RideErrorName](reverted.data?.args ?? []);
    if (reverted.signature && TOKEN_ERRORS[reverted.signature]) return TOKEN_ERRORS[reverted.signature];
    if (reverted.reason?.includes("exceeds balance")) return TOKEN_ERRORS["0xe450d38c"];
    if (reverted.reason?.includes("exceeds allowance")) return TOKEN_ERRORS["0xfb8f41b2"];
    if (reverted.reason) return reverted.reason;
  }
  if (error.walk((e) => e instanceof InsufficientFundsError)) return "Not enough ETH to pay the network fee.";
  if (error.walk((e) => e instanceof ChainMismatchError)) return "Your wallet is on another network.";
  return error.shortMessage;
}
