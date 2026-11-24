# Security review

## Attack tests

`contracts/test/Attacks.ts` plays an attacker against `Ride`. Run with `npm test` in `contracts/`.

| Attack | Test | Why it fails |
|---|---|---|
| Re-enter `withdraw` from a token callback to be paid twice | `a token hook cannot re-enter withdraw to be paid twice` | `withdraw` is `nonReentrant`, and `owed` is zeroed before the transfer. The attacker gets its balance once; the other passenger's funds stay in the contract. |
| Replay a pickup secret already revealed on chain | `a secret already revealed on chain cannot start the same ride again` | The ride is `InProgress`, `startRide` needs `Arrived`. |
| Reuse a revealed secret on another ride | `a secret revealed for one ride does not start another ride` | Each ride stores its own commit; the frontend draws a fresh random secret per ride. |
| Copy the secret from the mempool and start the ride | `someone who copies the secret from the mempool cannot start the ride` | Only the ride's driver can call `startRide`. |
| Forge a voucher or change its amount | `a forged voucher does not settle a ride`, `a voucher cannot be replayed on another ride or for another amount` | `settle` recovers the EIP-712 signer and requires the ride's `voucherKey`; every ride ID and amount is part of the signed digest. |
| Replay a voucher on another Ride contract or chain | `a voucher cannot be replayed on another contract`, `a voucher cannot be replayed on another chain` | The EIP-712 domain binds `Fairway`, version `1`, the current chain ID and `address(this)`. |
| Settle a ride twice | `a ride cannot be settled twice` | The first `settle` moves the ride to `Completed`; the second reverts `WrongStatus`. |

## Slither

Slither 0.11 with solc 0.8.34 (the compiler in `hardhat.config.ts`):

```sh
uv tool install slither-analyzer --with solc-select
solc-select install 0.8.34
slither contracts/Ride.sol --solc <path to solc-0.8.34> \
  --solc-remaps "@openzeppelin/=node_modules/@openzeppelin/" --exclude-dependencies
```

No reentrancy, arbitrary send, unchecked transfer or access control finding.

| Detector | Where | Decision |
|---|---|---|
| `uninitialized-local` | `_cancelAccepted`: `toDriver`, `refund` | Fixed: initialised to 0. |
| `timestamp` | every deadline check | Dismissed. Deadlines are minutes to hours; the Base sequencer can only skew `block.timestamp` by seconds, which moves a deadline by seconds and never moves money to a wrong party. |
| `assembly` | OpenZeppelin `SafeERC20`, `StorageSlot` | Dismissed: audited library code. |
| `pragma`, `solc-version` | OpenZeppelin interfaces (`>=0.4.16`, `>=0.6.2`, `^0.8.20`) | Dismissed: everything is compiled with 0.8.34, which has none of the listed bugs. |
| `redundant-statements` | stubs of unwritten functions | Gone: every reachable ending is implemented, including `settle`; the interim completed claim and its trace root were removed in #23. |

## Threat model

What an attacker can do against the deployed contract, beyond the roles table in the README.

### Flash loan

Nothing to gain. `Ride` never reads a price, a token balance or a vote: every payout is computed from the amounts stored with the ride when it was requested. Borrowing millions of USDC for one transaction changes none of them.

### Front-running bot

| Attack | Result |
|---|---|
| Copy the pickup secret from a pending `startRide` and send it first | Reverts `NotDriver`: only the ride's driver can start it (tested). |
| Reuse a revealed secret on another ride | Reverts `BadPickupSecret`: each ride has its own random commit (tested). |
| Two drivers race to accept the same ride | The first one wins, the second reverts `WrongStatus` and loses only gas: the bond is pulled only on success. |
| Race a deadline (`acceptRide` against `expire`, `markArrived` against `driverLate`) | Each pair uses `<` on one side and `>=` on the other: at any timestamp exactly one of the two can succeed (tested at the boundary). |

### Compromised key

| Key | What the attacker can do | What it cannot do |
|---|---|---|
| Passenger | Cancel that passenger's open rides, withdraw that passenger's balance. | Touch another ride or another account's `owed`. |
| Driver | Claim a no-show on that driver's rides, cancel them (losing the bond), withdraw that driver's balance. | Start a ride without the passenger's secret, settle a ride another driver accepted, or settle without the voucher key's signature. |
| Deployer | Nothing: the contract has no owner, setter, pause or upgrade. | Change the fee, the arbiter or any rule. |
| Treasury | Withdraw the fees already credited. | Raise the fee or take anything else. |
| Voucher key (one per ride, in the passenger's browser) | Sign that one ride up to its fare; spending the funds still requires the ride's driver to call `settle`. | Touch another ride, exceed the fare, or choose a recipient other than the driver. There is no arbiter role. |

### Dishonest participants

| Who | Attack | Bound |
|---|---|---|
| Driver | Marks arrival early to charge waiting time | Capped by `maxWaitFee`, which the passenger chose and saw when ordering. |
| Driver | Accepts rides and never comes | `driverLate`: the passenger gets everything back plus the bond. |
| Driver | Claims a ride that never happened | The voucher key signs the cumulative amount; `settle` permits no more. A missing voucher cannot be replaced by the driver. |
| Driver | Reports a no-show while the passenger was there | The passenger contests within `challengeWindow`: the cancel fee and the driver's bond are burned. The driver gains nothing and loses the bond (tested). |
| Passenger | Never confirms the dropoff | The driver settles with the last voucher. For a partial voucher one tranche is burned, capped at the unsigned remainder, so stopping just before the end saves no fare. |
| Passenger | Contests a no-show they really caused | Pays the same cancel fee as without contesting: it is burned instead of going to the driver. Nothing is gained, but contesting costs the passenger nothing more either, and the honest driver loses the fee and the bond: a known weakness (see [contract-spec.md](contract-spec.md), open points). |
| Passenger | Cancels after the driver drove to the pickup | `cancelFee` to the driver once `freeCancelWindow` is over. |
| Passenger | Spams ride requests | Each request locks the passenger's own USDC; unaccepted ones expire. |

### Infrastructure

| Component | Risk | Bound |
|---|---|---|
| Base sequencer | Delays a transaction until a deadline passes | Transactions can be forced through L1 after about 12 h; production windows (24 h challenge, 72 h ruling) are longer. The 10 min demo windows are not. |
| USDC (Circle) | Blacklists an address | Payments are pulled with `withdraw`: a blacklisted account blocks only its own withdrawal, never another ride's settlement. Circle freezing the contract itself would lock every ride. |
| Relay (Supabase) | Drops the pickup address, chat or vouchers | Off-chain only: it cannot forge a voucher, and funded rides still settle through the contract's deadlines. |
| Public chain | Ride history is public | Addresses and ride outcomes are visible to anyone (the History panel shows it). The exact pickup address never goes on chain, only a 5 km geohash. |

### Arithmetic

`requestRide` rejects `driverNet + fee > fare`, and `waitFee` is capped by `maxWaitFee`. Settlement computes the fee on the full fare, then prorates that already-rounded fee by `amount / fare`. OpenZeppelin `Math.mulDiv` provides exact floor division without intermediate overflow. Rounding dust stays in the passenger refund.

For amount `a`, credits are:

- driver: `driverNet * a / fare + waitFee + driverBond`;
- treasury: `fee(fare) * a / fare`;
- burn: `min(fare * trancheBps / 10000, fare - a)` when `a < fare`, otherwise zero;
- passenger: the remainder of `fare + maxWaitFee`.

The driver amount includes the bond and waiting fee; the sum therefore always equals `fare + maxWaitFee + driverBond`. Integer shares cannot underflow, and the passenger's remainder absorbs rounding dust.

## Invariant tests

`contracts/invariant/` runs Foundry next to the Hardhat suite: `npm run test:invariant` in `contracts/` (needs [Foundry](https://getfoundry.sh)).
A handler plays 4 actors who request, accept, arrive, start, settle a valid voucher, confirm the dropoff, claim or contest a no-show, cancel, expire, time out, finalize, abandon and withdraw at random, with short (minutes) and long (hours) time jumps. Each run is 100 calls, 256 runs.

| Invariant | Meaning |
|---|---|
| `invariant_balanceEqualsDebts` | The contract's USDC balance equals what it owes (`owed`, burned amounts included) plus what unsettled rides still lock. No USDC is created, lost or stuck. |
| `invariant_burnedStaysInContract` | The burn address never receives USDC: burned amounts stay in the contract, out of everyone's reach. |
| `invariant_burnDebtStaysReserved` | The burn debt never exceeds the USDC held by the contract, so it cannot be covered by another account's debt. |
| `invariant_rideBounds` | Every ride keeps `waitFee <= maxWaitFee`, `driverNet + fee <= fare`, and a driver different from its passenger. |

Checked by mutation: paying the driver 1 unit too much on a completed ride, forgetting the driver's bond in `abandon`, or forgetting to burn the bond in `contestNoShow` each make `invariant_balanceEqualsDebts` fail. The `settle` handler signs the exact EIP-712 digest and sometimes calls from a stranger, so role and replay failures are part of the random sequence.
