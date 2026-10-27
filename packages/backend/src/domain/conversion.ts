/**
 * On/off-ramp conversion quote engine.
 *
 * Produces a fully-itemised quote for converting between a fiat currency and a
 * stablecoin (or vice-versa): a mid-market reference rate, a provider spread,
 * an explicit fee, and the resulting estimated amount received. All amounts
 * are Money; all rates are exact decimal strings. No real funds move — this is
 * the Simulation Layer — but the arithmetic is production-grade.
 */

import type { CurrencyCode, Provenance } from "@treasury/shared";
import { Money, fractionToRatio, ratioToDecimalString } from "./money.js";

const RATE_DECIMALS = 12;

export interface QuoteParams {
  fromCurrency: CurrencyCode;
  toCurrency: CurrencyCode;
  fromAmount: Money;
  /** Mid-market rate: units of target per 1 unit of source. */
  referenceRate: string;
  /** Provider spread as a decimal fraction (e.g. "0.005" = 0.5%). */
  spread: string;
  /** Fee charged on the gross source amount, as a decimal fraction. */
  feeFraction: string;
  /** Optional flat fee in the source currency. */
  flatFee?: Money;
  provider: string;
  ttlSeconds: number;
  rateProvenance: Provenance;
  now?: Date;
}

export interface ConversionQuote {
  fromCurrency: CurrencyCode;
  toCurrency: CurrencyCode;
  fromAmount: Money;
  referenceRate: string;
  spread: string;
  /** Reference rate after the spread is applied against the customer. */
  effectiveRate: string;
  /** Total fee in the source currency (percentage fee + flat fee). */
  fees: Money;
  estimatedReceived: Money;
  provider: string;
  rateProvenance: Provenance;
  expiresAt: Date;
}

export class ConversionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConversionError";
  }
}

/**
 * Compute `referenceRate * (1 - spread)` exactly, as a decimal string.
 * The spread always works against the customer: they receive fewer target
 * units than the mid-market rate would imply.
 */
export function applySpread(referenceRate: string, spread: string): string {
  const ref = fractionToRatio(referenceRate);
  const s = fractionToRatio(spread);
  // 1 - spread = (s.den - s.num) / s.den
  const oneMinusNum = s.den - s.num;
  if (oneMinusNum < 0n) throw new ConversionError("spread cannot exceed 100%");
  // effective = ref.num/ref.den * oneMinusNum/s.den
  return ratioToDecimalString(ref.num * oneMinusNum, ref.den * s.den, RATE_DECIMALS);
}

export function quoteConversion(params: QuoteParams): ConversionQuote {
  if (params.fromCurrency === params.toCurrency) {
    throw new ConversionError("source and target currencies must differ");
  }
  if (!params.fromAmount.isPositive()) {
    throw new ConversionError("conversion amount must be positive");
  }
  if (params.fromAmount.currency !== params.fromCurrency) {
    throw new ConversionError("fromAmount currency does not match fromCurrency");
  }

  const now = params.now ?? new Date();

  const percentageFee = params.fromAmount.multiplyFraction(params.feeFraction);
  const flatFee = params.flatFee ?? Money.zero(params.fromCurrency);
  if (flatFee.currency !== params.fromCurrency) {
    throw new ConversionError("flat fee currency does not match source currency");
  }
  const fees = percentageFee.add(flatFee);

  const netSource = params.fromAmount.subtract(fees);
  if (!netSource.isPositive()) {
    throw new ConversionError("fees exceed the conversion amount");
  }

  const effectiveRate = applySpread(params.referenceRate, params.spread);
  const estimatedReceived = netSource.convertTo(params.toCurrency, effectiveRate);

  return {
    fromCurrency: params.fromCurrency,
    toCurrency: params.toCurrency,
    fromAmount: params.fromAmount,
    referenceRate: params.referenceRate,
    spread: params.spread,
    effectiveRate,
    fees,
    estimatedReceived,
    provider: params.provider,
    rateProvenance: params.rateProvenance,
    expiresAt: new Date(now.getTime() + params.ttlSeconds * 1000),
  };
}
