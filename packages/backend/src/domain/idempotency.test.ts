import { describe, expect, it, vi } from "vitest";
import {
  IdempotencyConflictError,
  InMemoryIdempotencyStore,
  fingerprint,
  withIdempotency,
} from "./idempotency.js";

describe("fingerprint", () => {
  it("is independent of key order", () => {
    expect(fingerprint({ a: 1, b: 2 })).toBe(fingerprint({ b: 2, a: 1 }));
  });
  it("serializes bigint safely", () => {
    expect(fingerprint({ x: 10n })).toBe(fingerprint({ x: 10n }));
  });
});

describe("withIdempotency", () => {
  it("executes the operation once and replays the stored result", async () => {
    const store = new InMemoryIdempotencyStore();
    const op = vi.fn().mockResolvedValue({ entryId: "e1" });
    const req = { amount: "100", to: "w1" };

    const first = await withIdempotency(store, "key-1", req, op);
    const second = await withIdempotency(store, "key-1", req, op);

    expect(op).toHaveBeenCalledTimes(1);
    expect(first.replayed).toBe(false);
    expect(second.replayed).toBe(true);
    expect(second.result).toEqual(first.result);
  });

  it("rejects a reused key with a different request", async () => {
    const store = new InMemoryIdempotencyStore();
    const op = vi.fn().mockResolvedValue({ ok: true });
    await withIdempotency(store, "key-1", { amount: "100" }, op);
    await expect(
      withIdempotency(store, "key-1", { amount: "200" }, op),
    ).rejects.toBeInstanceOf(IdempotencyConflictError);
  });
});
