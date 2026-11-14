# Fairway

Ride-hailing where each fare is held by a smart contract on Base Sepolia and released by public rules, not by a platform.

The passenger locks the fare in USDC. The driver starts the ride only with the passenger's pickup secret. During the ride the passenger's app signs payment vouchers, tranche by tranche, as the car gets closer to the destination; the driver cashes the last one at the end. Cancellations, no-shows and late drivers are settled by deadlines anyone can trigger. No arbiter decides anything.

Epitech G-ING-910 project. Status: ride creation, cancellation, expiry, acceptance, arrival, pickup and late-driver timeout are implemented and deployed on Base Sepolia, while voucher settlement and no-show handling remain in progress.

## Roles and trust (target system)

This table describes the intended complete lifecycle; the implementation status above identifies what is already available.

| Role | Can | Failure or abuse | If it disappears |
| --- | --- | --- | --- |
| Passenger | Request a ride and lock the fare plus maximum wait fee; cancel in the allowed window; sign vouchers through their app during the ride; confirm drop-off; contest a no-show claim. | Cannot collect another participant's funds, or pay less by not signing the end of a ride: one unsigned tranche is burned. | The driver settles with the last voucher signed, or claims a no-show that anyone can finalize after the challenge window. |
| Driver | Accept and post a bond; mark arrival; start with the pickup secret; settle with the last voucher; claim a no-show; withdraw. | Cannot start without the matching secret, or be paid for more than the passenger's app signed; a late driver, or one whose no-show claim is contested, loses the bond. | The passenger can cancel, and a late or unsettled ride can be timed out so its escrow is returned, minus one burned tranche once the ride has started. |
| Voucher key | One key per ride, held by the passenger's app: sign that ride's vouchers. | If stolen, it can at worst release this ride's fare to its driver; it cannot touch another ride or pay anyone else. | The passenger confirms drop-off with their wallet instead. |
| Treasury | Receive the protocol fee from settlements and withdraw its balance. | Cannot change the fee or access another participant's credited balance. | Its fee remains an unclaimed credit without changing the outcome of the ride. |
| Anyone | Expire unaccepted requests, trigger missed deadlines, finalize uncontested no-show claims, and withdraw their own balance. | Can only execute the transition defined by the contract at that deadline. | Another caller can perform the same public action. |
| Deployer | Choose the initial constructor parameters. | Cannot change the fee, block an account or move funds after deployment; the contract has no pause or upgrade path. | Nothing changes on chain. |
| Relay | Pass the exact pickup address, the chat and the signed vouchers. | Can delay or drop off-chain messages, but cannot forge a voucher, sign for a user or move escrow funds. | Vouchers stop reaching the driver, who can stop driving; the passenger can confirm drop-off on chain, and funded rides still settle through the contract's deadlines. |
| Base sequencer | Order and include transactions. | Can delay or reorder transactions, but cannot forge a user's signed transaction or change the contract rules. | Transactions wait until sequencing resumes. |
| Circle (USDC issuer) | Issue and freeze USDC. | Can freeze token transfers, including USDC held by the escrow. | The contract cannot override a token-level freeze. |

The current Base Sepolia deployment predates this design and its ABI: it still has an arbiter role, assigned with the deployer and treasury roles to the same address. The frontend on `main` needs a redeployment, or a local node. The limits above apply to each role separately.

The remaining settlement rules and amounts are defined in the [contract spec](docs/contract-spec.md).

## Decentralisation test

Replace `Ride.sol` and its USDC escrow with a database and one administrator. That administrator could withhold a driver's earnings, change the commission, deactivate a driver or keep a passenger's fare; both sides would have to trust the same operator with money and access.

The target contract design removes that single point of control for settlement. Fares enter the public escrow when a ride is requested, role addresses and parameters are fixed at deployment, anyone can trigger an expired outcome, and payments leave through credits their recipients withdraw. The contract has no fee setter, account-blocking function, pause or upgrade path, and its event log makes each transition publicly auditable.

This does not make Fairway trustless everywhere. The table above identifies the relay, Base sequencer and USDC issuer as remaining trust assumptions. When passenger and driver disagree, no one judges: the amount in dispute, one tranche or a cancel fee, is burned so that lying never pays.

## Docs

- [Architecture](docs/architecture.md)
- [Contract spec](docs/contract-spec.md): states, functions, deadlines
- [Visual identity](docs/design.md): colours, type, layout, wording
- [Roles and trust](docs/roles-trust.md)
- [Decentralisation test](docs/decentralisation-test.md)
- [Decisions](docs/decisions.md)
- [Security](docs/security.md): attack tests, Slither, threat model, invariants
- [Gas report](docs/gas.md)
- [Contributing](CONTRIBUTING.md)

## Quick start

Requires Node 24.

```sh
# contracts
cd contracts
npm install
npm test

# local chain + deploy (two terminals)
npm run node
npm run deploy:local

# frontend
cd ../frontend
npm install
cp .env.example .env.local   # Base Sepolia addresses prefilled; for a local node set 31337 and the local addresses
npm run abi                  # after every contract change
npm run dev
```

## Deploy to Base Sepolia

Secrets live in the Hardhat keystore, never in git:

```sh
cd contracts
npx hardhat keystore set BASE_SEPOLIA_RPC_URL
npx hardhat keystore set BASE_SEPOLIA_PRIVATE_KEY
npx hardhat keystore set ETHERSCAN_API_KEY
npm run deploy:base-sepolia
```

## Deployed addresses

| Network | Ride | Token |
| --- | --- | --- |
| Base Sepolia | [`0x4e9a3a44236eD8Fe5A641572977471a348EcC57a`](https://sepolia.basescan.org/address/0x4e9a3a44236eD8Fe5A641572977471a348EcC57a#code) (block 55408466, verified) | USDC `0x036CbD53842c5426634e7929541eC2318f3dCF7e` |
