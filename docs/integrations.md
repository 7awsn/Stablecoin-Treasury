# External integrations (Real Data Layer)

All external access is isolated in `packages/backend/src/integrations/` and tagged with provenance so the UI can distinguish real data from simulation.

## Sources

### DefiLlama (`stablecoins.llama.fi`)
- Endpoint: `GET /stablecoins?includePrices=true`
- Used for: circulating supply and **per-chain distribution** of USDC/USDT. This is the data most central to the product thesis (where stablecoin liquidity lives).
- No API key. `integrations/defillama.ts`.

### CoinGecko (`api.coingecko.com/api/v3`)
- Endpoint: `GET /coins/markets?vs_currency=usd&ids=usd-coin,tether`
- Used for: price, market cap, circulating supply.
- Public key-less tier by default; an optional demo key (`COINGECKO_API_KEY`) is sent as `x-cg-demo-api-key` if set. `integrations/coingecko.ts`.

### EVM public RPC (viem)
- Reads live ERC-20 `balanceOf` for a real address on Ethereum / Polygon / Arbitrum / Base.
- Exposed at `GET /api/chain/balance?network=&asset=&address=`.
- This is the production path for reconciliation's external snapshots. Tron is non-EVM and reported as unsupported. `integrations/chain.ts`.

## Aggregation, caching, degradation

`integrations/market.ts` combines CoinGecko + DefiLlama into one `MarketDataDTO` per stablecoin and applies:

- **Caching** (`integrations/cache.ts`): TTL cache (`MARKET_CACHE_TTL_SECONDS`, default 120s) to stay well within free-tier rate limits and serve instantly.
- **Resilience** (`integrations/http.ts`): per-request timeout (AbortController) + bounded exponential backoff on 5xx/429/network errors.
- **Graceful degradation**: if a live refresh fails, the last-known-good value is returned flagged `stale: true` with a note; if there is no cache at all, fields are returned as `null` with an explicit "unavailable" note. The API never fabricates data and never hard-fails because an upstream is down.
- **Provenance**: every response carries `{ kind: "real", source: "CoinGecko + DefiLlama", asOf }`.

## Configuration

See `.env.example`. Nothing is required to run the demo; every default source is public and key-less.

```
COINGECKO_BASE_URL=https://api.coingecko.com/api/v3
DEFILLAMA_STABLECOINS_URL=https://stablecoins.llama.fi
COINGECKO_API_KEY=            # optional
MARKET_CACHE_TTL_SECONDS=120
```

## Adding a provider

The integration layer is the explicit extension point: implement a client that returns a normalized shape + provenance, and wire it into the relevant aggregator/service. On/off-ramp providers plug in behind the existing `quoteConversion` interface; new chains plug into `chain.ts` and the network registry in `shared/networks.ts`.
