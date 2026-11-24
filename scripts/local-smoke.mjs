// End-to-end JSON-RPC smoke check. Run `npm run node` and `npm run deploy:local`
// in contracts/ first, then `node scripts/local-smoke.mjs` from the repo root.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
const require = createRequire(new URL("../contracts/package.json", import.meta.url));
const { createPublicClient, createWalletClient, defineChain, http, keccak256, stringToHex } = require("viem");
const { generatePrivateKey, privateKeyToAccount } = require("viem/accounts");
const chain = defineChain({ id: 31337, name: "Local smoke", nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: ["http://127.0.0.1:8545"] } } });
const transport = http("http://127.0.0.1:8545");
const client = createPublicClient({ chain, transport });
assert.equal(await client.getChainId(), 31337, "Only the disposable local chain is supported");
const addresses = JSON.parse(await readFile(new URL("../contracts/ignition/deployments/chain-31337/deployed_addresses.json", import.meta.url), "utf8"));
const artifact = async (file) => JSON.parse(await readFile(new URL(`../contracts/artifacts/contracts/${file}`, import.meta.url), "utf8"));
const ride = { address: addresses["LocalRideModule#Ride"], abi: (await artifact("Ride.sol/Ride.json")).abi };
const token = { address: addresses["LocalRideModule#MockUSDC"], abi: (await artifact("test/MockUSDC.sol/MockUSDC.json")).abi };
const accounts = await client.request({ method: "eth_accounts" });
const [treasury, passenger, driver, stranger] = accounts;
const wallet = (account) => createWalletClient({ chain, transport, account });
const write = async (account, contract, functionName, args = []) => {
  const { request } = await client.simulateContract({ ...contract, account, functionName, args });
  const hash = await wallet(account).writeContract(request);
  const receipt = await client.waitForTransactionReceipt({ hash });
  assert.equal(receipt.status, "success");
};
const read = (functionName, args = []) => client.readContract({ ...ride, functionName, args });
const config = await read("getConfig");
const voucherKey = privateKeyToAccount(generatePrivateKey());
const fare = 20_000_000n;
const net = 18_000_000n;
const wait = 7_000_000n;
const domain = { name: "Fairway", version: "1", chainId: 31337, verifyingContract: ride.address };
const types = { Voucher: [{ name: "rideId", type: "uint256" }, { name: "amount", type: "uint256" }] };
const sign = (rideId, amount) => voucherKey.signTypedData({ domain, types, primaryType: "Voucher", message: { rideId, amount } });
const snapshot = await client.request({ method: "evm_snapshot" });
try {
  await write(passenger, token, "approve", [ride.address, 1_000_000_000n]);
  await write(driver, token, "approve", [ride.address, 1_000_000_000n]);
  const start = async () => {
    const secret = stringToHex(`smoke-${await read("rideCount")}`, { size: 32 });
    await write(passenger, ride, "requestRide", [fare, net, wait, keccak256(secret), stringToHex("u09tv", { size: 5 }), 5000, voucherKey.address]);
    const id = await read("rideCount");
    await write(driver, ride, "acceptRide", [id, 120]);
    await write(driver, ride, "markArrived", [id]);
    await write(driver, ride, "startRide", [id, secret]);
    return id;
  };
  for (const amount of [fare, 14_000_000n]) {
    const before = await Promise.all([passenger, driver, treasury, await read("BURN")].map((a) => read("owed", [a])));
    const id = await start();
    const signature = await sign(id, amount);
    await assert.rejects(() => write(stranger, ride, "settle", [id, amount, signature]));
    await assert.rejects(() => write(driver, ride, "settle", [id, amount - 1n, signature]));
    await write(driver, ride, "settle", [id, amount, signature]);
    await assert.rejects(() => write(driver, ride, "settle", [id, amount, signature]));
    const after = await Promise.all([passenger, driver, treasury, await read("BURN")].map((a) => read("owed", [a])));
    const delta = after.map((value, i) => value - before[i]);
    assert.equal(delta.reduce((sum, value) => sum + value, 0n), fare + wait + config.driverBond);
    assert.equal(delta[1], (net * amount) / fare + config.driverBond);
    assert.equal(delta[3], amount === fare ? 0n : 1_000_000n);
    assert.equal((await read("getRide", [id])).status, 6);
    console.log(`${amount === fare ? "Full" : "Partial"} settlement: paid, credits conserved, forged amount/stranger/replay rejected`);
  }
  const id = await start();
  await client.request({ method: "evm_increaseTime", params: [config.maxRideDuration + 1] });
  await client.request({ method: "evm_mine" });
  await write(stranger, ride, "abandon", [id]);
  assert.equal((await read("getRide", [id])).status, 7);
  const owed = await read("owed", [driver]);
  const balanceBefore = await client.readContract({ ...token, functionName: "balanceOf", args: [driver] });
  await write(driver, ride, "withdraw");
  assert.equal(await read("owed", [driver]), 0n);
  assert.equal(await client.readContract({ ...token, functionName: "balanceOf", args: [driver] }), balanceBefore + owed);
  console.log("Timeout and withdrawal: permissionless exit and exact token transfer passed");
} finally {
  await client.request({ method: "evm_revert", params: [snapshot] });
}
