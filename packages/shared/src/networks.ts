/**
 * Blockchain networks the treasury can hold balances on.
 *
 * `chainId` is the EVM chain id where applicable (Tron is non-EVM and left
 * null). `defillamaChain` maps to the chain label DefiLlama uses in its
 * stablecoin distribution payloads, so per-chain real supply can be matched
 * to the networks we monitor. `explorerTx` builds a deep link to a
 * transaction on the network's block explorer.
 */

export const NETWORKS = ["ethereum", "polygon", "arbitrum", "base", "tron"] as const;
export type Network = (typeof NETWORKS)[number];

export interface NetworkMeta {
  id: Network;
  name: string;
  family: "evm" | "tron";
  chainId: number | null;
  defillamaChain: string;
  explorerBaseUrl: string;
  /** Build a block-explorer URL for a transaction hash. */
  explorerTx: (hash: string) => string;
  /** Native stablecoins commonly settled on this network (for seed realism). */
  supportedAssets: ("USDC" | "USDT")[];
}

export const NETWORK_META: Record<Network, NetworkMeta> = {
  ethereum: {
    id: "ethereum",
    name: "Ethereum",
    family: "evm",
    chainId: 1,
    defillamaChain: "Ethereum",
    explorerBaseUrl: "https://etherscan.io",
    explorerTx: (h) => `https://etherscan.io/tx/${h}`,
    supportedAssets: ["USDC", "USDT"],
  },
  polygon: {
    id: "polygon",
    name: "Polygon",
    family: "evm",
    chainId: 137,
    defillamaChain: "Polygon",
    explorerBaseUrl: "https://polygonscan.com",
    explorerTx: (h) => `https://polygonscan.com/tx/${h}`,
    supportedAssets: ["USDC", "USDT"],
  },
  arbitrum: {
    id: "arbitrum",
    name: "Arbitrum",
    family: "evm",
    chainId: 42161,
    defillamaChain: "Arbitrum",
    explorerBaseUrl: "https://arbiscan.io",
    explorerTx: (h) => `https://arbiscan.io/tx/${h}`,
    supportedAssets: ["USDC", "USDT"],
  },
  base: {
    id: "base",
    name: "Base",
    family: "evm",
    chainId: 8453,
    defillamaChain: "Base",
    explorerBaseUrl: "https://basescan.org",
    explorerTx: (h) => `https://basescan.org/tx/${h}`,
    supportedAssets: ["USDC"],
  },
  tron: {
    id: "tron",
    name: "Tron",
    family: "tron",
    chainId: null,
    defillamaChain: "Tron",
    explorerBaseUrl: "https://tronscan.org",
    explorerTx: (h) => `https://tronscan.org/#/transaction/${h}`,
    supportedAssets: ["USDT"],
  },
};

export function networkMeta(id: Network): NetworkMeta {
  return NETWORK_META[id];
}
