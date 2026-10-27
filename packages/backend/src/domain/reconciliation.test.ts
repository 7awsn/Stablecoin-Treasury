import { describe, expect, it } from "vitest";
import { Money } from "./money.js";
import {
  reconcile,
  type ExternalSnapshot,
  type InternalPosition,
} from "./reconciliation.js";

const now = new Date("2024-01-01T00:00:00Z");

function internal(
  walletId: string,
  asset: "USDC" | "USDT",
  balance: string,
  inTransit = "0",
): InternalPosition {
  return {
    walletId,
    walletLabel: walletId,
    asset,
    network: "ethereum",
    internalBalance: Money.of(asset, balance),
    inTransit: Money.of(asset, inTransit),
    lastSyncedAt: now,
  };
}

function external(
  walletId: string,
  asset: "USDC" | "USDT",
  balance: string,
): ExternalSnapshot {
  return {
    walletId,
    asset,
    network: "ethereum",
    externalBalance: Money.of(asset, balance),
    observedAt: now,
  };
}

describe("reconcile", () => {
  it("marks equal balances as matched", () => {
    const res = reconcile([internal("w1", "USDC", "100")], [external("w1", "USDC", "100")]);
    expect(res.lines[0]!.status).toBe("matched");
    expect(res.summary.matched).toBe(1);
    expect(res.summary.totalAbsoluteDifference.toDecimalString()).toBe("0.00");
  });

  it("flags an unexplained difference as divergent", () => {
    const res = reconcile([internal("w1", "USDC", "100")], [external("w1", "USDC", "90")]);
    expect(res.lines[0]!.status).toBe("divergent");
    expect(res.lines[0]!.difference.toDecimalString()).toBe("10.000000");
    expect(res.summary.divergent).toBe(1);
  });

  it("explains a difference equal to the in-transit amount as pending", () => {
    // internal 110 includes 10 still settling; chain shows 100.
    const res = reconcile(
      [internal("w1", "USDC", "110", "10")],
      [external("w1", "USDC", "100")],
    );
    expect(res.lines[0]!.status).toBe("pending");
    expect(res.summary.pending).toBe(1);
  });

  it("marks positions with no external snapshot as pending", () => {
    const res = reconcile([internal("w1", "USDC", "100")], []);
    expect(res.lines[0]!.status).toBe("pending");
    expect(res.lines[0]!.note).toMatch(/awaiting/i);
  });

  it("marks on-chain balances we do not track as unidentified", () => {
    const res = reconcile([], [external("ghost", "USDT", "500")]);
    expect(res.lines[0]!.status).toBe("unidentified");
    expect(res.summary.unidentified).toBe(1);
  });

  it("detects duplicate external records", () => {
    const res = reconcile(
      [internal("w1", "USDC", "100")],
      [external("w1", "USDC", "100"), external("w1", "USDC", "100")],
    );
    expect(res.lines[0]!.status).toBe("duplicate");
    expect(res.summary.duplicate).toBe(1);
  });

  it("respects a tolerance", () => {
    const res = reconcile([internal("w1", "USDC", "100.000002")], [external("w1", "USDC", "100")], {
      tolerance: Money.of("USDC", "0.00001"),
    });
    expect(res.lines[0]!.status).toBe("matched");
  });

  it("aggregates absolute differences across assets as a USD notional", () => {
    const res = reconcile(
      [internal("w1", "USDC", "100"), internal("w2", "USDT", "50")],
      [external("w1", "USDC", "90"), external("w2", "USDT", "45")],
    );
    // |10 USDC| + |5 USDT| = 15 USD notional
    expect(res.summary.totalAbsoluteDifference.toDecimalString()).toBe("15.00");
  });
});
