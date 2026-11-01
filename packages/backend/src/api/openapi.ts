/**
 * OpenAPI 3.0 description served at /docs (Swagger UI) and /openapi.json.
 * Hand-authored to stay decoupled from the Zod version and to read cleanly.
 */

import { config } from "../config.js";

const money = {
  type: "object",
  properties: {
    currency: { type: "string" },
    amount: { type: "string", description: "Canonical decimal string" },
    decimals: { type: "integer" },
  },
};
const provenance = {
  type: "object",
  properties: {
    kind: { type: "string", enum: ["real", "simulated", "derived"] },
    source: { type: "string" },
    asOf: { type: "string", format: "date-time" },
    stale: { type: "boolean" },
    note: { type: "string" },
  },
};

const ok = (description: string) => ({ description, content: { "application/json": {} } });

export const openapiDocument = {
  openapi: "3.0.3",
  info: {
    title: "Stablecoin Treasury API",
    version: "0.1.0",
    description:
      "Institutional treasury infrastructure for stablecoin operations. Monetary values are decimal strings backed by integer minor units. Every figure is tagged with provenance (real | simulated | derived).",
  },
  servers: [{ url: `http://localhost:${config.port}/api` }],
  tags: [
    { name: "Overview" },
    { name: "Treasury" },
    { name: "Wallets" },
    { name: "Transactions" },
    { name: "Liquidity" },
    { name: "Reconciliation" },
    { name: "Conversions" },
    { name: "Market" },
    { name: "Activity" },
  ],
  components: {
    schemas: { Money: money, Provenance: provenance },
  },
  paths: {
    "/health": { get: { tags: ["Overview"], summary: "Liveness probe", responses: { 200: ok("Service healthy") } } },
    "/overview": { get: { tags: ["Overview"], summary: "Consolidated treasury metrics", responses: { 200: ok("Overview metrics") } } },
    "/treasury/exposures": { get: { tags: ["Treasury"], summary: "Exposure by asset and network", responses: { 200: ok("Asset exposures") } } },
    "/treasury/distribution/networks": { get: { tags: ["Treasury"], summary: "USD distribution by network", responses: { 200: ok("Network distribution") } } },
    "/treasury/series/patrimony": { get: { tags: ["Treasury"], summary: "Net-worth time series (USD)", responses: { 200: ok("Series") } } },
    "/treasury/series/flows": { get: { tags: ["Treasury"], summary: "Daily inflow vs outflow (USD)", responses: { 200: ok("Series") } } },
    "/wallets": {
      get: { tags: ["Wallets"], summary: "List wallets with derived balances", responses: { 200: ok("Wallets") } },
      post: {
        tags: ["Wallets"],
        summary: "Register a wallet",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["label", "address", "network", "asset"],
                properties: {
                  label: { type: "string" },
                  address: { type: "string" },
                  network: { type: "string", enum: ["ethereum", "polygon", "arbitrum", "base", "tron"] },
                  asset: { type: "string", enum: ["USDC", "USDT", "USD", "BRL", "EUR"] },
                  monitored: { type: "boolean" },
                },
              },
            },
          },
        },
        responses: { 201: ok("Created wallet") },
      },
    },
    "/wallets/{id}": {
      get: { tags: ["Wallets"], summary: "Get a wallet", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { 200: ok("Wallet"), 404: ok("Not found") } },
      patch: { tags: ["Wallets"], summary: "Update label/monitoring", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { 200: ok("Wallet") } },
    },
    "/wallets/{id}/deactivate": { post: { tags: ["Wallets"], summary: "Stop monitoring a wallet", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { 200: ok("Wallet") } } },
    "/transactions": {
      get: {
        tags: ["Transactions"],
        summary: "List/filter transactions (paginated)",
        parameters: [
          { name: "asset", in: "query", schema: { type: "string" } },
          { name: "network", in: "query", schema: { type: "string" } },
          { name: "status", in: "query", schema: { type: "string" } },
          { name: "hash", in: "query", schema: { type: "string" } },
          { name: "from", in: "query", schema: { type: "string", format: "date-time" } },
          { name: "to", in: "query", schema: { type: "string", format: "date-time" } },
          { name: "page", in: "query", schema: { type: "integer" } },
          { name: "pageSize", in: "query", schema: { type: "integer" } },
        ],
        responses: { 200: ok("Paginated transactions") },
      },
      post: {
        tags: ["Transactions"],
        summary: "Create a simulated movement (idempotent, double-entry posted)",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["kind", "asset", "network", "amount", "idempotencyKey"],
                properties: {
                  kind: { type: "string", enum: ["deposit", "withdrawal", "transfer"] },
                  asset: { type: "string" },
                  network: { type: "string" },
                  amount: { type: "string" },
                  fromWalletId: { type: "string" },
                  toWalletId: { type: "string" },
                  idempotencyKey: { type: "string" },
                },
              },
            },
          },
        },
        responses: { 201: ok("Created"), 200: ok("Replayed (idempotent)"), 409: ok("Idempotency conflict") },
      },
    },
    "/transactions/{id}": { get: { tags: ["Transactions"], summary: "Get a transaction", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { 200: ok("Transaction") } } },
    "/transactions/{id}/status": { patch: { tags: ["Transactions"], summary: "Advance transaction status", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { 200: ok("Transaction"), 409: ok("Illegal transition") } } },
    "/liquidity/positions": { get: { tags: ["Liquidity"], summary: "Assess positions against policies", responses: { 200: ok("Liquidity positions") } } },
    "/liquidity/policies": {
      get: { tags: ["Liquidity"], summary: "List liquidity policies", responses: { 200: ok("Policies") } },
      put: {
        tags: ["Liquidity"],
        summary: "Create/update a policy",
        requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["asset", "network", "minimum", "warningBuffer"], properties: { asset: { type: "string" }, network: { type: "string" }, minimum: { type: "string" }, warningBuffer: { type: "string" }, active: { type: "boolean" } } } } } },
        responses: { 200: ok("Policy") },
      },
    },
    "/alerts": { get: { tags: ["Liquidity"], summary: "List operational alerts", responses: { 200: ok("Alerts") } } },
    "/alerts/refresh": { post: { tags: ["Liquidity"], summary: "Recompute alerts from live positions", responses: { 200: ok("Count") } } },
    "/alerts/{id}/acknowledge": { post: { tags: ["Liquidity"], summary: "Acknowledge an alert", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { 200: ok("Alert") } } },
    "/reconciliation/runs": { get: { tags: ["Reconciliation"], summary: "List reconciliation runs", responses: { 200: ok("Runs") } } },
    "/reconciliation/runs/{id}": { get: { tags: ["Reconciliation"], summary: "Get a run with lines", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { 200: ok("Run") } } },
    "/reconciliation/run": { post: { tags: ["Reconciliation"], summary: "Execute a new reconciliation", responses: { 200: ok("Run with lines") } } },
    "/conversions/quote": { post: { tags: ["Conversions"], summary: "Get an on/off-ramp quote (no persistence)", requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["fromCurrency", "toCurrency", "amount"], properties: { fromCurrency: { type: "string" }, toCurrency: { type: "string" }, amount: { type: "string" }, spread: { type: "string" }, feeFraction: { type: "string" } } } } } }, responses: { 200: ok("Quote") } } },
    "/conversions": {
      get: { tags: ["Conversions"], summary: "List conversions", responses: { 200: ok("Conversions") } },
      post: { tags: ["Conversions"], summary: "Create a conversion (quoted)", requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["fromCurrency", "toCurrency", "amount"], properties: { fromCurrency: { type: "string" }, toCurrency: { type: "string" }, amount: { type: "string" } } } } } }, responses: { 201: ok("Conversion") } },
    },
    "/conversions/{id}/advance": { post: { tags: ["Conversions"], summary: "Advance conversion status", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { 200: ok("Conversion"), 409: ok("Illegal transition") } } },
    "/market/stablecoins": { get: { tags: ["Market"], summary: "Live stablecoin market data (CoinGecko + DefiLlama)", responses: { 200: ok("Market data") } } },
    "/chain/balance": { get: { tags: ["Market"], summary: "Live ERC-20 balance via public RPC", parameters: [{ name: "network", in: "query", required: true, schema: { type: "string" } }, { name: "asset", in: "query", required: true, schema: { type: "string" } }, { name: "address", in: "query", required: true, schema: { type: "string" } }], responses: { 200: ok("Balance"), 422: ok("Unsupported/invalid") } } },
    "/activity": { get: { tags: ["Activity"], summary: "Audit trail", parameters: [{ name: "category", in: "query", schema: { type: "string" } }, { name: "limit", in: "query", schema: { type: "integer" } }], responses: { 200: ok("Events") } } },
  },
} as const;
