/**
 * On-chain balance reader (viem).
 *
 * A real integration: given a real EVM address, it reads the live ERC-20
 * balance of USDC/USDT from the network's public RPC. The demo wallets use
 * placeholder addresses, so reconciliation ships with simulated snapshots;
 * this reader is the production path and the extension point for monitoring
 * real treasury addresses. Tron is non-EVM and reported as unsupported.
 */

import { createPublicClient, http, getAddress, type PublicClient } from "viem";
import { arbitrum, base, mainnet, polygon } from "viem/chains";
import type { CurrencyCode, Network } from "@treasury/shared";
import { Money } from "../domain/money.js";

const ERC20_ABI = [
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;

const TOKENS: Partial<Record<Network, Partial<Record<CurrencyCode, `0x${string}`>>>> = {
  ethereum: {
    USDC: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    USDT: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
  },
  polygon: {
    USDC: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359",
    USDT: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F",
  },
  arbitrum: {
    USDC: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
    USDT: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9",
  },
  base: {
    USDC: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  },
};

const mkClient = (chain: typeof mainnet | typeof polygon | typeof arbitrum | typeof base) =>
  createPublicClient({ chain, transport: http() }) as unknown as PublicClient;

const CLIENTS: Partial<Record<Network, PublicClient>> = {
  ethereum: mkClient(mainnet),
  polygon: mkClient(polygon),
  arbitrum: mkClient(arbitrum),
  base: mkClient(base),
};

export class ChainReadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChainReadError";
  }
}

export interface ChainBalanceResult {
  network: Network;
  asset: CurrencyCode;
  address: string;
  balance: Money;
  source: string;
  observedAt: string;
}

/** Read a live ERC-20 balance. Throws ChainReadError for unsupported inputs. */
export async function readErc20Balance(
  network: Network,
  asset: CurrencyCode,
  address: string,
): Promise<ChainBalanceResult> {
  const client = CLIENTS[network];
  const token = TOKENS[network]?.[asset];
  if (!client || !token) {
    throw new ChainReadError(`on-chain reads not supported for ${asset} on ${network}`);
  }
  let holder: `0x${string}`;
  try {
    holder = getAddress(address);
  } catch {
    throw new ChainReadError(`invalid EVM address: ${address}`);
  }

  const raw = (await client.readContract({
    address: token,
    abi: ERC20_ABI,
    functionName: "balanceOf",
    args: [holder],
  })) as bigint;

  return {
    network,
    asset,
    address: holder,
    balance: Money.fromMinor(asset, raw), // USDC/USDT use 6 decimals, matching our scale
    source: `RPC:${network}`,
    observedAt: new Date().toISOString(),
  };
}

export function isChainReadSupported(network: Network, asset: CurrencyCode): boolean {
  return Boolean(CLIENTS[network] && TOKENS[network]?.[asset]);
}
