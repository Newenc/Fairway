# Decisions

Status: **proposed** until the team validates it.

| # | Decision | Status | Why |
|---|---|---|---|
| 1 | Solidity + Hardhat 3 + viem + OpenZeppelin 5 | proposed | taught in the course |
| 2 | React + Vite + wagmi frontend | proposed | course kit; any framework allowed |
| 3 | USDC on Base Sepolia | proposed | stable price during a ride; adds Circle to the trust table |
| 4 | Supabase as relay | proposed | free tier, realtime, nothing to host; never touches funds |
| 5 | Pickup proof: 32-byte secret as QR code, commit-reveal | proposed | a 4-digit PIN can be brute-forced from the public commit |
| 6 | GPS only as evidence (Merkle root on claim) | proposed | phone GPS can be spoofed; no proof-of-location network on Base |
| 7 | Arbiter: 2-of-3 Safe, limited to disputed rides | proposed | Kleros is not on Base |
| 8 | Two npm projects (`contracts/`, `frontend/`), no workspace | proposed | simpler; matches the course kits |
| 9 | Rules taken from Uber France (cancel fee, waiting fee, no-show) | proposed | real, documented values |
