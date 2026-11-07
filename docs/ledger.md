# Ledger & money rules

## Money

`domain/money.ts` defines an immutable `Money` value object. The invariant for the whole codebase: **money is never a JavaScript `number`.**

- Internally a `bigint` count of **minor units** (`value × 10^decimals`). `decimals` comes from the currency registry: **6 for stablecoins** (USDC/USDT native precision), **2 for fiat**.
- All arithmetic is exact integer math. Rounding happens only where it must (rate conversion, fee/percentage application) and is always explicit via a `RoundingMode` (`half-up` default, plus `half-even`, `down`, `up`).
- Cross-currency conversion (`convertTo`) handles differing scales exactly using a numerator/denominator ratio, then rounds once to the target scale.
- Serialized to the wire as a canonical decimal **string** (`MoneyDTO`), parsed back losslessly.

```ts
Money.of("USDC", "250000.50")          // 250000500000n minor
  .add(Money.of("USDC", "100000"))
  .toDecimalString();                  // "350000.500000"

Money.of("BRL", "10000.00")            // scale 2
  .convertTo("USDC", "0.18")           // scale 6, exact
  .toDecimalString();                  // "1800.000000"
```

Attempting to add two different currencies throws. Currency safety is enforced, not assumed.

## Double-entry ledger

`domain/ledger.ts` is an append-only, in-memory double-entry ledger.

- **Accounts** are single-currency and declare a *normal side*. A wallet holding USDC is an asset (normal side `debit`): a debit increases its balance, a credit decreases it. The outside world is modelled as `external` accounts (normal side `credit`) so deposits/withdrawals stay balanced without special cases.
- A **journal entry** is a set of postings. `validate()` enforces:
  1. at least two postings,
  2. each posting's currency matches its account,
  3. each amount is strictly positive,
  4. **for every currency, Σ debits = Σ credits**.
- `post()` is **idempotent by entry id**: re-posting the same id is a no-op.
- Balances are **derived** (`Σ debits − Σ credits` in natural orientation), never stored.
- `assertGloballyBalanced()` verifies the whole ledger nets to zero per currency, used by the seed as a consistency gate.

Business movements (`domain/movements.ts`) build these entries with meaning: `deposit`, `withdrawal`, `transfer`, `settleInTransit`.

## Available vs in-transit vs total

Three distinct numbers, never conflated:

- **total** = ledger balance of the wallet's account.
- **in-transit** = sum of inbound transactions still `pending`/`processing`.
- **available** = total − in-transit.

This is what lets the treasury team see that a wallet "has" \$150k but only \$110k is usable right now.

## Idempotency

`domain/idempotency.ts` + a Prisma-backed store. Every mutating operation carries an idempotency key. The first call executes and stores the result keyed by a stable request fingerprint; replays return the stored result; a key reused with a *different* request is a `409` conflict. This makes financial writes safe to retry.

## Transaction lifecycle

`domain/transaction.ts` enforces legal state transitions from the maps in `shared/status.ts`:

- Transactions: `pending → processing → confirmed → reversed`, with `failed` reachable from non-terminal states.
- Conversions: `created → quoted → processing → completed`, `failed` from any non-terminal state.

Illegal transitions throw `IllegalTransitionError` (→ `409`).
