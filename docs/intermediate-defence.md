# Intermediate defence

Date: 2026-11-07, 14:00-14:30, 30 minutes total. No slides.

This note is the run sheet and the preparation checklist for issue
[#29](https://github.com/Newenc/Fairway/issues/29). It describes `origin/main` after the
Base Sepolia redeploy of 2026-11-06, not an aspirational version of it. Update
the truth table if `main` changes before the defence. The defence must describe what is actually available on the day.

For French oral practice, use the [likely jury questions and short answers](intermediate-defence-qa.fr.md).

## Current truth

The request-to-pickup half of a ride works end to end on Base Sepolia: the
passenger orders and can cancel, the driver accepts, arrives and scans the QR,
and the ride starts. Completion and disputes are not implemented yet.

**Demo funds warning:** once a ride reaches `InProgress` on this immutable
deployment, there is no implemented transition that releases its fare or the
driver bond. Use only disposable testnet amounts for the live pickup sequence.
Show an actual refund and withdrawal on a separate ride cancelled before
pickup; a future code change requires a new deployment and cannot unlock a ride
already started on this contract.

| Area | Available in this snapshot | Evidence or limit |
|---|---|---|
| Testnet contract | `Ride` is deployed and verified at `0x4e9a3a44236eD8Fe5A641572977471a348EcC57a` on Base Sepolia (block 55408466). | Redeployed after #39, so it includes `startRide`, `cancel` and `expire`. |
| Contract logic | `requestRide`, `cancel` (before and after acceptance), `expire`, `acceptRide`, `markArrived`, `startRide` and `driverLate` are exercised by passing tests. | `npm test` in `contracts/`: 40 passing and 12 `todo`. |
| Pickup logic | `startRide` checks the driver, state, and pickup commit, computes waiting time, and moves the ride to `InProgress`. | Five passing tests cover the secret, the free-wait boundary, the waiting fee, the caller, and the required state. |
| Settlement | `withdraw` checks a zero balance in an implemented function. | The payout and reset-after-payment test is still `todo`. |
| Not implemented | `confirmDropoff`, `dispute`, `claimNoShow`, `claimCompleted`, `abandon`, `finalize`, `defaultRule`, and `rule` still revert with `NotImplemented`. | `contracts/contracts/Ride.sol`. |
| Frontend | Passenger panel (order, cancel, pickup QR, withdraw) and driver panel (accept, arrive, scan, cancel) send real transactions with readable errors. | `frontend/src/PassengerPanel.tsx`, `frontend/src/DriverPanel.tsx`. |
| Wallets and relay | Wallet connection and superseded-chain detection exist. Supabase is only shown as configured or not configured. | No pickup address or chat relay yet (#25, #26). |
| Deployment configuration | The live contract has a 10% fee and demo amounts divided by 100 (0.09 USDC minimum driver net, 0.03 USDC driver bond), and the USDC address documented in the README. | The live `arbiter` and `treasury` are both `0x82AD84F84E5dBaF65b328448c61236F0dF209760`; the Safe 2-of-3 is not deployed or configured. |
| Documentation | Architecture, contract specification, decisions, trust notes, and the decentralisation test exist. | Issue #5 is closed after PR #35; its roles and trust table, decentralisation test, and addresses are in the README on `origin/main`. |
| Final demo | A placeholder exists. | `DEMO.md` still says it must be written before the final defence. |
| CI | Contract tests, typecheck and frontend build pass on `main`. | 40 passing and 12 `todo`. The tests do not exercise the unimplemented transitions. |

The #29 criterion "at least two working functions and a page that calls them"
is met: the page sends `requestRide`, `cancel`, `acceptRide`, `markArrived`,
`startRide`, `driverLate` and `withdraw` to the deployed contract. The ride stops
at `InProgress`: no one can complete or dispute it yet, and the presentation must
say so.

## 10 minutes: what runs

Live on Base Sepolia, two browser windows side by side: **passenger** (left) and
**driver** (right), each with its own MetaMask account. Keep a Basescan tab open
on the contract. One short terminal segment at the end.

### Before 14:00

- [ ] `frontend/.env.local` matches `.env.example` (address `0x4e9a...C57a`, block 55408466); `npm run dev` is running.
- [ ] Passenger and driver are two different accounts, each with Base Sepolia ETH for gas and USDC from faucet.circle.com (about 1 USDC each is plenty: amounts are divided by 100 on the testnet).
- [ ] Both presenters know the pickup ride's funds stay locked on this deployment; use disposable testnet amounts and reserve ride B for the withdrawal demo.
- [ ] Ride B is prepared: accepted more than 1 minute ago (testnet `freeCancelWindow`), to show the paid cancellation. Accept it within 2 minutes of the request (testnet `acceptWindow`).
- [ ] One full rehearsal of the sequence below on the testnet, then a fresh ride state.
- [ ] Fallback ready: `npm run node` and `npm run deploy:local -- --reset` in `contracts/`, `.env.local` with `VITE_CHAIN_ID=31337`.

### Run sheet

| Time | Window | Action | Message for the jury |
|---|---|---|---|
| 0:00-0:30 | | State the scope: request to pickup works live; completion and disputes do not exist yet. | Set expectations before showing anything. |
| 0:30-1:15 | Basescan | Show the verified `Ride` and its read tab (`getConfig`). | The rules are public code nobody can change after deployment. |
| 1:15-2:45 | Passenger | Pick pickup and destination, read the quote (fare, max waiting fee, total locked, driver net, public data), Order: approve then `requestRide`. | Funds go to the contract, not to us. Only a 5-character zone and the distance go public, never the address. |
| 2:45-3:45 | Driver | The request appears with zone, distance and net. Accept within 2 minutes (testnet `acceptWindow`), ETA at most 5 minutes: bond approval then `acceptRide`. | Refusing is free; accepting locks a bond (3 USDC in production, 0.03 on the testnet). |
| 3:45-4:15 | Passenger | Status turns `Accepted` without reload; show the free-cancel countdown and the arrival deadline. | Every state comes from contract events, no server. |
| 4:15-4:45 | Driver | "I'm here": `markArrived`. The passenger window shows the QR code. | Arriving after the promised deadline is impossible; anyone could then trigger `driverLate`. |
| 4:45-5:30 | Driver | Paste a wrong secret: the transaction is refused with a readable sentence, no wallet popup. | The contract checks the hash commit; a guessed value fails. |
| 5:30-6:30 | Driver | Scan the passenger's QR (or paste it): `startRide`, status `InProgress`, waiting fee shown. | The secret authorizes pickup, but it does not prove physical identity. This demo ride's test funds remain locked on this deployment; a future deployment cannot release them. |
| 6:30-7:45 | Passenger | On prepared ride B, cancel after the free window: the cancel fee (7.20 USDC in production, 0.072 on the testnet) to the driver, the rest back. Click Withdraw. | Pull payments: the contract credits balances, each person withdraws. |
| 7:45-8:45 | Terminal | `npm test` in `contracts/`: 40 passing, 12 `todo`. | Each rule boundary is tested; the `todo` list is the remaining work. |
| 8:45-10:00 | | Open `Ride.sol` on the `NotImplemented` functions and name their issues. | Completion (#17-#19), disputes (#23, #24), relay (#25). |

If a testnet transaction takes more than 60 seconds, switch to the local
deployment and say so. `DEMO.md` stays a placeholder: issue #6 owns the final
runbook.

## 10 minutes: design, trust, and plan

### What the chain protects

The fare and driver bond are locked in a per-ride escrow. Public deadlines let
anyone advance a silent process: expiry, driver lateness, challenges, abandonment,
and the default ruling. Settlement credits pull-payment balances, and money leaves
only through `withdraw`. The deployment owner therefore cannot change a fee or
move a balance after deployment.

The complete money path is:

1. The passenger requests a ride and locks the fare plus the maximum waiting fee
   (#8, #14).
2. A driver accepts before the window closes and locks the driver bond (#10,
   #16).
3. The driver marks arrival before the promised deadline (#11).
4. The passenger shows the pickup secret; the driver reveals it to `startRide`
   and the ride enters `InProgress` (#12, #15, #16).
5. The passenger confirms the dropoff, or the driver claims completion after a
   silent passenger. A challenge window remains before payment (#17-#21).
6. Settlement adds credits to `owed`; each beneficiary withdraws (#18, #21).
7. A disputed claim is frozen and settled only for that ride by the bounded
   arbiter, or by the default rule if the arbiter stays silent (#23-#28).

The off-chain relay carries an exact pickup address, pre-pickup chat, and later
the encrypted GPS trace. It can delay or drop those messages, but it cannot move
funds, sign for a wallet, or keep a funded ride from reaching a contract
deadline. The phone and wallet own keys and secrets; the frontend owns neither.

The trust boundary is intentionally narrow: the passenger, driver, and anyone
triggering a deadline are trusted for nothing; Circle is trusted for USDC
availability, Base for liveness, the relay for availability, and the 2-of-3 Safe
for a ruling only while a ride is disputed. The live snapshot is not yet on the
Safe configuration; issue #24 must close that gap before the final defence.

### From a 4-digit PIN to a 32-byte QR secret

The original proposal used a 4-digit PIN. The contract stores the public commit
`keccak256(abi.encode(pickupSecret))` before pickup. A PIN has only 10,000 possible
values, so anyone can hash all of them against that public commit and find the
PIN. A 4-digit reveal is therefore not a secret once the request is on-chain.

The current design generates a random 32-byte secret in the passenger's app. The
QR code is only the transport: it makes the 32-byte value easy to hand from the
passenger's screen to the driver's scanner. The security comes from the entropy,
approximately 256 bits when generated with a cryptographically secure random
source. Exhausting that space by hashing it against the commit is impractical,
unlike exhausting 10,000 PINs. The driver submits the revealed value to
`startRide`; the contract checks the commit and the ride state before changing
state.

This does not authenticate a human identity and it does not stop a photographed
or deliberately shared QR. Shorten the exposure window, reveal only when driver
and passenger meet, bind the secret to one ride, and rely on the contract's
one-time state transition. A passenger signature at dropoff is a possible
stronger extension, but it is outside the current acceptance criterion.

### Plan and ownership to the freeze

The order below follows the dependencies and assignees in the GitHub backlog. The
project board maps the work to four sprints: 2026-10-31, 2026-11-07, 2026-11-14,
and 2026-11-21. The final milestone is due 2026-11-27. Issue #6 says there is no
new code in the last week, so the proposed code freeze is **2026-11-20 at 18:00
Europe/Paris**; the final week is for documentation, a fixed deployment, and two
clean-profile rehearsals.

The slice owners remain those in issues #2, #3, and #4:

| Slice | Owner | Scope |
|---|---|---|
| #2 Request and pickup | Newenc | Request, acceptance, arrival, pickup secret, and their screens |
| #3 Waiting, no-show, and completion | KomiWolf | Waiting fee, claims, normal settlement, silent-party exits, and their screens |
| #4 Disputes and relay | haihuac03 | Supabase, evidence, dispute, arbiter Safe, and their screens |

Finish and order work as follows; an issue may start only when all of its listed
dependencies have merged.

| Target | Order | Open issues and owner | Exit condition |
|---|---|---|---|
| Sprint 1, done | 1-2 | #8, #10, #11 (Newenc), #9, #13, #14, #15 (KomiWolf), #5, #12, #16 (haihuac03) | Done 2026-11-06: a clean browser sends request, cancel, accept, arrive and pickup transactions on Base Sepolia with readable errors. |
| Sprint 2 | 3 | #17 (KomiWolf), then #18 (KomiWolf), then #19 (Newenc); start #25 (haihuac03) in parallel because it has no dependency | Waiting fee, no-show, normal payout, silent-passenger claim, abandonment, and relay schema are covered by tests. |
| Sprint 2 | 4 | #20 (KomiWolf) after #14, #17, #18; #21 (haihuac03) after #16-#19; #22 (Newenc) after #18 | Passenger and driver can complete the happy path; balances and event-derived history are visible. |
| Sprint 3 | 5 | #23 (haihuac03) after #19; #28 (KomiWolf) after #19 and #25; #26 (KomiWolf) after #25 and #16 | A claim can be challenged; GPS evidence can be committed and checked; pickup address/chat works independently of funds. |
| Sprint 3 | 6 | #24 (Newenc) after #23, then #27 (haihuac03) after #23 and #24 | Contract is redeployed with the 2-of-3 Safe as arbiter; one ruling executes through the Safe; dispute/default-rule screens are usable. |
| Sprint 3 | 7 | #7 (Newenc) after slices #2-#4 are mostly complete | One approved "going further" axis and its attack tests are documented; optional work is cut first if the critical path slips. |
| Freeze | 8 | All slice owners review the dependency graph; #6 remains for the final week | Frozen commit, frozen addresses, green required checks, and no unresolved P0/P1 defect. |
| Sprint 4, 2026-11-21 to 2026-11-27 | 9 | #6 (Newenc, haihuac03, KomiWolf) | `DEMO.md` is exact, two testnet rehearsals pass from clean profiles, wallets and USDC are pre-funded, one expired-deadline ride is prepared, and a local-node runbook is ready. |

The contract critical path is now
`#17 -> #18 -> #19 -> #23 -> #24 -> #27`. The UI path is `#20/#21 -> #27`. The relay path is `#25 -> #26/#28`. Work that does not reduce the
risk in those paths, especially #7, must not delay the freeze.

## 10 minutes: jury feedback

At minute 20, stop presenting and ask for feedback. Name a note taker before the
defence; the presenter must not try to write answers while speaking.

| Time | Action | Output |
|---|---|---|
| 20:00-21:00 | Show the three highest-impact choices awaiting feedback: the order of completion before disputes, the dispute/Safe path, and the choice of a "going further" axis. | A short, explicit list of decisions the jury can challenge. |
| 21:00-27:00 | Let the jury lead. Ask one prepared question at a time. Record the question, answer, decision, and owner. | Notes that distinguish advice from a required correction. |
| 27:00-29:00 | Read back the requested changes. Separate must-fix before freeze, optional extension, and accept-as-is. | Updated order or risk table in this file. |
| 29:00-30:00 | Confirm who owns each accepted follow-up and close with the next checkpoint. | One owner per action; no unnamed homework. |

If the jury identifies a gap in the current snapshot, say which issue already
tracks it and whether the proposed order changes. Do not defend an unimplemented
surface by describing the specification as if it were the running application.

## Risks and fallbacks

| Risk | Early warning | Fallback |
|---|---|---|
| A live transaction fails during the demo | Wallet on the wrong account or chain, empty USDC or ETH | Check both accounts before 14:00; on failure, read the error sentence aloud, then switch to the local deployment. Never describe the specification as the running app. |
| A contract change lands after the frontend ABI is generated | A related PR touches `Ride.sol` or events | Regenerate with `npm run abi` in `frontend/`, rebuild, and rerun the affected tests before merging. Freeze ABI changes at the same time as contract changes. |
| Safe or dispute work misses Sprint 3 | #23 is not merged by the start of #24 | Finish #23 and the default-rule test first; if the Safe cannot be executed in time, demo the default ruling and disclose that Safe execution remains open. Do not describe the deployer as an independent arbiter. |
| Supabase relay is unavailable or RLS is incomplete | #25 acceptance checks fail | Use the contract and pickup secret without the relay, exchange the address manually for the demo, and state that address/chat availability is degraded. Funded rides still reach deadlines. |
| GPS cannot be captured or verified | Browser permission or #28 fails | Commit `bytes32(0)` until #28 is ready and explain that GPS is evidence, not proof. Remove the trace claim from the final demo rather than fabricate a root. |
| Base Sepolia RPC, faucet, or sequencer is slow | More than 60 seconds for a receipt during rehearsal | Pre-fund wallets, pre-create any time-dependent ride, use a clean browser, and switch to the prepared local Hardhat deployment. Keep the previously captured explorer links as supporting evidence. |
| A deadline cannot be shown live | Testnet time or wallet delay | Prepare a ride whose deadline has already passed and trigger one permissionless exit such as `driverLate` or `expire`. The issue #6 checklist explicitly calls for this. |
| CI turns red | Typecheck or test failure on a merge candidate | Stop feature merges, repair the failing check, and rerun both package builds before the freeze. A red default branch is not an acceptable final runbook input. |
| Scope slips near the freeze | P0/P1 cards still in Backlog at the end of Sprint 3 | Cut #7 first, keep the money path and one bounded dispute path, and freeze #6 inputs with the implemented behavior. |
| Contract dependency advisories are not triaged | `npm ci` reports advisories | Record the result, identify runtime versus development exposure, update only compatible patches, and rerun the full contract and frontend checks before freezing. |
| Demo environment differs from rehearsal | Different browser profile, wallet, chain, or deployed block | Use the exact accounts, environment file, deployed address, and block documented by #6. Rehearse twice from a clean profile. |

## Questions for the jury

Ask the highest-impact questions first and write down the answers verbatim.

1. Is the contract escrow with pull payments the right trust boundary for this
   assignment, or should the next iteration add account abstraction to hide the
   approve/request and withdraw steps?
2. Is a 32-byte pickup secret enough for the expected threat model? Should the
   passenger also authorize dropoff with an EIP-712 signature?
3. For the "going further" axis, which gives the strongest defence: EAS ratings,
   Foundry invariants, a Slither-driven threat model, or EIP-712 dropoff
   authorization?
4. Is a GPS Merkle root stored on claim, with the encrypted trace kept off-chain,
   sufficient evidence for an arbiter, provided we explicitly state that GPS can
   be spoofed?
5. Which missing public-testnet path would you prioritize if one remains open at
   the freeze: the full driver UI, a Safe-ruled dispute, or the GPS evidence flow?
6. Is a prepared local Hardhat run acceptable as a fallback during the final
   defence if Base Sepolia is unavailable, or must every core scenario run on the
   public testnet even when the network degrades?
7. What retention and encryption expectation should we apply to the exact pickup
   address and pre-pickup chat, given that the relay never handles funds?

## Cross-member explanation checklist

Each member owns one slice and must be able to explain the other two without
using the owner as a safety net. The rehearsal is passed only when every cell
below is checked and the member can trace the relevant functions, tests, events,
and failure path from the repository.

| Presenter | Must explain | Check |
|---|---|---|
| Newenc | Slice #3 (KomiWolf): waiting-fee arithmetic, no-show, dropoff settlement, claim/finalize/abandon, passenger balance flow | [ ] Walkthrough [ ] Code [ ] Test [ ] Failure case |
| Newenc | Slice #4 (haihuac03): relay trust boundary, pickup address/chat, GPS evidence, dispute, Safe ruling, default rule | [ ] Walkthrough [ ] Code [ ] Test [ ] Failure case |
| KomiWolf | Slice #2 (Newenc): request, acceptance, arrival, pickup commit, QR handoff, and driver-bond paths | [ ] Walkthrough [ ] Code [ ] Test [ ] Failure case |
| KomiWolf | Slice #4 (haihuac03): relay trust boundary, GPS evidence, dispute, Safe ruling, default rule | [ ] Walkthrough [ ] Code [ ] Test [ ] Failure case |
| haihuac03 | Slice #2 (Newenc): request, acceptance, arrival, pickup commit, QR handoff, and driver-bond paths | [ ] Walkthrough [ ] Code [ ] Test [ ] Failure case |
| haihuac03 | Slice #3 (KomiWolf): waiting fee, no-show, completion, silent-party exits, and withdrawn balances | [ ] Walkthrough [ ] Code [ ] Test [ ] Failure case |

Run the rehearsal twice before the intermediate defence: once with the owner
observing, and once with the owner absent. The second run must not depend on
pointing to a line the owner finds in the IDE. At the final dry run, repeat it
from the frozen commit because the code and issue order will have changed.

## Evidence to retain

- The commit used for the defence and whether it equals `origin/main`.
- The verified contract address, token address, deploy block, and explorer links.
- Contract test result, contract typecheck result, contract build result, and
  frontend build result.
- The live RPC result showing deployed bytecode and `rideCount`.
- The list of open P0/P1 issues at handover and the owner of each.
- The jury's answers to the questions above and any change to the freeze order.
