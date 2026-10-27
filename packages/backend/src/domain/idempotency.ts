/**
 * Idempotency.
 *
 * Financial operations must be safe to retry: a client that sends the same
 * request twice (timeout, retry, double-click) must not produce two ledger
 * entries. Each mutating operation is tagged with an idempotency key. The
 * first time a key is seen we execute and store the result; subsequent calls
 * with the same key return the stored result. A reused key with a *different*
 * request fingerprint is a conflict and is rejected.
 */

export class IdempotencyConflictError extends Error {
  constructor(key: string) {
    super(`idempotency key reused with a different request: ${key}`);
    this.name = "IdempotencyConflictError";
  }
}

interface StoredRecord {
  fingerprint: string;
  result: unknown;
}

export interface IdempotencyStore {
  get(key: string): Promise<StoredRecord | undefined>;
  set(key: string, record: StoredRecord): Promise<void>;
}

export class InMemoryIdempotencyStore implements IdempotencyStore {
  private readonly map = new Map<string, StoredRecord>();
  async get(key: string) {
    return this.map.get(key);
  }
  async set(key: string, record: StoredRecord) {
    this.map.set(key, record);
  }
}

/** Stable JSON fingerprint with sorted keys so field order is irrelevant. */
export function fingerprint(payload: unknown): string {
  return JSON.stringify(payload, (_k, v) => {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      return Object.keys(v)
        .sort()
        .reduce<Record<string, unknown>>((acc, k) => {
          acc[k] = (v as Record<string, unknown>)[k];
          return acc;
        }, {});
    }
    return typeof v === "bigint" ? v.toString() : v;
  });
}

/**
 * Run `operation` at most once per key. Returns the cached result on replay.
 * Throws IdempotencyConflictError if the key is reused with a different
 * request payload.
 */
export async function withIdempotency<T>(
  store: IdempotencyStore,
  key: string,
  request: unknown,
  operation: () => Promise<T>,
): Promise<{ result: T; replayed: boolean }> {
  const fp = fingerprint(request);
  const existing = await store.get(key);
  if (existing) {
    if (existing.fingerprint !== fp) throw new IdempotencyConflictError(key);
    return { result: existing.result as T, replayed: true };
  }
  const result = await operation();
  await store.set(key, { fingerprint: fp, result });
  return { result, replayed: false };
}
