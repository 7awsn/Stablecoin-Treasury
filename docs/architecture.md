# Architecture

## Overview

Stablecoin Treasury is a TypeScript monorepo (npm workspaces) with three packages and a strict boundary between **real external data** and **simulated internal operations**.

```
packages/
  shared/     # vocabulary + DTO contracts shared by backend and frontend
  backend/    # API + services + domain + integrations
  frontend/   # React SPA
```

## Backend layering

```
api/          HTTP controllers · Zod validation · OpenAPI · error mapping
  routes.ts, validation.ts, http.ts, openapi.ts
services/     Orchestration: wrap the domain over Prisma + integrations
  treasury, wallets, transactions, liquidity, reconciliation,
  conversions, alerts, activity, positions, idempotencyStore
domain/       PURE, framework/DB-independent, unit-tested
  money, ledger, movements, reconciliation, liquidity,
  conversion, transaction (state machine), idempotency
integrations/ Real Data Layer: cache, http (retry/timeout),
  coingecko, defillama, market (aggregator), chain (viem)
```

The dependency rule points inward: `api → services → domain`. The domain imports nothing from services, Prisma or Express, which is why it can be tested in complete isolation (52 unit tests, no database).

### Why a pure domain core

The rules that are expensive to get wrong (double-entry balancing, decimal money arithmetic, reconciliation classification, liquidity thresholds, conversion math) live in `domain/` as pure functions and value objects. Services load data from Postgres, hand plain values to the domain, and persist the result. This keeps the critical logic:

- **deterministic and testable** without a DB or network,
- **reusable**: the seed script posts entries through the very same `Ledger` and runs the very same `reconcile()` the API uses, so demo data can't drift from the rules.

## Frontend

- Vite + React + TypeScript + Tailwind.
- `lib/api.ts`: typed fetch client + a small `useApi` hook (loading/error/reload).
- `i18n/`: PT/EN dictionaries + context; language persisted to `localStorage`.
- `components/`: design-system primitives (cards, stats, badges, provenance tags, async states, themed Recharts wrappers).
- Every money value is formatted with `Intl` in the active locale; every figure is tagged with a provenance badge.

## Provenance model

A first-class concept (`packages/shared/src/provenance.ts`): every value crossing the API carries `{ kind: "real" | "simulated" | "derived", source, asOf, stale? }`. The UI renders a small tag so the operator always knows whether a number came from a live source, the internal ledger, or the simulation.

## Data flow (read path)

```
PostgreSQL → Prisma rows → service (rebuild Money, call domain) → DTO (Money→string) → React → Intl format
```

Money is a `bigint` internally, serialized to a canonical decimal **string** over the wire (never a JS number), and only converted to a float at the very edge for display/charting.

## Resilience

- External calls go through `integrations/http.ts`: per-request timeout (AbortController) + bounded exponential-backoff retries on 5xx/429/network errors.
- `integrations/cache.ts`: TTL cache that also serves last-known-good values; on a failed refresh the API returns the stale value flagged `stale: true` with a note.
- A single Express error middleware maps domain/service errors to clean JSON (`400/404/409/422/500`) with a typed body.
- All multi-row writes (movements, wallet creation) run inside a Prisma transaction.
