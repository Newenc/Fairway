# Fairway

Ride-hailing where each fare is held by a smart contract on Base Sepolia and released by public rules, not by a platform.

The passenger locks the fare in USDC. The driver starts the ride only with the passenger's pickup secret and is paid on confirmation, or after a challenge window if the passenger stays silent. Cancellations, no-shows and late drivers are settled by deadlines anyone can trigger. Disputes go to an arbiter that can only split the disputed ride.

Epitech G-ING-910 project. Status: contract skeleton; ride creation, acceptance, arrival and late-driver timeout paths are implemented, while pickup, completion and dispute settlement remain in progress.

## Docs

- [Architecture](docs/architecture.md)
- [Contract spec](docs/contract-spec.md): states, functions, deadlines
- [Roles and trust](docs/roles-trust.md)
- [Decentralisation test](docs/decentralisation-test.md)
- [Decisions](docs/decisions.md)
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
|---|---|---|
| Base Sepolia | [`0x5710532e88021e9E2c775ec325902415587c8D1b`](https://sepolia.basescan.org/address/0x5710532e88021e9E2c775ec325902415587c8D1b#code) (block 55015219, verified) | USDC `0x036CbD53842c5426634e7929541eC2318f3dCF7e` |
