# Ride contract spec

One contract, `contracts/contracts/Ride.sol`, holds every ride's money in USDC. Each ride is a state machine. Every state has an exit that does not depend on the other party staying silent.

## Parameters

Set once in the constructor, no setter. Amounts in USDC (6 decimals), durations in seconds.

| Parameter | Real value | Demo value | Source |
|---|---|---|---|
| `feeBps` | 1000 (10%) | same | capped by `MAX_FEE_BPS` = 1500 |
| `minDriverNet` | 9 USDC | same | French minimum net per ride (ARPE 2024) |
| `driverBond` | 3 USDC | same | design choice |
| `disputeBond` | 2 USDC | same | design choice |
| `cancelFee` | 7.20 USDC | same | Uber France |
| `waitFeePerMinute` | 0.70 USDC | same | Uber France |
| `acceptWindow` | 5 min | 2 min | design choice |
| `freeCancelWindow` | 2 min | 1 min | Uber France |
| `freeWait` | 2 min | 1 min | Uber France |
| `noShowWait` | 7 min | 3 min | Uber France |
| `challengeWindow` | 24 h | 10 min | design choice |
| `ruleWindow` | 72 h | 10 min | design choice |
| `maxRideDuration` | 3 h | 15 min | design choice |

Demo values live in `contracts/ignition/parameters/base-sepolia.json`.

## Pickup proof

At request time the passenger's app draws a random 32-byte `pickupSecret` and stores `pickupCommit = keccak256(abi.encode(pickupSecret))` on chain. At pickup the passenger shows the secret as a QR code; the driver's app scans it and calls `startRide(rideId, pickupSecret)`. Only someone who met the passenger can know it.

A 4-digit PIN is not enough: anyone can brute-force 10,000 hashes from the public commit.

## Pickup zone and distance

`requestRide` takes a 5-character geohash of the pickup area (`bytes5`, about 5 km) and the ride distance in metres. Both are stored and emitted in `RideRequested`, with the zone indexed so drivers can filter requests by area. French law (LOM) requires the driver to see the distance and their net before accepting. The exact address never goes on chain.

## Lifecycle

Example: fare 20 USDC, `maxWaitFee` 7 USDC, so the passenger locks 27 USDC. Fee 10%, so `driverNet` = 18 USDC.

| From | Function | Caller | Condition | Money | To |
|---|---|---|---|---|---|
| - | `requestRide(fare, driverNet, maxWaitFee, pickupCommit, pickupZone, distance)` | passenger | `driverNet >= minDriverNet`, `driverNet <= fare - fee` | locks `fare + maxWaitFee` | Requested |
| Requested | `cancel` | passenger | | full refund | Cancelled |
| Requested | `expire` | anyone | after `acceptWindow` | full refund | Cancelled |
| Requested | `acceptRide` | any driver but the passenger | before `acceptWindow`; sets `arriveDeadline` | locks `driverBond` | Accepted |
| Accepted | `cancel` | passenger | within `freeCancelWindow` of acceptance | full refund, bond back | Cancelled |
| Accepted | `cancel` | passenger | after `freeCancelWindow` | `cancelFee` to driver, rest refunded, bond back | Cancelled |
| Accepted | `cancel` | driver | | refund + bond to passenger | Cancelled |
| Accepted | `driverLate` | anyone | after `arriveDeadline` | refund + bond to passenger | Cancelled |
| Accepted | `markArrived` | driver | before `arriveDeadline` | none | Arrived |
| Arrived | `startRide(pickupSecret)` | driver | secret matches commit | wait fee = `(start - arrived - freeWait) * rate`, capped | InProgress |
| Arrived | `claimNoShow` | driver | after `arrivedAt + noShowWait` | claim of `cancelFee`, challenge opens | Claimed |
| InProgress | `confirmDropoff` | passenger | | driver: net + wait fee, treasury: fee, passenger: rest, bond back | Completed |
| InProgress | `claimCompleted(traceRoot)` | driver | passenger silent | challenge opens | Claimed |
| InProgress | `abandon` | anyone | after `startedAt + maxRideDuration`, no claim | refund, bond back | Cancelled |
| Claimed | `finalize` | anyone | after `challengeWindow`, no dispute | claim executes | Completed or Cancelled |
| Claimed | `dispute(evidenceHash)` | passenger | before `challengeWindow` ends; locks `disputeBond` | frozen | Disputed |
| Disputed | `rule(driverShareBps)` | arbiter | before `ruleWindow` ends | splits this ride's pot only; loser's bond to winner | Resolved |
| Disputed | `defaultRule` | anyone | after `ruleWindow` | bonds back, fare split 50/50 | Resolved |
| any final | `withdraw` | anyone owed | `nonReentrant` | pays `owed[msg.sender]` | - |

Settlements only credit `owed`; money leaves only through `withdraw` (pull payment).

## Open points

- Default ruling (50/50) when the arbiter is silent.
- `markArrived` is the driver's word: it can inflate waiting time, bounded by `maxWaitFee` and the dispute.
- Funding in one transaction with a `requestRideWithPermit` variant (USDC permit, EIP-2612) next to `approve` + `requestRide`.
- How `arriveDeadline` is set: `acceptRide` has no ETA yet. Proposal: `acceptRide(rideId, etaSeconds)` capped by a new `maxEta` in `Config`.
- `RideData` has no field for the waiting fee computed at `startRide`.
- Exact split in `rule`. Proposal: driver gets `share x (driverNet + waitFee)`, treasury `share x fee`, passenger the rest; the loser's bond goes to the winner.
