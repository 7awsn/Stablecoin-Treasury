import { useMemo, useState, type ReactNode } from "react";
import { useI18n } from "@/i18n";
import { useApi } from "@/lib/api";
import { formatDate, formatMoney, shortHash } from "@/lib/format";
import {
  Card,
  EmptyState,
  ErrorState,
  ExternalLinkIcon,
  LoadingBlock,
  PageHeader,
  ProvenanceTag,
  StatusBadge,
} from "@/components/ui";
import type { Paginated, TransactionDTO } from "@treasury/shared";

const ASSETS = ["USDC", "USDT"];
const NETWORKS = ["ethereum", "polygon", "arbitrum", "base", "tron"];
const STATUSES = ["pending", "processing", "confirmed", "failed", "reversed"];

export function Transactions() {
  const { t, locale } = useI18n();
  const [asset, setAsset] = useState("");
  const [network, setNetwork] = useState("");
  const [status, setStatus] = useState("");
  const [hash, setHash] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<TransactionDTO | null>(null);

  const query = useMemo(() => {
    const p = new URLSearchParams();
    if (asset) p.set("asset", asset);
    if (network) p.set("network", network);
    if (status) p.set("status", status);
    if (hash) p.set("hash", hash);
    p.set("page", String(page));
    p.set("pageSize", "15");
    return `/transactions?${p.toString()}`;
  }, [asset, network, status, hash, page]);

  const txs = useApi<Paginated<TransactionDTO>>(query);
  const totalPages = txs.data ? Math.max(1, Math.ceil(txs.data.total / txs.data.pageSize)) : 1;

  const reset = () => setPage(1);

  return (
    <div>
      <PageHeader title={t("transactions.title")} subtitle={t("transactions.subtitle")} />

      <Card className="mb-4">
        <div className="flex flex-wrap items-center gap-2 p-3">
          <input
            className="input min-w-[220px] flex-1"
            placeholder={t("transactions.searchHash")}
            value={hash}
            onChange={(e) => { setHash(e.target.value); reset(); }}
          />
          <Select value={asset} onChange={(v) => { setAsset(v); reset(); }} options={ASSETS} placeholder={t("common.asset")} />
          <Select value={network} onChange={(v) => { setNetwork(v); reset(); }} options={NETWORKS} placeholder={t("common.network")} capitalize />
          <Select value={status} onChange={(v) => { setStatus(v); reset(); }} options={STATUSES} placeholder={t("common.status")} />
        </div>
      </Card>

      {txs.error ? (
        <ErrorState message={txs.error.message} onRetry={txs.reload} />
      ) : !txs.data ? (
        <LoadingBlock />
      ) : txs.data.items.length === 0 ? (
        <Card><EmptyState /></Card>
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="t-table">
              <thead>
                <tr>
                  <th className="t-th">{t("common.date")}</th>
                  <th className="t-th">{t("common.asset")}</th>
                  <th className="t-th text-right">{t("common.amount")}</th>
                  <th className="t-th">{t("common.network")}</th>
                  <th className="t-th">{t("transactions.from")} → {t("transactions.to")}</th>
                  <th className="t-th">{t("common.status")}</th>
                  <th className="t-th">{t("transactions.hash")}</th>
                  <th className="t-th">{t("common.source")}</th>
                </tr>
              </thead>
              <tbody>
                {txs.data.items.map((tx) => (
                  <tr key={tx.id} className="t-row cursor-pointer" onClick={() => setSelected(tx)}>
                    <td className="t-td text-xs text-muted">{formatDate(tx.occurredAt, locale)}</td>
                    <td className="t-td">{tx.asset}</td>
                    <td className="t-td text-right tnum font-medium text-ink-strong">
                      <span className={tx.direction === "inflow" ? "text-positive" : tx.direction === "outflow" ? "text-negative" : ""}>
                        {tx.direction === "inflow" ? "+" : tx.direction === "outflow" ? "−" : ""}
                        {formatMoney(tx.amount, locale)}
                      </span>
                    </td>
                    <td className="t-td capitalize">{tx.network}</td>
                    <td className="t-td text-xs text-muted">
                      {(tx.fromLabel ?? "-")} → {(tx.toLabel ?? "-")}
                    </td>
                    <td className="t-td"><StatusBadge status={tx.status} /></td>
                    <td className="t-td font-mono text-xs">
                      {tx.explorerUrl ? (
                        <a
                          href={tx.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-copper hover:text-brand"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {shortHash(tx.hash, 5)} <ExternalLinkIcon />
                        </a>
                      ) : (
                        <span className="text-faint">-</span>
                      )}
                    </td>
                    <td className="t-td"><ProvenanceTag provenance={tx.provenance} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-line px-4 py-3 text-xs text-muted">
            <span>
              {txs.data.total} {t("common.results")}
            </span>
            <div className="flex items-center gap-2">
              <button className="btn" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>‹</button>
              <span className="tnum">{t("common.page")} {page} {t("common.of")} {totalPages}</span>
              <button className="btn" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>›</button>
            </div>
          </div>
        </Card>
      )}

      {selected && <TxDetail tx={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

function Select({
  value,
  onChange,
  options,
  placeholder,
  capitalize,
}: {
  value: string;
  onChange: (v: string) => void;
  options: string[];
  placeholder: string;
  capitalize?: boolean;
}) {
  return (
    <select className={`input ${capitalize ? "capitalize" : ""}`} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{placeholder}</option>
      {options.map((o) => (
        <option key={o} value={o}>{o}</option>
      ))}
    </select>
  );
}

function TxDetail({ tx, onClose }: { tx: TransactionDTO; onClose: () => void }) {
  const { t, locale } = useI18n();
  const rows: [string, ReactNode][] = [
    [t("common.asset"), tx.asset],
    [t("common.amount"), formatMoney(tx.amount, locale)],
    [t("common.network"), <span className="capitalize">{tx.network}</span>],
    [t("common.status"), <StatusBadge status={tx.status} />],
    [t("transactions.from"), tx.fromLabel ?? "-"],
    [t("transactions.to"), tx.toLabel ?? "-"],
    [t("common.date"), formatDate(tx.occurredAt, locale)],
    [t("common.source"), <ProvenanceTag provenance={tx.provenance} showSource />],
    [t("transactions.hash"), tx.hash ? <span className="font-mono text-xs break-all">{tx.hash}</span> : "-"],
  ];
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div className="panel w-full max-w-lg shadow-pop" onClick={(e) => e.stopPropagation()}>
        <div className="hairline flex items-center justify-between px-5 py-4">
          <span className="text-sm font-semibold text-ink-strong">{t("common.details")}</span>
          <button className="text-xs text-faint hover:text-ink" onClick={onClose}>✕</button>
        </div>
        <div className="divide-y divide-line">
          {rows.map(([k, v], i) => (
            <div key={i} className="flex items-center justify-between gap-4 px-5 py-2.5 text-sm">
              <span className="text-muted">{k}</span>
              <span className="text-right text-ink">{v}</span>
            </div>
          ))}
        </div>
        {tx.explorerUrl && (
          <div className="border-t border-line px-5 py-3">
            <a href={tx.explorerUrl} target="_blank" rel="noreferrer" className="btn w-full justify-center">
              {t("transactions.explorer")} <ExternalLinkIcon />
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
