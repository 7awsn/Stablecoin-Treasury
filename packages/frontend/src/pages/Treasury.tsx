import { useI18n } from "@/i18n";
import { useApi } from "@/lib/api";
import { formatMoney, formatPercent, formatUsd } from "@/lib/format";
import { Card, ErrorState, LoadingBlock, PageHeader, PanelHeader, ProvenanceTag } from "@/components/ui";
import { CHART_COLORS, Donut, Legend } from "@/components/charts";
import { derived } from "@treasury/shared";
import type { AssetExposureDTO } from "@treasury/shared";

interface NetDist {
  network: string;
  totalUsd: { amount: string; currency: string; decimals: number };
  share: number;
}

export function Treasury() {
  const { t, locale } = useI18n();
  const exposures = useApi<AssetExposureDTO[]>("/treasury/exposures");
  const networks = useApi<NetDist[]>("/treasury/distribution/networks");

  if (exposures.error) return <ErrorState message={exposures.error.message} onRetry={exposures.reload} />;
  if (!exposures.data) return <LoadingBlock />;

  return (
    <div>
      <PageHeader
        title={t("treasury.title")}
        subtitle={t("treasury.subtitle")}
        actions={<ProvenanceTag provenance={derived("Internal Ledger")} />}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {exposures.data.map((e) => (
            <Card key={e.asset}>
              <PanelHeader
                title={`${e.asset} · ${t("treasury.positions")}`}
                right={
                  <div className="text-right">
                    <div className="text-sm font-semibold text-ink-strong tnum">{formatMoney(e.total, locale)}</div>
                    <div className="text-2xs text-faint">{formatPercent(e.share, locale)} {t("common.share").toLowerCase()}</div>
                  </div>
                }
              />
              <div className="overflow-x-auto">
                <table className="t-table">
                  <thead>
                    <tr>
                      <th className="t-th">{t("common.network")}</th>
                      <th className="t-th text-right">{t("common.balance")}</th>
                      <th className="t-th text-right">{t("common.available")}</th>
                      <th className="t-th text-right">{t("common.inTransit")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {e.byNetwork.map((p) => (
                      <tr key={p.network} className="t-row">
                        <td className="t-td capitalize">{p.network}</td>
                        <td className="t-td text-right tnum">{formatMoney(p.balance, locale)}</td>
                        <td className="t-td text-right tnum text-positive">{formatMoney(p.available, locale)}</td>
                        <td className="t-td text-right tnum text-warning">
                          {Number(p.inTransit.amount) > 0 ? formatMoney(p.inTransit, locale) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ))}
        </div>

        <div className="space-y-4">
          <Card>
            <PanelHeader title={t("treasury.exposure")} />
            <div className="p-4">
              <Donut
                data={exposures.data.map((e) => ({ name: e.asset, value: Number(e.total.amount) }))}
                formatter={(v) => formatUsd({ amount: String(v), currency: "USD", decimals: 2 }, locale, true)}
              />
              <div className="mt-4">
                <Legend
                  items={exposures.data.map((e, i) => ({
                    name: e.asset,
                    color: CHART_COLORS[i % CHART_COLORS.length]!,
                    value: formatPercent(e.share, locale),
                  }))}
                />
              </div>
            </div>
          </Card>

          <Card>
            <PanelHeader title={t("treasury.concentration")} />
            <div className="space-y-3 p-5">
              {networks.data?.map((n, i) => (
                <div key={n.network}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="capitalize text-ink">{n.network}</span>
                    <span className="text-muted tnum">{formatPercent(n.share, locale)}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${Math.max(2, n.share * 100)}%`, backgroundColor: CHART_COLORS[i % CHART_COLORS.length] }}
                    />
                  </div>
                </div>
              )) ?? <LoadingBlock />}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
