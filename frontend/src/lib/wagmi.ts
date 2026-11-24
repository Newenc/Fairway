import { createConfig, http } from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { injected } from "wagmi/connectors";
import { defineChain } from "viem";

const localRpc = import.meta.env.VITE_LOCAL_RPC_URL || "http://127.0.0.1:8545";

// A LAN URL lets the laptop and phone read the same disposable local node.
export const hardhat = defineChain({
  id: 31337,
  name: "Hardhat",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: [localRpc] } },
});

const rpc = import.meta.env.VITE_BASE_SEPOLIA_RPC_URL as string | undefined;

export const config = createConfig({
  chains: [hardhat, baseSepolia],
  // MetaMask, or any wallet that injects window.ethereum.
  connectors: [injected()],
  // The page's own providers for reads, so it works before a wallet is
  // connected. An empty rpc means the chain's public endpoint.
  transports: {
    [hardhat.id]: http(localRpc),
    [baseSepolia.id]: http(rpc || undefined),
  },
  // Every watcher polls at this interval. viem's default is four seconds,
  // which several tabs at a demo turn into a free-tier rate limit.
  pollingInterval: 8_000,
});

// The chain this page is for. Every read and watch must name it: without a
// chainId, wagmi reads whichever chain is current, which before a wallet is
// connected is the first one in the list above.
export const CHAIN = (import.meta.env.VITE_CHAIN_ID ?? "31337") === "84532" ? baseSepolia : hardhat;

declare module "wagmi" {
  interface Register {
    config: typeof config;
  }
}
