/**
 * Guards the demo scenario: the crafted seed numbers must produce one of every
 * reconciliation outcome and the intended liquidity statuses. Runs without a
 * database, using the same domain the seed and API use.
 */

import { describe, expect, it } from "vitest";
import { Money } from "./money.js";
import { reconcile, type ExternalSnapshot, type InternalPosition } from "./reconciliation.js";
import {
  assessLiquidity,
  detectConcentration,
  liquidityAlerts,
  type LiquidityPolicy,
  type LiquidityPositionInput,
} from "./liquidity.js";

const now = new Date("2024-01-01T00:00:00Z");
const usdc = (v: string) => Money.of("USDC", v);
const usdt = (v: string) => Money.of("USDT", v);

// internalBalance includes in-transit; available = balance - inTransit.
const internal: InternalPosition[] = [
  { walletId: "eth-usdc", walletLabel: "eth", asset: "USDC", network: "ethereum", internalBalance: usdc("300000"), inTransit: usdc("0"), lastSyncedAt: now },
  { walletId: "poly-usdc", walletLabel: "poly", asset: "USDC", network: "polygon", internalBalance: usdc("200000"), inTransit: usdc("0"), lastSyncedAt: now },
  { walletId: "base-usdc", walletLabel: "base", asset: "USDC", network: "base", internalBalance: usdc("140000"), inTransit: usdc("40000"), lastSyncedAt: now },
  { walletId: "arb-usdc", walletLabel: "arb", asset: "USDC", network: "arbitrum", internalBalance: usdc("160000"), inTransit: usdc("10000"), lastSyncedAt: now },
  { walletId: "eth-usdt", walletLabel: "eth-usdt", asset: "USDT", network: "ethereum", internalBalance: usdt("160000"), inTransit: usdt("0"), lastSyncedAt: now },
  { walletId: "tron-usdt", walletLabel: "tron", asset: "USDT", network: "tron", internalBalance: usdt("90000"), inTransit: usdt("0"), lastSyncedAt: now },
];

const external: ExternalSnapshot[] = [
  { walletId: "eth-usdc", asset: "USDC", network: "ethereum", externalBalance: usdc("300000"), observedAt: now },
  { walletId: "poly-usdc", asset: "USDC", network: "polygon", externalBalance: usdc("200000"), observedAt: now },
  { walletId: "poly-usdc", asset: "USDC", network: "polygon", externalBalance: usdc("200000"), observedAt: now },
  { walletId: "base-usdc", asset: "USDC", network: "base", externalBalance: usdc("100000"), observedAt: now },
  { walletId: "arb-usdc", asset: "USDC", network: "arbitrum", externalBalance: usdc("150000"), observedAt: now },
  { walletId: "eth-usdt", asset: "USDT", network: "ethereum", externalBalance: usdt("158500"), observedAt: now },
  { walletId: "unknown-usdt", asset: "USDT", network: "tron", externalBalance: usdt("25000"), observedAt: now },
];

describe("demo scenario — reconciliation", () => {
  it("produces one of every outcome", () => {
    const { summary } = reconcile(internal, external);
    expect(summary).toMatchObject({
      matched: 1,
      duplicate: 1,
      pending: 3, // base (in-transit), arb (in-transit), tron (awaiting)
      divergent: 1, // eth-usdt 1,500 short
      unidentified: 1, // unknown tron
      linesTotal: 7,
    });
    // Σ |difference| across all lines as a USD notional:
    // base 40k + arb 10k (in-transit) + tron 90k (awaiting) + eth-usdt 1.5k
    // (divergent) + unknown 25k (unidentified) = 166,500.
    expect(summary.totalAbsoluteDifference.toDecimalString()).toBe("166500.00");
  });
});

describe("demo scenario — liquidity", () => {
  const available: LiquidityPositionInput[] = [
    { asset: "USDC", network: "ethereum", available: usdc("300000") },
    { asset: "USDC", network: "polygon", available: usdc("200000") },
    { asset: "USDC", network: "base", available: usdc("100000") },
    { asset: "USDC", network: "arbitrum", available: usdc("150000") },
    { asset: "USDT", network: "ethereum", available: usdt("160000") },
    { asset: "USDT", network: "tron", available: usdt("90000") },
  ];
  const policies: LiquidityPolicy[] = [
    { asset: "USDC", network: "ethereum", minimum: usdc("100000"), warningBuffer: usdc("50000"), active: true },
    { asset: "USDC", network: "polygon", minimum: usdc("150000"), warningBuffer: usdc("60000"), active: true },
    { asset: "USDC", network: "base", minimum: usdc("120000"), warningBuffer: usdc("30000"), active: true },
    { asset: "USDC", network: "arbitrum", minimum: usdc("60000"), warningBuffer: usdc("20000"), active: true },
    { asset: "USDT", network: "ethereum", minimum: usdt("100000"), warningBuffer: usdt("40000"), active: true },
    { asset: "USDT", network: "tron", minimum: usdt("80000"), warningBuffer: usdt("20000"), active: true },
  ];

  it("flags the intended statuses", () => {
    const a = assessLiquidity(available, policies);
    const byKey = new Map(a.map((x) => [`${x.asset}:${x.network}`, x.status]));
    expect(byKey.get("USDC:base")).toBe("breach");
    expect(byKey.get("USDC:polygon")).toBe("warning");
    expect(byKey.get("USDT:tron")).toBe("warning");
    expect(byKey.get("USDC:ethereum")).toBe("healthy");
  });

  it("emits 1 critical + 2 warning liquidity alerts and a concentration alert", () => {
    const a = assessLiquidity(available, policies);
    const liq = liquidityAlerts(a);
    expect(liq.filter((x) => x.severity === "critical")).toHaveLength(1);
    expect(liq.filter((x) => x.severity === "warning")).toHaveLength(2);
    // USDT on Ethereum = 160k of 250k = 64% > 60% threshold.
    const conc = detectConcentration(available, 0.6);
    expect(conc).toHaveLength(1);
    expect(conc[0]!.asset).toBe("USDT");
  });
});
