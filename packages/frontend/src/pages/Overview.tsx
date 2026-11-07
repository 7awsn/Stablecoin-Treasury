import { useNavigate } from "react-router-dom";
import { useI18n } from "@/i18n";
import { useApi } from "@/lib/api";
import { formatDate, formatNumber, formatPercent, formatUsd, relativeTime } from "@/lib/format";
import {
  Card,
  EmptyState,
  ErrorState,
  LoadingBlock,
  PageHeader,
  PanelHeader,
  ProvenanceTag,
  SeverityBadge,
  Stat,
} from "@/components/ui";
import { AreaTrend, CHART_COLORS, Donut, FlowsBars, Legend } from "@/components/charts";
import type {
  AlertDTO,
  AssetExposureDTO,
  MarketDataDTO,
  MoneyDTO,
  OverviewMetricsDTO,
} from "@treasury/shared";

interface NetDist {
  network: string;
  totalUsd: { amount: string };
  share: number;
}
interface Series {
  points: { date: string; value: string }[];
  provenance: { kind: string; source: string; asOf: string };
}
interface Flows {
  points: { date: string; inflow: string; outflow: string }[];
}

export function Overview() {
  const { t, locale } = useI18n();
  const nav = useNavigate();

  const metrics = useApi<OverviewMetricsDTO>("/overview");
  const exposures = useApi<AssetExposureDTO[]>("/treasury/exposures");
  const networks = useApi<NetDist[]>("/treasury/distribution/networks");
  const patrimony = useApi<Series>("/treasury/series/patrimony");
  const flows = useApi<Flows>("/treasury/series/flows");
  const alerts = useApi<AlertDTO[]>("/alerts?acknowledged=false");
  const market = useApi<MarketDataDTO[]>("/market/stablecoins");

  if (metrics.error) return <ErrorState message={metrics.error.message} onRetry={metrics.reload} />;
  if (!metrics.data) return <LoadingBlock />;

  const m = metrics.data;
  // Headline KPIs use compact notation so they never overflow a tile and read
  // the same length in any locale (e.g. "US$ 1,05 mi" / "$1.05M").
  const usd = (x: MoneyDTO) => formatUsd(x, locale, true);
  const shortDate = (iso: string) =>
    new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }).format(new Date(iso));

  return (
    <div>
      <PageHeader eyebrow={`${t("sections.operations")} · 01`} title={t("overview.title")} subtitle={t("overview.subtitle")} />

      {/* Primary metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat index="01" label={t("overview.totalAssets")} value={usd(m.totalAssets)} accent="brand" onClick={() => nav("/treasury")} />
        <Stat index="02" label={t("overview.available")} value={usd(m.available)} accent="positive" onClick={() => nav("/liquidity")} />
        <Stat index="03" label={t("overview.inTransit")} value={usd(m.inTransit)} accent="warning" onClick={() => nav("/transactions")} />
        <Stat
          index="04"
          label={t("overview.pending")}
          value={formatNumber(m.pendingTransactions, locale)}
          sub={`${t("overview.lastRecon")}: ${m.lastReconciliationAt ? relativeTime(m.lastReconciliationAt, locale) : "-"}`}
          onClick={() => nav("/transactions")}
        />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat index="05" label={t("overview.totalInflow")} value={usd(m.totalInflow)} accent="positive" />
        <Stat index="06" label={t("overview.totalOutflow")} value={usd(m.totalOutflow)} accent="negative" />
        <Stat index="07" label={t("overview.wallets")} value={formatNumber(m.walletCount, locale)} onClick={() => nav("/wallets")} />
        <Stat index="08" label={t("overview.networks")} value={formatNumber(m.networkCount, locale)} />
      </div>

      {/* Charts */}
      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <PanelHeader
            title={t("overview.patrimony")}
            right={patrimony.data && <ProvenanceTag provenance={patrimony.data.provenance as any} />}
          />
          <div className="p-4">
            {patrimony.data ? (
              <AreaTrend
                data={patrimony.data.points.map((p) => ({ label: shortDate(p.date), value: Number(p.value) }))}
                formatter={(v) => formatUsd({ amount: String(v), currency: "USD", decimals: 2 }, locale, true)}
              />
            ) : (
              <LoadingBlock />
            )}
          </div>
        </Card>

        <Card>
          <PanelHeader title={t("overview.byStablecoin")} />
          <div className="p-4">
            {exposures.data ? (
              <>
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
              </>
            ) : (
              <LoadingBlock />
            )}
          </div>
        </Card>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <PanelHeader title={t("overview.flows")} />
          <div className="p-4">
            {flows.data ? (
              <FlowsBars
                data={flows.data.points.map((p) => ({
                  label: shortDate(p.date),
                  inflow: Number(p.inflow),
                  outflow: Number(p.outflow),
                }))}
                formatter={(v) => formatUsd({ amount: String(v), currency: "USD", decimals: 2 }, locale, true)}
              />
            ) : (
              <LoadingBlock />
            )}
          </div>
        </Card>

        <Card>
          <PanelHeader title={t("overview.byNetwork")} />
          <div className="space-y-3 p-5">
            {networks.data?.map((n, i) => (
              <div key={n.network}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="capitalize text-ink">{n.network}</span>
                  <span className="text-muted tnum">
                    {formatUsd({ amount: n.totalUsd.amount, currency: "USD", decimals: 2 }, locale, true)} ·{" "}
                    {formatPercent(n.share, locale)}
                  </span>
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

      {/* Alerts + live market */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <PanelHeader title={t("overview.alerts")} right={<button className="btn" onClick={() => nav("/liquidity")}>{t("common.details")}</button>} />
          <div className="divide-y divide-line">
            {alerts.data && alerts.data.length === 0 && <EmptyState message={t("overview.noAlerts")} />}
            {alerts.data?.slice(0, 5).map((a) => (
              <div key={a.id} className="flex items-start gap-3 px-5 py-3">
                <SeverityBadge severity={a.severity} />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-ink-strong">{a.title}</div>
                  <div className="truncate text-xs text-muted">{a.description}</div>
                </div>
                <div className="text-2xs text-faint">{relativeTime(a.createdAt, locale)}</div>
              </div>
            )) ?? <LoadingBlock />}
          </div>
        </Card>

        <Card>
          <PanelHeader
            title={t("overview.market")}
            right={market.data?.[0] && <ProvenanceTag provenance={market.data[0].provenance} />}
          />
          <div className="divide-y divide-line">
            {market.data?.map((md) => (
              <div key={md.asset} className="px-5 py-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-ink-strong">{md.asset}</span>
                  <span className="text-sm text-ink tnum">
                    {md.priceUsd != null ? `$${md.priceUsd.toFixed(4)}` : "-"}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center justify-between text-xs text-muted">
                  <span>Mkt cap</span>
                  <span className="tnum">
                    {md.marketCapUsd != null
                      ? formatUsd({ amount: String(md.marketCapUsd), currency: "USD", decimals: 2 }, locale, true)
                      : "-"}
                  </span>
                </div>
              </div>
            )) ?? <LoadingBlock />}
            <div className="px-5 py-2.5 text-2xs text-faint">
              {market.data?.[0] && `${t("common.lastUpdated")}: ${formatDate(market.data[0].provenance.asOf, locale)}`}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
