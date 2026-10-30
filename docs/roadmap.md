# Roadmap

Milestones follow the course plan. Each task becomes a GitHub issue with an owner.

| Week | Ends | Goal |
|---|---|---|
| 1 | 2026-10-23 | subject declared |
| 2 | 2026-10-30 | skeleton, `Ride` stub deployed and verified on Base Sepolia, tasks assigned |
| 3 | 2026-11-06 | happy path implemented and tested; **intermediate defence** |
| 4 | 2026-11-13 | failure paths and deadlines tested; frontend performs every action |
| 5 | 2026-11-20 | disputes, relay, README justification, DEMO.md |
| 6 | 2026-11-27 | **code freeze and final defence** |

## Workstreams

| Stream | Tasks | Owner |
|---|---|---|
| Contract | `requestRide`, `cancel`, `expire`, `acceptRide`, `markArrived`, `driverLate` | |
| Contract | `startRide`, wait fee, `claimNoShow`, `confirmDropoff`, `claimCompleted`, `finalize`, `abandon` | |
| Contract | `dispute`, `rule`, `defaultRule`, permit funding | |
| Tests | one test per `it.todo` in `contracts/test/Ride.ts` (each author tests their functions) | all |
| Frontend | passenger flow: request, QR pickup secret, confirm, dispute | |
| Frontend | driver flow: open requests, accept, arrived, scan QR, claim | |
| Frontend | shared: tx states, errors shown, history from events | |
| Relay | Supabase project, address and chat tables, row level security | |
| Docs | README, roles table, DEMO.md, defence slides | all |
| Deploy | Base Sepolia deploy and verify, Safe arbiter | |
