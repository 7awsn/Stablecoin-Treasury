import type { MoneyDTO } from "@treasury/shared";

const FIAT = new Set(["USD", "BRL", "EUR"]);

export function toNumber(money: MoneyDTO): number {
  return Number(money.amount);
}

export function formatMoney(
  money: MoneyDTO,
  locale: string,
  opts: { compact?: boolean; maxFraction?: number } = {},
): string {
  const n = Number(money.amount);
  const maximumFractionDigits = opts.maxFraction ?? 2;
  if (FIAT.has(money.currency)) {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: money.currency,
      notation: opts.compact ? "compact" : "standard",
      maximumFractionDigits,
    }).format(n);
  }
  const value = new Intl.NumberFormat(locale, {
    notation: opts.compact ? "compact" : "standard",
    maximumFractionDigits,
  }).format(n);
  return `${value} ${money.currency}`;
}

/** USD-notional figures (aggregates) rendered as currency. */
export function formatUsd(money: MoneyDTO, locale: string, compact = false): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "USD",
    notation: compact ? "compact" : "standard",
    maximumFractionDigits: 2,
  }).format(Number(money.amount));
}

export function formatNumber(n: number, locale: string, maximumFractionDigits = 0): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits }).format(n);
}

export function formatPercent(fraction: number, locale: string, digits = 1): string {
  return new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: digits,
  }).format(fraction);
}

export function formatDate(iso: string | null, locale: string, withTime = true): string {
  if (!iso) return "-";
  const d = new Date(iso);
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    ...(withTime ? { timeStyle: "short" } : {}),
  }).format(d);
}

export function relativeTime(iso: string | null, locale: string): string {
  if (!iso) return "-";
  const diffMs = Date.now() - new Date(iso).getTime();
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const mins = Math.round(diffMs / 60000);
  if (Math.abs(mins) < 60) return rtf.format(-mins, "minute");
  const hours = Math.round(mins / 60);
  if (Math.abs(hours) < 24) return rtf.format(-hours, "hour");
  const days = Math.round(hours / 24);
  return rtf.format(-days, "day");
}

export function shortHash(hash: string | null, size = 6): string {
  if (!hash) return "-";
  if (hash.length <= size * 2 + 2) return hash;
  return `${hash.slice(0, size + 2)}…${hash.slice(-size)}`;
}
