/**
 * API data-transfer objects.
 *
 * Money is serialized as a decimal string (never a JS number) to preserve
 * precision across the wire. The frontend parses/formats it but never does
 * arithmetic on the float; all monetary math happens in the backend domain.
 */

import type { CurrencyCode } from "./assets.js";
import type { Network } from "./networks.js";
import type { Provenance } from "./provenance.js";
import type { ConversionStatus, ReconStatus, Severity, TxStatus } from "./status.js";

export interface MoneyDTO {
  currency: CurrencyCode;
  /** Canonical decimal string, e.g. "250000.000000". */
  amount: string;
  decimals: number;
}

export interface WalletDTO {
  id: string;
  label: string;
  address: string;
  network: Network;
  asset: CurrencyCode;
  monitored: boolean;
  balance: MoneyDTO;
  available: MoneyDTO;
  inTransit: MoneyDTO;
  lastSyncedAt: string | null;
  provenance: Provenance;
}

export interface PositionDTO {
  asset: CurrencyCode;
  network: Network;
  balance: MoneyDTO;
  available: MoneyDTO;
  inTransit: MoneyDTO;
}

export interface AssetExposureDTO {
  asset: CurrencyCode;
  total: MoneyDTO;
  /** Share of total portfolio value, 0..1. */
  share: number;
  byNetwork: PositionDTO[];
}

export interface OverviewMetricsDTO {
  totalAssets: MoneyDTO;
  available: MoneyDTO;
  inTransit: MoneyDTO;
  totalInflow: MoneyDTO;
  totalOutflow: MoneyDTO;
  walletCount: number;
  networkCount: number;
  pendingTransactions: number;
  lastReconciliationAt: string | null;
  provenance: Provenance;
}

export interface TransactionDTO {
  id: string;
  hash: string | null;
  asset: CurrencyCode;
  amount: MoneyDTO;
  network: Network;
  direction: "inflow" | "outflow" | "internal";
  fromWalletId: string | null;
  toWalletId: string | null;
  fromLabel: string | null;
  toLabel: string | null;
  status: TxStatus;
  occurredAt: string;
  explorerUrl: string | null;
  provenance: Provenance;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface LiquidityPolicyDTO {
  id: string;
  asset: CurrencyCode;
  network: Network;
  /** Minimum available balance that must be kept. */
  minimum: MoneyDTO;
  /** Alert when available falls below this cushion above the minimum. */
  warningBuffer: MoneyDTO;
  active: boolean;
}

export interface LiquidityPositionDTO {
  asset: CurrencyCode;
  network: Network;
  available: MoneyDTO;
  minimum: MoneyDTO | null;
  /** available - minimum; negative means breach. */
  headroom: MoneyDTO | null;
  /** available / minimum, null when no policy. */
  coverageRatio: number | null;
  status: "healthy" | "warning" | "breach" | "unmonitored";
}

export interface AlertDTO {
  id: string;
  severity: Severity;
  category: string;
  title: string;
  description: string;
  asset: CurrencyCode | null;
  network: Network | null;
  createdAt: string;
  acknowledged: boolean;
}

export interface ReconciliationLineDTO {
  walletId: string;
  walletLabel: string;
  asset: CurrencyCode;
  network: Network;
  internalBalance: MoneyDTO;
  externalBalance: MoneyDTO;
  difference: MoneyDTO;
  status: ReconStatus;
  note: string | null;
  lastSyncedAt: string | null;
}

export interface ReconciliationRunDTO {
  id: string;
  startedAt: string;
  finishedAt: string | null;
  linesTotal: number;
  matched: number;
  divergent: number;
  unidentified: number;
  pending: number;
  duplicate: number;
  totalAbsoluteDifference: MoneyDTO;
  externalSource: Provenance;
  lines?: ReconciliationLineDTO[];
}

export interface ConversionQuoteDTO {
  fromCurrency: CurrencyCode;
  toCurrency: CurrencyCode;
  fromAmount: MoneyDTO;
  /** Mid-market reference rate used before spread. */
  referenceRate: string;
  /** Spread applied, as a decimal fraction (e.g. "0.005" = 0.5%). */
  spread: string;
  /** Effective rate after spread. */
  effectiveRate: string;
  fees: MoneyDTO;
  estimatedReceived: MoneyDTO;
  provider: string;
  rateProvenance: Provenance;
  expiresAt: string;
}

export interface ConversionDTO {
  id: string;
  status: ConversionStatus;
  quote: ConversionQuoteDTO;
  createdAt: string;
  updatedAt: string;
  provider: string;
}

export interface ActivityEventDTO {
  id: string;
  type: string;
  category: string;
  description: string;
  referenceType: string | null;
  referenceId: string | null;
  severity: Severity;
  createdAt: string;
}

export interface MarketDataDTO {
  asset: CurrencyCode;
  priceUsd: number | null;
  marketCapUsd: number | null;
  circulatingSupply: number | null;
  byChain: { chain: string; network: Network | null; amountUsd: number }[];
  provenance: Provenance;
}

export interface TimeseriesPointDTO {
  date: string;
  value: string;
}

export interface SeriesDTO {
  currency: CurrencyCode;
  points: TimeseriesPointDTO[];
  provenance: Provenance;
}
