import { useState } from "react";
import { useI18n } from "@/i18n";
import { apiPost, useApi, ApiError } from "@/lib/api";
import { formatDate, formatMoney } from "@/lib/format";
import {
  Card,
  EmptyState,
  LoadingBlock,
  PageHeader,
  PanelHeader,
  ProvenanceTag,
  Spinner,
  StatusBadge,
} from "@/components/ui";
import type { ConversionDTO, ConversionQuoteDTO, ConversionStatus } from "@treasury/shared";

const CURRENCIES = ["BRL", "USD", "EUR", "USDC", "USDT"];
const FLOW: ConversionStatus[] = ["created", "quoted", "processing", "completed"];
const NEXT: Record<string, ConversionStatus | null> = {
  quoted: "processing",
  processing: "completed",
};

export function OnOffRamp() {
  const { t, locale } = useI18n();
  const conversions = useApi<ConversionDTO[]>("/conversions");
  const [from, setFrom] = useState("BRL");
  const [to, setTo] = useState("USDC");
  const [amount, setAmount] = useState("50000");
  const [quote, setQuote] = useState<ConversionQuoteDTO | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function getQuote() {
    setBusy(true);
    setError(null);
    try {
      const q = await apiPost<ConversionQuoteDTO>("/conversions/quote", { fromCurrency: from, toCurrency: to, amount });
      setQuote(q);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : String(e));
      setQuote(null);
    } finally {
      setBusy(false);
    }
  }

  async function create() {
    setBusy(true);
    try {
      await apiPost("/conversions", { fromCurrency: from, toCurrency: to, amount });
      setQuote(null);
      conversions.reload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader title={t("onofframp.title")} subtitle={t("onofframp.subtitle")} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <PanelHeader title={t("onofframp.new")} />
          <div className="space-y-4 p-5">
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <div className="label mb-1.5">{t("onofframp.from")}</div>
                <select className="input w-full" value={from} onChange={(e) => setFrom(e.target.value)}>
                  {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
                </select>
              </label>
              <label className="block">
                <div className="label mb-1.5">{t("onofframp.to")}</div>
                <select className="input w-full" value={to} onChange={(e) => setTo(e.target.value)}>
                  {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
                </select>
              </label>
            </div>
            <label className="block">
              <div className="label mb-1.5">{t("onofframp.amount")}</div>
              <input className="input w-full tnum" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
            </label>
            {error && <div className="text-xs text-negative">{error}</div>}
            <div className="flex gap-2">
              <button className="btn flex-1" onClick={getQuote} disabled={busy}>
                {busy && !quote ? <Spinner /> : null} {t("onofframp.getQuote")}
              </button>
              <button className="btn btn-primary flex-1" onClick={create} disabled={busy || !quote}>
                {t("onofframp.create")}
              </button>
            </div>
          </div>
        </Card>

        <Card className="lg:col-span-2">
          <PanelHeader
            title={t("onofframp.quote")}
            right={quote && <ProvenanceTag provenance={quote.rateProvenance} showSource />}
          />
          {!quote ? (
            <EmptyState message={t("common.empty")} />
          ) : (
            <div className="p-5">
              <div className="flex items-end justify-between rounded-lg border border-line bg-surface-2 px-5 py-4">
                <div>
                  <div className="label">{t("onofframp.from")}</div>
                  <div className="mt-1 text-lg font-semibold text-ink-strong tnum">{formatMoney(quote.fromAmount, locale)}</div>
                </div>
                <div className="px-3 text-faint">→</div>
                <div className="text-right">
                  <div className="label">{t("onofframp.estimated")}</div>
                  <div className="mt-1 text-lg font-semibold text-positive tnum">{formatMoney(quote.estimatedReceived, locale)}</div>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-x-8 gap-y-2.5 text-sm sm:grid-cols-3">
                <Row label={t("onofframp.referenceRate")} value={quote.referenceRate} />
                <Row label={t("common.spread")} value={`${(Number(quote.spread) * 100).toFixed(2)}%`} />
                <Row label={t("onofframp.effectiveRate")} value={quote.effectiveRate} />
                <Row label={t("common.fees")} value={formatMoney(quote.fees, locale)} />
                <Row label={t("common.provider")} value={quote.provider} />
                <Row label={t("common.lastUpdated")} value={formatDate(quote.expiresAt, locale)} />
              </div>
            </div>
          )}
        </Card>
      </div>

      <Card className="mt-4">
        <PanelHeader title={t("onofframp.history")} />
        {!conversions.data ? (
          <LoadingBlock />
        ) : conversions.data.length === 0 ? (
          <EmptyState />
        ) : (
          <div className="divide-y divide-line">
            {conversions.data.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                <div className="min-w-[200px] flex-1">
                  <div className="text-sm font-medium text-ink-strong tnum">
                    {formatMoney(c.quote.fromAmount, locale)} → {formatMoney(c.quote.estimatedReceived, locale)}
                  </div>
                  <div className="text-2xs text-faint">{formatDate(c.createdAt, locale)} · {c.provider}</div>
                </div>
                <Flow status={c.status} />
                <StatusBadge status={c.status} />
                {NEXT[c.status] && (
                  <button
                    className="btn"
                    onClick={async () => {
                      await apiPost(`/conversions/${c.id}/advance`, { status: NEXT[c.status] });
                      conversions.reload();
                    }}
                  >
                    → {t(`status.${NEXT[c.status]}`)}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between border-b border-line pb-2 sm:block sm:border-0 sm:pb-0">
      <div className="label">{label}</div>
      <div className="mt-0.5 text-ink tnum">{value}</div>
    </div>
  );
}

function Flow({ status }: { status: ConversionStatus }) {
  const failed = status === "failed";
  const currentIdx = FLOW.indexOf(status);
  return (
    <div className="flex items-center gap-1.5">
      {FLOW.map((s, i) => {
        const done = !failed && currentIdx >= i;
        return (
          <span
            key={s}
            className="h-1.5 w-6 rounded-full"
            style={{ backgroundColor: failed ? "var(--negative)" : done ? "var(--positive)" : "var(--surface-3)" }}
            title={s}
          />
        );
      })}
    </div>
  );
}
