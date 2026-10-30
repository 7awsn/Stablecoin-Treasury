/**
 * Reconciliation service: run the domain engine against the live ledger and
 * the latest external snapshots, persist each run with its lines, and expose
 * run history.
 */

import type { PrismaClient } from "@prisma/client";
import {
  type CurrencyCode,
  type Network,
  type ReconStatus,
  type ReconciliationLineDTO,
  type ReconciliationRunDTO,
} from "@treasury/shared";
import { Money } from "../domain/money.js";
import {
  reconcile,
  type ExternalSnapshot,
  type InternalPosition,
} from "../domain/reconciliation.js";
import { accountBalances, inTransitByWallet } from "./positions.js";
import { recordActivity } from "./activity.js";

const EXTERNAL_SOURCE = "Simulated Chain Observer";

function runToDTO(run: {
  id: string;
  startedAt: Date;
  finishedAt: Date | null;
  linesTotal: number;
  matched: number;
  divergent: number;
  unidentified: number;
  pending: number;
  duplicate: number;
  totalAbsDiffMinorUsd: bigint;
  externalSource: string;
}): ReconciliationRunDTO {
  return {
    id: run.id,
    startedAt: run.startedAt.toISOString(),
    finishedAt: run.finishedAt?.toISOString() ?? null,
    linesTotal: run.linesTotal,
    matched: run.matched,
    divergent: run.divergent,
    unidentified: run.unidentified,
    pending: run.pending,
    duplicate: run.duplicate,
    totalAbsoluteDifference: Money.fromMinor("USD", run.totalAbsDiffMinorUsd).toDTO(),
    externalSource: { kind: "simulated", source: run.externalSource, asOf: run.startedAt.toISOString() },
  };
}

export async function listRuns(prisma: PrismaClient): Promise<ReconciliationRunDTO[]> {
  const runs = await prisma.reconciliationRun.findMany({ orderBy: { startedAt: "desc" }, take: 50 });
  return runs.map(runToDTO);
}

export async function getRun(prisma: PrismaClient, id: string): Promise<ReconciliationRunDTO | null> {
  const run = await prisma.reconciliationRun.findUnique({ where: { id }, include: { lines: true } });
  if (!run) return null;
  const dto = runToDTO(run);
  dto.lines = run.lines.map(
    (l): ReconciliationLineDTO => ({
      walletId: l.walletId ?? "",
      walletLabel: l.walletLabel,
      asset: l.asset as CurrencyCode,
      network: l.network as Network,
      internalBalance: Money.fromMinor(l.asset as CurrencyCode, l.internalMinor).toDTO(),
      externalBalance: Money.fromMinor(l.asset as CurrencyCode, l.externalMinor).toDTO(),
      difference: Money.fromMinor(l.asset as CurrencyCode, l.differenceMinor).toDTO(),
      status: l.status as ReconStatus,
      note: l.note,
      lastSyncedAt: l.lastSyncedAt?.toISOString() ?? null,
    }),
  );
  return dto;
}

export async function runReconciliation(prisma: PrismaClient): Promise<ReconciliationRunDTO> {
  const startedAt = new Date();

  const [wallets, balances, inTransit, snapshots] = await Promise.all([
    prisma.wallet.findMany({ include: { account: true } }),
    accountBalances(prisma),
    inTransitByWallet(prisma),
    prisma.externalSnapshot.findMany(),
  ]);

  const labelById = new Map(wallets.map((w) => [w.id, w.label]));

  const internal: InternalPosition[] = wallets
    .filter((w) => w.monitored && w.account)
    .map((w) => {
      const asset = w.asset as CurrencyCode;
      return {
        walletId: w.id,
        walletLabel: w.label,
        asset,
        network: w.network as Network,
        internalBalance: Money.fromMinor(asset, balances.get(w.account!.id) ?? 0n),
        inTransit: Money.fromMinor(asset, inTransit.get(w.id) ?? 0n),
        lastSyncedAt: w.lastSyncedAt,
      };
    });

  const external: ExternalSnapshot[] = snapshots.map((s) => ({
    walletId: s.walletId,
    asset: s.asset as CurrencyCode,
    network: s.network as Network,
    externalBalance: Money.fromMinor(s.asset as CurrencyCode, s.balanceMinor),
    observedAt: s.observedAt,
  }));

  const result = reconcile(internal, external);

  const run = await prisma.reconciliationRun.create({
    data: {
      startedAt,
      finishedAt: new Date(),
      linesTotal: result.summary.linesTotal,
      matched: result.summary.matched,
      divergent: result.summary.divergent,
      unidentified: result.summary.unidentified,
      pending: result.summary.pending,
      duplicate: result.summary.duplicate,
      totalAbsDiffMinorUsd: result.summary.totalAbsoluteDifference.minor,
      externalSource: EXTERNAL_SOURCE,
      lines: {
        create: result.lines.map((l) => ({
          walletId: labelById.has(l.walletId) ? l.walletId : null,
          walletLabel: labelById.get(l.walletId) ?? l.walletLabel,
          asset: l.asset,
          network: l.network,
          internalMinor: l.internalBalance.minor,
          externalMinor: l.externalBalance.minor,
          differenceMinor: l.difference.minor,
          status: l.status,
          note: l.note,
          lastSyncedAt: l.lastSyncedAt,
        })),
      },
    },
  });

  await recordActivity(prisma, {
    type: "reconciliation.executed",
    category: "reconciliation",
    description: `Reconciliation run: ${result.summary.matched} matched, ${result.summary.divergent} divergent, ${result.summary.pending} pending, ${result.summary.unidentified} unidentified`,
    referenceType: "reconciliationRun",
    referenceId: run.id,
    severity: result.summary.divergent > 0 ? "warning" : "info",
  });

  const dto = await getRun(prisma, run.id);
  return dto!;
}
