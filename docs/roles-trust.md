# Roles and trust

Draft, to be finalised in the README before the defence.

| Role | Can | Cannot | Trusted for |
|---|---|---|---|
| Passenger | request, cancel, sign vouchers through their app, confirm dropoff, contest a no-show | pay less by not signing the end of a ride: the unsigned tranche is burned | nothing |
| Driver | accept, mark arrived, start with the pickup secret, settle with the last voucher, claim a no-show, withdraw | get paid for more than the passenger's app signed | nothing |
| Voucher key (one per ride, in the passenger's app) | sign vouchers for that ride | touch another ride or pay anyone but that ride's driver | nothing; if stolen, at worst this ride's fare goes to its driver |
| Anyone | trigger expired deadlines | change their outcome | nothing |
| Deployer | nothing after deployment | change fees, block accounts | nothing |
| Circle (USDC issuer) | freeze USDC | | assumed |
| Supabase relay | pass on address, chat and vouchers, or drop them | move funds, forge a voucher | availability only |
| Base sequencer | order or delay transactions | forge them | liveness |
