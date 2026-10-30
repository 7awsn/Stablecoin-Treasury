/**
 * Transactions service: query/filter/paginate, create simulated movements
 * (idempotent, double-entry posted) and advance lifecycle state.
 */

import type { Prisma, PrismaClient } from "@prisma/client";
import {
  NETWORK_META,
  type CurrencyCode,
  type Network,
  type Paginated,
  type TransactionDTO,
  type TxStatus,
} from "@treasury/shared";
import { Money } from "../domain/money.js";
import { deposit, transfer, withdrawal } from "../domain/movements.js";
import type { Account as DomainAccount, Posting as DomainPosting } from "../domain/ledger.js";
import { withIdempotency } from "../domain/idempotency.js";
import { transitionTx } from "../domain/transaction.js";
import { PrismaIdempotencyStore } from "./idempotencyStore.js";
import { recordActivity } from "./activity.js";

export interface TxFilter {
  asset?: CurrencyCode;
  network?: Network;
  status?: TxStatus;
  hash?: string;
  from?: Date;
  to?: Date;
  page?: number;
  pageSize?: number;
}

function toTransactionDTO(
  tx: {
    id: string;
    hash: string | null;
    asset: string;
    amountMinor: bigint;
    network: string;
    direction: string;
    fromWalletId: string | null;
    toWalletId: string | null;
    status: string;
    occurredAt: Date;
    sourceKind: string;
    sourceName: string;
  },
  labels: Map<string, string>,
): TransactionDTO {
  const asset = tx.asset as CurrencyCode;
  const network = tx.network as Network;
  return {
    id: tx.id,
    hash: tx.hash,
    asset,
    amount: Money.fromMinor(asset, tx.amountMinor).toDTO(),
    network,
    direction: tx.direction as TransactionDTO["direction"],
    fromWalletId: tx.fromWalletId,
    toWalletId: tx.toWalletId,
    fromLabel: tx.fromWalletId ? labels.get(tx.fromWalletId) ?? null : null,
    toLabel: tx.toWalletId ? labels.get(tx.toWalletId) ?? null : null,
    status: tx.status as TxStatus,
    occurredAt: tx.occurredAt.toISOString(),
    explorerUrl: tx.hash ? NETWORK_META[network].explorerTx(tx.hash) : null,
    provenance: {
      kind: tx.sourceKind as "real" | "simulated" | "derived",
      source: tx.sourceName,
      asOf: tx.occurredAt.toISOString(),
    },
  };
}

async function walletLabels(prisma: PrismaClient): Promise<Map<string, string>> {
  const wallets = await prisma.wallet.findMany({ select: { id: true, label: true } });
  return new Map(wallets.map((w) => [w.id, w.label]));
}

export async function listTransactions(
  prisma: PrismaClient,
  filter: TxFilter,
): Promise<Paginated<TransactionDTO>> {
  const page = Math.max(1, filter.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filter.pageSize ?? 20));

  const where: Prisma.TransactionWhereInput = {};
  if (filter.asset) where.asset = filter.asset;
  if (filter.network) where.network = filter.network;
  if (filter.status) where.status = filter.status;
  if (filter.hash) where.hash = { contains: filter.hash };
  if (filter.from || filter.to) {
    where.occurredAt = {};
    if (filter.from) where.occurredAt.gte = filter.from;
    if (filter.to) where.occurredAt.lte = filter.to;
  }

  const [total, rows, labels] = await Promise.all([
    prisma.transaction.count({ where }),
    prisma.transaction.findMany({
      where,
      orderBy: { occurredAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    walletLabels(prisma),
  ]);

  return {
    items: rows.map((r) => toTransactionDTO(r, labels)),
    page,
    pageSize,
    total,
  };
}

export async function getTransaction(
  prisma: PrismaClient,
  id: string,
): Promise<TransactionDTO | null> {
  const [tx, labels] = await Promise.all([
    prisma.transaction.findUnique({ where: { id } }),
    walletLabels(prisma),
  ]);
  return tx ? toTransactionDTO(tx, labels) : null;
}

export interface CreateMovementInput {
  kind: "deposit" | "withdrawal" | "transfer";
  asset: CurrencyCode;
  network: Network;
  amount: string;
  fromWalletId?: string;
  toWalletId?: string;
  idempotencyKey: string;
}

function domainAccount(id: string, currency: CurrencyCode, type: DomainAccount["type"]): DomainAccount {
  return {
    id,
    name: id,
    type,
    currency,
    normalSide: type === "wallet" ? "debit" : "credit",
  };
}

async function externalAccountId(
  tx: Prisma.TransactionClient,
  currency: CurrencyCode,
): Promise<string> {
  const existing = await tx.account.findFirst({ where: { type: "external", currency } });
  if (existing) return existing.id;
  const created = await tx.account.create({
    data: { name: `External World (${currency})`, type: "external", currency, normalSide: "credit" },
  });
  return created.id;
}

/** Create a simulated movement: idempotent, double-entry posted, audited. */
export async function createMovement(
  prisma: PrismaClient,
  input: CreateMovementInput,
): Promise<{ transaction: TransactionDTO; replayed: boolean }> {
  const store = new PrismaIdempotencyStore(prisma);
  const amount = Money.of(input.asset, input.amount);
  if (!amount.isPositive()) throw new ValidationError("amount must be positive");

  const { result, replayed } = await withIdempotency(store, input.idempotencyKey, input, async () => {
    return prisma.$transaction(async (db) => {
      const meta = {
        id: `mv-${input.idempotencyKey}`,
        reference: input.idempotencyKey,
        memo: `${input.kind} ${input.amount} ${input.asset}`,
        occurredAt: new Date(),
      };

      let entryPostings: DomainPosting[];
      let direction: "inflow" | "outflow" | "internal";
      let fromWalletId: string | null = null;
      let toWalletId: string | null = null;

      if (input.kind === "deposit") {
        const wallet = await requireWalletAccount(db, input.toWalletId, input.asset);
        const extId = await externalAccountId(db, input.asset);
        entryPostings = deposit(
          domainAccount(wallet.accountId, input.asset, "wallet"),
          domainAccount(extId, input.asset, "external"),
          amount,
          meta,
        ).postings;
        direction = "inflow";
        toWalletId = wallet.walletId;
      } else if (input.kind === "withdrawal") {
        const wallet = await requireWalletAccount(db, input.fromWalletId, input.asset);
        const extId = await externalAccountId(db, input.asset);
        entryPostings = withdrawal(
          domainAccount(wallet.accountId, input.asset, "wallet"),
          domainAccount(extId, input.asset, "external"),
          amount,
          meta,
        ).postings;
        direction = "outflow";
        fromWalletId = wallet.walletId;
      } else {
        const src = await requireWalletAccount(db, input.fromWalletId, input.asset);
        const dst = await requireWalletAccount(db, input.toWalletId, input.asset);
        entryPostings = transfer(
          domainAccount(src.accountId, input.asset, "wallet"),
          domainAccount(dst.accountId, input.asset, "wallet"),
          amount,
          meta,
        ).postings;
        direction = "internal";
        fromWalletId = src.walletId;
        toWalletId = dst.walletId;
      }

      const entry = await db.journalEntry.create({
        data: {
          reference: meta.reference,
          memo: meta.memo,
          occurredAt: meta.occurredAt,
          postings: {
            create: entryPostings.map((p) => ({
              accountId: p.accountId,
              side: p.side,
              currency: p.amount.currency,
              amountMinor: p.amount.minor,
            })),
          },
        },
      });

      const created = await db.transaction.create({
        data: {
          asset: input.asset,
          amountMinor: amount.minor,
          network: input.network,
          direction,
          fromWalletId,
          toWalletId,
          status: "confirmed",
          occurredAt: meta.occurredAt,
          sourceKind: "simulated",
          sourceName: "Simulation Engine",
          journalEntryId: entry.id,
        },
      });

      await recordActivity(db, {
        type: `transaction.${input.kind}`,
        category: "transactions",
        description: `${input.kind} of ${input.amount} ${input.asset} on ${input.network}`,
        referenceType: "transaction",
        referenceId: created.id,
        severity: "info",
      });

      const labels = new Map(
        (await db.wallet.findMany({ select: { id: true, label: true } })).map((w) => [w.id, w.label]),
      );
      return toTransactionDTO(created, labels);
    });
  });

  return { transaction: result, replayed };
}

export async function updateTransactionStatus(
  prisma: PrismaClient,
  id: string,
  to: TxStatus,
): Promise<TransactionDTO> {
  const current = await prisma.transaction.findUnique({ where: { id } });
  if (!current) throw new NotFoundError("transaction not found");
  transitionTx(current.status as TxStatus, to); // throws on illegal transition

  const updated = await prisma.transaction.update({ where: { id }, data: { status: to } });
  await recordActivity(prisma, {
    type: "transaction.status",
    category: "transactions",
    description: `Transaction ${id} moved ${current.status} -> ${to}`,
    referenceType: "transaction",
    referenceId: id,
    severity: to === "failed" ? "warning" : "info",
  });
  const labels = await walletLabels(prisma);
  return toTransactionDTO(updated, labels);
}

async function requireWalletAccount(
  db: Prisma.TransactionClient,
  walletId: string | undefined,
  asset: CurrencyCode,
): Promise<{ walletId: string; accountId: string }> {
  if (!walletId) throw new ValidationError("walletId is required");
  const wallet = await db.wallet.findUnique({ where: { id: walletId }, include: { account: true } });
  if (!wallet) throw new NotFoundError(`wallet ${walletId} not found`);
  if (wallet.asset !== asset) throw new ValidationError("wallet asset does not match movement asset");
  if (!wallet.account) throw new ValidationError("wallet has no ledger account (is it monitored?)");
  return { walletId: wallet.id, accountId: wallet.account.id };
}

export class ValidationError extends Error {
  status = 400;
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}
export class NotFoundError extends Error {
  status = 404;
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}
