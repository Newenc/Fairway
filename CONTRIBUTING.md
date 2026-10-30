# Contributing

## Workflow

1. Pick an issue on the project board and assign yourself.
2. Branch from `main`: `feat/<short-name>`, `fix/<short-name>` or `docs/<short-name>`.
3. Open a pull request; one teammate reviews it; CI must pass.
4. Squash and merge. Never push directly to `main`.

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
