# Reconciliation

Reconciliation compares three views of the same positions and classifies every wallet/asset line deterministically. The logic lives in `domain/reconciliation.ts` and is unit-tested (`reconciliation.test.ts`).

## Inputs

- **Internal positions**, derived from the ledger: `internalBalance` (including anything in transit) and the `inTransit` portion.
- **External snapshots**, balances reported by an external observer (blockchain/provider) per wallet/asset/network.

## Classification rules

For each internal position, with `difference = internalBalance − externalBalance`:

| Condition | Status | Meaning |
| --- | --- | --- |
| no external snapshot for the position | `pending` | awaiting an external observation |
| `|difference| ≤ tolerance` | `matched` | books agree with the chain |
| `difference == inTransit` (and > 0) | `pending` | the gap is fully explained by funds still settling |
| otherwise | `divergent` | unexplained gap, needs investigation |
| external source reported the same key twice | `duplicate` | data-quality issue |

And for external snapshots with **no** matching internal position:

| Condition | Status | Meaning |
| --- | --- | --- |
| observed on-chain, not tracked internally | `unidentified` | funds we see but don't account for |

## Output

A `ReconResult` with the classified `lines` and a `summary` (counts per status + `totalAbsoluteDifference`). Because lines can span multiple stablecoins, the aggregate absolute difference is expressed as a **USD notional** (each USD-pegged stablecoin at 1:1) and labelled `derived`.

Each run is persisted (`ReconciliationRun` + `ReconLine`) with its external source and timestamp, and writes an `ActivityEvent`. Run history is available in the UI and via `GET /api/reconciliation/runs`.

## Demo scenario

The seed is crafted so a run produces one of **every** outcome:

| Wallet | Internal | External | Result |
| --- | --- | --- | --- |
| Ethereum USDC | 300,000 | 300,000 | `matched` |
| Polygon USDC | 200,000 | 200,000 (×2) | `duplicate` |
| Base USDC | 140,000 (40k in transit) | 100,000 | `pending` (gap = in-transit) |
| Arbitrum USDC | 160,000 (10k in transit) | 150,000 | `pending` (gap = in-transit) |
| Ethereum USDT | 160,000 | 158,500 | `divergent` (1,500 gap) |
| Tron USDT | 90,000 | n/a | `pending` (awaiting snapshot) |
| Unmonitored Tron | n/a | 25,000 | `unidentified` |

## Production note

In production the external snapshots come from the live chain reader (`integrations/chain.ts`, viem). The demo wallets use placeholder addresses, so the seed provides simulated snapshots labelled accordingly. The classification engine is identical either way.
