/**
 * Operational alerts: list, acknowledge, and refresh (recompute from the
 * current liquidity picture via the domain engine).
 */

import type { PrismaClient } from "@prisma/client";
import type { AlertDTO, CurrencyCode, Network, Severity } from "@treasury/shared";
import { Money } from "../domain/money.js";
import {
  assessLiquidity,
  detectConcentration,
  liquidityAlerts,
  type LiquidityPolicy,
  type LiquidityPositionInput,
} from "../domain/liquidity.js";
import { getWalletPositions } from "./positions.js";
import { recordActivity } from "./activity.js";

export async function listAlerts(
  prisma: PrismaClient,
  opts: { acknowledged?: boolean } = {},
): Promise<AlertDTO[]> {
  const rows = await prisma.alert.findMany({
    where: opts.acknowledged === undefined ? undefined : { acknowledged: opts.acknowledged },
    orderBy: [{ acknowledged: "asc" }, { createdAt: "desc" }],
  });
  return rows.map((a) => ({
    id: a.id,
    severity: a.severity as Severity,
    category: a.category,
    title: a.title,
    description: a.description,
    asset: (a.asset as CurrencyCode | null) ?? null,
    network: (a.network as Network | null) ?? null,
    createdAt: a.createdAt.toISOString(),
    acknowledged: a.acknowledged,
  }));
}

export async function acknowledgeAlert(prisma: PrismaClient, id: string): Promise<AlertDTO> {
  const updated = await prisma.alert.update({ where: { id }, data: { acknowledged: true } });
  await recordActivity(prisma, {
    type: "alert.acknowledged",
    category: "liquidity",
    description: `Alert acknowledged: ${updated.title}`,
    referenceType: "alert",
    referenceId: id,
  });
  return {
    id: updated.id,
    severity: updated.severity as Severity,
    category: updated.category,
    title: updated.title,
    description: updated.description,
    asset: (updated.asset as CurrencyCode | null) ?? null,
    network: (updated.network as Network | null) ?? null,
    createdAt: updated.createdAt.toISOString(),
    acknowledged: updated.acknowledged,
  };
}

/** Recompute liquidity + concentration alerts from live positions. */
export async function refreshAlerts(prisma: PrismaClient): Promise<number> {
  const [positions, policies] = await Promise.all([
    getWalletPositions(prisma),
    prisma.liquidityPolicy.findMany(),
  ]);
  const monitored = positions.filter((p) => p.monitored);

  const liqPositions: LiquidityPositionInput[] = monitored.map((p) => ({
    asset: p.asset,
    network: p.network,
    available: p.available,
  }));
  const domainPolicies: LiquidityPolicy[] = policies.map((p) => ({
    asset: p.asset as CurrencyCode,
    network: p.network as Network,
    minimum: Money.fromMinor(p.asset as CurrencyCode, p.minimumMinor),
    warningBuffer: Money.fromMinor(p.asset as CurrencyCode, p.warningBufferMinor),
    active: p.active,
  }));

  const assessments = assessLiquidity(liqPositions, domainPolicies);
  const alerts = [...liquidityAlerts(assessments), ...detectConcentration(liqPositions, 0.6)];

  // Replace the current (unacknowledged) generated alerts with the fresh set.
  await prisma.alert.deleteMany({ where: { acknowledged: false } });
  for (const a of alerts) {
    await prisma.alert.create({
      data: {
        severity: a.severity,
        category: a.category,
        title: a.title,
        description: a.description,
        asset: a.asset,
        network: a.network,
      },
    });
  }
  await recordActivity(prisma, {
    type: "alert.refresh",
    category: "liquidity",
    description: `Liquidity re-evaluated: ${alerts.length} active alert(s)`,
  });
  return alerts.length;
}
