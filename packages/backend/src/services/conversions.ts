/**
 * On/off-ramp conversion service.
 *
 * Reference rates are resolved from a USD-value model: stablecoin USD values
 * come from live market data (real); fiat FX for BRL/EUR is a fixed simulated
 * rate (we don't integrate a forex feed in this version). The quote therefore
 * carries honest provenance — real when the pair is only USD + stablecoin,
 * simulated when non-USD fiat is involved. No funds move.
 */

import type { PrismaClient } from "@prisma/client";
import {
  real,
  simulated,
  type ConversionDTO,
  type ConversionQuoteDTO,
  type ConversionStatus,
  type CurrencyCode,
  type Provenance,
} from "@treasury/shared";
import { Money } from "../domain/money.js";
import { quoteConversion } from "../domain/conversion.js";
import { transitionConversion } from "../domain/transaction.js";
import { marketDataService } from "../integrations/market.js";
import { recordActivity } from "./activity.js";
import { NotFoundError, ValidationError } from "./transactions.js";

const DEFAULT_SPREAD = "0.005";
const DEFAULT_FEE = "0.001";
const PROVIDER = "SimRamp";
const QUOTE_TTL_SECONDS = 120;

// Fixed simulated USD value of one unit of fiat. Stablecoins resolve live.
const SIMULATED_FIAT_USD: Partial<Record<CurrencyCode, number>> = {
  USD: 1,
  BRL: 0.1845,
  EUR: 1.08,
};

async function usdValue(currency: CurrencyCode): Promise<{ value: number; real: boolean }> {
  if (currency === "USDC" || currency === "USDT") {
    const market = await marketDataService.getAll();
    const m = market.find((x) => x.asset === currency);
    if (m?.priceUsd && !m.provenance.stale) return { value: m.priceUsd, real: true };
    return { value: 1, real: false }; // peg fallback
  }
  const v = SIMULATED_FIAT_USD[currency];
  if (v === undefined) throw new ValidationError(`unsupported currency: ${currency}`);
  return { value: v, real: currency === "USD" };
}

async function resolveReferenceRate(
  from: CurrencyCode,
  to: CurrencyCode,
): Promise<{ rate: string; provenance: Provenance }> {
  const [f, t] = await Promise.all([usdValue(from), usdValue(to)]);
  const rate = f.value / t.value; // target units per source unit
  const bothReal = f.real && t.real;
  const provenance = bothReal
    ? real("CoinGecko (price) + fixed USD")
    : simulated("Simulated Rate Oracle");
  return { rate: rate.toFixed(8), provenance };
}

export interface QuoteInput {
  fromCurrency: CurrencyCode;
  toCurrency: CurrencyCode;
  amount: string;
  spread?: string;
  feeFraction?: string;
}

export async function getQuote(input: QuoteInput): Promise<ConversionQuoteDTO> {
  const fromAmount = Money.of(input.fromCurrency, input.amount);
  const { rate, provenance } = await resolveReferenceRate(input.fromCurrency, input.toCurrency);
  const quote = quoteConversion({
    fromCurrency: input.fromCurrency,
    toCurrency: input.toCurrency,
    fromAmount,
    referenceRate: rate,
    spread: input.spread ?? DEFAULT_SPREAD,
    feeFraction: input.feeFraction ?? DEFAULT_FEE,
    provider: PROVIDER,
    ttlSeconds: QUOTE_TTL_SECONDS,
    rateProvenance: provenance,
  });
  return {
    fromCurrency: quote.fromCurrency,
    toCurrency: quote.toCurrency,
    fromAmount: quote.fromAmount.toDTO(),
    referenceRate: quote.referenceRate,
    spread: quote.spread,
    effectiveRate: quote.effectiveRate,
    fees: quote.fees.toDTO(),
    estimatedReceived: quote.estimatedReceived.toDTO(),
    provider: quote.provider,
    rateProvenance: quote.rateProvenance,
    expiresAt: quote.expiresAt.toISOString(),
  };
}

function rowToDTO(row: {
  id: string;
  status: string;
  fromCurrency: string;
  toCurrency: string;
  fromAmountMinor: bigint;
  referenceRate: string;
  spread: string;
  effectiveRate: string;
  feesMinor: bigint;
  estimatedReceivedMinor: bigint;
  provider: string;
  rateSource: string;
  rateAsOf: Date;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}): ConversionDTO {
  const from = row.fromCurrency as CurrencyCode;
  const to = row.toCurrency as CurrencyCode;
  const nonUsdFiat = [from, to].some((c) => c === "BRL" || c === "EUR");
  return {
    id: row.id,
    status: row.status as ConversionStatus,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    provider: row.provider,
    quote: {
      fromCurrency: from,
      toCurrency: to,
      fromAmount: Money.fromMinor(from, row.fromAmountMinor).toDTO(),
      referenceRate: row.referenceRate,
      spread: row.spread,
      effectiveRate: row.effectiveRate,
      fees: Money.fromMinor(from, row.feesMinor).toDTO(),
      estimatedReceived: Money.fromMinor(to, row.estimatedReceivedMinor).toDTO(),
      provider: row.provider,
      rateProvenance: {
        kind: nonUsdFiat ? "simulated" : "real",
        source: row.rateSource,
        asOf: row.rateAsOf.toISOString(),
      },
      expiresAt: row.expiresAt.toISOString(),
    },
  };
}

export async function createConversion(
  prisma: PrismaClient,
  input: QuoteInput,
): Promise<ConversionDTO> {
  const quote = await getQuote(input);
  const row = await prisma.conversion.create({
    data: {
      status: "quoted",
      fromCurrency: quote.fromCurrency,
      toCurrency: quote.toCurrency,
      fromAmountMinor: Money.fromDTO(quote.fromAmount).minor,
      referenceRate: quote.referenceRate,
      spread: quote.spread,
      effectiveRate: quote.effectiveRate,
      feesMinor: Money.fromDTO(quote.fees).minor,
      estimatedReceivedMinor: Money.fromDTO(quote.estimatedReceived).minor,
      provider: quote.provider,
      rateSource: quote.rateProvenance.source,
      rateAsOf: new Date(quote.rateProvenance.asOf),
      expiresAt: new Date(quote.expiresAt),
    },
  });
  await recordActivity(prisma, {
    type: "conversion.created",
    category: "onofframp",
    description: `Conversion quoted: ${quote.fromAmount.amount} ${quote.fromCurrency} -> ~${quote.estimatedReceived.amount} ${quote.toCurrency}`,
    referenceType: "conversion",
    referenceId: row.id,
  });
  return rowToDTO(row);
}

export async function advanceConversion(
  prisma: PrismaClient,
  id: string,
  to: ConversionStatus,
): Promise<ConversionDTO> {
  const current = await prisma.conversion.findUnique({ where: { id } });
  if (!current) throw new NotFoundError("conversion not found");
  transitionConversion(current.status as ConversionStatus, to);
  const updated = await prisma.conversion.update({ where: { id }, data: { status: to } });
  await recordActivity(prisma, {
    type: "conversion.status",
    category: "onofframp",
    description: `Conversion ${id} moved ${current.status} -> ${to}`,
    referenceType: "conversion",
    referenceId: id,
    severity: to === "failed" ? "warning" : "info",
  });
  return rowToDTO(updated);
}

export async function listConversions(prisma: PrismaClient): Promise<ConversionDTO[]> {
  const rows = await prisma.conversion.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
  return rows.map(rowToDTO);
}
