# Roles and trust

Draft, to be finalised in the README before the defence.

| Role | Can | Cannot | Trusted for |
|---|---|---|---|
| Passenger | request, cancel, confirm dropoff, dispute | take money back after pickup without a dispute | nothing |
| Driver | accept, mark arrived, start with the pickup secret, claim, withdraw | get paid without pickup secret plus confirmation or an unchallenged claim | nothing |
| Arbiter (2-of-3 Safe) | split the pot of a disputed ride | touch other rides, change rules | disputes only, with a default ruling if silent |
| Anyone | trigger expired deadlines | change their outcome | nothing |
| Deployer | nothing after deployment | change fees, block accounts | nothing |
| Circle (USDC issuer) | freeze USDC | | assumed |
| Supabase relay | pass on address and chat, or censor them | move funds | availability only |
| Base sequencer | order or delay transactions | forge them | liveness |
