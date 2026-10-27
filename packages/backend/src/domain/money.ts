/**
 * Money — an immutable, fixed-point monetary value.
 *
 * Financial integrity rule for this codebase: money is never a JavaScript
 * `number`. Every amount is stored as a `bigint` count of minor units
 * (value × 10^decimals), where `decimals` comes from the currency registry
 * (6 for stablecoins, 2 for fiat). All arithmetic is exact integer math;
 * rounding only happens where it must (rate conversions, fee application)
 * and is always explicit.
 *
 * This module has no dependency on the database, the network or the
 * framework, which is what makes it fully unit-testable in isolation.
 */

import { CURRENCIES, type CurrencyCode } from "@treasury/shared";
import type { MoneyDTO } from "@treasury/shared";

export type RoundingMode = "half-up" | "half-even" | "down" | "up";

export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MoneyError";
  }
}

/**
 * Divide two bigints with an explicit rounding mode. `den` may be negative;
 * sign is normalized first. Rounding decisions respect the sign of the exact
 * quotient (half-up rounds away from zero).
 */
export function divRound(num: bigint, den: bigint, mode: RoundingMode): bigint {
  if (den === 0n) throw new MoneyError("division by zero");
  if (den < 0n) {
    num = -num;
    den = -den;
  }
  const q = num / den; // truncated toward zero
  const r = num % den; // remainder carries the sign of num
  if (r === 0n) return q;

  const negative = num < 0n;
  const twiceAbsR = 2n * (r < 0n ? -r : r);

  switch (mode) {
    case "down":
      return q; // toward zero
    case "up":
      return q + (negative ? -1n : 1n);
    case "half-up":
      return twiceAbsR >= den ? q + (negative ? -1n : 1n) : q;
    case "half-even": {
      if (twiceAbsR > den) return q + (negative ? -1n : 1n);
      if (twiceAbsR < den) return q;
      // exactly halfway: round to even
      return q % 2n === 0n ? q : q + (negative ? -1n : 1n);
    }
  }
}

function pow10(n: number): bigint {
  if (n < 0) throw new MoneyError(`negative exponent ${n}`);
  return 10n ** BigInt(n);
}

/**
 * Parse a decimal string ("1234.56", "-0.5", "1_000"? no) into minor units at
 * the given scale, rounding any excess fractional digits with `mode`.
 */
export function parseDecimalToMinor(
  input: string,
  decimals: number,
  mode: RoundingMode = "half-up",
): bigint {
  const trimmed = input.trim();
  if (!/^[+-]?\d+(\.\d+)?$/.test(trimmed)) {
    throw new MoneyError(`invalid decimal string: "${input}"`);
  }
  const negative = trimmed.startsWith("-");
  const unsigned = trimmed.replace(/^[+-]/, "");
  const [intPart, fracPart = ""] = unsigned.split(".");

  const scale = pow10(decimals);
  const intMinor = BigInt(intPart ?? "0") * scale;

  let fracMinor = 0n;
  if (fracPart.length > 0) {
    if (fracPart.length <= decimals) {
      const padded = fracPart.padEnd(decimals, "0");
      fracMinor = BigInt(padded);
    } else {
      // More fractional digits than the scale supports: round them in.
      const keep = fracPart.slice(0, decimals);
      const rest = fracPart.slice(decimals);
      const base = BigInt(keep.padEnd(decimals, "0"));
      const roundExtra = divRound(BigInt(rest), pow10(rest.length), mode);
      fracMinor = base + roundExtra;
    }
  }

  const minor = intMinor + fracMinor;
  return negative ? -minor : minor;
}

export class Money {
  private constructor(
    public readonly currency: CurrencyCode,
    public readonly minor: bigint,
  ) {}

  get decimals(): number {
    return CURRENCIES[this.currency].decimals;
  }

  // --- Construction --------------------------------------------------------

  static fromMinor(currency: CurrencyCode, minor: bigint): Money {
    return new Money(currency, minor);
  }

  static zero(currency: CurrencyCode): Money {
    return new Money(currency, 0n);
  }

  /** Build from a decimal string (preferred) or a number (convenience only). */
  static of(
    currency: CurrencyCode,
    value: string | number,
    mode: RoundingMode = "half-up",
  ): Money {
    const str = typeof value === "number" ? numberToDecimalString(value) : value;
    const decimals = CURRENCIES[currency].decimals;
    return new Money(currency, parseDecimalToMinor(str, decimals, mode));
  }

  static fromDTO(dto: MoneyDTO): Money {
    return Money.of(dto.currency, dto.amount);
  }

  // --- Guards --------------------------------------------------------------

  private assertSameCurrency(other: Money): void {
    if (other.currency !== this.currency) {
      throw new MoneyError(
        `currency mismatch: ${this.currency} vs ${other.currency}`,
      );
    }
  }

  // --- Arithmetic ----------------------------------------------------------

  add(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.currency, this.minor + other.minor);
  }

  subtract(other: Money): Money {
    this.assertSameCurrency(other);
    return new Money(this.currency, this.minor - other.minor);
  }

  negate(): Money {
    return new Money(this.currency, -this.minor);
  }

  abs(): Money {
    return new Money(this.currency, this.minor < 0n ? -this.minor : this.minor);
  }

  /** Multiply by an integer factor (exact). */
  multiplyInt(factor: bigint | number): Money {
    const f = typeof factor === "number" ? BigInt(Math.trunc(factor)) : factor;
    return new Money(this.currency, this.minor * f);
  }

  /**
   * Multiply by a decimal fraction given as a string (e.g. "0.005" for a
   * 0.5% fee). Stays in the same currency; rounds to the currency scale.
   */
  multiplyFraction(fraction: string, mode: RoundingMode = "half-up"): Money {
    const { num, den } = fractionToRatio(fraction);
    return new Money(this.currency, divRound(this.minor * num, den, mode));
  }

  /**
   * Convert to another currency by applying an exchange rate expressed as
   * "units of target per 1 unit of source". Handles differing scales exactly.
   */
  convertTo(
    target: CurrencyCode,
    rate: string,
    mode: RoundingMode = "half-up",
  ): Money {
    const { num: rateNum, den: rateDen } = fractionToRatio(rate);
    const targetDecimals = CURRENCIES[target].decimals;
    const scaleDiff = targetDecimals - this.decimals;

    let num = this.minor * rateNum;
    let den = rateDen;
    if (scaleDiff >= 0) {
      num *= pow10(scaleDiff);
    } else {
      den *= pow10(-scaleDiff);
    }
    return new Money(target, divRound(num, den, mode));
  }

  // --- Comparison ----------------------------------------------------------

  compare(other: Money): -1 | 0 | 1 {
    this.assertSameCurrency(other);
    if (this.minor < other.minor) return -1;
    if (this.minor > other.minor) return 1;
    return 0;
  }

  equals(other: Money): boolean {
    return this.currency === other.currency && this.minor === other.minor;
  }

  lt(other: Money): boolean {
    return this.compare(other) < 0;
  }
  lte(other: Money): boolean {
    return this.compare(other) <= 0;
  }
  gt(other: Money): boolean {
    return this.compare(other) > 0;
  }
  gte(other: Money): boolean {
    return this.compare(other) >= 0;
  }

  isZero(): boolean {
    return this.minor === 0n;
  }
  isNegative(): boolean {
    return this.minor < 0n;
  }
  isPositive(): boolean {
    return this.minor > 0n;
  }

  static min(a: Money, b: Money): Money {
    return a.lte(b) ? a : b;
  }
  static max(a: Money, b: Money): Money {
    return a.gte(b) ? a : b;
  }

  /** Sum a list of same-currency amounts; empty list requires a currency. */
  static sum(items: Money[], currency?: CurrencyCode): Money {
    if (items.length === 0) {
      if (!currency) throw new MoneyError("cannot sum empty list without currency");
      return Money.zero(currency);
    }
    return items.reduce((acc, m) => acc.add(m));
  }

  // --- Serialization -------------------------------------------------------

  /** Canonical decimal string with exactly `decimals` fractional digits. */
  toDecimalString(): string {
    const negative = this.minor < 0n;
    const abs = negative ? -this.minor : this.minor;
    const scale = pow10(this.decimals);
    const intPart = abs / scale;
    const fracPart = abs % scale;
    const sign = negative ? "-" : "";
    if (this.decimals === 0) return `${sign}${intPart}`;
    const frac = fracPart.toString().padStart(this.decimals, "0");
    return `${sign}${intPart}.${frac}`;
  }

  toDTO(): MoneyDTO {
    return {
      currency: this.currency,
      amount: this.toDecimalString(),
      decimals: this.decimals,
    };
  }

  /** Lossy conversion to a float. Use ONLY for charts/display, never for math. */
  toNumber(): number {
    return Number(this.toDecimalString());
  }

  toString(): string {
    return `${this.toDecimalString()} ${this.currency}`;
  }
}

/** Convert a decimal fraction string to an exact numerator/denominator ratio. */
export function fractionToRatio(fraction: string): { num: bigint; den: bigint } {
  const trimmed = fraction.trim();
  if (!/^[+-]?\d+(\.\d+)?$/.test(trimmed)) {
    throw new MoneyError(`invalid rate/fraction: "${fraction}"`);
  }
  const negative = trimmed.startsWith("-");
  const unsigned = trimmed.replace(/^[+-]/, "");
  const [intPart, fracPart = ""] = unsigned.split(".");
  const num = BigInt((intPart ?? "0") + fracPart);
  const den = pow10(fracPart.length);
  return { num: negative ? -num : num, den };
}

/** Render an exact numerator/denominator ratio as a decimal string. */
export function ratioToDecimalString(
  num: bigint,
  den: bigint,
  decimals: number,
  mode: RoundingMode = "half-up",
): string {
  if (den === 0n) throw new MoneyError("division by zero");
  const scaled = divRound(num * 10n ** BigInt(decimals), den, mode);
  const negative = scaled < 0n;
  const abs = negative ? -scaled : scaled;
  const scale = 10n ** BigInt(decimals);
  const intPart = abs / scale;
  const fracPart = abs % scale;
  const sign = negative ? "-" : "";
  if (decimals === 0) return `${sign}${intPart}`;
  return `${sign}${intPart}.${fracPart.toString().padStart(decimals, "0")}`;
}

/** Multiply two decimal strings exactly, returning a decimal string. */
export function multiplyDecimals(a: string, b: string, decimals = 12): string {
  const ra = fractionToRatio(a);
  const rb = fractionToRatio(b);
  return ratioToDecimalString(ra.num * rb.num, ra.den * rb.den, decimals);
}

function numberToDecimalString(n: number): string {
  if (!Number.isFinite(n)) throw new MoneyError(`non-finite number: ${n}`);
  // Avoid exponential notation for typical financial magnitudes.
  if (Math.abs(n) < 1e15 && Number.isInteger(n)) return n.toFixed(0);
  return n.toString();
}
