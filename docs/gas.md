# Gas report

Measured with `npm run test:gas` in `contracts/` (Hardhat `--gas-stats`, production profile: solc 0.8.34, optimizer on, 200 runs, the intended deployment build). Median of the test suite's calls, on 2026-11-24.

| Function | Caller | Gas |
|---|---|---|
| `requestRide` | passenger | 248 000 |
| `acceptRide` | driver | 82 000 |
| `markArrived` | driver | 34 000 |
| `startRide` | driver | 65 000 |
| `settle` | driver | 124 000 (full) to 144 000 (partial) |
| `confirmDropoff` | passenger | 115 000 |
| `claimNoShow` | driver | 36 000 |
| `contestNoShow` | passenger | 89 000 |
| `finalize` | anyone | 89 000 (no-show only) |
| `cancel` | passenger or driver | 59 000 to 87 000 |
| `expire` | anyone | 62 000 |
| `driverLate` | anyone | 62 000 |
| `abandon` | anyone | 120 000 |
| `withdraw` | anyone owed | 41 000 to 58 000 |
| Deployment | deployer | 2 573 000 |

A ride the passenger confirms (request, accept, arrive, start, confirm, then the driver's and the passenger's withdrawals) costs about 620 000 gas in total: roughly 363 000 for the passenger and 181 000 for the driver, before withdrawals. Driver settlement replaces confirm: a full voucher costs about 124 000, while a partial voucher costs up to 144 000 because it writes the burn credit as well.

## Where the gas goes

- `requestRide` writes 7 new storage slots for the ride and pulls USDC with `transferFrom`. The voucher key shares a slot with `requestedAt` and `distance`; removing the unused trace root keeps the struct compact. New slots are the most expensive operation (about 22 000 gas each).
- `settle`, `confirmDropoff` and `abandon` share `_settle`. A full fare credits driver, treasury and passenger; a partial amount also credits the burn debt, adding a fourth wallet slot write.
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
