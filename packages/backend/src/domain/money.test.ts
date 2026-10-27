import { describe, expect, it } from "vitest";
import { Money, MoneyError, divRound, fractionToRatio, parseDecimalToMinor } from "./money.js";

describe("divRound", () => {
  it("rounds half-up away from zero", () => {
    expect(divRound(5n, 2n, "half-up")).toBe(3n); // 2.5 -> 3
    expect(divRound(-5n, 2n, "half-up")).toBe(-3n); // -2.5 -> -3
    expect(divRound(4n, 2n, "half-up")).toBe(2n);
  });

  it("rounds half-even (banker's)", () => {
    expect(divRound(5n, 2n, "half-even")).toBe(2n); // 2.5 -> 2
    expect(divRound(7n, 2n, "half-even")).toBe(4n); // 3.5 -> 4
    expect(divRound(-5n, 2n, "half-even")).toBe(-2n);
  });

  it("truncates toward zero when mode is down", () => {
    expect(divRound(9n, 4n, "down")).toBe(2n);
    expect(divRound(-9n, 4n, "down")).toBe(-2n);
  });

  it("rejects division by zero", () => {
    expect(() => divRound(1n, 0n, "half-up")).toThrow(MoneyError);
  });
});

describe("parseDecimalToMinor", () => {
  it("scales integers and fractions to minor units", () => {
    expect(parseDecimalToMinor("250000", 6)).toBe(250000_000000n);
    expect(parseDecimalToMinor("250000.5", 6)).toBe(250000_500000n);
    expect(parseDecimalToMinor("-0.01", 2)).toBe(-1n);
  });

  it("rounds excess fractional digits", () => {
    expect(parseDecimalToMinor("1.005", 2, "half-up")).toBe(101n); // 1.005 -> 1.01
    expect(parseDecimalToMinor("1.004", 2, "half-up")).toBe(100n);
    expect(parseDecimalToMinor("1.9999999", 6, "half-up")).toBe(2_000000n);
  });

  it("rejects malformed input", () => {
    expect(() => parseDecimalToMinor("abc", 2)).toThrow(MoneyError);
    expect(() => parseDecimalToMinor("1.2.3", 2)).toThrow(MoneyError);
  });
});

describe("Money arithmetic", () => {
  it("adds and subtracts exactly", () => {
    const a = Money.of("USDC", "250000.50");
    const b = Money.of("USDC", "149999.50");
    expect(a.add(b).toDecimalString()).toBe("400000.000000");
    expect(a.subtract(b).toDecimalString()).toBe("100001.000000");
  });

  it("refuses to mix currencies", () => {
    const usdc = Money.of("USDC", "1");
    const usdt = Money.of("USDT", "1");
    expect(() => usdc.add(usdt)).toThrow(MoneyError);
    expect(() => usdc.compare(usdt)).toThrow(MoneyError);
  });

  it("applies a percentage fee without float drift", () => {
    // 0.1% of 10,000.00 USDC = 10.00 USDC
    const fee = Money.of("USDC", "10000").multiplyFraction("0.001");
    expect(fee.toDecimalString()).toBe("10.000000");
  });

  it("sums a list", () => {
    const items = ["100.25", "200.25", "0.50"].map((v) => Money.of("USD", v));
    expect(Money.sum(items).toDecimalString()).toBe("301.00");
  });

  it("handles min/max/abs/negate", () => {
    const a = Money.of("USD", "-5");
    expect(a.abs().toDecimalString()).toBe("5.00");
    expect(a.negate().toDecimalString()).toBe("5.00");
    const b = Money.of("USD", "10");
    expect(Money.max(a, b).equals(b)).toBe(true);
    expect(Money.min(a, b).equals(a)).toBe(true);
  });
});

describe("Money.convertTo", () => {
  it("converts BRL to USDC across different scales", () => {
    // 10,000.00 BRL at 0.18 USDC/BRL = 1,800.000000 USDC
    const brl = Money.of("BRL", "10000.00");
    const usdc = brl.convertTo("USDC", "0.18");
    expect(usdc.currency).toBe("USDC");
    expect(usdc.toDecimalString()).toBe("1800.000000");
  });

  it("converts USDC to BRL (scale 6 -> 2) with rounding", () => {
    // 1,800.000000 USDC at 5.4321 BRL/USDC = 9,777.78 BRL
    const usdc = Money.of("USDC", "1800");
    const brl = usdc.convertTo("BRL", "5.4321");
    expect(brl.toDecimalString()).toBe("9777.78");
  });

  it("is close to round-trip (minus spread effects when rate inverted)", () => {
    const usd = Money.of("USD", "1000.00");
    const usdc = usd.convertTo("USDC", "1"); // 1:1 peg
    expect(usdc.toDecimalString()).toBe("1000.000000");
    const back = usdc.convertTo("USD", "1");
    expect(back.toDecimalString()).toBe("1000.00");
  });
});

describe("fractionToRatio", () => {
  it("produces exact ratios", () => {
    expect(fractionToRatio("0.005")).toEqual({ num: 5n, den: 1000n });
    expect(fractionToRatio("1")).toEqual({ num: 1n, den: 1n });
    expect(fractionToRatio("-0.1")).toEqual({ num: -1n, den: 10n });
  });
});

describe("serialization", () => {
  it("round-trips through a DTO", () => {
    const m = Money.of("USDC", "123456.789012");
    const dto = m.toDTO();
    expect(dto).toEqual({ currency: "USDC", amount: "123456.789012", decimals: 6 });
    expect(Money.fromDTO(dto).equals(m)).toBe(true);
  });
});
