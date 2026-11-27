# Sprint 2–4 status

Snapshot: 2026-11-24, issue states updated on 2026-11-27. Aiwa's authenticated GitHub account is `haihuac03`.

## Assigned work

| Issue | Sprint | Status | Delivered / remaining |
| --- | --- | --- | --- |
| [#21 driver no-show and balance](https://github.com/Newenc/Fairway/issues/21) | 2 | Closed | [PR #63](https://github.com/Newenc/Fairway/pull/63): deadline-gated no-show/finalize, contested outcome, balance and withdrawal. |
| [#25 secure Supabase relay](https://github.com/Newenc/Fairway/issues/25) | 2 | Closed | Code, migration, bootstrap, policies and tests merged in #63. Hosted project provisioned on 2026-11-26 and used by two wallets on 2026-11-27. |
| [#23 voucher settlement](https://github.com/Newenc/Fairway/issues/23) | 3 | Closed | [PR #62](https://github.com/Newenc/Fairway/pull/62): EIP-712 settlement, partial burn, timeout, ABI, attack tests and invariants. |
| [#27 driver vouchers and settlement](https://github.com/Newenc/Fairway/issues/27) | 3 | Closed | #63: highest verified voucher, reload recovery, route-lag warning, exact payout preview and settlement. |
| [#4 vouchers and relay slice](https://github.com/Newenc/Fairway/issues/4) | 3 | Closed | Implementation merged; public end-to-end runs recorded in DEMO.md. |
| [#6 demo and rehearsals](https://github.com/Newenc/Fairway/issues/6) | 4 | Closed | [DEMO.md](../DEMO.md) supplies the happy/partial/rejected/timeout run and jury Q&A. Deployed; first public run done on 2026-11-26. Two clean-profile rehearsals remain. |

Other owners' dependencies: Newenc owns #7, #19, #22, #28 and #57; KomiWolf owns
#26 and the waiting/completion slice #3. #63 also integrates pickup/chat and
passenger delivery needed by #26/#28. Their hosted-device checks remain separate.

## Executed verification

- **80 Hardhat tests**, zero TODO; contract TypeScript and production gas checks pass.
- **4 Foundry invariants**, 256 runs × 100 calls each, including burn liabilities and voucher settlement.
- **33 frontend tests**, production build, and **12 Deno protocol/handler tests** with frozen dependencies pass. Deno uses mocked Auth/RPC responses; these are not hosted-service tests.
- The actual SQL migration passes embedded PostgreSQL checks: participant access,
  outsider/anonymous denial, sender binding, ride/chain/contract isolation,
  immutability, Realtime publication, service-only membership writes and atomic
  rollback when the audit insert fails.
- `node scripts/local-smoke.mjs` passed against a disposable local deployment:
  full/partial credits conserve deposits; stranger, altered-amount and replay
  attempts fail; permissionless timeout and exact ERC-20 withdrawal succeed.
- The three disconnected tabs were inspected at 360 px against the local contract:
  no horizontal overflow or console errors. Connected phone flows were not tested.
- PRs #62 and #63 passed all their GitHub CI checks before merging. An independent
  DeepSeek review found no monetary/domain defect; its duplicate-delivery finding
  was fixed and regression-tested.

## Deployment prerequisites, in order

1. **Fresh Base Sepolia deployment.** Done on 2026-11-24: `0x2448119b4C7748AFDa57C9703f8b1B2a01F716c6`, block 63123792,
   verified. The old address `0x4e9a3a44236eD8Fe5A641572977471a348EcC57a` is incompatible.
2. **Hosted relay.** Done on 2026-11-26: project `wuqveccmdbpffnycnmck` set up per
   [relay/README.md](../relay/README.md) and wired into the hosted app. Both demo
   wallets signed in and a voucher was delivered and settled through it.
3. **HTTPS.** Done on 2026-11-24: GitHub Pages serves https://fairwayride.app/ from `main`,
   see [frontend/DEPLOYMENT.md](../frontend/DEPLOYMENT.md).
4. **Rehearse.** Fund two distinct test wallets, record the actual deployment card,
   and run [DEMO.md](../DEMO.md) twice from two clean browser profiles. Record
   receipts, the HTTPS URL and observed results before closing #6.

A first public run happened on 2026-11-26 (see DEMO.md); the two clean-profile
rehearsals of step 4 remain. The local
fallback uses `VITE_LOCAL_RPC_URL` with the laptop's LAN IP for phone reads;
plain HTTP still requires the simulator and pasted pickup code.
