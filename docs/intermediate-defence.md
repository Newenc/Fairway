# Intermediate defence

Date: 2026-11-06, 30 minutes total. No slides.

This note is the run sheet and the preparation checklist for issue
[#29](https://github.com/Newenc/Fairway/issues/29). It describes the repository
snapshot `4fb23cc18402d0993f1d42d4a405b6a03a5f7c5d` from `origin/main`, not an
aspirational version of it. Update the snapshot and the truth table if that
commit changes. The defence must describe what is actually available on the day.

## Current truth

The project is still a skeleton. It has five core contract paths covered by the
current passing tests, a verified testnet deployment, and a frontend that reads
the deployment. It does not yet have an end-to-end transactional ride flow in the
frontend.

| Area | Available in this snapshot | Evidence or limit |
|---|---|---|
| Testnet contract | `Ride` is deployed and verified at `0x5710532e88021e9E2c775ec325902415587c8D1b` on Base Sepolia. | Public RPC returned deployed bytecode and `rideCount() == 0` during preparation. This deployment predates #34: its `startRide` still reverts `NotImplemented`. |
| Contract logic | `requestRide`, `acceptRide`, `markArrived`, `startRide`, and the permissionless `driverLate` path are exercised by passing tests. | `npm test` in `contracts/`: 27 passing and 17 `todo`. |
| Pickup logic | `startRide` checks the driver, state, and pickup commit, computes waiting time, and moves the ride to `InProgress`. | Five passing tests cover the secret, the free-wait boundary, the waiting fee, the caller, and the required state. |
| Settlement | `withdraw` checks a zero balance in an implemented function. | The payout and reset-after-payment test is still `todo`. |
| Not implemented | `cancel`, `confirmDropoff`, `dispute`, `claimNoShow`, `claimCompleted`, `expire`, `abandon`, `finalize`, `defaultRule`, and `rule` still revert with `NotImplemented`. | `contracts/contracts/Ride.sol`. |
| Frontend | The page reads `getConfig` and `rideCount` from the deployed contract and builds successfully. | `frontend/src/App.tsx`. Passenger and driver transaction panels are `TODO`. |
| Wallets and relay | Wallet connection and superseded-chain detection exist. Supabase is only shown as configured or not configured. | There is no live pickup address, chat, QR, or transaction UI. |
| Deployment configuration | The live contract has a 10% fee, 9 USDC minimum driver net, 3 USDC driver bond, and the USDC address documented in the README. | The live `arbiter` and `treasury` are both `0x82AD84F84E5dBaF65b328448c61236F0dF209760`; the Safe 2-of-3 is not deployed or configured. |
| Documentation | Architecture, contract specification, decisions, trust notes, and the decentralisation test exist. | Issue #5 remains open; PR #35 is approved but not merged, so its README changes are not yet on `origin/main`. |
| Final demo | A placeholder exists. | `DEMO.md` still says it must be written before the final defence. |
| CI | Contract tests and typecheck pass in this checkout. | On snapshot `4fb23cc`, `npm test` reports 27 passing and 17 `todo`; `npm run typecheck` passes. The tests do not exercise the unimplemented transitions. |

Therefore the #29 criterion "at least two working functions and a page that calls
them" is only partly true: the deployed contract exposes working functions and
the page calls deployed read functions, but no page currently sends a ride
transaction. PR #37 proposes the first driver transaction flow, but it is still a
draft. The intermediate presentation must say that explicitly. It must not claim
that a passenger can order and complete a ride in the UI.

## 10 minutes: what runs

Use one browser screen and one short terminal segment. Keep a second browser tab
on Basescan. If the transactional UI is not merged by the defence, use the fallback
script below without pretending that the tests are the product.

| Time | Action | Message for the jury |
|---|---|---|
| 0:00-0:45 | State the scope: "This is the current `origin/main` snapshot. The contract and read-only page run; the transactional ride UI is still open." | Set expectations before showing anything. |
| 0:45-2:15 | Open the frontend, connect or identify the network, and show the contract address, ride count, fee, and minimum driver net. | The frontend is reading the public deployment, not fixture data. |
| 2:15-3:15 | Open the verified contract on Basescan and show its transaction/read contract tabs. | The deployment is public, verifiable, and inspectable. |
| 3:15-7:00 | Run `npm test` in `contracts/` and point to the passing `requestRide`, `acceptRide`, `markArrived`, `startRide`, and permissionless `driverLate` cases. | These are the implemented rule boundaries, including rejected ETA and pickup secret, wrong caller, late acceptance, paid and free waiting time, and expired arrival. The waiting-fee cap test remains `todo`. |
| 7:00-8:15 | Run `npm run build` in `frontend/` or show the already built page. | The read-only client is stable enough to launch; the write screens remain the gap. |
| 8:15-9:15 | Show the `TODO` panels in `frontend/src/App.tsx` and the `NotImplemented` functions in `Ride.sol`. | The remaining work is visible in code, not hidden behind a mocked screen. |
| 9:15-10:00 | Give the one-sentence state: deployed readable contract, source and tests through pickup, no deployed pickup logic or merged end-to-end app transaction, completion and disputes next. | Hand over cleanly to design and plan. |

Before running this segment, open `DEMO.md` only to confirm that it remains a
placeholder. Do not use it as a runbook. Use this section for the intermediate
defence. Issue #6 owns the final runbook.

If the write UI closes the gap before the defence, replace the terminal emphasis
with the live `requestRide -> acceptRide -> markArrived -> startRide` sequence,
retain the local tests as evidence, and update the snapshot above. Until PR #37
or equivalent is merged, the script above is the complete honest demo.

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
| Immediate work after the intermediate defence | 1 | Merge #5 (haihuac03, PR #35 approved and open); finish #10 (Newenc) and #9 (KomiWolf); keep #16 (haihuac03) in draft PR #37 until its prerequisites are complete | CI's existing commands pass, the live contract remains reproducible, and the README contains the trust table, decentralisation test, and addresses. |
| Sprint 1 carry-over | 2 | #13 (KomiWolf), then #14 (KomiWolf); #15 can proceed now that #12 is merged (KomiWolf); #16 follows #10, #11, #12 (done), #13 and the QR format from #15 (haihuac03) | A clean browser can send request, accept, arrive, and pickup transactions with readable allowed/rejected states. |
| Sprint 2 | 3 | #17 (KomiWolf), then #18 (KomiWolf), then #19 (Newenc); start #25 (haihuac03) in parallel because it has no dependency | Waiting fee, no-show, normal payout, silent-passenger claim, abandonment, and relay schema are covered by tests. |
| Sprint 2 | 4 | #20 (KomiWolf) after #14, #17, #18; #21 (haihuac03) after #16-#19; #22 (Newenc) after #18 | Passenger and driver can complete the happy path; balances and event-derived history are visible. |
| Sprint 3 | 5 | #23 (haihuac03) after #19; #28 (KomiWolf) after #19 and #25; #26 (KomiWolf) after #25 and #16 | A claim can be challenged; GPS evidence can be committed and checked; pickup address/chat works independently of funds. |
| Sprint 3 | 6 | #24 (Newenc) after #23, then #27 (haihuac03) after #23 and #24 | Contract is redeployed with the 2-of-3 Safe as arbiter; one ruling executes through the Safe; dispute/default-rule screens are usable. |
| Sprint 3 | 7 | #7 (Newenc) after slices #2-#4 are mostly complete | One approved "going further" axis and its attack tests are documented; optional work is cut first if the critical path slips. |
| Freeze | 8 | All slice owners review the dependency graph; #6 remains for the final week | Frozen commit, frozen addresses, green required checks, and no unresolved P0/P1 defect. |
| Sprint 4, 2026-11-21 to 2026-11-27 | 9 | #6 (Newenc, haihuac03, KomiWolf) | `DEMO.md` is exact, two testnet rehearsals pass from clean profiles, wallets and USDC are pre-funded, one expired-deadline ride is prepared, and a local-node runbook is ready. |

The contract critical path is now
`#17 -> #18 -> #19 -> #23 -> #24 -> #27`; #12 merged in `4fb23cc` and no longer
blocks it. The UI path is `#13 -> #14/#16 -> #20/#21 -> #27`, with #16 still in
draft PR #37. The relay path is `#25 -> #26/#28`. Work that does not reduce the
risk in those paths, especially #7, must not delay the freeze.

## 10 minutes: jury feedback

At minute 20, stop presenting and ask for feedback. Name a note taker before the
defence; the presenter must not try to write answers while speaking.

| Time | Action | Output |
|---|---|---|
| 20:00-21:00 | Show the three highest-impact choices awaiting feedback: the honest demo gap, the dispute/Safe path, and the choice of a "going further" axis. | A short, explicit list of decisions the jury can challenge. |
| 21:00-27:00 | Let the jury lead. Ask one prepared question at a time. Record the question, answer, decision, and owner. | Notes that distinguish advice from a required correction. |
| 27:00-29:00 | Read back the requested changes. Separate must-fix before freeze, optional extension, and accept-as-is. | Updated order or risk table in this file. |
| 29:00-30:00 | Confirm who owns each accepted follow-up and close with the next checkpoint. | One owner per action; no unnamed homework. |

If the jury identifies a gap in the current snapshot, say which issue already
tracks it and whether the proposed order changes. Do not defend an unimplemented
surface by describing the specification as if it were the running application.

## Risks and fallbacks

| Risk | Early warning | Fallback |
|---|---|---|
| No transactional UI exists at the defence | `#13` or `#14` remains open, and #16 remains in draft PR #37 | Present the honest read-only UI plus local contract tests, then make the write UI the first post-defence priority. Never describe a test or a draft PR as a completed user flow. |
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
