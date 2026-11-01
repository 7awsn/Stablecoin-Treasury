/**
 * Request validation schemas (Zod). These are the runtime contract for the
 * API and the single place request shapes are enforced.
 */

import { z } from "zod";

export const currencyEnum = z.enum(["USDC", "USDT", "USD", "BRL", "EUR"]);
export const stablecoinEnum = z.enum(["USDC", "USDT"]);
export const networkEnum = z.enum(["ethereum", "polygon", "arbitrum", "base", "tron"]);
export const txStatusEnum = z.enum(["pending", "processing", "confirmed", "failed", "reversed"]);
export const conversionStatusEnum = z.enum(["created", "quoted", "processing", "completed", "failed"]);

const decimalString = z
  .string()
  .regex(/^\d+(\.\d+)?$/, "must be a non-negative decimal string");

export const createWalletSchema = z.object({
  label: z.string().min(1).max(120),
  address: z.string().min(4).max(120),
  network: networkEnum,
  asset: currencyEnum,
  monitored: z.boolean().optional(),
});

export const updateWalletSchema = z.object({
  label: z.string().min(1).max(120).optional(),
  monitored: z.boolean().optional(),
});

export const txFilterSchema = z.object({
  asset: currencyEnum.optional(),
  network: networkEnum.optional(),
  status: txStatusEnum.optional(),
  hash: z.string().min(1).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
});

export const createMovementSchema = z.object({
  kind: z.enum(["deposit", "withdrawal", "transfer"]),
  asset: currencyEnum,
  network: networkEnum,
  amount: decimalString,
  fromWalletId: z.string().optional(),
  toWalletId: z.string().optional(),
  idempotencyKey: z.string().min(8).max(200),
});

export const updateTxStatusSchema = z.object({ status: txStatusEnum });

export const upsertPolicySchema = z.object({
  asset: currencyEnum,
  network: networkEnum,
  minimum: decimalString,
  warningBuffer: decimalString,
  active: z.boolean().optional(),
});

export const quoteSchema = z.object({
  fromCurrency: currencyEnum,
  toCurrency: currencyEnum,
  amount: decimalString,
  spread: decimalString.optional(),
  feeFraction: decimalString.optional(),
});

export const advanceConversionSchema = z.object({ status: conversionStatusEnum });

export const chainBalanceQuerySchema = z.object({
  network: networkEnum,
  asset: stablecoinEnum,
  address: z.string().min(4),
});
