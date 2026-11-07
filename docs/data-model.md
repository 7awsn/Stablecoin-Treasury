# Data model

PostgreSQL via Prisma. Source of truth: `packages/backend/prisma/schema.prisma`.

**Money is stored as `BigInt` minor units** (`value × 10^decimals`), never floats. Rates and spreads are stored as exact decimal **strings**.

## Entities

```mermaid
erDiagram
  Wallet ||--o| Account : "has (if monitored)"
  Account ||--o{ Posting : "receives"
  JournalEntry ||--o{ Posting : "contains"
  JournalEntry ||--o| Transaction : "records"
  Wallet ||--o{ ExternalSnapshot : "observed"
  ReconciliationRun ||--o{ ReconLine : "has"
  Wallet ||--o{ ReconLine : "referenced by"
```

### Wallet
A monitored on-chain position: `label`, `address`, `network`, `asset`, `monitored`, `lastSyncedAt`. Unique on `(address, network, asset)`. Balances are **not** stored; they are derived from the ledger.

### Account
A ledger account backing a wallet (`type = wallet`, `normalSide = debit`) or representing the outside world / fees / clearing / FX. Single-currency with a declared normal side.

### JournalEntry + Posting
Double-entry record. Each `Posting` has `accountId`, `side` (`debit`/`credit`), `currency`, `amountMinor`. Entries are append-only; postings cascade-delete with their entry.

### Transaction
An observed movement: `hash?`, `asset`, `amountMinor`, `network`, `direction` (`inflow`/`outflow`/`internal`), `fromWalletId?`, `toWalletId?`, `status`, `occurredAt`, provenance (`sourceKind`, `sourceName`), and a link to the `JournalEntry` that recorded it (when it affects balances).

### ExternalSnapshot
A balance reported by an external source at a point in time (`balanceMinor`, `source`, `observedAt`). Input to reconciliation.

### LiquidityPolicy
Per `(asset, network)` minimum (`minimumMinor`) and warning buffer (`warningBufferMinor`); `active`.

### Alert
Operational alert: `severity`, `category`, `title`, `description`, optional `asset`/`network`, `acknowledged`.

### ReconciliationRun + ReconLine
A persisted reconciliation with per-status counts, `totalAbsDiffMinorUsd`, `externalSource`, and one `ReconLine` per wallet/asset (`internalMinor`, `externalMinor`, `differenceMinor`, `status`, `note`).

### Conversion
A simulated on/off-ramp op: currencies, `fromAmountMinor`, `referenceRate`, `spread`, `effectiveRate`, `feesMinor`, `estimatedReceivedMinor`, `provider`, rate provenance, `status`, `expiresAt`.

### ActivityEvent
Audit trail: `type`, `category`, `description`, optional reference, `severity`, `createdAt`.

### IdempotencyKey
`key` (PK), request `fingerprint`, stored `resultJson`. Guarantees mutating operations execute at most once per key.

## Derivations (not stored)

| Figure | Derived from |
| --- | --- |
| Wallet / asset / network balance | `Σ debit − Σ credit` over postings |
| In-transit | inbound `pending`/`processing` transactions |
| Available | balance − in-transit |
| Exposure, concentration, NAV, flows | aggregation over the above |
