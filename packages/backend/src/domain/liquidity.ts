/**
 * Liquidity management.
 *
 * A treasury team configures a minimum available balance it must keep per
 * asset/network, plus a warning buffer above that minimum. This module turns
 * live positions + policies into health assessments and operational alerts,
 * and flags dangerous concentration of funds on a single network.
 */

import type { CurrencyCode, Network, Severity } from "@treasury/shared";
import { Money } from "./money.js";

export interface LiquidityPolicy {
  asset: CurrencyCode;
  network: Network;
  minimum: Money;
  /** Cushion above the minimum; dropping into it raises a warning. */
  warningBuffer: Money;
  active: boolean;
}

export interface LiquidityPositionInput {
  asset: CurrencyCode;
  network: Network;
  available: Money;
}

export type LiquidityStatus = "healthy" | "warning" | "breach" | "unmonitored";

export interface LiquidityAssessment {
  asset: CurrencyCode;
  network: Network;
  available: Money;
  minimum: Money | null;
  /** available - minimum; negative means the minimum is breached. */
  headroom: Money | null;
  /** available / minimum; null when unmonitored or minimum is zero. */
  coverageRatio: number | null;
  status: LiquidityStatus;
}

export interface LiquidityAlert {
  severity: Severity;
  category: "liquidity" | "concentration";
  title: string;
  description: string;
  asset: CurrencyCode | null;
  network: Network | null;
}

function policyKey(asset: CurrencyCode, network: Network): string {
  return `${asset}:${network}`;
}

export function assessLiquidity(
  positions: LiquidityPositionInput[],
  policies: LiquidityPolicy[],
): LiquidityAssessment[] {
  const policyMap = new Map<string, LiquidityPolicy>();
  for (const p of policies) {
    if (p.active) policyMap.set(policyKey(p.asset, p.network), p);
  }

  return positions.map((pos) => {
    const policy = policyMap.get(policyKey(pos.asset, pos.network));
    if (!policy) {
      return {
        asset: pos.asset,
        network: pos.network,
        available: pos.available,
        minimum: null,
        headroom: null,
        coverageRatio: null,
        status: "unmonitored",
      };
    }

    const headroom = pos.available.subtract(policy.minimum);
    const warnThreshold = policy.minimum.add(policy.warningBuffer);
    let status: LiquidityStatus;
    if (pos.available.lt(policy.minimum)) status = "breach";
    else if (pos.available.lt(warnThreshold)) status = "warning";
    else status = "healthy";

    const coverageRatio = policy.minimum.isZero()
      ? null
      : round4(pos.available.toNumber() / policy.minimum.toNumber());

    return {
      asset: pos.asset,
      network: pos.network,
      available: pos.available,
      minimum: policy.minimum,
      headroom,
      coverageRatio,
      status,
    };
  });
}

export function liquidityAlerts(assessments: LiquidityAssessment[]): LiquidityAlert[] {
  const alerts: LiquidityAlert[] = [];
  for (const a of assessments) {
    if (a.status === "breach" && a.minimum) {
      alerts.push({
        severity: "critical",
        category: "liquidity",
        title: `Liquidity breach on ${a.asset} / ${a.network}`,
        description: `Available ${a.available.toString()} is below the required minimum of ${a.minimum.toString()}.`,
        asset: a.asset,
        network: a.network,
      });
    } else if (a.status === "warning" && a.minimum) {
      alerts.push({
        severity: "warning",
        category: "liquidity",
        title: `Low liquidity cushion on ${a.asset} / ${a.network}`,
        description: `Available ${a.available.toString()} is approaching the minimum of ${a.minimum.toString()}.`,
        asset: a.asset,
        network: a.network,
      });
    }
  }
  return alerts;
}

/**
 * Flag networks that concentrate more than `threshold` (0..1) of a given
 * asset's total available balance. Concentration is a resilience risk even
 * when every individual policy is satisfied.
 */
export function detectConcentration(
  positions: LiquidityPositionInput[],
  threshold = 0.6,
): LiquidityAlert[] {
  const alerts: LiquidityAlert[] = [];
  const byAsset = new Map<CurrencyCode, LiquidityPositionInput[]>();
  for (const pos of positions) {
    const list = byAsset.get(pos.asset) ?? [];
    list.push(pos);
    byAsset.set(pos.asset, list);
  }

  for (const [asset, list] of byAsset) {
    const total = Money.sum(
      list.map((p) => p.available),
      asset,
    );
    if (total.isZero()) continue;
    for (const pos of list) {
      const share = pos.available.toNumber() / total.toNumber();
      if (share > threshold) {
        alerts.push({
          severity: "warning",
          category: "concentration",
          title: `Concentration risk: ${Math.round(share * 100)}% of ${asset} on ${pos.network}`,
          description: `${pos.available.toString()} of ${total.toString()} total ${asset} sits on a single network.`,
          asset,
          network: pos.network,
        });
      }
    }
  }
  return alerts;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}
