# Architecture

Status: final design for the defence. Settlement PR #62 is merged at ebbf649;
driver and secure relay code are merged in PR #63. No final public deployment is claimed.

## System shape

    Passenger phone P                         Driver phone D
      wallet + ride key     HTTPS frontend      wallet
               |                  |               |
               +---------- private relay --------+
               |   pickup address, chat, voucher |
               |                                 |
               +---------- Base Sepolia ---------+
                         Ride.sol + USDC

The phones build and sign transactions. MetaMask or the other injected wallet
owns the account key. The passenger browser also owns a separate per-ride
voucher key and pickup secret. The contract owns escrow and transition rules.
The relay carries private ride messages and vouchers. No backend owns funds.

## On chain: vouchers and escrow

Ride.sol stores the passenger, assigned driver, status, fare, driver net,
maximum wait, accrued wait, pickup commit, five-character zone, distance,
deadlines, voucher key and accrued credits. It does not store an exact address,
GPS positions, a trace root or an arbiter decision.

requestRide pulls fare + maxWaitFee. acceptRide pulls the driver bond. The
contract credits owed[account] at settlement and each account withdraws its own
credit. Nobody can call withdraw for another account.

The passenger app creates a key for one ride. Its address is stored in
voucherKey. Vouchers are cumulative EIP-712 messages:

    domain: name Fairway, version 1, current chain ID, Ride address
    type:   Voucher(uint256 rideId, uint256 amount)
    amount: total fare owed so far, at most fare

Only the assigned driver can settle while the ride is InProgress. settle checks
the signature against that ride's voucherKey. A cumulative amount means that
only the highest valid voucher needs to be delivered.

### Full and partial settlement

For fare 20 USDC, driverNet 18, fee 2, bond 3, waitFee 2.10 and a 14 USDC
voucher, the contract credits:

| Recipient | Calculation | Result |
| --- | --- | --- |
| Driver | driverNet times amount divided by fare, rounded down, plus waitFee plus bond | 12.60 + 2.10 + 3 = 17.70 |
| Treasury | fee times amount divided by fare, rounded down | 1.40 |
| Burned | one tranche when amount is below fare, capped so it cannot exceed fare minus amount | 1.00 |
| Passenger | whatever remains from fare + maxWaitFee | 9.90 |

The integer division rounds the driver and treasury shares down independently;
the passenger receives the remainder, so no token unit disappears. The smoke
test on the local JSON-RPC chain checked full and 14/20 settlements, total
credit conservation, altered and replayed voucher rejection, permissionless
abandon and exact withdrawal.

If amount equals fare, no tranche is burned. confirmDropoff is the passenger
wallet's full-fare fallback and uses the same full-amount split. After 15 demo
minutes of InProgress time, anyone can call abandon. It applies the zero-amount
split: accrued waiting fee remains payable, the driver recovers the bond, one
tranche is burned and the passenger receives the rest.

The burn is credited to owed[BURN], where BURN is
0x000000000000000000000000000000000000dEaD. The contract never transfers to
that address; the credit stays in the contract and nobody can withdraw it.

## Lifecycle

| Step | Contract action | Required caller | Exit if the expected actor is absent |
| --- | --- | --- | --- |
| Request | requestRide | Passenger | Passenger cancel or anyone expire after acceptWindow |
| Accept | acceptRide | A driver other than the passenger | Anyone driverLate after the arrival deadline |
| Arrive | markArrived | Assigned driver | Passenger cancel in an allowed window, or driverLate after the deadline |
| Pickup | startRide with the committed secret | Assigned driver | No-show claim after noShowWait, then contest or finalize |
| Ride | app signs cumulative vouchers | Passenger app | Driver settles the highest valid voucher |
| End | settle, confirmDropoff or abandon | Driver, passenger or anyone after timeout | Timeout abandon preserves the passenger's remaining escrow and driver bond |
| Payout | withdraw | Each credited account | Its credit remains until claimed |

There is no completion claim, no traceRoot and no arbiter. finalize only
executes an uncontested no-show. A contested no-show burns the cancel fee and
the driver bond instead of assigning a factual winner.

## Private relay

The secure relay work being integrated uses an explicit wallet-authenticated
session. Its intended responsibilities are:

- admit only the ride's passenger or assigned driver;
- carry a pickup address and chat before pickup;
- carry the highest signed voucher and retry delivery without asking the
  wallet to sign again;
- never hold a wallet or voucher private key, never move escrow and never turn
  an invalid signature into a valid one.

The relay is an availability and data-handling dependency. It can delay or drop
messages. The current Chrome profile is signed out of Supabase, and no project
URL or access token is configured in this environment. The dashboard shows a
sign-in page, so existing access cannot be inspected; this is not a claim that
no project exists under another account.

Twelve mocked Deno relay tests and type checks pass. Separate embedded PostgreSQL RLS tests reject
anonymous and outsider access, permit participants, isolate chain, contract and
ride, assign the sender on the server, and protect messages, memberships and
audit rows. Service-RPC atomic rollback also passes. That validates the schema,
policies and rollback behavior against PostgreSQL; it does not validate a hosted
Supabase project or edge-RPC bootstrap.

Without the relay, the on-chain money path remains available through
confirmDropoff and the deadline exits. A live voucher transport run requires a
configured relay because the driver must receive the passenger's signed
authorization.

## Frontend and hosting

The Vite application reads contract state from Base Sepolia, builds calls with
wagmi and produces EIP-712 vouchers in the browser. The passenger simulator is
available through ?simulate for a deterministic presentation; the normal path
uses phone geolocation. Both are frontend aids, not on-chain proofs.

GitHub Pages is the intended HTTPS static path; scripts and instructions live
in .github/workflows/pages.yml and frontend/DEPLOYMENT.md. GitHub reports no
Pages site, no Actions variables and no environments at this snapshot. The
available account can push but lacks admin and maintain permission. The owner
must configure the
[Actions variables](https://github.com/Newenc/Fairway/settings/variables/actions),
enable [GitHub Pages](https://github.com/Newenc/Fairway/settings/pages) and
verify the
[github-pages environment](https://github.com/Newenc/Fairway/settings/environments).

The local fallback runs Hardhat and MockUSDC on port 8545 and Vite on the LAN.
It proves the same contract rules without public-chain or HTTPS evidence. See
DEMO.md for commands and limitations.

## Remaining trust boundaries

| Boundary | Trusted for | What it cannot do |
| --- | --- | --- |
| Base | Transaction ordering, inclusion and liveness | Forge a wallet or voucher signature, or change constructor constants |
| USDC/Circle | Token accounting and transfer policy | Make contract credits spendable after a token freeze |
| HTTPS host | Serving the frontend | Signing for the user or accessing server secrets beyond the public build values |
| Secure relay | Message availability and access enforcement; it can inspect handled data unless extra encryption is added | Move funds, sign for a user or alter a voucher without invalidating it |
| Passenger browser | Secure storage of the per-ride voucher key and pickup secret | Protect funds if the browser is compromised; its exposure is bounded to that ride's fare |
| Wallet | Signing account transactions | Override contract state or spend another account's credit |
