import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { network } from "hardhat";
import { getAddress, keccak256, stringToHex, zeroAddress, zeroHash } from "viem";
import { privateKeyToAccount } from "viem/accounts";

// Real-world defaults from docs/contract-spec.md (6-decimal amounts, seconds).
function config(treasury: `0x${string}`) {
  return {
    treasury,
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
}

describe("Ride", async function () {
  const { viem, networkHelpers } = await network.create();
  const [deployer, passenger, driver, , treasury, stranger] = await viem.getWalletClients();
  const publicClient = await viem.getPublicClient();
  const CHAIN_ID = await publicClient.getChainId();

  // Running example from the issues: fare 20, max waiting fee 7, so 27 locked; fee 2, driver net 18.
  const FARE = 20_000_000n;
  const NET = 18_000_000n;
  const MAX_WAIT = 7_000_000n;
  const ZONE = stringToHex("u09tv", { size: 5 });
  const DISTANCE = 8_000;
  const BOND = 3_000_000n;
  const ETA = 10 * 60;
  const ACCEPT_WINDOW = 5 * 60;
  const FREE_CANCEL = 2 * 60;
  const CANCEL_FEE = 7_200_000n;
  const REQUESTED = 1;
  const ACCEPTED = 2;
  const ARRIVED = 3;
  const IN_PROGRESS = 4;
  const CLAIMED = 5;
  const COMPLETED = 6;
  const CANCELLED = 7;
  const PICKUP_SECRET = stringToHex("pickup secret", { size: 32 });
  const WRONG_PICKUP_SECRET = stringToHex("wrong pickup secret", { size: 32 });
  const COMMIT = keccak256(PICKUP_SECRET);
  const voucherAccount = privateKeyToAccount(
    "0x1111111111111111111111111111111111111111111111111111111111111111",
  );
  const otherAccount = privateKeyToAccount(
    "0x2222222222222222222222222222222222222222222222222222222222222222",
  );
  const VOUCHER_KEY = voucherAccount.address;
  const CLAIM_NO_SHOW = 1;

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

  async function deploy(overrides: Partial<ReturnType<typeof config>> = {}) {
    const usdc = await viem.deployContract("MockUSDC");
    const ride = await viem.deployContract("Ride", [
      usdc.address,
      { ...config(treasury.account.address), ...overrides },
    ]);
    return { usdc, ride };
  }

  async function deployFunded() {
    const { usdc, ride } = await deploy();
    await usdc.write.mint([passenger.account.address, 100_000_000n]);
    await usdc.write.approve([ride.address, 100_000_000n], { account: passenger.account });
    await usdc.write.mint([driver.account.address, 100_000_000n]);
    await usdc.write.approve([ride.address, 100_000_000n], { account: driver.account });
    return { usdc, ride };
  }

  function request(ride: Awaited<ReturnType<typeof deploy>>["ride"], driverNet = NET) {
    return ride.write.requestRide([FARE, driverNet, MAX_WAIT, COMMIT, ZONE, DISTANCE, VOUCHER_KEY], {
      account: passenger.account,
    });
  }

  function accept(ride: Awaited<ReturnType<typeof deploy>>["ride"], account = driver.account, eta = ETA) {
    return ride.write.acceptRide([1n, eta], { account });
  }

  // Started after 5 min of waiting, so waitFee is 2.1 USDC.
  async function inProgress() {
    const deployed = await deployFunded();
    await request(deployed.ride);
    await accept(deployed.ride);
    await deployed.ride.write.markArrived([1n], { account: driver.account });
    const { arrivedAt } = await deployed.ride.read.getRide([1n]);
    await networkHelpers.time.setNextBlockTimestamp(BigInt(arrivedAt) + 5n * 60n);
    await deployed.ride.write.startRide([1n, PICKUP_SECRET], { account: driver.account });
    const { startedAt } = await deployed.ride.read.getRide([1n]);
    return { ...deployed, startedAt: BigInt(startedAt) };
  }

  async function inProgressWithoutWait() {
    const deployed = await deployFunded();
    await request(deployed.ride);
    await accept(deployed.ride);
    await deployed.ride.write.markArrived([1n], { account: driver.account });
    await deployed.ride.write.startRide([1n, PICKUP_SECRET], { account: driver.account });
    return deployed;
  }

  describe("deployment", function () {
    it("stores the token and the config", async function () {
      const { usdc, ride } = await deploy();
      assert.equal(await ride.read.token(), getAddress(usdc.address));
      const stored = await ride.read.getConfig();
      assert.equal(stored.treasury, getAddress(treasury.account.address));
      assert.equal(stored.feeBps, 1_000);
      assert.equal(stored.trancheBps, 500);
      assert.equal(stored.minDriverNet, 9_000_000n);
    });

    it("rejects a fee above the cap", async function () {
      const usdc = await viem.deployContract("MockUSDC");
      await assert.rejects(
        viem.deployContract("Ride", [
          usdc.address,
          { ...config(treasury.account.address), feeBps: 1_501 },
        ]),
        /FeeTooHigh/,
      );
    });

    it("rejects a zero treasury", async function () {
      const usdc = await viem.deployContract("MockUSDC");
      await assert.rejects(viem.deployContract("Ride", [usdc.address, config(zeroAddress)]), /ZeroAddress/);
    });

    it("rejects a trancheBps of 0 or above 100%", async function () {
      const usdc = await viem.deployContract("MockUSDC");
      for (const trancheBps of [0, 10_001]) {
        await assert.rejects(
          viem.deployContract("Ride", [usdc.address, { ...config(treasury.account.address), trancheBps }]),
          /BadTranche/,
        );
      }
    });
  });

  describe("withdraw", function () {
    it("reverts when nothing is owed", async function () {
      const { ride } = await deploy();
      await viem.assertions.revertWithCustomError(
        ride.write.withdraw({ account: deployer.account }),
        ride,
        "NothingOwed",
      );
    });
  });

  // One todo per rule in docs/contract-spec.md. Replace each with a real test when the function is written.
  describe("request", function () {
    it("locks fare + maxWaitFee and emits RideRequested", async function () {
      const { usdc, ride } = await deployFunded();
      await viem.assertions.emitWithArgs(request(ride), ride, "RideRequested", [
        1n,
        getAddress(passenger.account.address),
        ZONE,
        FARE,
        NET,
        MAX_WAIT,
        DISTANCE,
        VOUCHER_KEY,
      ]);
      assert.equal(await usdc.read.balanceOf([ride.address]), FARE + MAX_WAIT);
      assert.equal(await usdc.read.balanceOf([passenger.account.address]), 100_000_000n - FARE - MAX_WAIT);
    });

    it("stores the ride as Requested with its zone and distance", async function () {
      const { ride } = await deployFunded();
      await request(ride);
      const r = await ride.read.getRide([1n]);
      assert.equal(r.passenger, getAddress(passenger.account.address));
      assert.equal(r.status, 1);
      assert.equal(r.fare, FARE);
      assert.equal(r.driverNet, NET);
      assert.equal(r.maxWaitFee, MAX_WAIT);
      assert.equal(r.pickupCommit, COMMIT);
      assert.equal(r.pickupZone, ZONE);
      assert.equal(r.distance, DISTANCE);
      assert.equal(await ride.read.rideCount(), 1n);
    });

    it("requestRide stores the voucher key", async function () {
      const { ride } = await deployFunded();
      await request(ride);
      assert.equal((await ride.read.getRide([1n])).voucherKey, VOUCHER_KEY);
    });

    it("rejects a zero voucher key", async function () {
      const { ride } = await deployFunded();
      await viem.assertions.revertWithCustomError(
        ride.write.requestRide([FARE, NET, MAX_WAIT, COMMIT, ZONE, DISTANCE, zeroAddress], {
          account: passenger.account,
        }),
        ride,
        "ZeroAddress",
      );
    });

    it("rejects driverNet below minDriverNet", async function () {
      const { ride } = await deployFunded();
      await viem.assertions.revertWithCustomErrorWithArgs(request(ride, 8_000_000n), ride, "NetBelowMinimum", [
        8_000_000n,
        9_000_000n,
      ]);
    });

    it("rejects driverNet above what the fee leaves", async function () {
      const { ride } = await deployFunded();
      await viem.assertions.revertWithCustomErrorWithArgs(request(ride, 19_000_000n), ride, "NetAboveFare", [
        19_000_000n,
        FARE,
      ]);
    });

    it("reverts without USDC allowance", async function () {
      const { usdc, ride } = await deploy();
      await usdc.write.mint([passenger.account.address, 100_000_000n]);
      await assert.rejects(request(ride), /ERC20InsufficientAllowance/);
    });

    it("passenger can cancel for a full refund before acceptance", async function () {
      const { ride } = await deployFunded();
      await request(ride);

      await viem.assertions.emitWithArgs(
        ride.write.cancel([1n], { account: passenger.account }),
        ride,
        "RideCancelled",
        [1n, getAddress(passenger.account.address), 0n, FARE + MAX_WAIT],
      );
      assert.equal(await ride.read.owed([passenger.account.address]), FARE + MAX_WAIT);
      assert.equal((await ride.read.getRide([1n])).status, CANCELLED);
    });

    it("only the passenger can cancel before acceptance", async function () {
      const { ride } = await deployFunded();
      await request(ride);

      await viem.assertions.revertWithCustomErrorWithArgs(
        ride.write.cancel([1n], { account: stranger.account }),
        ride,
        "NotPassenger",
        [getAddress(stranger.account.address)],
      );
    });

    it("a cancelled ride cannot be cancelled again", async function () {
      const { ride } = await deployFunded();
      await request(ride);
      await ride.write.cancel([1n], { account: passenger.account });

      await viem.assertions.revertWithCustomErrorWithArgs(
        ride.write.cancel([1n], { account: passenger.account }),
        ride,
        "WrongStatus",
        [REQUESTED, CANCELLED],
      );
    });

    it("the passenger withdraws the refund after cancelling", async function () {
      const { usdc, ride } = await deployFunded();
      await request(ride);
      await ride.write.cancel([1n], { account: passenger.account });

      await ride.write.withdraw({ account: passenger.account });

      assert.equal(await usdc.read.balanceOf([passenger.account.address]), 100_000_000n);
      assert.equal(await usdc.read.balanceOf([ride.address]), 0n);
      assert.equal(await ride.read.owed([passenger.account.address]), 0n);
    });

    it("anyone can expire an unaccepted ride after acceptWindow", async function () {
      const { ride } = await deployFunded();
      await request(ride);
      const { requestedAt } = await ride.read.getRide([1n]);
      await networkHelpers.time.setNextBlockTimestamp(BigInt(requestedAt) + BigInt(ACCEPT_WINDOW));

      await viem.assertions.emitWithArgs(
        ride.write.expire([1n], { account: stranger.account }),
        ride,
        "RideCancelled",
        [1n, getAddress(stranger.account.address), 0n, FARE + MAX_WAIT],
      );
      assert.equal(await ride.read.owed([passenger.account.address]), FARE + MAX_WAIT);
      assert.equal(await ride.read.owed([stranger.account.address]), 0n);
      assert.equal((await ride.read.getRide([1n])).status, CANCELLED);
    });

    it("expire one second before the window ends reverts TooEarly", async function () {
      const { ride } = await deployFunded();
      await request(ride);
      const { requestedAt } = await ride.read.getRide([1n]);
      const deadline = BigInt(requestedAt) + BigInt(ACCEPT_WINDOW);
      await networkHelpers.time.setNextBlockTimestamp(deadline - 1n);

      await viem.assertions.revertWithCustomErrorWithArgs(
        ride.write.expire([1n], { account: stranger.account }),
        ride,
        "TooEarly",
        [deadline],
      );
    });

    it("an accepted ride cannot expire", async function () {
      const { ride } = await deployFunded();
      await request(ride);
      await accept(ride);
      const { requestedAt } = await ride.read.getRide([1n]);
      await networkHelpers.time.setNextBlockTimestamp(BigInt(requestedAt) + BigInt(ACCEPT_WINDOW));

      await viem.assertions.revertWithCustomErrorWithArgs(
        ride.write.expire([1n], { account: stranger.account }),
        ride,
        "WrongStatus",
        [REQUESTED, ACCEPTED],
      );
    });

    it("an expired ride can no longer be accepted", async function () {
      const { ride } = await deployFunded();
      await request(ride);
      const { requestedAt } = await ride.read.getRide([1n]);
      await networkHelpers.time.setNextBlockTimestamp(BigInt(requestedAt) + BigInt(ACCEPT_WINDOW));
      await ride.write.expire([1n], { account: stranger.account });

      await viem.assertions.revertWithCustomErrorWithArgs(accept(ride), ride, "WrongStatus", [REQUESTED, CANCELLED]);
    });
  });

  describe("accept and arrival", function () {
    it("driver accepts and posts the bond", async function () {
      const { usdc, ride } = await deployFunded();
      await request(ride);
      const now = BigInt(await networkHelpers.time.latest()) + 1n;
      await networkHelpers.time.setNextBlockTimestamp(now);
      await viem.assertions.emitWithArgs(accept(ride), ride, "RideAccepted", [
        1n,
        getAddress(driver.account.address),
        now + BigInt(ETA),
      ]);
      const r = await ride.read.getRide([1n]);
      assert.equal(r.status, ACCEPTED);
      assert.equal(r.driver, getAddress(driver.account.address));
      assert.equal(r.acceptedAt, now);
      assert.equal(await usdc.read.balanceOf([ride.address]), FARE + MAX_WAIT + BOND);
    });

    it("the passenger cannot accept their own ride", async function () {
      const { ride } = await deployFunded();
      await request(ride);
      await viem.assertions.revertWithCustomError(accept(ride, passenger.account), ride, "PassengerCannotAccept");
    });

    it("cannot accept after acceptWindow", async function () {
      const { ride } = await deployFunded();
      await request(ride);
      const deadline = BigInt((await ride.read.getRide([1n])).requestedAt) + BigInt(ACCEPT_WINDOW);
      await networkHelpers.time.setNextBlockTimestamp(deadline);
      await viem.assertions.revertWithCustomErrorWithArgs(accept(ride), ride, "TooLate", [deadline]);
    });

    it("rejects an eta above maxEta", async function () {
      const { ride } = await deployFunded();
      await request(ride);
      await viem.assertions.revertWithCustomErrorWithArgs(accept(ride, driver.account, 20 * 60 + 1), ride, "EtaTooLong", [
        20 * 60 + 1,
        20 * 60,
      ]);
    });

    it("a ride can only be accepted once", async function () {
      const { ride } = await deployFunded();
      await request(ride);
      await accept(ride);
      await viem.assertions.revertWithCustomErrorWithArgs(accept(ride, deployer.account), ride, "WrongStatus", [
        1,
        ACCEPTED,
      ]);
    });

    it("cannot accept a ride that does not exist", async function () {
      const { ride } = await deployFunded();
      await viem.assertions.revertWithCustomErrorWithArgs(accept(ride), ride, "WrongStatus", [1, 0]);
    });
    it("passenger cancels inside freeCancelWindow: full refund, bond back", async function () {
      const { ride } = await deployFunded();
      await request(ride);
      await accept(ride);
      await viem.assertions.emitWithArgs(ride.write.cancel([1n], { account: passenger.account }), ride, "RideCancelled", [
        1n,
        getAddress(passenger.account.address),
        BOND,
        FARE + MAX_WAIT,
      ]);
      assert.equal((await ride.read.getRide([1n])).status, CANCELLED);
      assert.equal(await ride.read.owed([passenger.account.address]), FARE + MAX_WAIT);
      assert.equal(await ride.read.owed([driver.account.address]), BOND);
    });

    it("passenger cancels after freeCancelWindow: cancelFee to driver", async function () {
      const { ride } = await deployFunded();
      await request(ride);
      await accept(ride);
      const { acceptedAt } = await ride.read.getRide([1n]);
      await networkHelpers.time.setNextBlockTimestamp(BigInt(acceptedAt) + BigInt(FREE_CANCEL));
      await ride.write.cancel([1n], { account: passenger.account });
      assert.equal(await ride.read.owed([passenger.account.address]), FARE + MAX_WAIT - CANCEL_FEE);
      assert.equal(await ride.read.owed([driver.account.address]), CANCEL_FEE + BOND);
    });

    it("driver cancels after accepting: refund + bond to passenger", async function () {
      const { ride } = await deployFunded();
      await request(ride);
      await accept(ride);
      await viem.assertions.emitWithArgs(ride.write.cancel([1n], { account: driver.account }), ride, "RideCancelled", [
        1n,
        getAddress(driver.account.address),
        0n,
        FARE + MAX_WAIT + BOND,
      ]);
      assert.equal(await ride.read.owed([passenger.account.address]), FARE + MAX_WAIT + BOND);
      assert.equal(await ride.read.owed([driver.account.address]), 0n);
    });

    it("a stranger cannot cancel an accepted ride", async function () {
      const { ride } = await deployFunded();
      await request(ride);
      await accept(ride);
      await viem.assertions.revertWithCustomErrorWithArgs(
        ride.write.cancel([1n], { account: stranger.account }),
        ride,
        "NotPassenger",
        [getAddress(stranger.account.address)],
      );
    });

    it("an arrived ride cannot be cancelled", async function () {
      const { ride } = await deployFunded();
      await request(ride);
      await accept(ride);
      await ride.write.markArrived([1n], { account: driver.account });
      await viem.assertions.revertWithCustomErrorWithArgs(
        ride.write.cancel([1n], { account: passenger.account }),
        ride,
        "WrongStatus",
        [REQUESTED, ARRIVED],
      );
    });
    async function accepted() {
      const deployed = await deployFunded();
      await request(deployed.ride);
      await accept(deployed.ride);
      const { arriveDeadline } = await deployed.ride.read.getRide([1n]);
      return { ...deployed, arriveDeadline: BigInt(arriveDeadline) };
    }

    it("driver marks arrival before arriveDeadline", async function () {
      const { ride, arriveDeadline } = await accepted();
      await networkHelpers.time.setNextBlockTimestamp(arriveDeadline - 1n);
      await viem.assertions.emitWithArgs(
        ride.write.markArrived([1n], { account: driver.account }),
        ride,
        "DriverArrived",
        [1n, arriveDeadline - 1n],
      );
      const r = await ride.read.getRide([1n]);
      assert.equal(r.status, ARRIVED);
      assert.equal(r.arrivedAt, arriveDeadline - 1n);
    });

    it("only the driver can markArrived", async function () {
      const { ride } = await accepted();
      await viem.assertions.revertWithCustomErrorWithArgs(
        ride.write.markArrived([1n], { account: passenger.account }),
        ride,
        "NotDriver",
        [getAddress(passenger.account.address)],
      );
    });

    it("markArrived at or after arriveDeadline reverts TooLate", async function () {
      const { ride, arriveDeadline } = await accepted();
      await networkHelpers.time.setNextBlockTimestamp(arriveDeadline);
      await viem.assertions.revertWithCustomErrorWithArgs(
        ride.write.markArrived([1n], { account: driver.account }),
        ride,
        "TooLate",
        [arriveDeadline],
      );
    });

    it("markArrived before acceptance reverts WrongStatus", async function () {
      const { ride } = await deployFunded();
      await request(ride);
      await viem.assertions.revertWithCustomErrorWithArgs(
        ride.write.markArrived([1n], { account: driver.account }),
        ride,
        "WrongStatus",
        [ACCEPTED, 1],
      );
    });

    it("anyone triggers driverLate after arriveDeadline: refund + bond to passenger", async function () {
      const { ride, arriveDeadline } = await accepted();
      await networkHelpers.time.setNextBlockTimestamp(arriveDeadline);
      await viem.assertions.emitWithArgs(
        ride.write.driverLate([1n], { account: stranger.account }),
        ride,
        "RideCancelled",
        [1n, getAddress(stranger.account.address), 0n, FARE + MAX_WAIT + BOND],
      );
      assert.equal(await ride.read.owed([passenger.account.address]), FARE + MAX_WAIT + BOND);
      assert.equal(await ride.read.owed([driver.account.address]), 0n);
      assert.equal((await ride.read.getRide([1n])).status, CANCELLED);
    });

    it("driverLate before arriveDeadline reverts TooEarly", async function () {
      const { ride, arriveDeadline } = await accepted();
      await networkHelpers.time.setNextBlockTimestamp(arriveDeadline - 1n);
      await viem.assertions.revertWithCustomErrorWithArgs(
        ride.write.driverLate([1n], { account: stranger.account }),
        ride,
        "TooEarly",
        [arriveDeadline],
      );
    });

    it("driverLate after the driver arrived reverts WrongStatus", async function () {
      const { ride, arriveDeadline } = await accepted();
      await ride.write.markArrived([1n], { account: driver.account });
      await networkHelpers.time.setNextBlockTimestamp(arriveDeadline);
      await viem.assertions.revertWithCustomErrorWithArgs(
        ride.write.driverLate([1n], { account: stranger.account }),
        ride,
        "WrongStatus",
        [ACCEPTED, ARRIVED],
      );
    });
  });

  describe("pickup", function () {
    async function arrived() {
      const deployed = await deployFunded();
      await request(deployed.ride);
      await accept(deployed.ride);
      await deployed.ride.write.markArrived([1n], { account: driver.account });
      const { arrivedAt } = await deployed.ride.read.getRide([1n]);
      return { ...deployed, arrivedAt: BigInt(arrivedAt) };
    }

    function startRide(ride: Awaited<ReturnType<typeof deploy>>["ride"], account = driver.account) {
      return ride.write.startRide([1n, PICKUP_SECRET], { account });
    }

    it("startRide with the right secret moves to InProgress and charges waiting time", async function () {
      const { ride, arrivedAt } = await arrived();
      const startedAt = arrivedAt + 5n * 60n;
      await networkHelpers.time.setNextBlockTimestamp(startedAt);

      await viem.assertions.emitWithArgs(startRide(ride), ride, "RideStarted", [1n, startedAt]);

      const r = await ride.read.getRide([1n]);
      assert.equal(r.status, IN_PROGRESS);
      assert.equal(r.startedAt, startedAt);
      assert.equal(r.waitFee, 2_100_000n);
    });

    it("startRide within freeWait records no waiting fee", async function () {
      const { ride, arrivedAt } = await arrived();
      const { freeWait } = await ride.read.getConfig();
      await networkHelpers.time.setNextBlockTimestamp(arrivedAt + BigInt(freeWait));

      await startRide(ride);

      assert.equal((await ride.read.getRide([1n])).waitFee, 0n);
    });

    it("startRide with a wrong secret reverts BadPickupSecret", async function () {
      const { ride } = await arrived();

      await viem.assertions.revertWithCustomError(
        ride.write.startRide([1n, WRONG_PICKUP_SECRET], { account: driver.account }),
        ride,
        "BadPickupSecret",
      );
      assert.equal((await ride.read.getRide([1n])).status, ARRIVED);
    });

    it("only the driver can startRide", async function () {
      const { ride } = await arrived();

      await viem.assertions.revertWithCustomErrorWithArgs(
        startRide(ride, passenger.account),
        ride,
        "NotDriver",
        [getAddress(passenger.account.address)],
      );
    });

    it("startRide before arrival reverts WrongStatus", async function () {
      const { ride } = await deployFunded();
      await request(ride);
      await accept(ride);

      await viem.assertions.revertWithCustomErrorWithArgs(
        startRide(ride),
        ride,
        "WrongStatus",
        [ARRIVED, ACCEPTED],
      );
    });

    it("waiting fee is capped at maxWaitFee", async function () {
      const { ride, arrivedAt } = await arrived();
      // 30 min waited: 28 paid minutes would be 19.60 USDC, the cap keeps it at 7.
      await networkHelpers.time.setNextBlockTimestamp(arrivedAt + 30n * 60n);

      await startRide(ride);

      assert.equal((await ride.read.getRide([1n])).waitFee, MAX_WAIT);
    });

    // The driver has waited noShowWait and claims the cancel fee.
    async function noShowClaimed() {
      const deployed = await arrived();
      const { noShowWait } = await deployed.ride.read.getConfig();
      await networkHelpers.time.setNextBlockTimestamp(deployed.arrivedAt + BigInt(noShowWait));
      await deployed.ride.write.claimNoShow([1n], { account: driver.account });
      const { claimedAt } = await deployed.ride.read.getRide([1n]);
      return { ...deployed, claimedAt: BigInt(claimedAt) };
    }

    it("claimNoShow only after arrivedAt + noShowWait", async function () {
      const { ride, arrivedAt } = await arrived();
      const { noShowWait } = await ride.read.getConfig();
      const availableAt = arrivedAt + BigInt(noShowWait);

      await networkHelpers.time.setNextBlockTimestamp(availableAt - 1n);
      await viem.assertions.revertWithCustomErrorWithArgs(
        ride.write.claimNoShow([1n], { account: driver.account }),
        ride,
        "TooEarly",
        [availableAt],
      );

      await networkHelpers.time.setNextBlockTimestamp(availableAt);
      await viem.assertions.emitWithArgs(
        ride.write.claimNoShow([1n], { account: driver.account }),
        ride,
        "Claimed",
        [1n, CLAIM_NO_SHOW],
      );
      const r = await ride.read.getRide([1n]);
      assert.equal(r.status, CLAIMED);
      assert.equal(r.claim, CLAIM_NO_SHOW);
      assert.equal(r.claimedAt, availableAt);
      // No money moves on the claim.
      assert.equal(await ride.read.owed([driver.account.address]), 0n);
      assert.equal(await ride.read.owed([passenger.account.address]), 0n);
    });

    it("only the driver can claimNoShow, and only once arrived", async function () {
      const { ride, arrivedAt } = await arrived();
      const { noShowWait } = await ride.read.getConfig();
      await networkHelpers.time.setNextBlockTimestamp(arrivedAt + BigInt(noShowWait));
      await viem.assertions.revertWithCustomErrorWithArgs(
        ride.write.claimNoShow([1n], { account: passenger.account }),
        ride,
        "NotDriver",
        [getAddress(passenger.account.address)],
      );

      const fresh = await deployFunded();
      await request(fresh.ride);
      await accept(fresh.ride);
      await viem.assertions.revertWithCustomErrorWithArgs(
        fresh.ride.write.claimNoShow([1n], { account: driver.account }),
        fresh.ride,
        "WrongStatus",
        [ARRIVED, ACCEPTED],
      );
    });

    it("an uncontested no-show pays the cancel fee after challengeWindow", async function () {
      const { ride, claimedAt } = await noShowClaimed();
      const { challengeWindow } = await ride.read.getConfig();
      await networkHelpers.time.setNextBlockTimestamp(claimedAt + BigInt(challengeWindow));

      await ride.write.finalize([1n], { account: stranger.account });

      // Driver: 7.20 cancel fee + 3 bond back, no waiting fee on top. Passenger: 27 - 7.20.
      assert.equal((await ride.read.getRide([1n])).status, CANCELLED);
      assert.equal(await ride.read.owed([driver.account.address]), CANCEL_FEE + BOND);
      assert.equal(await ride.read.owed([passenger.account.address]), FARE + MAX_WAIT - CANCEL_FEE);
    });

    it("finalize before the no-show challengeWindow reverts TooEarly", async function () {
      const { ride, claimedAt } = await noShowClaimed();
      const { challengeWindow } = await ride.read.getConfig();
      await networkHelpers.time.setNextBlockTimestamp(claimedAt + BigInt(challengeWindow) - 1n);

      await viem.assertions.revertWithCustomErrorWithArgs(
        ride.write.finalize([1n], { account: stranger.account }),
        ride,
        "TooEarly",
        [claimedAt + BigInt(challengeWindow)],
      );
      assert.equal((await ride.read.getRide([1n])).status, CLAIMED);
    });

    it("contestNoShow burns the cancel fee and the driver's bond", async function () {
      const { usdc, ride } = await noShowClaimed();
      const burn = await ride.read.BURN();

      await viem.assertions.emitWithArgs(
        ride.write.contestNoShow([1n], { account: passenger.account }),
        ride,
        "RideCancelled",
        [1n, getAddress(passenger.account.address), 0n, 19_800_000n],
      );

      assert.equal((await ride.read.getRide([1n])).status, CANCELLED);
      assert.equal(await ride.read.owed([passenger.account.address]), 19_800_000n);
      assert.equal(await ride.read.owed([driver.account.address]), 0n);
      assert.equal(await ride.read.owed([burn]), 10_200_000n);
      // 19.80 + 10.20 = 27 locked + 3 bond: nothing created, nothing lost.
      assert.equal(19_800_000n + 10_200_000n, await usdc.read.balanceOf([ride.address]));
    });

    it("contestNoShow after challengeWindow reverts TooLate, and then finalize pays", async function () {
      const { ride, claimedAt } = await noShowClaimed();
      const { challengeWindow } = await ride.read.getConfig();
      const deadline = claimedAt + BigInt(challengeWindow);
      await networkHelpers.time.setNextBlockTimestamp(deadline);

      await viem.assertions.revertWithCustomErrorWithArgs(
        ride.write.contestNoShow([1n], { account: passenger.account }),
        ride,
        "TooLate",
        [deadline],
      );
      await ride.write.finalize([1n], { account: stranger.account });
      assert.equal(await ride.read.owed([driver.account.address]), CANCEL_FEE + BOND);
    });

    it("only the passenger can contestNoShow", async function () {
      const { ride } = await noShowClaimed();

      for (const account of [driver.account, stranger.account]) {
        await viem.assertions.revertWithCustomErrorWithArgs(
          ride.write.contestNoShow([1n], { account }),
          ride,
          "NotPassenger",
          [getAddress(account.address)],
        );
      }
    });

    it("a contested no-show cannot be finalized or contested again", async function () {
      const { ride, claimedAt } = await noShowClaimed();
      await ride.write.contestNoShow([1n], { account: passenger.account });
      const { challengeWindow } = await ride.read.getConfig();
      await networkHelpers.time.setNextBlockTimestamp(claimedAt + BigInt(challengeWindow));

      await viem.assertions.revertWithCustomErrorWithArgs(
        ride.write.finalize([1n], { account: stranger.account }),
        ride,
        "WrongStatus",
        [CLAIMED, CANCELLED],
      );
      await viem.assertions.revertWithCustomErrorWithArgs(
        ride.write.contestNoShow([1n], { account: passenger.account }),
        ride,
        "WrongStatus",
        [CLAIMED, CANCELLED],
      );
    });

    it("a settled ride cannot be contested as a no-show", async function () {
      const { ride } = await arrived();
      await startRide(ride);
      const signature = await signVoucher(ride.address, 1n, FARE);
      await ride.write.settle([1n, FARE, signature], { account: driver.account });

      await viem.assertions.revertWithCustomErrorWithArgs(
        ride.write.contestNoShow([1n], { account: passenger.account }),
        ride,
        "WrongStatus",
        [CLAIMED, COMPLETED],
      );
    });
  });

  describe("completion", function () {
    it("confirmDropoff credits driver net + wait, fee to treasury, rest and bond back", async function () {
      const { ride } = await inProgress();

      // Running example with 2.10 USDC of waiting fee: driver 18 + 2.10 + 3, treasury 2, passenger 27 - 18 - 2.10 - 2.
      await viem.assertions.emitWithArgs(
        ride.write.confirmDropoff([1n], { account: passenger.account }),
        ride,
        "RideCompleted",
        [1n, 23_100_000n, 2_000_000n, 4_900_000n],
      );

      assert.equal((await ride.read.getRide([1n])).status, COMPLETED);
      assert.equal(await ride.read.owed([driver.account.address]), 23_100_000n);
      assert.equal(await ride.read.owed([treasury.account.address]), 2_000_000n);
      assert.equal(await ride.read.owed([passenger.account.address]), 4_900_000n);
    });

    it("confirmDropoff credits exactly what the contract received for the ride", async function () {
      const { usdc, ride } = await inProgress();
      await ride.write.confirmDropoff([1n], { account: passenger.account });

      const credited =
        (await ride.read.owed([driver.account.address])) +
        (await ride.read.owed([treasury.account.address])) +
        (await ride.read.owed([passenger.account.address]));
      // 27 locked by the passenger + 3 bond from the driver: nothing created, nothing lost.
      assert.equal(credited, FARE + MAX_WAIT + BOND);
      assert.equal(credited, await usdc.read.balanceOf([ride.address]));
    });

    it("confirmDropoff without waiting fee and with a lower driver net gives the difference back", async function () {
      const { ride } = await deployFunded();
      const net = 17_000_000n; // 1 USDC less than fare - fee
      await request(ride, net);
      await accept(ride);
      await ride.write.markArrived([1n], { account: driver.account });
      await ride.write.startRide([1n, PICKUP_SECRET], { account: driver.account });

      await ride.write.confirmDropoff([1n], { account: passenger.account });

      assert.equal(await ride.read.owed([driver.account.address]), net + BOND);
      assert.equal(await ride.read.owed([treasury.account.address]), 2_000_000n);
      assert.equal(await ride.read.owed([passenger.account.address]), FARE + MAX_WAIT - net - 2_000_000n);
    });

    it("only the passenger can confirmDropoff", async function () {
      const { ride } = await inProgress();

      for (const account of [driver.account, stranger.account]) {
        await viem.assertions.revertWithCustomErrorWithArgs(
          ride.write.confirmDropoff([1n], { account }),
          ride,
          "NotPassenger",
          [getAddress(account.address)],
        );
      }
      assert.equal((await ride.read.getRide([1n])).status, IN_PROGRESS);
    });

    it("confirmDropoff before pickup or twice reverts WrongStatus", async function () {
      const { ride } = await deployFunded();
      await request(ride);
      await accept(ride);
      await ride.write.markArrived([1n], { account: driver.account });
      await viem.assertions.revertWithCustomErrorWithArgs(
        ride.write.confirmDropoff([1n], { account: passenger.account }),
        ride,
        "WrongStatus",
        [IN_PROGRESS, ARRIVED],
      );

      await ride.write.startRide([1n, PICKUP_SECRET], { account: driver.account });
      await ride.write.confirmDropoff([1n], { account: passenger.account });
      await viem.assertions.revertWithCustomErrorWithArgs(
        ride.write.confirmDropoff([1n], { account: passenger.account }),
        ride,
        "WrongStatus",
        [IN_PROGRESS, COMPLETED],
      );
    });

    it("anyone can abandon after maxRideDuration: waiting fee, one tranche, then refunds", async function () {
      const { ride, startedAt } = await inProgress();
      const { maxRideDuration } = await ride.read.getConfig();
      const availableAt = startedAt + BigInt(maxRideDuration);

      await networkHelpers.time.setNextBlockTimestamp(availableAt - 1n);
      await viem.assertions.revertWithCustomErrorWithArgs(
        ride.write.abandon([1n], { account: stranger.account }),
        ride,
        "TooEarly",
        [availableAt],
      );

      await networkHelpers.time.setNextBlockTimestamp(availableAt);
      await viem.assertions.emitWithArgs(
        ride.write.abandon([1n], { account: stranger.account }),
        ride,
        "RideCancelled",
        [1n, getAddress(stranger.account.address), 5_100_000n, 23_900_000n],
      );
      assert.equal((await ride.read.getRide([1n])).status, CANCELLED);
      assert.equal(await ride.read.owed([passenger.account.address]), 23_900_000n);
      assert.equal(await ride.read.owed([driver.account.address]), 5_100_000n);
      assert.equal(await ride.read.owed([await ride.read.BURN()]), 1_000_000n);
    });

    it("abandon is closed once the driver has settled", async function () {
      const { ride, startedAt } = await inProgress();
      const signature = await signVoucher(ride.address, 1n, FARE);
      await ride.write.settle([1n, FARE, signature], { account: driver.account });
      const { maxRideDuration } = await ride.read.getConfig();
      await networkHelpers.time.setNextBlockTimestamp(startedAt + BigInt(maxRideDuration));

      await viem.assertions.revertWithCustomErrorWithArgs(
        ride.write.abandon([1n], { account: stranger.account }),
        ride,
        "WrongStatus",
        [IN_PROGRESS, COMPLETED],
      );
    });
  });

  describe("vouchers", function () {
    it("settle with a full voucher pays like confirmDropoff", async function () {
      const { ride } = await inProgress();
      const signature = await signVoucher(ride.address, 1n, FARE);

      await viem.assertions.emitWithArgs(
        ride.write.settle([1n, FARE, signature], { account: driver.account }),
        ride,
        "RideCompleted",
        [1n, 23_100_000n, 2_000_000n, 4_900_000n],
      );
      assert.equal((await ride.read.getRide([1n])).status, COMPLETED);
      assert.equal(await ride.read.owed([driver.account.address]), 23_100_000n);
      assert.equal(await ride.read.owed([treasury.account.address]), 2_000_000n);
      assert.equal(await ride.read.owed([passenger.account.address]), 4_900_000n);
      assert.equal(await ride.read.owed([await ride.read.BURN()]), 0n);
    });

    it("settle with a partial voucher burns one tranche", async function () {
      const { usdc, ride } = await inProgress();
      const amount = 14_000_000n;
      const signature = await signVoucher(ride.address, 1n, amount);

      await viem.assertions.emitWithArgs(
        ride.write.settle([1n, amount, signature], { account: driver.account }),
        ride,
        "RideCompleted",
        [1n, 17_700_000n, 1_400_000n, 9_900_000n],
      );

      const burn = await ride.read.BURN();
      assert.equal(await ride.read.owed([driver.account.address]), 17_700_000n);
      assert.equal(await ride.read.owed([treasury.account.address]), 1_400_000n);
      assert.equal(await ride.read.owed([burn]), 1_000_000n);
      assert.equal(await ride.read.owed([passenger.account.address]), 9_900_000n);
      const credited =
        17_700_000n +
        1_400_000n +
        1_000_000n +
        9_900_000n;
      assert.equal(credited, FARE + MAX_WAIT + BOND);
      assert.equal(credited, await usdc.read.balanceOf([ride.address]));
    });

    it("19 of 20 signed leaves only the unused waiting fee with the passenger", async function () {
      const { ride } = await inProgress();
      const amount = 19_000_000n;
      const signature = await signVoucher(ride.address, 1n, amount);

      await ride.write.settle([1n, amount, signature], { account: driver.account });

      assert.equal(await ride.read.owed([driver.account.address]), 22_200_000n);
      assert.equal(await ride.read.owed([treasury.account.address]), 1_900_000n);
      assert.equal(await ride.read.owed([await ride.read.BURN()]), 1_000_000n);
      assert.equal(await ride.read.owed([passenger.account.address]), 4_900_000n);
    });

    it("a signature by another key, for another ride or for another amount reverts", async function () {
      const { ride } = await inProgress();
      const forged = await signVoucher(ride.address, 1n, 14_000_000n, { account: otherAccount });
      const otherRide = await signVoucher(ride.address, 2n, 14_000_000n);
      const otherAmount = await signVoucher(ride.address, 1n, 13_000_000n);

      for (const signature of [forged, otherRide, otherAmount]) {
        await viem.assertions.revertWithCustomError(
          ride.write.settle([1n, 14_000_000n, signature], { account: driver.account }),
          ride,
          "BadVoucher",
        );
      }
      await viem.assertions.revertWithCustomErrorWithArgs(
        ride.write.settle([1n, FARE + 1n, forged], { account: driver.account }),
        ride,
        "AmountAboveFare",
        [FARE + 1n, FARE],
      );
      assert.equal((await ride.read.getRide([1n])).status, IN_PROGRESS);
    });

    it("an empty or short signature reverts BadVoucher", async function () {
      const { ride } = await inProgress();

      for (const signature of ["0x", "0x1234"] as const) {
        await viem.assertions.revertWithCustomError(
          ride.write.settle([1n, FARE, signature], { account: driver.account }),
          ride,
          "BadVoucher",
        );
      }
      assert.equal((await ride.read.getRide([1n])).status, IN_PROGRESS);
    });

    it("burn is capped at one unit when the voucher leaves one unit unpaid", async function () {
      const { usdc, ride } = await inProgressWithoutWait();
      const amount = FARE - 1n;
      const signature = await signVoucher(ride.address, 1n, amount);

      await ride.write.settle([1n, amount, signature], { account: driver.account });

      const burn = await ride.read.BURN();
      assert.equal(await ride.read.owed([burn]), 1n);
      assert.equal(await ride.read.owed([driver.account.address]), 20_999_999n);
      assert.equal(await ride.read.owed([treasury.account.address]), 1_999_999n);
      assert.equal(await ride.read.owed([passenger.account.address]), 7_000_001n);
      assert.equal(await usdc.read.balanceOf([ride.address]), FARE + MAX_WAIT + BOND);
    });

    it("an explicitly signed zero voucher charges waiting and burns one tranche", async function () {
      const { usdc, ride } = await inProgress();
      const signature = await signVoucher(ride.address, 1n, 0n);

      await viem.assertions.emitWithArgs(
        ride.write.settle([1n, 0n, signature], { account: driver.account }),
        ride,
        "RideCompleted",
        [1n, 5_100_000n, 0n, 23_900_000n],
      );

      const burn = await ride.read.BURN();
      assert.equal((await ride.read.getRide([1n])).status, COMPLETED);
      assert.equal(await ride.read.owed([driver.account.address]), 5_100_000n);
      assert.equal(await ride.read.owed([treasury.account.address]), 0n);
      assert.equal(await ride.read.owed([burn]), 1_000_000n);
      assert.equal(await ride.read.owed([passenger.account.address]), 23_900_000n);
      assert.equal(await usdc.read.balanceOf([ride.address]), FARE + MAX_WAIT + BOND);
    });

    it("only the driver can settle, and only once", async function () {
      const { ride } = await inProgress();
      const signature = await signVoucher(ride.address, 1n, FARE);

      await viem.assertions.revertWithCustomErrorWithArgs(
        ride.write.settle([1n, FARE, signature], { account: passenger.account }),
        ride,
        "NotDriver",
        [getAddress(passenger.account.address)],
      );

      await ride.write.settle([1n, FARE, signature], { account: driver.account });
      await viem.assertions.revertWithCustomErrorWithArgs(
        ride.write.settle([1n, FARE, signature], { account: driver.account }),
        ride,
        "WrongStatus",
        [IN_PROGRESS, COMPLETED],
      );
    });

    it("rounds the full fare fee before prorating and conserves every unit", async function () {
      const { usdc, ride } = await deployFunded();
      const fare = 20_000_005n;
      const maxWait = 0n;
      const amount = 1_000_000n;
      await ride.write.requestRide([fare, NET, maxWait, COMMIT, ZONE, DISTANCE, VOUCHER_KEY], {
        account: passenger.account,
      });
      await accept(ride);
      await ride.write.markArrived([1n], { account: driver.account });
      await ride.write.startRide([1n, PICKUP_SECRET], { account: driver.account });
      const signature = await signVoucher(ride.address, 1n, amount);

      await ride.write.settle([1n, amount, signature], { account: driver.account });

      const burn = await ride.read.BURN();
      assert.equal(await ride.read.owed([driver.account.address]), 3_899_999n);
      assert.equal(await ride.read.owed([treasury.account.address]), 99_999n);
      assert.equal(await ride.read.owed([burn]), 1_000_000n);
      assert.equal(await ride.read.owed([passenger.account.address]), 18_000_007n);
      const credited =
        (await ride.read.owed([driver.account.address])) +
        (await ride.read.owed([treasury.account.address])) +
        (await ride.read.owed([burn])) +
        (await ride.read.owed([passenger.account.address]));
      assert.equal(credited, fare + BOND);
      assert.equal(credited, await usdc.read.balanceOf([ride.address]));
    });
  });

  describe("withdraw after settlement", function () {
    it("pays owed USDC once and zeroes the balance", async function () {
      const { usdc, ride } = await inProgress();
      await ride.write.confirmDropoff([1n], { account: passenger.account });
      const before = await usdc.read.balanceOf([driver.account.address]);

      await viem.assertions.emitWithArgs(
        ride.write.withdraw({ account: driver.account }),
        ride,
        "Withdrawn",
        [getAddress(driver.account.address), 23_100_000n],
      );
      assert.equal(await usdc.read.balanceOf([driver.account.address]), before + 23_100_000n);
      assert.equal(await ride.read.owed([driver.account.address]), 0n);

      await viem.assertions.revertWithCustomError(ride.write.withdraw({ account: driver.account }), ride, "NothingOwed");
    });

    it("once everyone has withdrawn, the contract holds nothing for the ride", async function () {
      const { usdc, ride } = await inProgress();
      await ride.write.confirmDropoff([1n], { account: passenger.account });

      for (const account of [driver.account, treasury.account, passenger.account]) {
        await ride.write.withdraw({ account });
      }
      assert.equal(await usdc.read.balanceOf([ride.address]), 0n);
    });
  });
});
