import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { network } from "hardhat";
import { encodeErrorResult, getAddress, keccak256, stringToHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";

// Attacker tests asked by the course: each one plays someone trying to take money or a ride they have no right to.
describe("Attacks", async function () {
  const { viem } = await network.create();
  const [, passenger, driver, , treasury, stranger] = await viem.getWalletClients();
  const publicClient = await viem.getPublicClient();
  const CHAIN_ID = await publicClient.getChainId();

  const FARE = 20_000_000n;
  const NET = 18_000_000n;
  const MAX_WAIT = 7_000_000n;
  const LOCKED = FARE + MAX_WAIT;
  const ZONE = stringToHex("u09tv", { size: 5 });
  const SECRET_1 = stringToHex("secret of ride 1", { size: 32 });
  const SECRET_2 = stringToHex("secret of ride 2", { size: 32 });
  const voucherAccount = privateKeyToAccount(
    "0x1111111111111111111111111111111111111111111111111111111111111111",
  );
  const otherAccount = privateKeyToAccount(
    "0x2222222222222222222222222222222222222222222222222222222222222222",
  );
  const VOUCHER_KEY = voucherAccount.address;

  const config = {
    treasury: treasury.account.address,
    feeBps: 1_000,
    trancheBps: 500,
    minDriverNet: 9_000_000n,
    driverBond: 3_000_000n,
    cancelFee: 7_200_000n,
    waitFeePerMinute: 700_000n,
    acceptWindow: 5 * 60,
    freeCancelWindow: 2 * 60,
    freeWait: 2 * 60,
    noShowWait: 7 * 60,
    challengeWindow: 24 * 60 * 60,
    maxRideDuration: 3 * 60 * 60,
    maxEta: 20 * 60,
  };

  describe("reentrancy on withdraw", function () {
    it("a token hook cannot re-enter withdraw to be paid twice", async function () {
      const token = await viem.deployContract("HookToken");
      const ride = await viem.deployContract("Ride", [token.address, config]);
      const attacker = await viem.deployContract("ReentrantPassenger", [ride.address]);

      // An honest passenger's money sits in the same contract.
      await token.write.mint([passenger.account.address, LOCKED]);
      await token.write.approve([ride.address, LOCKED], { account: passenger.account });
      await ride.write.requestRide([FARE, NET, MAX_WAIT, keccak256(SECRET_1), ZONE, 8_000, VOUCHER_KEY], {
        account: passenger.account,
      });

      // The attacker orders and cancels: it is owed exactly LOCKED.
      await token.write.mint([attacker.address, LOCKED]);
      await attacker.write.request([FARE, NET, MAX_WAIT, keccak256(SECRET_2)]);
      await attacker.write.cancel([2n]);
      await token.write.setHook([attacker.address]);

      await attacker.write.attack();

      assert.equal(await attacker.read.reentered(), false);
      assert.equal(
        await attacker.read.reentryError(),
        encodeErrorResult({ abi: ride.abi, errorName: "ReentrancyGuardReentrantCall" }),
      );
      assert.equal(await token.read.balanceOf([attacker.address]), LOCKED);
      assert.equal(await ride.read.owed([attacker.address]), 0n);
      assert.equal(await token.read.balanceOf([ride.address]), LOCKED);
    });
  });

  describe("replayed pickup secret", function () {
    async function twoArrivedRides() {
      const usdc = await viem.deployContract("MockUSDC");
      const ride = await viem.deployContract("Ride", [usdc.address, config]);
      for (const wallet of [passenger, driver]) {
        await usdc.write.mint([wallet.account.address, 100_000_000n]);
        await usdc.write.approve([ride.address, 100_000_000n], { account: wallet.account });
      }
      for (const [id, secret] of [[1n, SECRET_1], [2n, SECRET_2]] as const) {
        await ride.write.requestRide([FARE, NET, MAX_WAIT, keccak256(secret), ZONE, 8_000, VOUCHER_KEY], {
          account: passenger.account,
        });
        await ride.write.acceptRide([id, 10 * 60], { account: driver.account });
        await ride.write.markArrived([id], { account: driver.account });
      }
      return ride;
    }

    it("a secret already revealed on chain cannot start the same ride again", async function () {
      const ride = await twoArrivedRides();
      await ride.write.startRide([1n, SECRET_1], { account: driver.account });

      await viem.assertions.revertWithCustomErrorWithArgs(
        ride.write.startRide([1n, SECRET_1], { account: driver.account }),
        ride,
        "WrongStatus",
        [3, 4],
      );
    });

    it("a secret revealed for one ride does not start another ride", async function () {
      const ride = await twoArrivedRides();
      await ride.write.startRide([1n, SECRET_1], { account: driver.account });

      await viem.assertions.revertWithCustomError(
        ride.write.startRide([2n, SECRET_1], { account: driver.account }),
        ride,
        "BadPickupSecret",
      );
    });

    it("someone who copies the secret from the mempool cannot start the ride", async function () {
      const ride = await twoArrivedRides();

      await viem.assertions.revertWithCustomErrorWithArgs(
        ride.write.startRide([1n, SECRET_1], { account: stranger.account }),
        ride,
        "NotDriver",
        [getAddress(stranger.account.address)],
      );
    });
  });

  describe("vouchers", function () {
    const VOUCHER_TYPES = {
      Voucher: [
        { name: "rideId", type: "uint256" },
        { name: "amount", type: "uint256" },
      ],
    } as const;

    function signVoucher(
      rideAddress: `0x${string}`,
      rideId: bigint,
      amount: bigint,
      options: {
        account?: typeof voucherAccount;
        chainId?: number;
        verifyingContract?: `0x${string}`;
      } = {},
    ) {
      return (options.account ?? voucherAccount).signTypedData({
        domain: {
          name: "Fairway",
          version: "1",
          chainId: options.chainId ?? CHAIN_ID,
          verifyingContract: options.verifyingContract ?? rideAddress,
        },
        types: VOUCHER_TYPES,
        primaryType: "Voucher",
        message: { rideId, amount },
      });
    }

    async function startedRide(ride: Awaited<ReturnType<typeof viem.deployContract>>, id = 1n) {
      await ride.write.requestRide([FARE, NET, MAX_WAIT, keccak256(SECRET_1), ZONE, 8_000, VOUCHER_KEY], {
        account: passenger.account,
      });
      await ride.write.acceptRide([id, 10 * 60], { account: driver.account });
      await ride.write.markArrived([id], { account: driver.account });
      await ride.write.startRide([id, SECRET_1], { account: driver.account });
    }

    async function deployedStartedRide() {
      const usdc = await viem.deployContract("MockUSDC");
      const ride = await viem.deployContract("Ride", [usdc.address, config]);
      for (const wallet of [passenger, driver]) {
        await usdc.write.mint([wallet.account.address, 100_000_000n]);
        await usdc.write.approve([ride.address, 100_000_000n], { account: wallet.account });
      }
      await startedRide(ride);
      return { usdc, ride };
    }

    it("a forged voucher does not settle a ride", async function () {
      const { ride } = await deployedStartedRide();
      const signature = await signVoucher(ride.address, 1n, FARE, { account: otherAccount });

      await viem.assertions.revertWithCustomError(
        ride.write.settle([1n, FARE, signature], { account: driver.account }),
        ride,
        "BadVoucher",
      );
      assert.equal((await ride.read.getRide([1n])).status, 4);
    });

    it("a voucher cannot be replayed on another ride or for another amount", async function () {
      const { ride } = await deployedStartedRide();
      const anotherRide = await signVoucher(ride.address, 2n, FARE);
      const anotherAmount = await signVoucher(ride.address, 1n, 19_000_000n);

      for (const signature of [anotherRide, anotherAmount]) {
        await viem.assertions.revertWithCustomError(
          ride.write.settle([1n, FARE, signature], { account: driver.account }),
          ride,
          "BadVoucher",
        );
      }
    });

    it("a voucher cannot be replayed on another contract", async function () {
      const { usdc, ride } = await deployedStartedRide();
      const otherRide = await viem.deployContract("Ride", [usdc.address, config]);
      await usdc.write.approve([otherRide.address, 100_000_000n], { account: passenger.account });
      await usdc.write.approve([otherRide.address, 100_000_000n], { account: driver.account });
      await startedRide(otherRide);
      const signature = await signVoucher(ride.address, 1n, FARE);

      await viem.assertions.revertWithCustomError(
        otherRide.write.settle([1n, FARE, signature], { account: driver.account }),
        otherRide,
        "BadVoucher",
      );
    });

    it("a voucher cannot be replayed on another chain", async function () {
      const { ride } = await deployedStartedRide();
      const signature = await signVoucher(ride.address, 1n, FARE, { chainId: CHAIN_ID + 1 });

      await viem.assertions.revertWithCustomError(
        ride.write.settle([1n, FARE, signature], { account: driver.account }),
        ride,
        "BadVoucher",
      );
    });

    it("a ride cannot be settled twice", async function () {
      const { ride } = await deployedStartedRide();
      const signature = await signVoucher(ride.address, 1n, FARE);
      await ride.write.settle([1n, FARE, signature], { account: driver.account });

      await viem.assertions.revertWithCustomErrorWithArgs(
        ride.write.settle([1n, FARE, signature], { account: driver.account }),
        ride,
        "WrongStatus",
        [4, 6],
      );
    });
  });
});
