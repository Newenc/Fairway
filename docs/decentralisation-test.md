# Decentralisation test

> Replace the chain with Postgres and one admin. What breaks?

**The feature:** ride payments held and released by public rules.

**Centralised version:** the platform keeps the fare in its account and decides when the driver is paid.

**What breaks:** the admin can withhold a driver's earnings, raise the commission, deactivate a driver without recourse, or keep a passenger's money. Uber was fined 824.99 M€ in August 2026 for automated driver deactivations.

**With the contract:** funds leave only by the rules in [contract-spec.md](contract-spec.md); deadlines can be triggered by anyone; the fee is capped in code; no function deactivates an account.

**Who cares:** drivers first (earnings, deactivation), then passengers (refunds).

**No arbiter:** a ride is paid tranche by tranche with vouchers the passenger's app signs; no human decides a disputed ride.

**Still trusted:** Circle (can freeze USDC), the Base sequencer (liveness), the relay (availability of address, chat and vouchers).
