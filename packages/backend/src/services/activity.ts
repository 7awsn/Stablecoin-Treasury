/**
 * Activity log — the audit trail. Every meaningful action appends an event.
 */

import type { Prisma, PrismaClient } from "@prisma/client";
import type { ActivityEventDTO, Severity } from "@treasury/shared";

type Db = PrismaClient | Prisma.TransactionClient;

export interface ActivityInput {
  type: string;
  category: string;
  description: string;
  referenceType?: string;
  referenceId?: string;
  severity?: Severity;
}

export async function recordActivity(db: Db, input: ActivityInput): Promise<void> {
  await db.activityEvent.create({
    data: {
      type: input.type,
      category: input.category,
      description: input.description,
      referenceType: input.referenceType ?? null,
      referenceId: input.referenceId ?? null,
      severity: input.severity ?? "info",
    },
  });
}

export async function listActivity(
  prisma: PrismaClient,
  opts: { category?: string; limit?: number } = {},
): Promise<ActivityEventDTO[]> {
  const rows = await prisma.activityEvent.findMany({
    where: opts.category ? { category: opts.category } : undefined,
    orderBy: { createdAt: "desc" },
    take: Math.min(200, opts.limit ?? 100),
  });
  return rows.map((e) => ({
    id: e.id,
    type: e.type,
    category: e.category,
    description: e.description,
    referenceType: e.referenceType,
    referenceId: e.referenceId,
    severity: e.severity as Severity,
    createdAt: e.createdAt.toISOString(),
  }));
}
