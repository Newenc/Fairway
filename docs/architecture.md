# Architecture

```
 passenger app ─┐                      ┌─ driver app
 (React+wagmi)  │                      │  (React+wagmi)
                ├── Ride.sol on Base Sepolia ──┤   money, rules, deadlines
                │   (USDC escrow)              │
                └── Supabase relay ────────────┘   pickup address, chat until pickup
```

## On chain: money only

`Ride.sol` locks the fare, enforces the rules in [contract-spec.md](contract-spec.md) and pays out through `withdraw`. Nobody, the deployer included, can change the fee, block an account or move funds outside those rules.

Stored per ride: amounts, timestamps, `pickupCommit` and the address of the ride's voucher key. Never a position or an address in clear.

Open requests are read from `RideRequested` events, filtered by their indexed pickup zone (5-character geohash).

## Off chain

| Piece | Holds | Can | Cannot |
|---|---|---|---|
| Supabase (relay) | exact pickup address, chat until pickup, signed vouchers | read, delay or drop messages | move funds, sign for anyone |
| Phones | pickup secret, voucher key, GPS positions | show the secret as a QR code | |
| Frontend | nothing secret | build and send transactions | anything the wallet does not sign |

If the relay goes down, rides already funded still end through the contract's deadlines.

## Repo layout

| Folder | Content |
|---|---|
| `contracts/` | Hardhat 3 project: `Ride.sol`, tests, Ignition deploy |
| `frontend/` | Vite + React + wagmi app |
| `relay/` | Supabase schema and notes |
| `docs/` | this documentation |
