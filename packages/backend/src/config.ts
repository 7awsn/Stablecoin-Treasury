/**
 * Centralised, validated configuration. Reads `.env` once at startup.
 */

import "dotenv/config";

function num(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && value !== undefined && value !== "" ? n : fallback;
}

export const config = {
  env: process.env.NODE_ENV ?? "development",
  port: num(process.env.PORT, 4000),
  corsOrigins: (process.env.CORS_ORIGIN ?? "http://localhost:5173")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  coingecko: {
    baseUrl: process.env.COINGECKO_BASE_URL ?? "https://api.coingecko.com/api/v3",
    apiKey: process.env.COINGECKO_API_KEY ?? "",
  },
  defillama: {
    stablecoinsUrl: process.env.DEFILLAMA_STABLECOINS_URL ?? "https://stablecoins.llama.fi",
  },
  marketCacheTtlSeconds: num(process.env.MARKET_CACHE_TTL_SECONDS, 120),
} as const;
