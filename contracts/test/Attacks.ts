import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { network } from "hardhat";
import { encodeErrorResult, getAddress, keccak256, stringToHex } from "viem";

// Attacker tests asked by the course: each one plays someone trying to take money or a ride they have no right to.
describe("Attacks", async function () {
  const { viem } = await network.create();
  const [, passenger, driver, , treasury, stranger] = await viem.getWalletClients();

  const FARE = 20_000_000n;
  const NET = 18_000_000n;
  const MAX_WAIT = 7_000_000n;
  const LOCKED = FARE + MAX_WAIT;
  const ZONE = stringToHex("u09tv", { size: 5 });
  const SECRET_1 = stringToHex("secret of ride 1", { size: 32 });
  const SECRET_2 = stringToHex("secret of ride 2", { size: 32 });
  const VOUCHER_KEY = getAddress("0x00000000000000000000000000000000000fa120");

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
    it.todo("a forged voucher does not settle a ride (needs settle, #23)");
    it.todo("a voucher signed for one ride does not settle another (needs settle, #23)");
    it.todo("a ride cannot be settled twice (needs settle, #23)");
  });
});
