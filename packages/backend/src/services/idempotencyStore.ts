/**
 * Prisma-backed idempotency store, adapting the domain's IdempotencyStore
 * interface to the IdempotencyKey table.
 */

import type { PrismaClient } from "@prisma/client";
import type { IdempotencyStore } from "../domain/idempotency.js";

export class PrismaIdempotencyStore implements IdempotencyStore {
  constructor(private readonly prisma: PrismaClient) {}

  async get(key: string) {
    const row = await this.prisma.idempotencyKey.findUnique({ where: { key } });
    if (!row) return undefined;
    return { fingerprint: row.fingerprint, result: JSON.parse(row.resultJson) as unknown };
  }

  async set(key: string, record: { fingerprint: string; result: unknown }) {
    await this.prisma.idempotencyKey.create({
      data: { key, fingerprint: record.fingerprint, resultJson: JSON.stringify(record.result) },
    });
  }
}
