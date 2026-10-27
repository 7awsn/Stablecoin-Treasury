/**
 * Data provenance.
 *
 * A first-class requirement of the product: the UI must never blur the line
 * between figures pulled from a live external source, figures produced by the
 * internal simulation, and figures computed from other figures. Every value
 * object that crosses the API carries one of these tags plus the source name
 * and the timestamp it was observed.
 */

export type ProvenanceKind = "real" | "simulated" | "derived";

export interface Provenance {
  kind: ProvenanceKind;
  /** Human-readable origin, e.g. "DefiLlama", "CoinGecko", "Internal Ledger". */
  source: string;
  /** ISO-8601 timestamp of when the underlying data was observed/computed. */
  asOf: string;
  /** True when a live fetch failed and a cached or fallback value is shown. */
  stale?: boolean;
  /** Optional note, e.g. explaining why a figure is a fallback. */
  note?: string;
}

/** A value paired with where it came from. */
export interface Sourced<T> {
  value: T;
  provenance: Provenance;
}

export function real(source: string, asOf = new Date().toISOString()): Provenance {
  return { kind: "real", source, asOf };
}

export function simulated(source = "Simulation Engine", asOf = new Date().toISOString()): Provenance {
  return { kind: "simulated", source, asOf };
}

export function derived(source = "Internal Ledger", asOf = new Date().toISOString()): Provenance {
  return { kind: "derived", source, asOf };
}
