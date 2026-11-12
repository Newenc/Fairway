# Security review

## Attack tests

`contracts/test/Attacks.ts` plays an attacker against `Ride`. Run with `npm test` in `contracts/`.

| Attack | Test | Why it fails |
|---|---|---|
| Re-enter `withdraw` from a token callback to be paid twice | `a token hook cannot re-enter withdraw to be paid twice` | `withdraw` is `nonReentrant`, and `owed` is zeroed before the transfer. The attacker gets its balance once; the other passenger's funds stay in the contract. |
| Replay a pickup secret already revealed on chain | `a secret already revealed on chain cannot start the same ride again` | The ride is `InProgress`, `startRide` needs `Arrived`. |
| Reuse a revealed secret on another ride | `a secret revealed for one ride does not start another ride` | Each ride stores its own commit; the frontend draws a fresh random secret per ride. |
| Copy the secret from the mempool and start the ride | `someone who copies the secret from the mempool cannot start the ride` | Only the ride's driver can call `startRide`. |
| Arbiter rules on a ride that is not disputed | todo | Needs `rule` (#23). |

## Slither

Slither 0.11 with solc 0.8.34 (the compiler in `hardhat.config.ts`):

```sh
uv tool install slither-analyzer --with solc-select
solc-select install 0.8.34
slither contracts/Ride.sol --solc <path to solc-0.8.34> \
  --solc-remaps "@openzeppelin/=node_modules/@openzeppelin/" --exclude-dependencies
```

No reentrancy, arbitrary send, unchecked transfer or access control finding.

| Detector | Where | Decision |
|---|---|---|
| `uninitialized-local` | `_cancelAccepted`: `toDriver`, `refund` | Fixed: initialised to 0. |
| `timestamp` | every deadline check | Dismissed. Deadlines are minutes to hours; the Base sequencer can only skew `block.timestamp` by seconds, which moves a deadline by seconds and never moves money to a wrong party. |
| `assembly` | OpenZeppelin `SafeERC20`, `StorageSlot` | Dismissed: audited library code. |
| `pragma`, `solc-version` | OpenZeppelin interfaces (`>=0.4.16`, `>=0.6.2`, `^0.8.20`) | Dismissed: everything is compiled with 0.8.34, which has none of the listed bugs. |
| `redundant-statements` | stubs of `confirmDropoff`, `claimNoShow`, `dispute`, `rule`, `defaultRule` | Temporary: they disappear when #17, #18 and #23 land. Rerun before the freeze. |
