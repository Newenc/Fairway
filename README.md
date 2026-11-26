# Fairway

Fairway is a ride-hailing prototype where the fare is escrowed in USDC by a
smart contract. The contract checks a per-ride pickup secret and payment
vouchers; no arbiter decides who is right. During the ride, the passenger's app
signs cumulative EIP-712 vouchers and the driver settles with the highest valid
one. Cancellations, lateness and silent rides have contract deadlines that
anyone can trigger.

Epitech G-ING-910, final-defence project. This is a testnet prototype, not a
production ride-hailing service.

## Status at 2026-11-24

The contract, driver interface and secure relay implementation are merged:

- [PR #62](https://github.com/Newenc/Fairway/pull/62) closes #23: EIP-712 settlement,
  full/partial credits, burned tranche and timeout, without claimCompleted or traceRoot.
- [PR #63](https://github.com/Newenc/Fairway/pull/63) closes #21 and #27: driver
  no-show/balance, verified vouchers and settlement, plus the authenticated relay,
  pickup/chat and passenger delivery integration.
- Verification: 80 contract tests, 4 Foundry invariants, 28 frontend tests,
  12 Deno tests, PostgreSQL RLS checks and a local JSON-RPC smoke run. Builds and
  type checks pass. Both merged PRs passed GitHub CI.
- Deployed: the contract is live and verified on Base Sepolia and the frontend is
  served over HTTPS at https://fairwayride.app/ (see Deployment evidence).
  The Supabase relay is provisioned (https://wuqveccmdbpffnycnmck.supabase.co); a first public run used it on 2026-11-26 (see DEMO.md).
- No clean-profile rehearsal has been completed. See
  [DEMO.md](DEMO.md) for the exact run and the evidence still required.

The operational checklist and external blockers are in
[docs/sprint-status.md](docs/sprint-status.md).

## Roles and trust

This is the target design for the final contract and secure relay. It is not a
claim that every integration is already deployed. Voucher signatures are
scoped by the EIP-712 domain (Fairway version 1, chain and verifying contract)
and by the per-ride voucher key.

| Role | Can | Failure or abuse | If it disappears |
| --- | --- | --- | --- |
| Passenger | Request a ride and lock fare plus maximum waiting fee; cancel in the allowed window; sign cumulative vouchers with the ride key; confirm drop-off; contest a no-show claim. | Cannot take another ride's escrow. If they stop signing near the end, one unsigned tranche is burned. | The driver settles with the highest voucher received. After maxRideDuration anyone can abandon the ride; one tranche is burned, the rest is refunded and the driver's bond is returned. |
| Driver | Accept and lock a bond; mark arrival; start with the passenger's pickup secret; settle a ride once with a voucher signed by that ride's voucher key; claim a no-show; withdraw credits. | Cannot start without the matching secret, settle another ride's voucher, settle twice, or receive more than the passenger signed. Late arrival or a contested no-show costs the bond. | Before pickup the passenger can cancel. After a late arrival deadline anyone can refund the fare and bond. After a started, unsettled ride anyone can abandon at the timeout. |
| Voucher key | A key generated for one ride and held in the passenger's browser; sign cumulative Voucher(rideId, amount) messages for that ride only. | If stolen, it can authorize a larger amount for this ride, up to the fare, to its assigned driver. It cannot direct funds elsewhere, touch another ride or spend a wallet balance. | The passenger's wallet can still confirm drop-off and pay the full fare. The driver cannot settle from a voucher that was never delivered. |
| Treasury | Receive the proportional protocol fee credited at settlement. | Cannot change the fee, move escrow or seize another account's credit. | The fee remains an unclaimed credit; settlement already completed is unaffected. |
| Anyone | Expire unaccepted requests, trigger missed arrival deadlines, finalize an uncontested no-show, abandon an over-time ride, and withdraw their own balance. | Can only execute the transition written for that ride and deadline. Nobody else's credit changes recipient. | Another account can perform the same public action. |
| Deployer | Choose constructor parameters once. | Has no pause, upgrade, fee setter, withdrawal-by-owner or account-ban function. | No contract action depends on the deployer after deployment. |
| Relay | Authenticate participants and carry the exact pickup address, pre-pickup chat and signed vouchers. | Can delay, drop or inspect the data it carries unless an additional encryption layer is added. It cannot create a valid passenger signature, change a voucher or move escrow funds. | The pickup details must be exchanged directly. Without a delivered voucher, the driver cannot call settle; the full-fare confirmDropoff path and contract deadlines remain available. |
| Base sequencer | Order and include transactions. | Can delay or reorder transactions and can shift a deadline by seconds. It cannot forge a wallet signature or change contract rules. | Transactions wait until sequencing resumes; already funded rides keep their escrow and deadlines. |
| Circle (USDC issuer) | Issue USDC and freeze addresses under its token policy. | Can freeze transfers, including USDC held by the escrow. | The contract cannot override a token-level freeze. |

There is no arbiter, dispute bond, rule window, default ruling or role that can
choose a winner. The no-show contest in the contract destroys the claimed
cancel fee and the driver's bond; it does not hand the decision to an operator.

## Decentralisation test

If Ride.sol and USDC escrow were replaced by one administrator and a database,
that operator could change the commission, hold a driver's earnings, block an
account, refund a favoured passenger or keep an unfinished ride's funds.

In the target contract, the fare enters a public escrow at request time. The fee
and deadlines are constructor constants, every ride has a permissionless exit,
and payouts are pull credits. Events expose each state change. There is no fee
setter, pause, upgrade or owner withdrawal.

The design still trusts Base for liveness and USDC for the token transfer. The
relay is trusted for availability and for handling message data within its
service boundary. A compromised passenger browser can sign its own ride's
vouchers; a compromised driver or passenger wallet can withdraw only the credit
credited to it. Details and known limitations are in
[docs/decentralisation-test.md](docs/decentralisation-test.md).

## Quick start

Requirements: Node 24 and npm.

    cd contracts
    npm install
    npm test

For a local chain, use two terminals:

    cd contracts
    npm run node

    cd contracts
    npm run deploy:local -- --reset

Then set VITE_CHAIN_ID=31337 and the printed local Ride and token addresses in
frontend/.env.local, run npm run abi in frontend, and start the app:

    cd frontend
    npm install
    npm run dev

The local deployment uses MockUSDC and funds Hardhat accounts 0-2. The exact
local fallback, including its limitations, is in [DEMO.md](DEMO.md).

## Base Sepolia deployment

Deployed on 2026-11-24 with `npm run deploy:base-sepolia` in `contracts/`
(production build profile, Ignition id `fairway-vouchers-84532`). Secrets live in
the Hardhat keystore, never in the repository. The record is in
`contracts/ignition/deployments/fairway-vouchers-84532/`; the older `chain-84532`
journal belongs to the legacy contract.

A contract change needs a new deployment, then the new address and block in the
repository variables `VITE_RIDE_ADDRESS` and `VITE_RIDE_DEPLOY_BLOCK`. The site is
published by GitHub Pages, see [frontend/DEPLOYMENT.md](frontend/DEPLOYMENT.md).

## Deployment evidence

Values still pending must be filled before a rehearsal.

| Item | Final value |
| --- | --- |
| Frozen commit | Last commit on `main` before the 2026-11-27 freeze |
| Base Sepolia Ride | [0x2448119b4C7748AFDa57C9703f8b1B2a01F716c6](https://sepolia.basescan.org/address/0x2448119b4C7748AFDa57C9703f8b1B2a01F716c6#code) (verified) |
| Base Sepolia USDC | 0x036CbD53842c5426634e7929541eC2318f3dCF7e |
| Ride deployment block | 63123792 |
| Hosted HTTPS app | https://fairwayride.app/ |
| Secure relay project | https://wuqveccmdbpffnycnmck.supabase.co |
| Passenger account | [0x7939723e059fBf212ebdC57Cc50EF0c953e32f5A](https://sepolia.basescan.org/address/0x7939723e059fBf212ebdC57Cc50EF0c953e32f5A) |
| Driver account | [0xD09186B6967A6f01fF6Dd6aC64f55C8738Eb5CEC](https://sepolia.basescan.org/address/0xD09186B6967A6f01fF6Dd6aC64f55C8738Eb5CEC) |

### Legacy deployment, not usable for the final demo

Base Sepolia Ride
0x4e9a3a44236eD8Fe5A641572977471a348EcC57a (verified, block 55408466) and the
USDC address above belong to an older contract generation. That address still
has the arbiter-era interface and the interim completion path. Put no new
funds through it and do not present it as proof of the EIP-712 settlement design.

## Docs

- [Demo runbook and jury Q&A](DEMO.md)
- [Architecture](docs/architecture.md)
- [Contract spec](docs/contract-spec.md): states, functions, deadlines and money
- [Roles and trust](docs/roles-trust.md)
- [Decentralisation test](docs/decentralisation-test.md)
- [Decisions](docs/decisions.md)
- [Sprint status and external blockers](docs/sprint-status.md)
- [Visual identity](docs/design.md)
- [Security](docs/security.md): attack tests, Slither, threat model, invariants
- [Gas report](docs/gas.md)
- [Contributing](CONTRIBUTING.md)
