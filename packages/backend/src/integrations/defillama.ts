/**
 * DefiLlama stablecoins client — circulating supply and its distribution
 * across blockchains. This is the data that most directly supports the
 * product thesis: where does stablecoin liquidity actually live.
 */

import { config } from "../config.js";
import { fetchJson } from "./http.js";

export interface ChainCirculation {
  chain: string;
  amountUsd: number;
}

export interface StablecoinSupply {
  id: string;
  symbol: string;
  name: string;
  priceUsd: number | null;
  circulatingUsd: number | null;
  byChain: ChainCirculation[];
}

interface RawPegged {
  id: string;
  name: string;
  symbol: string;
  price?: number | null;
  circulating?: { peggedUSD?: number };
  chainCirculating?: Record<string, { current?: { peggedUSD?: number } }>;
}

interface RawResponse {
  peggedAssets: RawPegged[];
}

export async function fetchStablecoinSupplies(): Promise<StablecoinSupply[]> {
  const url = `${config.defillama.stablecoinsUrl}/stablecoins?includePrices=true`;
  const raw = await fetchJson<RawResponse>(url, { timeoutMs: 8000, retries: 2 });

  return raw.peggedAssets.map((p) => {
    const byChain: ChainCirculation[] = Object.entries(p.chainCirculating ?? {})
      .map(([chain, v]) => ({ chain, amountUsd: v.current?.peggedUSD ?? 0 }))
      .filter((c) => c.amountUsd > 0)
      .sort((a, b) => b.amountUsd - a.amountUsd);

    return {
      id: p.id,
      symbol: p.symbol,
      name: p.name,
      priceUsd: p.price ?? null,
      circulatingUsd: p.circulating?.peggedUSD ?? null,
      byChain,
    };
  });
}
