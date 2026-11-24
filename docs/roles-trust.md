# Roles and trust

This is the target final design, not an assertion that the final public
deployment and secure relay are already live. There is no arbiter.

| Role | Can | Cannot | Trusted for |
| --- | --- | --- | --- |
| Passenger | Request, cancel within the contract window, sign cumulative vouchers, confirm drop-off, contest a no-show, withdraw a refund. | Move another ride's escrow, direct settlement to an account other than the assigned driver, or recover a burned tranche. | Nothing beyond their own key and browser. |
| Driver | Accept with a bond, mark arrival, start with the pickup secret, settle once with the highest valid voucher, claim a no-show, withdraw earnings. | Start without the secret, settle another ride, settle twice, or receive more than the signed amount. | Liveness of its own actions. |
| Voucher key, one per ride | Sign Voucher(rideId, amount) for this chain and contract. | Touch another ride, withdraw wallet funds, or redirect this ride's payment to a third party. | Security of the passenger browser. Theft is bounded to this ride's fare. |
| Treasury | Receive the proportional protocol fee credit. | Change constructor parameters, seize a ride's balance or withdraw another account's credit. | Nothing; the recipient and formula are fixed before deployment. |
| Anyone | Expire, driverLate, finalize an uncontested no-show, abandon an overdue ride and withdraw its own balance. | Choose a new recipient or execute a transition before its deadline. | Nothing; the result is computed by the contract. |
| Deployer | Select constructor inputs once. | Pause, upgrade, ban, set a new fee or move escrow after deployment. | Correct one-time deployment parameters. |
| Secure relay | Authenticate participants and carry the pickup address, chat and signed vouchers; retry delivery. | Create a passenger signature, change a voucher, move funds or override on-chain state. | Availability and service-boundary handling of message data. |
| Base sequencer | Order and delay transactions. | Forge signatures or change the rules of a deployed contract. | Liveness and ordering. |
| Circle (USDC) | Enforce token policy, including freezing addresses. | Make the contract's frozen USDC spendable. | Token availability and transfer policy. |

The no-show path is deliberately binary. claimNoShow opens a challenge.
finalize pays an uncontested claim after the window. contestNoShow burns the
cancel fee and the driver bond and returns the remaining passenger lock. It can
punish a lying driver, but it can also cost an honest driver through a spiteful
contest. That is a stated design limitation.

markArrived is a driver declaration, and its incurred waiting fee is capped by
maxWaitFee. Passenger GPS can be spoofed; it only determines what that
passenger's own app signs. Neither is presented as independent proof.
