# Fairway

Ride-hailing where each fare is held by a smart contract on Base Sepolia and released by public rules, not by a platform.

The passenger locks the fare in USDC. The driver starts the ride only with the passenger's pickup secret and is paid on confirmation, or after a challenge window if the passenger stays silent. Cancellations, no-shows and late drivers are settled by deadlines anyone can trigger. Disputes go to an arbiter that can only split the disputed ride.

Epitech G-ING-910 project. Status: ride creation, cancellation, expiry, acceptance, arrival, pickup and late-driver timeout are implemented and deployed on Base Sepolia, while completion and dispute settlement remain in progress.

## Roles and trust (target system)

This table describes the intended complete lifecycle; the implementation status above identifies what is already available.

| Role | Can | Failure or abuse | If it disappears |
| --- | --- | --- | --- |
| Passenger | Request a ride and lock the fare plus maximum wait fee; cancel in the allowed window; confirm drop-off; dispute a challenged completion. | Cannot collect another participant's funds or reclaim the fare after pickup without a dispute. | The driver can claim a no-show or completion; anyone can finalize the claim after the challenge window. |
| Driver | Accept and post a bond; mark arrival; start with the pickup secret; claim a no-show or completion; withdraw. | Cannot start without the matching secret, or receive payment without confirmation or an unchallenged claim; a late or losing driver's bond is at risk. | The passenger can cancel, and a late or unfinished ride can be timed out so its escrow is returned. |
| Arbiter | Rule only a disputed ride by selecting the driver's share before the rule window closes. | Cannot access other rides or change the deployment configuration; a ruling is limited to the disputed pot and bonds. | After the rule window, anyone can apply the default 50/50 ruling. |
| Treasury | Receive the protocol fee from settlements and withdraw its balance. | Cannot change the fee or access another participant's credited balance. | Its fee remains an unclaimed credit without changing the outcome of the ride. |
| Anyone | Expire unaccepted requests, trigger missed deadlines, finalize unchallenged claims, apply default rulings, and withdraw their own balance. | Can only execute the transition defined by the contract at that deadline. | Another caller can perform the same public action. |
| Deployer | Choose the initial constructor parameters. | Cannot change the fee, block an account or move funds after deployment; the contract has no pause or upgrade path. | Nothing changes on chain. |
| Relay | Pass the exact pickup address and chat, and store the encrypted GPS trace. | Can delay or drop off-chain messages, but cannot sign for a user or move escrow funds. | Already funded rides still settle through the contract's deadlines. |
| Base sequencer | Order and include transactions. | Can delay or reorder transactions, but cannot forge a user's signed transaction or change the contract rules. | Transactions wait until sequencing resumes. |
| Circle (USDC issuer) | Issue and freeze USDC. | Can freeze token transfers, including USDC held by the escrow. | The contract cannot override a token-level freeze. |

The current Base Sepolia deployment assigns the deployer, arbiter and treasury roles to the same address. The limits above apply to each role separately.

The remaining settlement rules and amounts are defined in the [contract spec](docs/contract-spec.md).

## Decentralisation test

Replace `Ride.sol` and its USDC escrow with a database and one administrator. That administrator could withhold a driver's earnings, change the commission, deactivate a driver or keep a passenger's fare; both sides would have to trust the same operator with money and access.

The target contract design removes that single point of control for settlement. Fares enter the public escrow when a ride is requested, role addresses and parameters are fixed at deployment, anyone can trigger an expired outcome, and payments leave through credits their recipients withdraw. The contract has no fee setter, account-blocking function, pause or upgrade path, and its event log makes each transition publicly auditable.

This does not make Fairway trustless everywhere. The table above identifies the arbiter, relay, Base sequencer and USDC issuer as remaining trust assumptions.

## Docs

- [Architecture](docs/architecture.md)
- [Contract spec](docs/contract-spec.md): states, functions, deadlines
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
