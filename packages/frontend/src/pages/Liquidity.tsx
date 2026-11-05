import { useState } from "react";
import { useI18n } from "@/i18n";
import { apiPost, useApi } from "@/lib/api";
import { formatMoney, relativeTime } from "@/lib/format";
import {
  Card,
  EmptyState,
  ErrorState,
  LoadingBlock,
  PageHeader,
  PanelHeader,
  SeverityBadge,
  Spinner,
  StatusBadge,
} from "@/components/ui";
import type { AlertDTO, LiquidityPolicyDTO, LiquidityPositionDTO } from "@treasury/shared";

export function Liquidity() {
  const { t, locale } = useI18n();
  const positions = useApi<LiquidityPositionDTO[]>("/liquidity/positions");
  const alerts = useApi<AlertDTO[]>("/alerts");
  const policies = useApi<LiquidityPolicyDTO[]>("/liquidity/policies");
  const [refreshing, setRefreshing] = useState(false);

  async function refresh() {
    setRefreshing(true);
    try {
      await apiPost("/alerts/refresh");
      alerts.reload();
      positions.reload();
    } finally {
      setRefreshing(false);
    }
  }

  const statusLabel = (s: string) => t(`liquidity.${s}`);

  return (
    <div>
      <PageHeader
        title={t("liquidity.title")}
        subtitle={t("liquidity.subtitle")}
        actions={
          <button className="btn" onClick={refresh} disabled={refreshing}>
            {refreshing ? <Spinner /> : null} {t("common.refresh")}
          </button>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card>
            <PanelHeader title={t("liquidity.positions")} />
            {positions.error ? (
              <ErrorState message={positions.error.message} onRetry={positions.reload} />
            ) : !positions.data ? (
              <LoadingBlock />
            ) : (
              <div className="overflow-x-auto">
                <table className="t-table">
                  <thead>
                    <tr>
                      <th className="t-th">{t("common.asset")}</th>
                      <th className="t-th">{t("common.network")}</th>
                      <th className="t-th text-right">{t("common.available")}</th>
                      <th className="t-th text-right">{t("liquidity.minimum")}</th>
                      <th className="t-th text-right">{t("liquidity.headroom")}</th>
                      <th className="t-th">{t("liquidity.coverage")}</th>
                      <th className="t-th">{t("common.status")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {positions.data.map((p) => (
                      <tr key={`${p.asset}-${p.network}`} className="t-row">
                        <td className="t-td">{p.asset}</td>
                        <td className="t-td capitalize">{p.network}</td>
                        <td className="t-td text-right tnum">{formatMoney(p.available, locale)}</td>
                        <td className="t-td text-right tnum text-muted">{p.minimum ? formatMoney(p.minimum, locale) : "—"}</td>
                        <td className="t-td text-right tnum">
                          {p.headroom ? (
                            <span className={Number(p.headroom.amount) < 0 ? "text-negative" : "text-positive"}>
                              {formatMoney(p.headroom, locale)}
                            </span>
                          ) : "—"}
                        </td>
                        <td className="t-td w-32">
                          {p.coverageRatio != null ? (
                            <div className="flex items-center gap-2">
                              <div className="h-1.5 w-16 overflow-hidden rounded-full bg-surface-3">
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${Math.min(100, p.coverageRatio * 50)}%`,
                                    backgroundColor:
                                      p.status === "breach" ? "var(--negative)" : p.status === "warning" ? "var(--warning)" : "var(--positive)",
                                  }}
                                />
                              </div>
                              <span className="text-xs text-muted tnum">{p.coverageRatio.toFixed(2)}×</span>
                            </div>
                          ) : "—"}
                        </td>
                        <td className="t-td"><StatusBadge status={p.status} label={statusLabel(p.status)} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card className="mt-4">
            <PanelHeader title={t("liquidity.policies")} />
            {!policies.data ? (
              <LoadingBlock />
            ) : (
              <div className="overflow-x-auto">
                <table className="t-table">
                  <thead>
                    <tr>
                      <th className="t-th">{t("common.asset")}</th>
                      <th className="t-th">{t("common.network")}</th>
                      <th className="t-th text-right">{t("liquidity.minimum")}</th>
                      <th className="t-th text-right">Buffer</th>
                    </tr>
                  </thead>
                  <tbody>
                    {policies.data.map((p) => (
                      <tr key={p.id} className="t-row">
                        <td className="t-td">{p.asset}</td>
                        <td className="t-td capitalize">{p.network}</td>
                        <td className="t-td text-right tnum">{formatMoney(p.minimum, locale)}</td>
                        <td className="t-td text-right tnum text-muted">{formatMoney(p.warningBuffer, locale)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        <Card>
          <PanelHeader title={t("overview.alerts")} />
          <div className="divide-y divide-line">
            {!alerts.data ? (
              <LoadingBlock />
            ) : alerts.data.length === 0 ? (
              <EmptyState message={t("overview.noAlerts")} />
            ) : (
              alerts.data.map((a) => (
                <div key={a.id} className="px-5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <SeverityBadge severity={a.severity} />
                    {!a.acknowledged && (
                      <button
                        className="text-2xs text-faint hover:text-ink"
                        onClick={async () => {
                          await apiPost(`/alerts/${a.id}/acknowledge`);
                          alerts.reload();
                        }}
                      >
                        {t("common.acknowledge")}
                      </button>
                    )}
                  </div>
                  <div className="mt-1.5 text-sm font-medium text-ink-strong">{a.title}</div>
                  <div className="text-xs text-muted">{a.description}</div>
                  <div className="mt-1 text-2xs text-faint">{relativeTime(a.createdAt, locale)}</div>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
