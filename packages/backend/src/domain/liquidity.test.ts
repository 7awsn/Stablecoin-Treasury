import { describe, expect, it } from "vitest";
import { Money } from "./money.js";
import {
  assessLiquidity,
  detectConcentration,
  liquidityAlerts,
  type LiquidityPolicy,
  type LiquidityPositionInput,
} from "./liquidity.js";

const policy = (
  asset: "USDC" | "USDT",
  network: "ethereum" | "base",
  minimum: string,
  buffer: string,
): LiquidityPolicy => ({
  asset,
  network,
  minimum: Money.of(asset, minimum),
  warningBuffer: Money.of(asset, buffer),
  active: true,
});

const pos = (
  asset: "USDC" | "USDT",
  network: "ethereum" | "base",
  available: string,
): LiquidityPositionInput => ({ asset, network, available: Money.of(asset, available) });

describe("assessLiquidity", () => {
  it("classifies healthy, warning and breach", () => {
    const policies = [policy("USDC", "ethereum", "100000", "50000")];

    const healthy = assessLiquidity([pos("USDC", "ethereum", "200000")], policies)[0]!;
    expect(healthy.status).toBe("healthy");
    expect(healthy.coverageRatio).toBe(2);

    const warning = assessLiquidity([pos("USDC", "ethereum", "120000")], policies)[0]!;
    expect(warning.status).toBe("warning");

    const breach = assessLiquidity([pos("USDC", "ethereum", "70000")], policies)[0]!;
    expect(breach.status).toBe("breach");
    expect(breach.headroom!.toDecimalString()).toBe("-30000.000000");
  });

  it("marks positions without a policy as unmonitored", () => {
    const a = assessLiquidity([pos("USDC", "base", "10000")], [])[0]!;
    expect(a.status).toBe("unmonitored");
    expect(a.minimum).toBeNull();
    expect(a.coverageRatio).toBeNull();
  });
});

describe("liquidityAlerts", () => {
  it("emits a critical alert on breach and a warning on low cushion", () => {
    const policies = [policy("USDC", "ethereum", "100000", "50000")];
    const breach = liquidityAlerts(assessLiquidity([pos("USDC", "ethereum", "70000")], policies));
    expect(breach[0]!.severity).toBe("critical");

    const warn = liquidityAlerts(assessLiquidity([pos("USDC", "ethereum", "120000")], policies));
    expect(warn[0]!.severity).toBe("warning");

    const healthy = liquidityAlerts(assessLiquidity([pos("USDC", "ethereum", "200000")], policies));
    expect(healthy).toHaveLength(0);
  });
});

describe("detectConcentration", () => {
  it("flags a network holding more than the threshold of an asset", () => {
    const positions = [pos("USDC", "ethereum", "800000"), pos("USDC", "base", "200000")];
    const alerts = detectConcentration(positions, 0.6);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.network).toBe("ethereum");
    expect(alerts[0]!.category).toBe("concentration");
  });

  it("stays quiet when funds are well distributed", () => {
    const positions = [pos("USDC", "ethereum", "500000"), pos("USDC", "base", "500000")];
    expect(detectConcentration(positions, 0.6)).toHaveLength(0);
  });
});
