/**
 * HTTP plumbing: async route wrapper, Zod validation, and a single error
 * middleware that maps domain/service errors to clean JSON responses.
 */

import type { NextFunction, Request, Response } from "express";
import { ZodError, type ZodSchema } from "zod";
import { IdempotencyConflictError } from "../domain/idempotency.js";
import { IllegalTransitionError } from "../domain/transaction.js";
import { MoneyError } from "../domain/money.js";
import { ConversionError } from "../domain/conversion.js";
import { LedgerError } from "../domain/ledger.js";
import { ChainReadError } from "../integrations/chain.js";
import { NotFoundError, ValidationError } from "../services/transactions.js";
import { logger } from "../logger.js";

export type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<unknown>;

export function asyncHandler(fn: AsyncHandler) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}

export function parse<T>(schema: ZodSchema<T>, data: unknown): T {
  return schema.parse(data);
}

interface ErrorBody {
  error: { type: string; message: string; details?: unknown };
}

export function errorMiddleware(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  let status = 500;
  let type = "InternalError";
  let message = "Unexpected error";
  let details: unknown;

  if (err instanceof ZodError) {
    status = 400;
    type = "ValidationError";
    message = "Request validation failed";
    details = err.issues;
  } else if (err instanceof ValidationError || err instanceof MoneyError || err instanceof ConversionError || err instanceof LedgerError) {
    status = 400;
    type = err.name;
    message = err.message;
  } else if (err instanceof IllegalTransitionError) {
    status = 409;
    type = err.name;
    message = err.message;
  } else if (err instanceof IdempotencyConflictError) {
    status = 409;
    type = err.name;
    message = err.message;
  } else if (err instanceof NotFoundError) {
    status = 404;
    type = err.name;
    message = err.message;
  } else if (err instanceof ChainReadError) {
    status = 422;
    type = err.name;
    message = err.message;
  } else if (err instanceof Error) {
    message = err.message;
  }

  if (status >= 500) logger.error({ err }, "request failed");
  const body: ErrorBody = { error: { type, message, ...(details ? { details } : {}) } };
  res.status(status).json(body);
}
