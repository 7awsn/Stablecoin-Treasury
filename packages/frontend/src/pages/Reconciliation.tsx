import { useEffect, useState } from "react";
import { useI18n } from "@/i18n";
import { apiPost, useApi } from "@/lib/api";
import { formatDate, formatMoney, formatUsd } from "@/lib/format";
import {
  Card,
  ErrorState,
  LoadingBlock,
  PageHeader,
  PanelHeader,
  ProvenanceTag,
  Spinner,
  StatusBadge,
} from "@/components/ui";
import type { ReconciliationRunDTO } from "@treasury/shared";

export function Reconciliation() {
  const { t, locale } = useI18n();
  const runs = useApi<ReconciliationRunDTO[]>("/reconciliation/runs");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!selectedId && runs.data && runs.data.length > 0) setSelectedId(runs.data[0]!.id);
  }, [runs.data, selectedId]);

  const detail = useApi<ReconciliationRunDTO>(selectedId ? `/reconciliation/runs/${selectedId}` : null);

  async function run() {
    setRunning(true);
    try {
      const created = await apiPost<ReconciliationRunDTO>("/reconciliation/run");
      runs.reload();
      setSelectedId(created.id);
    } finally {
      setRunning(false);
    }
  }

  const statusKey = (s: string) => t(`reconciliation.${s}`);

  return (
    <div>
      <PageHeader
        title={t("reconciliation.title")}
        subtitle={t("reconciliation.subtitle")}
        actions={
          <button className="btn btn-primary" onClick={run} disabled={running}>
            {running ? <Spinner /> : null} {t("reconciliation.run")}
          </button>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
        <Card className="lg:col-span-1">
          <PanelHeader title={t("reconciliation.runs")} />
          <div className="max-h-[520px] divide-y divide-line overflow-y-auto">
            {!runs.data ? (
              <LoadingBlock />
            ) : (
              runs.data.map((r) => (
                <button
                  key={r.id}
                  onClick={() => setSelectedId(r.id)}
                  className={`block w-full px-5 py-3 text-left transition-colors hover:bg-surface-2 ${selectedId === r.id ? "bg-surface-2" : ""}`}
                >
                  <div className="text-xs font-medium text-ink">{formatDate(r.startedAt, locale)}</div>
                  <div className="mt-1 flex gap-2 text-2xs">
                    <span className="text-positive">{r.matched} ✓</span>
                    {r.divergent > 0 && <span className="text-negative">{r.divergent} ≠</span>}
                    {r.pending > 0 && <span className="text-warning">{r.pending} …</span>}
                  </div>
                </button>
              ))
            )}
          </div>
        </Card>

        <div className="space-y-4 lg:col-span-3">
          {detail.error ? (
            <ErrorState message={detail.error.message} onRetry={detail.reload} />
          ) : !detail.data ? (
            <Card><LoadingBlock /></Card>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <Summary label={t("reconciliation.matched")} value={detail.data.matched} color="var(--positive)" />
                <Summary label={t("reconciliation.divergent")} value={detail.data.divergent} color="var(--negative)" />
                <Summary label={t("reconciliation.pending")} value={detail.data.pending} color="var(--warning)" />
                <Summary label={t("reconciliation.unidentified")} value={detail.data.unidentified} color="var(--brand)" />
                <Summary label={t("reconciliation.duplicate")} value={detail.data.duplicate} color="var(--violet)" />
                <Summary
                  label={t("reconciliation.totalDiff")}
                  value={formatUsd(detail.data.totalAbsoluteDifference, locale, true)}
                  color="var(--copper)"
                  small
                />
              </div>

              <Card>
                <PanelHeader
                  title={t("reconciliation.lines")}
                  right={<ProvenanceTag provenance={detail.data.externalSource} showSource />}
                />
                <div className="overflow-x-auto">
                  <table className="t-table">
                    <thead>
                      <tr>
                        <th className="t-th">{t("common.wallet")}</th>
                        <th className="t-th">{t("common.asset")}</th>
                        <th className="t-th text-right">{t("reconciliation.internal")}</th>
                        <th className="t-th text-right">{t("reconciliation.external")}</th>
                        <th className="t-th text-right">{t("reconciliation.difference")}</th>
                        <th className="t-th">{t("common.status")}</th>
                        <th className="t-th">{t("reconciliation.note")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.data.lines?.map((l, i) => (
                        <tr key={i} className="t-row">
                          <td className="t-td max-w-[180px] truncate text-ink-strong">{l.walletLabel}</td>
                          <td className="t-td">{l.asset}</td>
                          <td className="t-td text-right tnum">{formatMoney(l.internalBalance, locale)}</td>
                          <td className="t-td text-right tnum">{formatMoney(l.externalBalance, locale)}</td>
                          <td className="t-td text-right tnum">
                            <span className={Number(l.difference.amount) !== 0 ? "text-negative" : "text-muted"}>
                              {formatMoney(l.difference, locale)}
                            </span>
                          </td>
                          <td className="t-td"><StatusBadge status={l.status} label={statusKey(l.status)} /></td>
                          <td className="t-td max-w-[220px] truncate text-xs text-muted">{l.note ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Summary({ label, value, color, small }: { label: string; value: number | string; color: string; small?: boolean }) {
  return (
    <div className="card px-4 py-3">
      <div className="label">{label}</div>
      <div className={`mt-1 font-semibold tnum ${small ? "text-sm" : "text-xl"}`} style={{ color }}>
        {value}
      </div>
    </div>
  );
}
