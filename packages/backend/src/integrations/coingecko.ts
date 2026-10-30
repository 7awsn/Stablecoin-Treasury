/**
 * CoinGecko client — live price, market cap and circulating supply.
 * Public, key-less tier by default; an optional demo key is used if present.
 */

import { config } from "../config.js";
import { fetchJson } from "./http.js";

export interface CoinMarket {
  id: string;
  symbol: string;
  priceUsd: number | null;
  marketCapUsd: number | null;
  circulatingSupply: number | null;
}

interface RawCoinMarket {
  id: string;
  symbol: string;
  current_price: number | null;
  market_cap: number | null;
  circulating_supply: number | null;
}

export async function fetchCoinMarkets(ids: string[]): Promise<CoinMarket[]> {
  const params = new URLSearchParams({
    vs_currency: "usd",
    ids: ids.join(","),
    sparkline: "false",
  });
  const headers: Record<string, string> = {};
  if (config.coingecko.apiKey) headers["x-cg-demo-api-key"] = config.coingecko.apiKey;

  const url = `${config.coingecko.baseUrl}/coins/markets?${params.toString()}`;
  const raw = await fetchJson<RawCoinMarket[]>(url, { headers, timeoutMs: 6000, retries: 2 });

  return raw.map((r) => ({
    id: r.id,
    symbol: r.symbol.toUpperCase(),
    priceUsd: r.current_price,
    marketCapUsd: r.market_cap,
    circulatingSupply: r.circulating_supply,
  }));
}
