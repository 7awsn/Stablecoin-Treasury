/**
 * Reconciliation engine.
 *
 * Compares three views of the same positions:
 *   1. the internal ledger balance (derived),
 *   2. the balance reported by an external source (blockchain / provider),
 *   3. the in-transit amount the ledger knows about but the chain hasn't
 *      settled yet.
 *
 * and classifies every wallet/asset line. The rules are deterministic and
 * unit-tested; this is the module's reason to exist — it is not a decorative
 * table.
 */

import type { CurrencyCode, Network, ReconStatus } from "@treasury/shared";
import { Money } from "./money.js";

export interface InternalPosition {
  walletId: string;
  walletLabel: string;
  asset: CurrencyCode;
  network: Network;
  /** Ledger balance including anything still in transit. */
  internalBalance: Money;
  /** Portion of the internal balance not yet settled on-chain. */
  inTransit: Money;
  lastSyncedAt: Date | null;
}

export interface ExternalSnapshot {
  /** Matches InternalPosition.walletId when the wallet is tracked. */
  walletId: string;
  asset: CurrencyCode;
  network: Network;
  externalBalance: Money;
  observedAt: Date;
}

export interface ReconLine {
  walletId: string;
  walletLabel: string;
  asset: CurrencyCode;
  network: Network;
  internalBalance: Money;
  externalBalance: Money;
  /** internalBalance - externalBalance. */
  difference: Money;
  status: ReconStatus;
  note: string | null;
  lastSyncedAt: Date | null;
}

export interface ReconResult {
  lines: ReconLine[];
  summary: {
    linesTotal: number;
    matched: number;
    divergent: number;
    unidentified: number;
    pending: number;
    duplicate: number;
    totalAbsoluteDifference: Money;
  };
}

export interface ReconOptions {
  /** Absolute difference treated as "matched". Defaults to zero. */
  tolerance?: Money;
}

function key(walletId: string, asset: CurrencyCode, network: Network): string {
  return `${walletId}:${asset}:${network}`;
}

export function reconcile(
  internal: InternalPosition[],
  external: ExternalSnapshot[],
  options: ReconOptions = {},
): ReconResult {
  const lines: ReconLine[] = [];

  // Index external snapshots and detect duplicates (same key reported twice).
  const externalByKey = new Map<string, ExternalSnapshot>();
  const duplicateKeys = new Set<string>();
  for (const snap of external) {
    const k = key(snap.walletId, snap.asset, snap.network);
    if (externalByKey.has(k)) duplicateKeys.add(k);
    else externalByKey.set(k, snap);
  }

  const consumedExternal = new Set<string>();

  for (const pos of internal) {
    const k = key(pos.walletId, pos.asset, pos.network);
    const tolerance = options.tolerance ?? Money.zero(pos.asset);
    const snap = externalByKey.get(k);

    if (!snap) {
      // We have books for this position but no external observation yet.
      lines.push({
        walletId: pos.walletId,
        walletLabel: pos.walletLabel,
        asset: pos.asset,
        network: pos.network,
        internalBalance: pos.internalBalance,
        externalBalance: Money.zero(pos.asset),
        difference: pos.internalBalance,
        status: "pending",
        note: "Awaiting external snapshot",
        lastSyncedAt: pos.lastSyncedAt,
      });
      continue;
    }

    consumedExternal.add(k);
    const difference = pos.internalBalance.subtract(snap.externalBalance);
    const absDiff = difference.abs();

    let status: ReconStatus;
    let note: string | null = null;

    if (duplicateKeys.has(k)) {
      status = "duplicate";
      note = "External source reported this position more than once";
    } else if (absDiff.lte(tolerance)) {
      status = "matched";
    } else if (difference.equals(pos.inTransit) && pos.inTransit.isPositive()) {
      // The whole gap is explained by funds still settling on-chain.
      status = "pending";
      note = `Difference equals in-transit amount (${pos.inTransit.toString()})`;
    } else {
      status = "divergent";
      note = `Unexplained difference of ${difference.toString()}`;
    }

    lines.push({
      walletId: pos.walletId,
      walletLabel: pos.walletLabel,
      asset: pos.asset,
      network: pos.network,
      internalBalance: pos.internalBalance,
      externalBalance: snap.externalBalance,
      difference,
      status,
      note,
      lastSyncedAt: snap.observedAt,
    });
  }

  // External observations with no matching internal position: funds we see
  // on-chain but do not track. These need investigation.
  for (const [k, snap] of externalByKey) {
    if (consumedExternal.has(k)) continue;
    lines.push({
      walletId: snap.walletId,
      walletLabel: snap.walletId,
      asset: snap.asset,
      network: snap.network,
      internalBalance: Money.zero(snap.asset),
      externalBalance: snap.externalBalance,
      difference: Money.zero(snap.asset).subtract(snap.externalBalance),
      status: "unidentified",
      note: "Observed on-chain with no internal position",
      lastSyncedAt: snap.observedAt,
    });
  }

  const summary = summarize(lines);
  return { lines, summary };
}

function summarize(lines: ReconLine[]): ReconResult["summary"] {
  const counts: Record<ReconStatus, number> = {
    matched: 0,
    divergent: 0,
    unidentified: 0,
    pending: 0,
    duplicate: 0,
  };
  // Lines can span multiple stablecoins, so the aggregate absolute difference
  // is expressed as a USD notional (each USD-pegged stablecoin at 1:1). This
  // is a derived figure, documented as such in the API response.
  let totalAbsUsd = Money.zero("USD");
  for (const line of lines) {
    counts[line.status] += 1;
    const absUsd = line.difference.abs().convertTo("USD", "1");
    totalAbsUsd = totalAbsUsd.add(absUsd);
  }
  return {
    linesTotal: lines.length,
    matched: counts.matched,
    divergent: counts.divergent,
    unidentified: counts.unidentified,
    pending: counts.pending,
    duplicate: counts.duplicate,
    totalAbsoluteDifference: totalAbsUsd,
  };
}
