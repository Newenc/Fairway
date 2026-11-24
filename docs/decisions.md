# Decisions

Status values describe the project decision. "Pending" means the decision has
been made but its final integration or external setup is not yet verified.

| # | Decision | Status | Why |
| --- | --- | --- | --- |
| 1 | Solidity, Hardhat 3, viem and OpenZeppelin 5 | Accepted | Fits the course stack and provides typed EIP-712, token and reentrancy support. |
| 2 | React, Vite and wagmi frontend | Accepted | Course-compatible, static hosting path and direct wallet integration. |
| 3 | USDC escrow on Base Sepolia | Accepted for the prototype | Stable unit of account during a ride; Circle remains a token-policy dependency. |
| 4 | Wallet-authenticated Supabase relay | Pending external setup | Carries address, chat and vouchers without owning funds. Current environment is signed out and has no configured project values. |
| 5 | Pickup proof is a 32-byte secret shown as a QR code | Accepted | A four-digit PIN can be brute-forced from its public commit. |
| 6 | Passenger GPS drives only the passenger's own voucher amounts and never leaves the phone | Accepted | Spoofing cannot prove progress to another party; it can only affect what that passenger signs. |
| 7 | No arbiter, dispute bond, rule window or default decision | Accepted | An external judge is central authority, and a 50/50 default creates an incentive to abuse silence. |
| 8 | Voucher(rideId, amount) is cumulative EIP-712 data under Fairway, version 1, chain and contract | Accepted; implemented in #23 | Binds signatures to one ride, contract and chain and avoids prompts for every tranche. |
| 9 | The assigned driver alone settles once while InProgress | Accepted; implemented in #23 | Prevents the passenger app from settling with an old lower voucher and blocks third-party settlement. |
| 10 | Driver and treasury shares round down independently; the passenger receives the remainder | Accepted | Every token unit is conserved and the arithmetic is deterministic. |
| 11 | One tranche is burned on a partial settlement | Accepted | Closing the app just before the end must not save the last tranche. Honest early termination costs one tranche. |
| 12 | abandon applies the zero-amount split after maxRideDuration | Accepted; implemented in #23 | Accrued waiting remains payable, driver bond returns, one tranche burns and the passenger recovers the rest. |
| 13 | claimCompleted and traceRoot are removed | Accepted; implemented in #23 | Completion follows a voucher; GPS positions are not evidence or on-chain data. |
| 14 | Two phones over HTTPS, with a local Hardhat fallback | Pending | HTTPS enables geolocation and scanned pickup; no hosted site or phone rehearsal exists yet. |
| 15 | Evidence labels distinguish automated, local and public execution | Accepted | A local JSON-RPC pass, unit test or rehearsed script is not a verified public deployment or phone rehearsal. |
| 16 | Use an existing Supabase project rather than create another account | Pending authorization | The current Chrome profile is signed out. A project may exist under another account, but it is not discoverable or configured here. |
