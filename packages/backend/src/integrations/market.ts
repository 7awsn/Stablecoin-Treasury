/**
 * Market data service — the Real Data Layer's public face.
 *
 * Combines CoinGecko (price / market cap / supply) and DefiLlama (per-chain
 * distribution) into one `MarketDataDTO` per stablecoin. Results are cached;
 * if a live refresh fails, the last-known-good value is served with
 * `stale: true` and an explanatory note, so the API never lies about
 * freshness and never hard-fails because an upstream is down.
 */

import {
  CURRENCIES,
  NETWORK_META,
  type CurrencyCode,
  type MarketDataDTO,
  type Network,
  type Provenance,
} from "@treasury/shared";
import { config } from "../config.js";
import { logger } from "../logger.js";
import { TtlCache } from "./cache.js";
import { fetchCoinMarkets, type CoinMarket } from "./coingecko.js";
import { fetchStablecoinSupplies, type StablecoinSupply } from "./defillama.js";

const CACHE_KEY = "market:stablecoins";
const ASSETS: CurrencyCode[] = ["USDC", "USDT"];

const defillamaChainToNetwork = new Map<string, Network>(
  Object.values(NETWORK_META).map((m) => [m.defillamaChain, m.id]),
);

export class MarketDataService {
  private readonly cache = new TtlCache(config.marketCacheTtlSeconds * 1000);

  async getAll(): Promise<MarketDataDTO[]> {
    const cached = this.cache.get<MarketDataDTO[]>(CACHE_KEY);
    if (cached?.fresh) return cached.value;

    try {
      const [markets, supplies] = await Promise.all([
        fetchCoinMarkets(ASSETS.map((a) => CURRENCIES[a].coingeckoId!)),
        fetchStablecoinSupplies(),
      ]);
      const asOf = new Date().toISOString();
      const result = ASSETS.map((asset) =>
        this.build(asset, markets, supplies, { kind: "real", source: "CoinGecko + DefiLlama", asOf }),
      );
      this.cache.set(CACHE_KEY, result);
      return result;
    } catch (err) {
      logger.warn({ err: (err as Error).message }, "market data refresh failed; serving cache/fallback");
      const stale = this.cache.getStale<MarketDataDTO[]>(CACHE_KEY);
      if (stale) {
        return stale.value.map((d) => ({
          ...d,
          provenance: {
            ...d.provenance,
            stale: true,
            asOf: new Date(stale.storedAt).toISOString(),
            note: "Live refresh failed; showing last cached value.",
          },
        }));
      }
      // No cache at all: return explicit "unavailable" rather than fake data.
      const asOf = new Date().toISOString();
      return ASSETS.map((asset) => ({
        asset,
        priceUsd: null,
        marketCapUsd: null,
        circulatingSupply: null,
        byChain: [],
        provenance: {
          kind: "real",
          source: "CoinGecko + DefiLlama",
          asOf,
          stale: true,
          note: "External sources unavailable.",
        } satisfies Provenance,
      }));
    }
  }

  private build(
    asset: CurrencyCode,
    markets: CoinMarket[],
    supplies: StablecoinSupply[],
    provenance: Provenance,
  ): MarketDataDTO {
    const meta = CURRENCIES[asset];
    const market = markets.find((m) => m.id === meta.coingeckoId);
    const supply = supplies.find((s) => s.id === meta.defillamaId || s.symbol === asset);

    const byChain = (supply?.byChain ?? []).slice(0, 8).map((c) => ({
      chain: c.chain,
      network: defillamaChainToNetwork.get(c.chain) ?? null,
      amountUsd: c.amountUsd,
    }));

    return {
      asset,
      priceUsd: market?.priceUsd ?? supply?.priceUsd ?? null,
      marketCapUsd: market?.marketCapUsd ?? null,
      circulatingSupply: market?.circulatingSupply ?? supply?.circulatingUsd ?? null,
      byChain,
      provenance,
    };
  }
}

export const marketDataService = new MarketDataService();
