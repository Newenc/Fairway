# Ride contract spec

One contract, `contracts/contracts/Ride.sol`, holds every ride's money in USDC. Each ride is a state machine. Every state has an exit that does not depend on the other party staying silent, and no state needs a human to decide who is right.

## Parameters

Set once in the constructor, no setter. Amounts in USDC (6 decimals), durations in seconds.

| Parameter | Real value | Demo value | Source |
|---|---|---|---|
| `feeBps` | 1000 (10%) | same | capped by `MAX_FEE_BPS` = 1500 |
| `minDriverNet` | 9 USDC | 0.09 USDC | French minimum net per ride (ARPE 2024) |
| `driverBond` | 3 USDC | 0.03 USDC | design choice |
| `cancelFee` | 7.20 USDC | 0.072 USDC | Uber France |
| `waitFeePerMinute` | 0.70 USDC | 0.007 USDC | Uber France |
| `acceptWindow` | 5 min | 2 min | design choice |
| `freeCancelWindow` | 2 min | 1 min | Uber France |
| `freeWait` | 2 min | 1 min | Uber France |
| `noShowWait` | 7 min | 3 min | Uber France |
| `challengeWindow` | 24 h | 10 min | design choice; only for a no-show claim |
| `trancheBps` | 500 (5%, 20 tranches) | same | design choice |
| `maxRideDuration` | 3 h | 15 min | design choice |
| `maxEta` | 20 min | 5 min | design choice |

Demo values live in `contracts/ignition/parameters/base-sepolia.json`.

## Pickup proof

At request time the passenger's app draws a random 32-byte `pickupSecret` and stores `pickupCommit = keccak256(abi.encode(pickupSecret))` on chain. At pickup the passenger shows the secret as a QR code; the driver's app scans it and calls `startRide(rideId, pickupSecret)`. The secret demonstrates access to the passenger’s code, not physical presence; it must not be sent through a public channel. Only the assigned driver can start the ride.

A 4-digit PIN is not enough: anyone can brute-force 10,000 hashes from the public commit.

## Pickup zone and distance

`requestRide` takes a 5-character geohash of the pickup area (`bytes5`, about 5 km) and the ride distance in metres. Both are stored and emitted in `RideRequested`, with the zone indexed so drivers can filter requests by area. French law (LOM) requires the driver to see the distance and their net before accepting. The exact address never goes on chain.

## Pay as you go

No arbiter. The passenger pays the ride in tranches while it happens, with signed vouchers, so there is almost nothing left to dispute at the end.

- `requestRide` also stores `voucherKey`: the address of a key the passenger's app creates for this ride only. The passenger's wallet authorises it once, in that transaction.
- During the ride the app signs vouchers with that key, without any wallet prompt. A voucher is EIP-712 typed data, `Voucher(uint256 rideId, uint256 amount)`, under the domain of this contract on this chain. `amount` is the share of the fare owed so far (cumulative, at most `fare`), so only the last voucher matters.
- The app signs from the passenger's own GPS: each time the remaining distance to the destination has dropped by one more tranche of the initial distance, it signs one more tranche. Within about 100 m of the destination it signs the full fare. Positions never leave the phone.
- A "Stop paying" button pauses the vouchers; resuming signs one voucher for the distance done meanwhile. The signed amount never goes down, and it survives a reload.
- Vouchers go to the driver through the relay. Signing costs nothing: the only transaction is the driver's `settle` at the end.
- If one side cheats, the other stops: the app stops signing, or the driver stops driving.

### Settlement

`settle(rideId, amount, signature)` is callable only by the assigned driver while `InProgress`. Its EIP-712 domain is `name="Fairway"`, `version="1"`, the current chain ID and this contract address. It checks that `voucherKey` signed `(rideId, amount)`, then credits:

| Who | Gets | Example: 14 of 20 USDC signed, no waiting fee |
|---|---|---|
| driver | `driverNet x amount / fare` + `waitFee` + bond | 12.60 + 3 |
| treasury | `fee x amount / fare` | 1.40 |
| burned | one tranche (`fare x trancheBps / 10000`, at most `fare - amount`) if `amount < fare` | 1.00 |
| passenger | the rest of what they locked | 5.00 + 7 |

Integer division rounds down independently for the driver share and fee; the passenger receives the remainder, preserving every token unit. `abandon` applies the zero-amount split after the deadline: accrued waiting fees remain payable, the driver recovers the bond, one tranche is burned and the passenger recovers the rest.

The burned tranche removes the passenger's reason to stop signing just before the end: with 19 of 20 signed they still pay 20. The cost is that an honest passenger loses one tranche if the driver really quits midway; the driver gains nothing from it.

Burned USDC is credited to `owed[BURN]` (`0x000000000000000000000000000000000000dEaD`), an address nobody controls: it stays in the contract forever and goes to no one, the treasury included.

## Lifecycle

Example: fare 20 USDC, `maxWaitFee` 7 USDC, so the passenger locks 27 USDC. Fee 10%, so `driverNet` = 18 USDC.

Completion uses `settle` or `confirmDropoff`. `finalize` only executes a no-show claim; there is no completion claim or GPS trace root.

| From | Function | Caller | Condition | Money | To |
|---|---|---|---|---|---|
| - | `requestRide(fare, driverNet, maxWaitFee, pickupCommit, pickupZone, distance, voucherKey)` | passenger | `driverNet >= minDriverNet`, `driverNet <= fare - fee` | locks `fare + maxWaitFee` | Requested |
| Requested | `cancel` | passenger | | full refund | Cancelled |
| Requested | `expire` | anyone | after `acceptWindow` | full refund | Cancelled |
| Requested | `acceptRide(eta)` | any driver but the passenger | before `acceptWindow`, `eta <= maxEta`; `arriveDeadline = now + eta` | locks `driverBond` | Accepted |
| Accepted | `cancel` | passenger | within `freeCancelWindow` of acceptance | full refund, bond back | Cancelled |
| Accepted | `cancel` | passenger | after `freeCancelWindow` | `cancelFee` to driver, rest refunded, bond back | Cancelled |
| Accepted | `cancel` | driver | | refund + bond to passenger | Cancelled |
| Accepted | `driverLate` | anyone | after `arriveDeadline` | refund + bond to passenger | Cancelled |
| Accepted | `markArrived` | driver | before `arriveDeadline` | none | Arrived |
| Arrived | `startRide(pickupSecret)` | driver | secret matches commit | stores `waitFee = max(0, start - arrived - freeWait) * waitFeePerMinute / 60`, capped at `maxWaitFee` | InProgress |
| Arrived | `claimNoShow` | driver | after `arrivedAt + noShowWait` | claim of `cancelFee`, challenge opens | Claimed |
| Claimed | `finalize` | anyone | after `challengeWindow`, not contested | `cancelFee` to driver, rest refunded, bond back | Cancelled |
| Claimed | `contestNoShow` | passenger | before `challengeWindow` ends | `cancelFee` and the driver's bond burned, rest refunded | Cancelled |
| InProgress | `settle(amount, signature)` | driver | `voucherKey` signed `(rideId, amount)`, `amount <= fare` | see Settlement | Completed |
| InProgress | `confirmDropoff` | passenger | | as `settle` with `amount = fare` | Completed |
| InProgress | `abandon` | anyone | after `startedAt + maxRideDuration` | as `settle` with `amount = 0` | Cancelled |
| any final | `withdraw` | anyone owed | `nonReentrant` | pays `owed[msg.sender]` | - |

Settlements only credit `owed`; money leaves only through `withdraw` (pull payment).

`confirmDropoff` is the fallback when the passenger's app was closed during the ride: one wallet transaction pays the full fare.

A contested no-show cannot be judged by the contract, so lying must not pay: a passenger who really was absent pays the same `cancelFee` whether they contest or not, and a driver who invents a no-show loses the bond.

## Open points

- Contested no-show: an honest passenger can lose `cancelFee` to a driver willing to lose the bond. The other way round, an absent passenger can contest at no extra cost and make an honest driver lose the fee and the bond. Lying never pays, but spite is cheap: the weakest rule of the design.
- `markArrived` is the driver's word: it can inflate waiting time, bounded by `maxWaitFee`.
- The passenger's app must stay open during the ride: mobile browsers stop GPS in the background. The app catches up when reopened, since it signs a remaining distance, not steps.
- Distance is measured as the crow flies: on a route that first moves away from the destination, the first vouchers come late.
- Funding in one transaction with a `requestRideWithPermit` variant (USDC permit, EIP-2612) next to `approve` + `requestRide`.
