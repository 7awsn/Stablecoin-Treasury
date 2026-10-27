/**
 * Double-entry ledger (pure, in-memory).
 *
 * The ledger is the financial source of truth. Every movement of value is a
 * balanced journal entry: the sum of debits equals the sum of credits, for
 * each currency in the entry. Entries are append-only — once posted they are
 * never mutated, which is what lets balances be reconstructed and audited.
 *
 * Accounts are single-currency and declare a "normal side": a wallet holding
 * USDC is an asset (normal side debit), so a debit increases its balance and a
 * credit decreases it. The outside world is modelled as external accounts
 * (normal side credit) so that deposits and withdrawals stay balanced without
 * special-casing.
 */

import type { CurrencyCode } from "@treasury/shared";
import { Money } from "./money.js";

export type NormalSide = "debit" | "credit";
export type PostingSide = "debit" | "credit";

export type AccountType =
  | "wallet" // treasury-controlled on-chain position (asset)
  | "external" // counterparties / outside world
  | "fee" // fees paid to providers
  | "fx" // FX gain/loss clearing for conversions
  | "clearing"; // in-transit / settlement buffer

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  currency: CurrencyCode;
  normalSide: NormalSide;
}

export interface Posting {
  accountId: string;
  side: PostingSide;
  amount: Money;
}

export interface JournalEntry {
  /** Stable unique id; also used as a ledger-level idempotency guard. */
  id: string;
  reference: string;
  memo: string;
  occurredAt: Date;
  postings: Posting[];
}

export class LedgerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LedgerError";
  }
}

export class Ledger {
  private readonly accounts = new Map<string, Account>();
  private readonly entries: JournalEntry[] = [];
  private readonly entryIds = new Set<string>();
  /** accountId -> signed minor balance in the account's natural orientation. */
  private readonly balances = new Map<string, bigint>();

  registerAccount(account: Account): Account {
    if (this.accounts.has(account.id)) {
      throw new LedgerError(`account already registered: ${account.id}`);
    }
    this.accounts.set(account.id, account);
    this.balances.set(account.id, 0n);
    return account;
  }

  getAccount(id: string): Account {
    const acc = this.accounts.get(id);
    if (!acc) throw new LedgerError(`unknown account: ${id}`);
    return acc;
  }

  hasEntry(id: string): boolean {
    return this.entryIds.has(id);
  }

  /** Validate an entry without applying it. Throws on the first problem. */
  validate(entry: JournalEntry): void {
    if (entry.postings.length < 2) {
      throw new LedgerError(`entry ${entry.id} must have at least two postings`);
    }

    const debitsByCurrency = new Map<CurrencyCode, bigint>();
    const creditsByCurrency = new Map<CurrencyCode, bigint>();

    for (const posting of entry.postings) {
      const account = this.getAccount(posting.accountId);
      if (posting.amount.currency !== account.currency) {
        throw new LedgerError(
          `posting currency ${posting.amount.currency} does not match account ${account.id} (${account.currency})`,
        );
      }
      if (!posting.amount.isPositive()) {
        throw new LedgerError(`posting amounts must be positive in entry ${entry.id}`);
      }
      const bucket = posting.side === "debit" ? debitsByCurrency : creditsByCurrency;
      bucket.set(
        posting.amount.currency,
        (bucket.get(posting.amount.currency) ?? 0n) + posting.amount.minor,
      );
    }

    const currencies = new Set<CurrencyCode>([
      ...debitsByCurrency.keys(),
      ...creditsByCurrency.keys(),
    ]);
    for (const currency of currencies) {
      const d = debitsByCurrency.get(currency) ?? 0n;
      const c = creditsByCurrency.get(currency) ?? 0n;
      if (d !== c) {
        throw new LedgerError(
          `entry ${entry.id} is unbalanced in ${currency}: debit ${d} vs credit ${c}`,
        );
      }
    }
  }

  /**
   * Post an entry. If an entry with the same id was already posted, this is a
   * no-op (ledger-level idempotency) and returns the existing entry.
   */
  post(entry: JournalEntry): JournalEntry {
    if (this.entryIds.has(entry.id)) {
      return this.entries.find((e) => e.id === entry.id)!;
    }
    this.validate(entry);

    for (const posting of entry.postings) {
      const account = this.getAccount(posting.accountId);
      const signedForAccount =
        posting.side === account.normalSide ? posting.amount.minor : -posting.amount.minor;
      this.balances.set(
        account.id,
        (this.balances.get(account.id) ?? 0n) + signedForAccount,
      );
    }

    this.entries.push(entry);
    this.entryIds.add(entry.id);
    return entry;
  }

  /** Current balance of an account in its natural orientation. */
  balanceOf(accountId: string): Money {
    const account = this.getAccount(accountId);
    return Money.fromMinor(account.currency, this.balances.get(accountId) ?? 0n);
  }

  /** Total balance across accounts matching a predicate, by currency. */
  totalBy(
    predicate: (account: Account) => boolean,
    currency: CurrencyCode,
  ): Money {
    let sum = 0n;
    for (const account of this.accounts.values()) {
      if (account.currency === currency && predicate(account)) {
        sum += this.balances.get(account.id) ?? 0n;
      }
    }
    return Money.fromMinor(currency, sum);
  }

  listEntries(): readonly JournalEntry[] {
    return this.entries;
  }

  listAccounts(): readonly Account[] {
    return [...this.accounts.values()];
  }

  /** Global sanity check: the whole ledger must net to zero per currency. */
  assertGloballyBalanced(): void {
    const totals = new Map<CurrencyCode, bigint>();
    for (const account of this.accounts.values()) {
      const signed = this.balances.get(account.id) ?? 0n;
      // Convert natural balance back to raw debit-positive orientation.
      const rawDebitPositive = account.normalSide === "debit" ? signed : -signed;
      totals.set(account.currency, (totals.get(account.currency) ?? 0n) + rawDebitPositive);
    }
    for (const [currency, total] of totals) {
      if (total !== 0n) {
        throw new LedgerError(`ledger not globally balanced in ${currency}: ${total}`);
      }
    }
  }
}
