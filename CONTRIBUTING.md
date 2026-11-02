# Contributing

## Tasks

All work is tracked in [issues](https://github.com/Newenc/Fairway/issues) and on the [project board](https://github.com/users/Newenc/projects/1).

- The work is split into three slices (#2, #3, #4). Each slice has an owner who answers for it end to end; sub-issues can be assigned to others to balance the load. Everyone explains every slice at the defences.
- Each slice has sub-issues, one per pull request. Each issue says why it matters, what it depends on and when it is done.
- The `Sprint` field says which week an issue is planned for. Take issues from the current sprint, in dependency order.
- Work outside an issue? Create the issue first, so the board stays complete.

## Board

| Column | Meaning |
|---|---|
| Backlog | Not started |
| In progress | Assigned and being worked on, pull request included |
| Done | Merged to `main` |

Assign yourself and move the card to In progress when you start. It moves to Done by itself when the pull request is merged.

## Workflow

1. Branch from `main`: `feat/<short-name>`, `fix/<short-name>` or `docs/<short-name>`.
2. Open a pull request with `Closes #<issue>` in its description.
3. Merge it yourself once CI passes. No review is required.
4. Changing the shared interface (contract functions, events, errors)? Tell the others before merging, it breaks their code.

Small fixes can go straight to `main`.

## Commits

`[ADD]`, `[FIX]`, `[UPDATE]` or `[DEL]`, then a short description:

```
[ADD] requestRide and its tests
[FIX] wait fee rounding
```

## Rules

- Every contract function ships with its tests: happy path, each revert, each role boundary.
- Contract change: run `npm run abi` in `frontend/` and commit the new ABI.
- No secrets in git: Hardhat keystore for keys, `.env.local` for the frontend.
- Everything in the repo is in English.
