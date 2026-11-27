# Fairway demo

This runbook is prepared for the final defence. The contract is deployed and the
app is hosted over HTTPS and the relay is live. The demo runs on one computer
from two browser profiles side by side, passenger P and driver D, each with its
own MetaMask account, so one shared screen shows both sides. A first public run
is recorded below; the clean-profile rehearsals are still to do.

## Executed evidence and rehearsal boundary

### Real executed evidence

These checks were run on 2026-11-24 and may be cited as integration evidence,
not as a public-testnet or phone rehearsal:

- Settlement PR #62 is merged to main at ebbf649 and issue #23 is closed. The
  final contract passes 80 Hardhat tests, zero TODO, 4 Foundry tests and
  typecheck; its contracts and frontend CI checks passed.
- Driver/relay PR #63 is merged and closes #21 and #27. The frontend has
  28 passing Vitest tests and its production build passes.
- Twelve Deno relay tests and type checks pass with mocked service/RPC responses.
  Separate embedded PostgreSQL RLS tests cover
  anonymous and outsider denial, participant access, chain + contract + ride
  isolation, server-assigned sender identity and anti-spoof behavior, immutable
  message protection, protected memberships, audit records and service-RPC
  atomic rollback. This does not prove a hosted Supabase project or edge-RPC
  bootstrap.
- A disposable local Hardhat deployment was exercised over JSON-RPC by
  scripts/local-smoke.mjs with passenger, driver, treasury and stranger
  accounts.
- That smoke run passed a full-fare EIP-712 settlement and a 14/20 partial
  settlement, conserved total credits, rejected a stranger caller, an altered
  amount and a duplicate settle, then abandoned an overdue ride through a
  stranger and verified the exact ERC-20 withdrawal.
- The local chain was reverted to its snapshot after the check. It was not a
  phone test, HTTPS test or Base Sepolia deployment.
- A 360 px browser check loaded three local-contract tabs with no console errors
  and no horizontal overflow. The tabs were disconnected views only, so this is
  layout evidence, not a wallet, relay or phone run.

### Still unexecuted

- No clean-browser-profile rehearsal has been completed.
- The local fallback was checked on 2026-11-27 up to the wallet: node, local
  deployment, scripts/local-smoke.mjs and the app served against the node. No
  wallet has run a ride on it.
- No phone run: the camera QR scan and real GPS are not part of the demo.

The existing Base Sepolia address 0x4e9a3a44236eD8Fe5A641572977471a348EcC57a is
old contract evidence. It has an incompatible arbiter-era voucher interface.
Do not use it for any run below.

### Executed on 2026-11-24

- Final contract deployed and verified on Base Sepolia (address below).
- Frontend published by GitHub Pages over HTTPS (URL below), built against that address.

### Executed on 2026-11-26

- Supabase relay provisioned: Web3 sign-in, migration, function secrets and
  `relay-bootstrap` deployed; the hosted app is rebuilt with its URL and public key.
  The function answers the app origin and rejects a request without a session.
- First public run on https://fairwayride.app/?simulate from two Chrome profiles
  with the P and D accounts below:
  - Ride 3, full fare paid by the passenger with confirmDropoff:
    [RideCompleted](https://sepolia.basescan.org/tx/0x64a9e86c481fbc2daae513f404bce64150ce9507582cc01b26b82906e7f6ae26)
    toDriver 121050 (waiting fee 1050 included), fee 10000, refund 68950.
  - Ride 4, wrong pickup secret refused in the interface, then a 14/20 voucher
    delivered through the relay and settled by the driver:
    [RideCompleted](https://sepolia.basescan.org/tx/0x0f92cb1bd15adda581d64dbe00cffdc4e6fa305d3868126a74d6cd084facc12a)
    toDriver 93000, fee 7000, refund 95000, 5000 burned.
  - Ride 5, left unsigned past maxRideDuration, then abandoned by the passenger:
    [RideCancelled](https://sepolia.basescan.org/tx/0xaed213825fffe2fa4c65fc4dff2befaeb3681b495b0a65e2c8d6359c080f002d)
    toDriver 30000, refund 165000, 5000 burned. Both accounts then withdrew.
  - Ride 7, on the hosted app after the interface update: pickup spot and chat
    exchanged through the relay, then a full 20/20 voucher settled by the driver:
    [RideCompleted](https://sepolia.basescan.org/tx/0xed1c62f1f814e7fc7d783cc1b0226b931e465b7e7826ad1f281b24e9780f52c7)
    toDriver 120000, fee 10000, refund 70000.
  - Rides 3 to 7 were sent while MetaMask had turned both accounts into EIP-7702
    smart accounts: the explorer shows a MetaMask relayer as sender and Ride as an
    internal call, with msg.sender still P or D. Both accounts are standard again
    since 2026-11-27, so demo transactions go from P or D straight to Ride.
  - Both wallets signed in to the relay; the driver screen showed the signed amount.

## Deployment card

Do not start the clock or call an explorer link until every row has been
observed. Rows that still describe an observation are pending.

| Value | Required observation |
| --- | --- |
| Final commit | The frozen commit handed to the jury |
| Ride address | [0x2448119b4C7748AFDa57C9703f8b1B2a01F716c6](https://sepolia.basescan.org/address/0x2448119b4C7748AFDa57C9703f8b1B2a01F716c6#code) |
| USDC address | 0x036CbD53842c5426634e7929541eC2318f3dCF7e |
| Ride deployment block | 63123792 |
| HTTPS app | https://fairwayride.app/ |
| Secure relay URL | https://wuqveccmdbpffnycnmck.supabase.co |
| Passenger P | [0x7939723e059fBf212ebdC57Cc50EF0c953e32f5A](https://sepolia.basescan.org/address/0x7939723e059fBf212ebdC57Cc50EF0c953e32f5A) |
| Driver D | [0xD09186B6967A6f01fF6Dd6aC64f55C8738Eb5CEC](https://sepolia.basescan.org/address/0xD09186B6967A6f01fF6Dd6aC64f55C8738Eb5CEC) |

The final ABI gate must show settle(rideId, amount, signature), must omit
claimCompleted, and must not return a traceRoot field. If that gate fails, the
demo is a rehearsal of the old contract, not final evidence.

The deployment uses the fresh Ignition id fairway-vouchers-84532.
Do not reuse or reconcile the legacy chain-84532 deployment journal.

## Fixed demo fixture

Use the same route for the happy and partial rides:

- Pickup: Epitech Paris, Le Kremlin-Bicêtre, at 48.8156, 2.3631.
- Destination: Gare de Lyon, at 48.8443, 2.3744.
- Displayed road estimate: 4.29 km.
- Fare: 0.10 USDC.
- Maximum waiting fee: 0.07 USDC for ten minutes.
- Passenger lock: 0.17 USDC.
- Driver net: 0.09 USDC.
- Platform fee: 0.01 USDC.
- Driver bond: 0.03 USDC.
- Tranche: 5 percent, therefore 0.005 USDC.

The payout examples below assume `waitFee=0`: start within the free waiting
window. Otherwise add the recorded waiting fee to the driver credit and subtract
it from the passenger refund.

Before starting, read getConfig and confirm: feeBps 1000, trancheBps 500,
minDriverNet 90000, driverBond 30000, waitFeePerMinute 7000, acceptWindow 120,
freeCancelWindow 60, freeWait 60, noShowWait 180, challengeWindow 600,
maxRideDuration 900 and maxEta 300. Any difference invalidates the expected
amounts below; record the actual values instead of editing history.

Fund P with enough Base Sepolia USDC for two rides and D with enough USDC for
two bonds. Both accounts need Base Sepolia ETH for gas. D needs Base Sepolia ETH for at
least two accept transactions, two arrivals, two starts and two settlements.

## Preflight, once

1. Confirm the deployment card and ABI gate.
2. Open the public contract on Basescan and confirm getConfig and rideCount.
3. In browser profile P, open the HTTPS app with ?simulate and connect P. Confirm
   Base Sepolia and its USDC balance.
4. In browser profile D, do the same with D. Confirm D's address differs from P's.
5. Put the two windows side by side and open the final Basescan address in a
   third tab.
6. Create timeout ride T at least 15 minutes before the live segment. From P,
   order the fixed route. From D, accept, mark arrival and start within the
   first 60 seconds so waitFee is zero. Leave T InProgress. On P, stop signing
   if the control is available and close its ride screen. Read getRide(T) and
   write down fare, waitFee=0 and startedAt.
7. Run this preflight from clean profiles. A failed preflight is a failed
   rehearsal; do not count it as one of the required two testnet rehearsals.

If T's 15 minutes pass before the main run reaches it, that is expected. If a
network delay means it has not passed, show the TooEarly rejection and do not
pretend the timeout was completed.

## Main run

Suggested speaker sequence: 0:00 happy, 4:00 partial and rejection, 7:30
timeout, 9:00 trust boundaries, then Q&A. Receipt times can change; the order
must not.

### 1. Happy ride H: full EIP-712 voucher

1. Passenger profile P opens the final HTTPS URL with ?simulate, selects
   Passenger, and orders Epitech to Gare de Lyon.
2. In the wallet, approve 0.17 USDC and send requestRide. Record ride H. The
   screen must show 0.10 fare, 0.07 maximum wait and 0.17 locked.
3. Driver profile D selects Driver. Ride H appears with 0.09 net and 4.3 km. Set
   ETA to 5 minutes and tap Accept. Approve the 0.03 bond if asked, then accept.
4. P taps Connect private channel and signs the free wallet message. P sends
   the exact pickup address in the relay. D sees it and sends a short pre-pickup
   chat message. State that the relay carries this data; it never holds keys or
   escrow.
5. D taps I'm at the pickup. P shows the 32-byte pickup QR.
6. D pastes the pickup code shown under P's QR, then taps
   Start ride. Both screens show InProgress.
7. On P, move the simulated position to 100 percent. The app signs a cumulative
   voucher of 0.10 USDC. D must show 0.10 of 0.10 USDC signed; do not proceed on
   a blank or partial amount.
8. D taps Get paid. The wallet sends settle(H, 100000, signature).
9. Expected credits: D's fare share and bond total 0.12 USDC, treasury 0.01,
   burned 0, and P receives the unused 0.07 waiting provision.
10. D taps Withdraw and receives 0.12 USDC; P's refund is 0.07 USDC. Open the
    settle transaction on Basescan and show RideCompleted with toDriver
    120000, fee 10000 and refund 70000. History should show the final event
    summary.

The point for the jury: only D can settle H, only the per-ride voucher key could
authorize the amount, the EIP-712 domain binds Base Sepolia and this contract,
and the transaction moves to Completed once.

### 2. Partial ride P plus a rejected start

1. P orders the same route again; D accepts with ETA 5 and posts a second
   0.03 bond. D taps I'm at the pickup.
2. Rejection check: in D's paste field, enter 0x followed by 64 zeroes and tap
   Start ride. The UI must display
   "Start ride failed. Wrong pickup secret: scan the passenger's QR code again."
   No ride changes state. This is the rejected transaction shown to the jury.
3. D pastes P's real code and starts the ride.
4. On P's simulated position, stop at 72 percent (safely inside the 70 percent tranche) and do not press
   I've arrived. Fourteen of twenty tranches are signed, so D must show 0.07 of
   0.10 USDC signed.
5. D taps Get paid and settles with amount 70000. Expected integer credits:
   D gets 0.063 fare share plus the 0.03 bond, treasury gets 0.007, the burned
   tranche is 0.005, and P gets 0.095 back. The four credits total 0.20, equal
   to the 0.17 passenger lock plus the 0.03 bond.
6. Open the event. It must not expose a traceRoot and a second settle must fail.
   D can withdraw 0.093 and P 0.095.

The point for the jury: a partial signature pays exactly what the passenger
signed, but one tranche is burned so stopping just before the destination does
not save the last payment.

### 3. Timeout ride T: abandon after the ride deadline

1. Read getRide(T). Confirm it is still InProgress, startedAt is more than 900
   seconds ago and waitFee is zero.
2. Use the final in-app Abandon after timeout action from P, which calls
   abandon(T). If the integration has not exposed that control, open the
   verified contract's Write Contract tab on P and call abandon(T); record the
   missing UI control instead of calling the run UI-complete.
3. Anyone may make this call; the caller receives no special share. Expected
   credits with waitFee zero: D recovers the 0.03 bond, 0.005 is burned, and P
   receives 0.165 of the locked 0.17. The ride becomes Cancelled.
4. Vouchers cannot be reused on another ride. Once T is abandoned, no voucher
   can settle T. Abandon deliberately uses the zero-amount split.
5. Show the RideCancelled transaction and the burn credit. State that the
   burned amount is credited to owed[BURN] and is never transferred to the dead
   address. The contract keeps it, and no account can withdraw it.

## Local fallback

Run the local fallback on the laptop and tell the jury it is local:

    cd contracts
    npm run node -- --hostname 0.0.0.0

    # second laptop terminal
    cd contracts
    npm run deploy:local -- --reset

Copy the printed LocalRideModule Ride and MockUSDC addresses. Start the app:

    cd frontend
    VITE_CHAIN_ID=31337 \
    VITE_LOCAL_RPC_URL=http://LAPTOP_LAN_IP:8545 \
    VITE_RIDE_ADDRESS=<printed Ride> \
    VITE_TOKEN_ADDRESS=<printed MockUSDC> \
    VITE_RIDE_DEPLOY_BLOCK=0 \
    VITE_SUPABASE_URL= \
    VITE_SUPABASE_ANON_KEY= \
    npm run dev -- --host 0.0.0.0

In both profiles, open http://LAPTOP_LAN_IP:5173/?simulate and add a custom
network with RPC http://LAPTOP_LAN_IP:8545, chain ID 31337 and ETH as the
currency. With both profiles on the laptop itself, 127.0.0.1 replaces
LAPTOP_LAN_IP everywhere. Import two distinct accounts printed by the local node. The local
module funds accounts 0-2 with MockUSDC. Its default configuration uses the
real-scale amounts and longer deadlines, so read the local quotes and deadlines
instead of the small public-demo fixture above.

Plain HTTP normally blocks browser geolocation and camera access, so use the
paste field for the pickup secret and the simulator for progress. A local run
does not supply HTTPS, public-chain liveness or camera evidence.

The hosted relay only accepts the public app origin, so the local run has no
relay: exchange the pickup address directly and run the full-payment
confirmDropoff fallback. Do not claim that the driver received a voucher. The
local smoke test is the fallback evidence for the signature and credit path.

If Base Sepolia stalls during the public run, announce the network switch,
open the local app and use only the local accounts. Never display the local
contract as a public deployment.

## Recovery rules

| Problem | Immediate action | What may be claimed |
| --- | --- | --- |
| A public transaction is still pending after 60 seconds | Open Basescan. Wait for the receipt; do not submit a replacement from another account. If the network is stalled, switch to the prepared local run and name the network. | The public transaction only after a successful receipt. |
| Wrong pickup secret | Show the readable rejection and retry with the real QR. | A rejected call passed simulation; no on-chain failed transaction exists unless one was deliberately mined. |
| Relay does not show the voucher | Check private-channel connection and the retry state. Do not settle an amount the driver cannot verify. | On-chain lifecycle only; mark voucher delivery unavailable. |
| The passenger profile loses the browser session | Reopen the ride from P's wallet and call confirmDropoff to pay the full fare. Do not reuse a missing voucher key on another device. | Full-fare fallback, not a live voucher demonstration. |
| Timeout ride is still too early | Leave it InProgress and show TooEarly honestly. Use the contract smoke evidence for the timeout logic, then retry after the deadline if time permits. | Rehearsal evidence only for the live timeout step. |
| Participant wallet is on the wrong chain | Switch to the exact chain shown by the app before signing. | Nothing until the chain matches. |
| Final deployment or ABI differs | Stop. Do not send funds or present the old address. | Repository tests only. |

## Jury questions and direct answers

### Why is there no arbiter?

An external judge recreates a central authority and gives one address the power
to decide money. The intermediate design also had a default ruling, which made
accidental or fraudulent silence a payout strategy. Settlement now follows what
the passenger's app signed and which contract deadlines passed.

### What stops a forged or replayed voucher?

The signature is EIP-712 data for Voucher(rideId, amount), domain Fairway
version 1, the current chain and this contract. The ride stores one voucherKey,
settle is driver-only while InProgress, and a final state blocks a second call.
The local smoke run passed stranger, altered-amount and duplicate-settle
rejection; the final attack-test result remains part of the pending integration
gate.

### Why does the passenger authorize a separate voucher key?

The wallet authorizes the ride once. The app can then sign many cumulative
amounts without a wallet prompt. The key is per ride, and its domain binds it to
one chain and contract. If stolen, the exposure is this ride's fare to its
already assigned driver; it cannot direct the funds to an arbitrary account.

### What if the passenger does not sign the last part?

The driver settles with the highest valid voucher. If it is below the fare, one
tranche is burned. At 19 of 20, the effect is still a full-fare charge: the
passenger cannot save the final tranche by closing the app.

### What if the driver stops midway?

The passenger stops signing. After maxRideDuration, anyone can abandon the ride:
the accrued waiting fee remains payable, the driver gets the bond back, one
tranche is burned and the passenger gets the rest. The honest passenger loses
one tranche if the driver abandons; the driver gains nothing from the burn.

### What happens if the app or phone dies?

The last voucher is persisted in the passenger browser and delivery is retried
when support is present. If the key is lost, the passenger can reconnect the
wallet and call confirmDropoff, paying the full fare. That is a resilience
tradeoff: the full-fare fallback avoids stuck rides but does not preserve the
partial-signature benefit.

### Is the GPS a trusted proof?

No. Passenger GPS can be spoofed. It only decides how much that passenger's own
app agrees to sign. It is not an evidence root, is not put on chain and is not
sent to the relay. There is no traceRoot in the final design.

### What if a driver lies about arrival or a no-show?

markArrived is the driver's declaration; it can inflate waiting time only up to
maxWaitFee. A no-show claim opens a challenge window. If the passenger
contests, the claimed cancel fee and the driver bond are burned and the rest is
returned. This makes a lying driver lose the bond and an absent passenger gain
nothing by contesting. It is still a weak rule: a spiteful contest can cost an
honest driver the bond.

### What does the relay guarantee?

The intended secure handler authenticates participants and carries only their
ride's address, chat and signed vouchers. It never gets a private wallet key or
the ability to mint a valid voucher. It can delay or drop messages. It runs on
a hosted Supabase project and is not end-to-end encrypted.

### What remains centralised or unavailable?

USDC can be frozen by Circle. Base controls ordering and liveness, although a
public deadline still lets another caller advance the ride. The relay controls
message availability and handles the data in its trust boundary. HTTPS hosting
serves the frontend.

### Why use a blockchain instead of a database?

A database operator could change the fee, block a driver or decide who receives
the fare. The contract fixes the parameters at deployment, exposes every state
change and lets anyone trigger a deadline. That protects the escrow rule, while
the power above shows the parts that remain off-chain or token-dependent.

### What do the tests prove?

The 80 contract tests, 4 Foundry invariants, 28 frontend tests, 12 Deno relay tests,
and local JSON-RPC smoke run exercise the implemented paths, including final
EIP-712 settlement and PostgreSQL authorization. None of these prove Base
Sepolia inclusion, hosted edge behavior, HTTPS, camera or GPS behaviour, wallet
UX or demo readiness. Those remain manual checks.

## Evidence to save

Save the final commit, fresh Ride address and deployment block, Basescan
verification link, Pages deployment URL, secure relay project reference and
access-rule test, both full wallet addresses, one explorer link per core
transaction, the full and partial credit deltas, the timeout and withdrawal
results, contract test output, frontend test output and both clean-profile
rehearsal outcomes. Do not save private keys, seed phrases, service-role keys or
Supabase access tokens.
