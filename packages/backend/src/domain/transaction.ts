/**
 * Transaction lifecycle.
 *
 * Both on-chain transactions and on/off-ramp conversions are state machines.
 * The legal transitions live in @treasury/shared so the backend and frontend
 * agree on them; this module enforces them and raises a typed error on an
 * illegal transition.
 */

import {
  CONVERSION_TRANSITIONS,
  TX_TRANSITIONS,
  canTransition,
  type ConversionStatus,
  type TxStatus,
} from "@treasury/shared";

export class IllegalTransitionError extends Error {
  constructor(
    public readonly from: string,
    public readonly to: string,
    kind: string,
  ) {
    super(`illegal ${kind} transition: ${from} -> ${to}`);
    this.name = "IllegalTransitionError";
  }
}

export function transitionTx(from: TxStatus, to: TxStatus): TxStatus {
  if (!canTransition(TX_TRANSITIONS, from, to)) {
    throw new IllegalTransitionError(from, to, "transaction");
  }
  return to;
}

export function transitionConversion(
  from: ConversionStatus,
  to: ConversionStatus,
): ConversionStatus {
  if (!canTransition(CONVERSION_TRANSITIONS, from, to)) {
    throw new IllegalTransitionError(from, to, "conversion");
  }
  return to;
}

/** Whether a transaction status permits any further transition. */
export function isTxTerminal(status: TxStatus): boolean {
  return TX_TRANSITIONS[status].length === 0;
}
