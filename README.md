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
- Public deployment remains pending: the old Base Sepolia address is incompatible,
  no authenticated Supabase project is available, and Pages needs repository-admin
  setup. The code and deployment instructions are prepared.
- No hosted two-phone or clean-profile rehearsal has been completed. See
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
phone fallback, including its limitations, is in [DEMO.md](DEMO.md).

## Base Sepolia redeployment gate

The final demo requires a fresh deployment of the post-#23 contract. Do not use
an existing address merely because a frontend page loads.

Secrets belong in the Hardhat keystore or the process environment; never commit
them. The necessary secrets are currently absent from this environment:
BASE_SEPOLIA_RPC_URL, a funded Base Sepolia deployer key and ETHERSCAN_API_KEY.
The non-secret command npx hardhat keystore list reports "No production keystore
found"; no secret was read.

After the contract is final:

    cd contracts
    npm run build
    npm test
    npx hardhat keystore set BASE_SEPOLIA_RPC_URL
    npx hardhat keystore set BASE_SEPOLIA_PRIVATE_KEY
    npx hardhat keystore set ETHERSCAN_API_KEY
    npm run deploy:base-sepolia

The deploy script uses --build-profile production and the fresh
Ignition deployment id fairway-vouchers-84532. The old chain-84532 journal
targets the legacy contract and must be preserved. Read the new address from
contracts/ignition/deployments/fairway-vouchers-84532/deployed_addresses.json,
not from the chain-84532 directory.

Then regenerate the frontend ABI, put the new Ride address and deployment block
in the frontend environment, and rebuild the hosted HTTPS app. The deployment
must expose settle, must not expose claimCompleted, and must return no traceRoot
field.

The hosted Pages path is documented in
[frontend/DEPLOYMENT.md](frontend/DEPLOYMENT.md). Its repository variables and
Pages environment are currently empty, and the repository reports no Pages site.
An owner/administrator must configure
[Actions variables](https://github.com/Newenc/Fairway/settings/variables/actions),
enable [GitHub Pages](https://github.com/Newenc/Fairway/settings/pages), and
create or verify the
[github-pages environment](https://github.com/Newenc/Fairway/settings/environments).
The available session can inspect the configuration and has push access, but
does not have admin or maintain permission.

## Deployment evidence

The following values are intentionally blank until observed. They must be
filled after the final deployment and before a rehearsal.

| Item | Final value |
| --- | --- |
| Frozen commit | pending |
| Base Sepolia Ride | pending final redeploy and verification |
| Base Sepolia USDC | 0x036CbD53842c5426634e7929541eC2318f3dCF7e |
| Ride deployment block | pending |
| Hosted HTTPS app | pending |
| Secure relay project | pending |
| Passenger account | pending |
| Driver account | pending |

### Legacy deployment, not usable for the final demo

Base Sepolia Ride
0x4e9a3a44236eD8Fe5A641572977471a348EcC57a (verified, block 55408466) and the
USDC address above belong to an older contract generation. That address still
has the arbiter-era interface and the interim completion path. It needs a
redeploy; put no new funds through it and do not present it as proof of the
EIP-712 settlement design.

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
