/**
 * Lifecycle states and their legal transitions.
 *
 * Keeping the transition maps in shared code lets the frontend render only the
 * actions that are actually valid for an entity's current state, while the
 * backend enforces the same map as the source of truth.
 */

// --- On-chain / internal transactions -------------------------------------

export const TX_STATUSES = [
  "pending",
  "processing",
  "confirmed",
  "failed",
  "reversed",
] as const;
export type TxStatus = (typeof TX_STATUSES)[number];

export const TX_TRANSITIONS: Record<TxStatus, TxStatus[]> = {
  pending: ["processing", "failed"],
  processing: ["confirmed", "failed"],
  confirmed: ["reversed"],
  failed: [],
  reversed: [],
};

/** Terminal states carry no outgoing transitions. */
export const TX_TERMINAL: TxStatus[] = ["failed", "reversed"];

// --- On/off-ramp conversion operations ------------------------------------

export const CONVERSION_STATUSES = [
  "created",
  "quoted",
  "processing",
  "completed",
  "failed",
] as const;
export type ConversionStatus = (typeof CONVERSION_STATUSES)[number];

export const CONVERSION_TRANSITIONS: Record<ConversionStatus, ConversionStatus[]> = {
  created: ["quoted", "failed"],
  quoted: ["processing", "failed"],
  processing: ["completed", "failed"],
  completed: [],
  failed: [],
};

// --- Reconciliation line outcomes -----------------------------------------

export const RECON_STATUSES = [
  "matched",
  "divergent",
  "unidentified",
  "pending",
  "duplicate",
] as const;
export type ReconStatus = (typeof RECON_STATUSES)[number];

// --- Alert severity --------------------------------------------------------

export const SEVERITIES = ["info", "warning", "critical"] as const;
export type Severity = (typeof SEVERITIES)[number];

export function canTransition<S extends string>(
  map: Record<S, S[]>,
  from: S,
  to: S,
): boolean {
  return map[from]?.includes(to) ?? false;
}
