/**
 * Position builder — the backbone the treasury, wallet, liquidity and
 * reconciliation modules all read from.
 *
 * A wallet's balance is never stored; it is derived from the ledger (sum of
 * debits minus credits on the wallet's account). The in-transit portion is
 * derived from inbound transactions that are still pending/processing. The
 * available balance is total minus in-transit. These three numbers are kept
 * strictly distinct throughout the system.
 */

import type { PrismaClient } from "@prisma/client";
import type { CurrencyCode, Network } from "@treasury/shared";
import { Money } from "../domain/money.js";

export interface WalletPosition {
  walletId: string;
  label: string;
  address: string;
  asset: CurrencyCode;
  network: Network;
  monitored: boolean;
  accountId: string | null;
  balance: Money; // total ledger balance
  inTransit: Money; // pending/processing inbound
  available: Money; // balance - inTransit
  lastSyncedAt: Date | null;
}

/** Signed natural balance (debit - credit) per account, from the ledger. */
export async function accountBalances(prisma: PrismaClient): Promise<Map<string, bigint>> {
  const grouped = await prisma.posting.groupBy({
    by: ["accountId", "side"],
    _sum: { amountMinor: true },
  });
  const balances = new Map<string, bigint>();
  for (const row of grouped) {
    const sum = row._sum.amountMinor ?? 0n;
    const signed = row.side === "debit" ? sum : -sum;
    balances.set(row.accountId, (balances.get(row.accountId) ?? 0n) + signed);
  }
  return balances;
}

/** In-transit minor units per wallet id (inbound, not yet settled). */
export async function inTransitByWallet(prisma: PrismaClient): Promise<Map<string, bigint>> {
  const txs = await prisma.transaction.findMany({
    where: {
      status: { in: ["pending", "processing"] },
      direction: { in: ["inflow", "internal"] },
      toWalletId: { not: null },
    },
    select: { toWalletId: true, amountMinor: true },
  });
  const map = new Map<string, bigint>();
  for (const tx of txs) {
    if (!tx.toWalletId) continue;
    map.set(tx.toWalletId, (map.get(tx.toWalletId) ?? 0n) + tx.amountMinor);
  }
  return map;
}

export async function getWalletPositions(prisma: PrismaClient): Promise<WalletPosition[]> {
  const [wallets, balances, inTransit] = await Promise.all([
    prisma.wallet.findMany({ include: { account: true }, orderBy: { createdAt: "asc" } }),
    accountBalances(prisma),
    inTransitByWallet(prisma),
  ]);

  return wallets.map((w) => {
    const asset = w.asset as CurrencyCode;
    const total = Money.fromMinor(asset, w.account ? balances.get(w.account.id) ?? 0n : 0n);
    const transit = Money.fromMinor(asset, inTransit.get(w.id) ?? 0n);
    const available = total.subtract(transit);
    return {
      walletId: w.id,
      label: w.label,
      address: w.address,
      asset,
      network: w.network as Network,
      monitored: w.monitored,
      accountId: w.account?.id ?? null,
      balance: total,
      inTransit: transit,
      available,
      lastSyncedAt: w.lastSyncedAt,
    };
  });
}
