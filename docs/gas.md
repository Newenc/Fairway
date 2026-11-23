# Gas report

Measured with `npm run test:gas` in `contracts/` (Hardhat `--gas-stats`, production profile: solc 0.8.34, optimizer on, 200 runs, the build that is deployed). Median of the test suite's calls, on 2026-11-23.

| Function | Caller | Gas |
|---|---|---|
| `requestRide` | passenger | 247 000 |
| `acceptRide` | driver | 82 000 |
| `markArrived` | driver | 34 000 |
| `startRide` | driver | 65 000 |
| `confirmDropoff` | passenger | 112 000 |
| `claimCompleted` | driver | 56 000 |
| `claimNoShow` | driver | 36 000 |
| `contestNoShow` | passenger | 89 000 |
| `finalize` | anyone | 89 000 (no-show) to 116 000 (completed ride) |
| `cancel` | passenger or driver | 58 000 to 87 000 |
| `expire` | anyone | 62 000 |
| `driverLate` | anyone | 62 000 |
| `abandon` | anyone | 87 000 |
| `withdraw` | anyone owed | 39 000 to 58 000 |
| Deployment | deployer | 2 116 000 |

A ride the passenger confirms (request, accept, arrive, start, confirm, then the driver's and the passenger's withdrawals) costs about 620 000 gas in total: roughly 359 000 for the passenger and 181 000 for the driver, before withdrawals. The interim ending by claim (claim then finalize instead of confirm) costs about 680 000. `settle` is not measured yet (#23).

## Where the gas goes

- `requestRide` writes 7 new storage slots for the ride and pulls USDC with `transferFrom`. The voucher key added no slot: it shares one with `requestedAt` and `distance`. New slots are the most expensive operation (about 22 000 gas each).
- `confirmDropoff` and `finalize` credit three balances (driver, treasury, passenger), often new slots.
- Everything else updates slots that already exist.

## What is already cheap

- Custom errors instead of revert strings.
- Timestamps as `uint64`, packed four per slot, and the ride struct ordered so addresses share slots with small fields.
- Pull payments: a settlement only updates `owed`, the token transfer happens once in `withdraw`.
- No loop anywhere in the contract.

## What we chose not to optimise

| Change | Gain | Why not now |
|---|---|---|
| Store `fare`, `driverNet`, `maxWaitFee`, `waitFee` as `uint64` in one slot instead of four `uint256` | about 44 000 gas on `requestRide` (18%) | Changes the ride struct, so the ABI, the tests and the frontend, while three people still build on it. |
| Make the config `immutable` instead of storage | about 2 000 gas per config read | Same: `getConfig` and every test would change. |

At Base mainnet's gas price on 2026-11-12 (0.006 gwei), a full ride of 620 000 to 680 000 gas costs about 0.000004 ETH, around one cent with ETH at a few thousand dollars, plus a small L1 data fee. These gains would not be visible to a user. Both are candidates for after the feature freeze.
