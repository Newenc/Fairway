import { createConfig, http } from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { injected } from "wagmi/connectors";
import { defineChain } from "viem";

// The local Hardhat node, as Practical A set it up.
export const hardhat = defineChain({
  id: 31337,
  name: "Hardhat",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: ["http://127.0.0.1:8545"] } },
});

const rpc = import.meta.env.VITE_BASE_SEPOLIA_RPC_URL as string | undefined;

export const config = createConfig({
  chains: [hardhat, baseSepolia],
  // MetaMask, or any wallet that injects window.ethereum.
  connectors: [injected()],
  // The page's own providers for reads, so it works before a wallet is
  // connected. An empty rpc means the chain's public endpoint.
  transports: {
    [hardhat.id]: http("http://127.0.0.1:8545"),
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
