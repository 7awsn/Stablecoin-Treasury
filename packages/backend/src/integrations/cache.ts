/**
 * A tiny TTL cache for external responses.
 *
 * External data sources are rate-limited and occasionally slow or down. The
 * cache (a) keeps us well under free-tier rate limits, (b) lets us serve a
 * recent value instantly, and (c) provides a last-known-good value to fall
 * back on when a live fetch fails. Entries record when they were stored so
 * the API can report the real "as of" timestamp.
 */

interface Entry<T> {
  value: T;
  storedAt: number;
}

export class TtlCache {
  private readonly store = new Map<string, Entry<unknown>>();

  constructor(private readonly ttlMs: number) {}

  get<T>(key: string): { value: T; storedAt: number; fresh: boolean } | undefined {
    const entry = this.store.get(key) as Entry<T> | undefined;
    if (!entry) return undefined;
    const fresh = Date.now() - entry.storedAt < this.ttlMs;
    return { value: entry.value, storedAt: entry.storedAt, fresh };
  }

  set<T>(key: string, value: T): number {
    const storedAt = Date.now();
    this.store.set(key, { value, storedAt });
    return storedAt;
  }

  /** Return the stale value regardless of age (for graceful degradation). */
  getStale<T>(key: string): { value: T; storedAt: number } | undefined {
    const entry = this.store.get(key) as Entry<T> | undefined;
    return entry ? { value: entry.value, storedAt: entry.storedAt } : undefined;
  }
}
