/**
 * Treasury service — consolidated position, exposures and time series.
 * All cross-asset aggregates are expressed as a USD notional (stablecoins at
 * 1:1) and tagged as derived.
 */

import type { PrismaClient } from "@prisma/client";
import {
  derived,
  type AssetExposureDTO,
  type CurrencyCode,
  type MoneyDTO,
  type Network,
  type OverviewMetricsDTO,
} from "@treasury/shared";
import { Money } from "../domain/money.js";
import { getWalletPositions, type WalletPosition } from "./positions.js";

function toUsd(m: Money): Money {
  return m.currency === "USD" ? m : m.convertTo("USD", "1");
}

export async function overviewMetrics(prisma: PrismaClient): Promise<OverviewMetricsDTO> {
  const positions = (await getWalletPositions(prisma)).filter((p) => p.monitored);

  let total = Money.zero("USD");
  let available = Money.zero("USD");
  let inTransit = Money.zero("USD");
  const networks = new Set<Network>();
  for (const p of positions) {
    total = total.add(toUsd(p.balance));
    available = available.add(toUsd(p.available));
    inTransit = inTransit.add(toUsd(p.inTransit));
    networks.add(p.network);
  }

  const [inflowAgg, outflowAgg, pendingCount, lastRun] = await Promise.all([
    prisma.transaction.findMany({
      where: { status: "confirmed", direction: "inflow" },
      select: { asset: true, amountMinor: true },
    }),
    prisma.transaction.findMany({
      where: { status: "confirmed", direction: "outflow" },
      select: { asset: true, amountMinor: true },
    }),
    prisma.transaction.count({ where: { status: { in: ["pending", "processing"] } } }),
    prisma.reconciliationRun.findFirst({ orderBy: { startedAt: "desc" } }),
  ]);

  const sumUsd = (rows: { asset: string; amountMinor: bigint }[]) =>
    rows.reduce(
      (acc, r) => acc.add(toUsd(Money.fromMinor(r.asset as CurrencyCode, r.amountMinor))),
      Money.zero("USD"),
    );

  return {
    totalAssets: total.toDTO(),
    available: available.toDTO(),
    inTransit: inTransit.toDTO(),
    totalInflow: sumUsd(inflowAgg).toDTO(),
    totalOutflow: sumUsd(outflowAgg).toDTO(),
    walletCount: positions.length,
    networkCount: networks.size,
    pendingTransactions: pendingCount,
    lastReconciliationAt: lastRun?.finishedAt?.toISOString() ?? lastRun?.startedAt.toISOString() ?? null,
    provenance: derived("Internal Ledger"),
  };
}

export async function assetExposures(prisma: PrismaClient): Promise<AssetExposureDTO[]> {
  const positions = (await getWalletPositions(prisma)).filter((p) => p.monitored);

  const byAsset = new Map<CurrencyCode, WalletPosition[]>();
  for (const p of positions) {
    const list = byAsset.get(p.asset) ?? [];
    list.push(p);
    byAsset.set(p.asset, list);
  }

  const grandTotalUsd = positions.reduce((acc, p) => acc.add(toUsd(p.balance)), Money.zero("USD"));

  const result: AssetExposureDTO[] = [];
  for (const [asset, list] of byAsset) {
    const total = Money.sum(list.map((p) => p.balance), asset);
    const totalUsd = toUsd(total);
    const share = grandTotalUsd.isZero() ? 0 : totalUsd.toNumber() / grandTotalUsd.toNumber();
    result.push({
      asset,
      total: total.toDTO(),
      share: Math.round(share * 10000) / 10000,
      byNetwork: list.map((p) => ({
        asset,
        network: p.network,
        balance: p.balance.toDTO(),
        available: p.available.toDTO(),
        inTransit: p.inTransit.toDTO(),
      })),
    });
  }
  return result.sort((a, b) => b.share - a.share);
}

export interface NetworkDistribution {
  network: Network;
  totalUsd: MoneyDTO;
  share: number;
}

export async function networkDistribution(prisma: PrismaClient): Promise<NetworkDistribution[]> {
  const positions = (await getWalletPositions(prisma)).filter((p) => p.monitored);
  const byNetwork = new Map<Network, Money>();
  let grand = Money.zero("USD");
  for (const p of positions) {
    const usd = toUsd(p.balance);
    byNetwork.set(p.network, (byNetwork.get(p.network) ?? Money.zero("USD")).add(usd));
    grand = grand.add(usd);
  }
  return [...byNetwork.entries()]
    .map(([network, totalUsd]) => ({
      network,
      totalUsd: totalUsd.toDTO(),
      share: grand.isZero() ? 0 : Math.round((totalUsd.toNumber() / grand.toNumber()) * 10000) / 10000,
    }))
    .sort((a, b) => b.share - a.share);
}

function dateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Cumulative net-worth curve (USD) built from confirmed flows. */
export async function patrimonySeries(prisma: PrismaClient) {
  const txs = await prisma.transaction.findMany({
    where: { status: "confirmed", direction: { in: ["inflow", "outflow"] } },
    select: { asset: true, amountMinor: true, direction: true, occurredAt: true },
    orderBy: { occurredAt: "asc" },
  });

  const dailyNet = new Map<string, Money>();
  for (const tx of txs) {
    const usd = toUsd(Money.fromMinor(tx.asset as CurrencyCode, tx.amountMinor));
    const signed = tx.direction === "inflow" ? usd : usd.negate();
    const key = dateKey(tx.occurredAt);
    dailyNet.set(key, (dailyNet.get(key) ?? Money.zero("USD")).add(signed));
  }

  const points: { date: string; value: string }[] = [];
  let running = Money.zero("USD");
  for (const key of [...dailyNet.keys()].sort()) {
    running = running.add(dailyNet.get(key)!);
    points.push({ date: key, value: running.toDecimalString() });
  }
  return { currency: "USD" as const, points, provenance: derived("Internal Ledger") };
}

/** Daily inflow vs outflow (USD). */
export async function flowsSeries(prisma: PrismaClient) {
  const txs = await prisma.transaction.findMany({
    where: { status: "confirmed", direction: { in: ["inflow", "outflow"] } },
    select: { asset: true, amountMinor: true, direction: true, occurredAt: true },
    orderBy: { occurredAt: "asc" },
  });
  const byDay = new Map<string, { inflow: Money; outflow: Money }>();
  for (const tx of txs) {
    const usd = toUsd(Money.fromMinor(tx.asset as CurrencyCode, tx.amountMinor));
    const key = dateKey(tx.occurredAt);
    const cur = byDay.get(key) ?? { inflow: Money.zero("USD"), outflow: Money.zero("USD") };
    if (tx.direction === "inflow") cur.inflow = cur.inflow.add(usd);
    else cur.outflow = cur.outflow.add(usd);
    byDay.set(key, cur);
  }
  return {
    provenance: derived("Internal Ledger"),
    points: [...byDay.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, v]) => ({ date, inflow: v.inflow.toDecimalString(), outflow: v.outflow.toDecimalString() })),
  };
}
