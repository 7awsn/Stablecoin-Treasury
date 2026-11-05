import type { ReactNode } from "react";
import { useI18n } from "@/i18n";
import type { Provenance, Severity } from "@treasury/shared";

// --- Layout primitives -----------------------------------------------------

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`card ${className}`}>{children}</section>;
}

export function PanelHeader({
  title,
  right,
  subtitle,
  index,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  index?: string;
}) {
  return (
    <div className="flex items-start justify-between gap-4 px-5 py-3.5 hairline">
      <div className="flex items-center gap-3">
        {index && <span className="idx">{index}</span>}
        <div>
          <h3 className="text-sm font-semibold text-ink-strong">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
        </div>
      </div>
      {right}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
  eyebrow,
}: {
  title: string;
  subtitle: string;
  actions?: ReactNode;
  eyebrow?: string;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && (
          <div className="mb-3 flex items-center gap-2.5">
            <span className="h-px w-6 bg-copper" />
            <span className="font-mono text-2xs uppercase tracking-[0.22em] text-faint">{eyebrow}</span>
          </div>
        )}
        <h1 className="text-2xl font-semibold tracking-tight text-ink-strong">{title}</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">{subtitle}</p>
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

// --- Stat ------------------------------------------------------------------

export function Stat({
  label,
  value,
  sub,
  accent,
  index,
  onClick,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  accent?: "brand" | "positive" | "negative" | "warning" | "copper";
  index?: string;
  onClick?: () => void;
}) {
  const accentColor =
    accent === "positive"
      ? "var(--positive)"
      : accent === "negative"
        ? "var(--negative)"
        : accent === "warning"
          ? "var(--warning)"
          : accent === "brand"
            ? "var(--brand)"
            : "var(--copper)";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={`card relative px-5 py-4 text-left ${
        onClick ? "cursor-pointer transition-colors hover:border-line-strong" : "cursor-default"
      }`}
    >
      <span className="absolute inset-y-0 left-0 w-px" style={{ backgroundColor: accentColor }} />
      <div className="flex items-center justify-between gap-2">
        <span className="label">{label}</span>
        {index && <span className="idx shrink-0">{index}</span>}
      </div>
      <div className="mt-3 font-mono text-[1.35rem] font-medium leading-tight tracking-tight text-ink-strong tnum">
        {value}
      </div>
      {sub && <div className="mt-2 text-xs text-muted tnum">{sub}</div>}
    </button>
  );
}

// --- Badges ----------------------------------------------------------------

function withAlpha(color: string, alpha: number): string {
  return `color-mix(in srgb, ${color} ${alpha}%, transparent)`;
}

function Pill({ children, color }: { children: ReactNode; color: string }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-sm px-2 py-0.5 text-2xs font-medium"
      style={{ color, backgroundColor: withAlpha(color, 12) }}
    >
      <span className="h-1.5 w-1.5" style={{ backgroundColor: color }} />
      {children}
    </span>
  );
}

const STATUS_COLORS: Record<string, string> = {
  confirmed: "var(--positive)",
  completed: "var(--positive)",
  matched: "var(--positive)",
  healthy: "var(--positive)",
  processing: "var(--navy)",
  quoted: "var(--navy)",
  pending: "var(--warning)",
  created: "var(--muted)",
  warning: "var(--warning)",
  divergent: "var(--negative)",
  failed: "var(--negative)",
  breach: "var(--negative)",
  reversed: "var(--muted)",
  unidentified: "var(--brand)",
  duplicate: "var(--violet)",
  unmonitored: "var(--faint)",
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const { t } = useI18n();
  const color = STATUS_COLORS[status] ?? "var(--muted)";
  const text = label ?? t(`status.${status}`);
  return <Pill color={color}>{text === `status.${status}` ? status : text}</Pill>;
}

export function SeverityBadge({ severity }: { severity: Severity }) {
  const { t } = useI18n();
  const color =
    severity === "critical" ? "var(--negative)" : severity === "warning" ? "var(--warning)" : "var(--navy)";
  return <Pill color={color}>{t(`severity.${severity}`)}</Pill>;
}

const PROV_COLOR: Record<string, string> = {
  real: "var(--positive)",
  simulated: "var(--violet)",
  derived: "var(--copper)",
};

export function ProvenanceTag({ provenance, showSource = false }: { provenance: Provenance; showSource?: boolean }) {
  const { t } = useI18n();
  const color = PROV_COLOR[provenance.kind] ?? "var(--muted)";
  return (
    <span
      className="inline-flex items-center gap-1.5 text-2xs text-muted"
      title={`${provenance.source}${provenance.stale ? " · stale" : ""} · ${provenance.asOf}`}
    >
      <span className="h-1.5 w-1.5" style={{ backgroundColor: color }} />
      <span style={{ color }}>{t(`provenance.${provenance.kind}`)}</span>
      {showSource && <span className="text-faint">· {provenance.source}</span>}
      {provenance.stale && <span className="text-warning">· stale</span>}
    </span>
  );
}

// --- Async states ----------------------------------------------------------

export function Spinner() {
  return <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border border-line-strong border-t-copper" />;
}

export function LoadingBlock({ label }: { label?: string }) {
  const { t } = useI18n();
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-sm text-muted">
      <Spinner /> {label ?? t("common.loading")}
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse bg-surface-3 ${className}`} />;
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
      <div className="text-sm font-medium text-negative">{t("common.error")}</div>
      <div className="max-w-md text-xs text-muted">{message}</div>
      {onRetry && (
        <button className="btn mt-1" onClick={onRetry}>
          {t("common.retry")}
        </button>
      )}
    </div>
  );
}

export function EmptyState({ message }: { message?: string }) {
  const { t } = useI18n();
  return <div className="py-14 text-center text-sm text-muted">{message ?? t("common.empty")}</div>;
}

export function ExternalLinkIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M7 17 17 7M8 7h9v9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
