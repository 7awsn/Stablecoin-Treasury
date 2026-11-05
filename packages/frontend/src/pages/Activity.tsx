import { useState } from "react";
import { useI18n } from "@/i18n";
import { useApi } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { Card, EmptyState, ErrorState, LoadingBlock, PageHeader } from "@/components/ui";
import type { ActivityEventDTO } from "@treasury/shared";

const CATEGORIES = ["wallets", "treasury", "transactions", "liquidity", "reconciliation", "onofframp"];

const DOT: Record<string, string> = {
  info: "var(--navy)",
  warning: "var(--warning)",
  critical: "var(--negative)",
};

export function Activity() {
  const { t, locale } = useI18n();
  const [category, setCategory] = useState("");
  const events = useApi<ActivityEventDTO[]>(`/activity${category ? `?category=${category}` : ""}`);

  return (
    <div>
      <PageHeader
        title={t("activity.title")}
        subtitle={t("activity.subtitle")}
        actions={
          <select className="input capitalize" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">{t("common.all")}</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        }
      />

      {events.error ? (
        <ErrorState message={events.error.message} onRetry={events.reload} />
      ) : !events.data ? (
        <LoadingBlock />
      ) : events.data.length === 0 ? (
        <Card><EmptyState /></Card>
      ) : (
        <Card>
          <ol className="relative px-6 py-2">
            <span className="absolute inset-y-4 left-[31px] w-px bg-line" />
            {events.data.map((e) => (
              <li key={e.id} className="relative flex gap-4 py-3.5">
                <span
                  className="z-10 mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ring-4 ring-surface"
                  style={{ backgroundColor: DOT[e.severity] ?? "var(--muted)" }}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm text-ink-strong">{e.description}</span>
                    <span className="rounded border border-line bg-surface-2 px-1.5 py-0.5 text-2xs text-faint">
                      {e.type}
                    </span>
                  </div>
                  <div className="mt-0.5 text-2xs capitalize text-faint">
                    {e.category} · {formatDate(e.createdAt, locale)}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </Card>
      )}
    </div>
  );
}
