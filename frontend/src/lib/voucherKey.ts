import { generatePrivateKey, privateKeyToAddress } from "viem/accounts";
import type { Address, Hex } from "viem";

// The key the passenger's app uses to sign one ride's payment vouchers
// (docs/contract-spec.md, "Pay as you go"). Only its address goes on chain;
// the private key stays in this browser.

const KEY = "fairway:voucher:";
const PRIVATE_KEY = /^0x[0-9a-f]{64}$/i;

/**
 * Created and stored under its address before the order is sent: any ride
 * finds its key again through the voucherKey it stores on chain.
 */
export function createVoucherKey(): Address | undefined {
  const privateKey = generatePrivateKey();
  const address = privateKeyToAddress(privateKey);
  try {
    localStorage.setItem(KEY + address.toLowerCase(), privateKey);
    return localStorage.getItem(KEY + address.toLowerCase()) === privateKey ? address : undefined;
  } catch {
    return undefined;
  }
}

export function loadVoucherKey(address: Address): Hex | undefined {
  try {
    const privateKey = localStorage.getItem(KEY + address.toLowerCase());
    if (!privateKey || !PRIVATE_KEY.test(privateKey)) return undefined;
    return privateKeyToAddress(privateKey as Hex).toLowerCase() === address.toLowerCase() ? (privateKey as Hex) : undefined;
  } catch {
    return undefined;
  }
}
