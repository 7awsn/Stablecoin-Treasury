import { describe, expect, it } from "vitest";
import { Money } from "./money.js";
import { ConversionError, applySpread, quoteConversion } from "./conversion.js";
import { real } from "@treasury/shared";

describe("applySpread", () => {
  it("reduces the rate by the spread", () => {
    // 5.00 * (1 - 0.01) = 4.95
    expect(applySpread("5", "0.01")).toBe("4.950000000000");
  });
  it("rejects spreads above 100%", () => {
    expect(() => applySpread("5", "1.5")).toThrow(ConversionError);
  });
});

describe("quoteConversion", () => {
  const base = {
    referenceRate: "0.18", // USDC per BRL
    spread: "0.005",
    feeFraction: "0.001",
    provider: "SimRamp",
    ttlSeconds: 60,
    rateProvenance: real("test"),
    now: new Date("2024-01-01T00:00:00Z"),
  } as const;

  it("quotes BRL -> USDC with spread and fees itemised", () => {
    const quote = quoteConversion({
      ...base,
      fromCurrency: "BRL",
      toCurrency: "USDC",
      fromAmount: Money.of("BRL", "10000.00"),
    });

    // fee = 0.1% of 10,000 = 10.00 BRL
    expect(quote.fees.toDecimalString()).toBe("10.00");
    // effective rate = 0.18 * 0.995 = 0.1791
    expect(quote.effectiveRate).toBe("0.179100000000");
    // net = 9,990 BRL; received = 9,990 * 0.1791 = 1,789.209 -> 1789.209000 USDC
    expect(quote.estimatedReceived.currency).toBe("USDC");
    expect(quote.estimatedReceived.toDecimalString()).toBe("1789.209000");
    expect(quote.expiresAt.toISOString()).toBe("2024-01-01T00:01:00.000Z");
  });

  it("applies an optional flat fee", () => {
    const quote = quoteConversion({
      ...base,
      fromCurrency: "BRL",
      toCurrency: "USDC",
      fromAmount: Money.of("BRL", "10000.00"),
      flatFee: Money.of("BRL", "5.00"),
    });
    // fee = 10.00 (pct) + 5.00 (flat) = 15.00
    expect(quote.fees.toDecimalString()).toBe("15.00");
  });

  it("rejects same-currency conversions", () => {
    expect(() =>
      quoteConversion({
        ...base,
        fromCurrency: "USDC",
        toCurrency: "USDC",
        fromAmount: Money.of("USDC", "100"),
      }),
    ).toThrow(ConversionError);
  });

  it("rejects when fees exceed the amount", () => {
    expect(() =>
      quoteConversion({
        ...base,
        feeFraction: "2",
        fromCurrency: "BRL",
        toCurrency: "USDC",
        fromAmount: Money.of("BRL", "10"),
      }),
    ).toThrow(ConversionError);
  });
});
