# Contributing

## Workflow

1. Each slice issue has one owner: contract, tests and frontend for that feature.
2. Branch from `main`: `feat/<short-name>`, `fix/<short-name>` or `docs/<short-name>`.
3. Open a pull request and merge it yourself once CI passes.
4. Ask for a review when you change the shared interface: contract functions, events, errors.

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
