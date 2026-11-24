# Decentralisation test

Replace Ride.sol and its USDC escrow with a database and one administrator. Ask
what that administrator can change.

## What breaks

The administrator could withhold a driver's earnings, keep a passenger's locked
fare, change the commission, block an account, deactivate a driver without
recourse, or decide which side of a conflict wins. Both sides would have to
trust the same operator with money and access. The event history would be the
operator's record, not a public audit trail.

There is no cryptographic proof that a database followed its published rule.
The operator can also turn a deadline into an arbitrary support decision.

## What the contract changes

- The passenger's fare and maximum waiting fee enter the contract when the
  ride is requested.
- The driver posts a bond when accepting.
- The fee and durations are constructor values with no setter.
- The pickup commit, voucher key and deadlines are public state.
- Settlement is authorized by the per-ride voucher signature, not by an
  operator choosing a winner.
- Anyone can trigger the defined exit after a missed deadline.
- Payouts are pull credits; money leaves only through the recipient's withdraw.
- Every transition emits an event and there is no pause, upgrade, owner
  withdrawal or account-ban function.

The local JSON-RPC smoke run exercised the EIP-712 path with a full voucher and
14/20 partial voucher. It checked credit conservation, rejected a stranger, an
altered amount and a replay, and showed that a stranger can abandon an overdue
ride. It is integration evidence, not proof of a public deployment.

## No arbiter

The intermediate arbiter design put one address in control of outcomes. A
default ruling also made silence profitable. The final design removes arbiter,
dispute bond, rule and default-rule functions.

During the ride, the passenger's app signs a cumulative amount using its
per-ride key. The driver settles with the highest valid voucher. If the
passenger stops early, one tranche is burned. If the driver stops, the passenger
waits for maxRideDuration and anyone abandons the ride; the waiting fee remains
payable, the driver recovers the bond, one tranche is burned and the passenger
receives the rest.

The no-show extension is less elegant than the voucher path: contesting burns
the claimed fee and the driver's bond. This prevents a false claim from paying
the driver, but an honest driver can lose the bond to a malicious contest. The
team should state that limitation rather than call it perfect arbitration.

## Remaining trust

- Circle controls USDC issuance and can freeze transfers. Frozen escrow cannot
  be repaired by Ride.sol.
- Base controls ordering and liveness. It cannot forge a wallet or EIP-712
  signature or change deployed constants, but a demo waiting on inclusion still
  needs a fallback.
- The secure relay controls message availability and access enforcement. It can
  delay, drop or inspect the data it carries unless another encryption layer is
  introduced.
- HTTPS hosting serves the page. Compromise of the host can alter the UI and
  mislead users even though it cannot mint a valid voucher signature.
- A compromised browser or wallet can sign its own ride's vouchers or withdraw
  only the credit addressed to it. The per-ride key bounds the browser exposure
  to that ride's fare.

## Why the chain earns its place

The essential change is that the operator does not decide who receives escrow;
the rules, signature and deadline do. The design is not trustless: the
assumptions above remain, and the no-show rule has a griefing weakness. For the
money path, however, replacing the contract with one administrator would
restore the exact unilateral control the project is trying to remove.
