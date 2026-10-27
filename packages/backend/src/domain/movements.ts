/**
 * Treasury movement builders.
 *
 * These translate business events ("a wallet received a deposit", "we moved
 * USDC from Ethereum to Base") into balanced double-entry journal entries.
 * Centralising them keeps the accounting convention in one place and makes the
 * ledger entries self-describing.
 */

import type { Account, JournalEntry, Posting } from "./ledger.js";
import { LedgerError } from "./ledger.js";
import type { Money } from "./money.js";

export interface MovementMeta {
  id: string;
  reference: string;
  memo: string;
  occurredAt: Date;
}

function sameCurrency(a: Account, b: Account): void {
  if (a.currency !== b.currency) {
    throw new LedgerError(`accounts ${a.id}/${b.id} have different currencies`);
  }
}

/** Funds entering a monitored wallet from the outside world. */
export function deposit(
  wallet: Account,
  external: Account,
  amount: Money,
  meta: MovementMeta,
): JournalEntry {
  sameCurrency(wallet, external);
  const postings: Posting[] = [
    { accountId: wallet.id, side: "debit", amount },
    { accountId: external.id, side: "credit", amount },
  ];
  return { ...meta, postings };
}

/** Funds leaving a monitored wallet to the outside world. */
export function withdrawal(
  wallet: Account,
  external: Account,
  amount: Money,
  meta: MovementMeta,
): JournalEntry {
  sameCurrency(wallet, external);
  const postings: Posting[] = [
    { accountId: wallet.id, side: "credit", amount },
    { accountId: external.id, side: "debit", amount },
  ];
  return { ...meta, postings };
}

/** Internal transfer between two treasury wallets of the same asset. */
export function transfer(
  from: Account,
  to: Account,
  amount: Money,
  meta: MovementMeta,
): JournalEntry {
  sameCurrency(from, to);
  const postings: Posting[] = [
    { accountId: from.id, side: "credit", amount },
    { accountId: to.id, side: "debit", amount },
  ];
  return { ...meta, postings };
}

/**
 * Settle an amount that was "in transit" into a wallet, draining a clearing
 * account. Used when a previously-pending inbound movement confirms.
 */
export function settleInTransit(
  clearing: Account,
  wallet: Account,
  amount: Money,
  meta: MovementMeta,
): JournalEntry {
  sameCurrency(clearing, wallet);
  const postings: Posting[] = [
    { accountId: clearing.id, side: "credit", amount },
    { accountId: wallet.id, side: "debit", amount },
  ];
  return { ...meta, postings };
}
