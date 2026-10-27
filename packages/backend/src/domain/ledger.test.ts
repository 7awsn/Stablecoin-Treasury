import { describe, expect, it } from "vitest";
import { Ledger, LedgerError, type Account } from "./ledger.js";
import { Money } from "./money.js";
import { deposit, transfer, withdrawal } from "./movements.js";

function makeLedger() {
  const ledger = new Ledger();
  const ethWallet: Account = ledger.registerAccount({
    id: "w-eth",
    name: "Ethereum USDC",
    type: "wallet",
    currency: "USDC",
    normalSide: "debit",
  });
  const baseWallet: Account = ledger.registerAccount({
    id: "w-base",
    name: "Base USDC",
    type: "wallet",
    currency: "USDC",
    normalSide: "debit",
  });
  const world: Account = ledger.registerAccount({
    id: "external",
    name: "External World",
    type: "external",
    currency: "USDC",
    normalSide: "credit",
  });
  return { ledger, ethWallet, baseWallet, world };
}

const meta = (id: string) => ({
  id,
  reference: id,
  memo: "test",
  occurredAt: new Date("2024-01-01T00:00:00Z"),
});

describe("Ledger postings", () => {
  it("applies deposits as debit-to-wallet", () => {
    const { ledger, ethWallet, world } = makeLedger();
    ledger.post(deposit(ethWallet, world, Money.of("USDC", "250000"), meta("d1")));
    expect(ledger.balanceOf("w-eth").toDecimalString()).toBe("250000.000000");
    ledger.assertGloballyBalanced();
  });

  it("moves value on internal transfers while keeping the total constant", () => {
    const { ledger, ethWallet, baseWallet, world } = makeLedger();
    ledger.post(deposit(ethWallet, world, Money.of("USDC", "250000"), meta("d1")));
    ledger.post(transfer(ethWallet, baseWallet, Money.of("USDC", "100000"), meta("t1")));

    expect(ledger.balanceOf("w-eth").toDecimalString()).toBe("150000.000000");
    expect(ledger.balanceOf("w-base").toDecimalString()).toBe("100000.000000");

    const total = ledger.totalBy((a) => a.type === "wallet", "USDC");
    expect(total.toDecimalString()).toBe("250000.000000");
    ledger.assertGloballyBalanced();
  });

  it("reduces balance on withdrawals", () => {
    const { ledger, ethWallet, world } = makeLedger();
    ledger.post(deposit(ethWallet, world, Money.of("USDC", "250000"), meta("d1")));
    ledger.post(withdrawal(ethWallet, world, Money.of("USDC", "50000"), meta("w1")));
    expect(ledger.balanceOf("w-eth").toDecimalString()).toBe("200000.000000");
  });
});

describe("Ledger invariants", () => {
  it("rejects an unbalanced entry", () => {
    const { ledger, ethWallet, world } = makeLedger();
    const bad = {
      ...meta("bad"),
      postings: [
        { accountId: ethWallet.id, side: "debit" as const, amount: Money.of("USDC", "100") },
        { accountId: world.id, side: "credit" as const, amount: Money.of("USDC", "99") },
      ],
    };
    expect(() => ledger.post(bad)).toThrow(LedgerError);
  });

  it("rejects a posting whose currency differs from its account", () => {
    const { ledger, ethWallet, world } = makeLedger();
    const bad = {
      ...meta("bad2"),
      postings: [
        { accountId: ethWallet.id, side: "debit" as const, amount: Money.of("USDT", "100") },
        { accountId: world.id, side: "credit" as const, amount: Money.of("USDC", "100") },
      ],
    };
    expect(() => ledger.post(bad)).toThrow(LedgerError);
  });

  it("rejects non-positive posting amounts", () => {
    const { ledger, ethWallet, world } = makeLedger();
    const bad = {
      ...meta("bad3"),
      postings: [
        { accountId: ethWallet.id, side: "debit" as const, amount: Money.of("USDC", "0") },
        { accountId: world.id, side: "credit" as const, amount: Money.of("USDC", "0") },
      ],
    };
    expect(() => ledger.post(bad)).toThrow(LedgerError);
  });

  it("is idempotent on repeated entry ids", () => {
    const { ledger, ethWallet, world } = makeLedger();
    ledger.post(deposit(ethWallet, world, Money.of("USDC", "250000"), meta("d1")));
    ledger.post(deposit(ethWallet, world, Money.of("USDC", "250000"), meta("d1")));
    expect(ledger.balanceOf("w-eth").toDecimalString()).toBe("250000.000000");
    expect(ledger.listEntries()).toHaveLength(1);
  });
});
