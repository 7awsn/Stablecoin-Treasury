import { useState, type ReactNode } from "react";
import { useI18n } from "@/i18n";
import { apiPost, useApi, ApiError } from "@/lib/api";
import { formatDate, formatMoney, shortHash } from "@/lib/format";
import { Card, ErrorState, LoadingBlock, PageHeader, StatusBadge } from "@/components/ui";
import type { WalletDTO } from "@treasury/shared";

const NETWORKS = ["ethereum", "polygon", "arbitrum", "base", "tron"] as const;
const ASSETS = ["USDC", "USDT"] as const;

export function Wallets() {
  const { t, locale } = useI18n();
  const wallets = useApi<WalletDTO[]>("/wallets");
  const [open, setOpen] = useState(false);

  return (
    <div>
      <PageHeader
        title={t("wallets.title")}
        subtitle={t("wallets.subtitle")}
        actions={
          <button className="btn btn-primary" onClick={() => setOpen(true)}>
            {t("wallets.add")}
          </button>
        }
      />

      {wallets.error ? (
        <ErrorState message={wallets.error.message} onRetry={wallets.reload} />
      ) : !wallets.data ? (
        <LoadingBlock />
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="t-table">
              <thead>
                <tr>
                  <th className="t-th">{t("wallets.label")}</th>
                  <th className="t-th">{t("common.asset")}</th>
                  <th className="t-th">{t("common.network")}</th>
                  <th className="t-th">{t("wallets.address")}</th>
                  <th className="t-th text-right">{t("common.balance")}</th>
                  <th className="t-th text-right">{t("common.available")}</th>
                  <th className="t-th">{t("common.status")}</th>
                  <th className="t-th">{t("common.lastUpdated")}</th>
                  <th className="t-th" />
                </tr>
              </thead>
              <tbody>
                {wallets.data.map((w) => (
                  <tr key={w.id} className="t-row">
                    <td className="t-td font-medium text-ink-strong">{w.label}</td>
                    <td className="t-td">{w.asset}</td>
                    <td className="t-td capitalize">{w.network}</td>
                    <td className="t-td font-mono text-xs text-muted">{shortHash(w.address, 5)}</td>
                    <td className="t-td text-right tnum">{formatMoney(w.balance, locale)}</td>
                    <td className="t-td text-right tnum text-positive">{formatMoney(w.available, locale)}</td>
                    <td className="t-td">
                      <StatusBadge
                        status={w.monitored ? "confirmed" : "reversed"}
                        label={w.monitored ? t("wallets.monitored") : t("wallets.deactivate")}
                      />
                    </td>
                    <td className="t-td text-xs text-muted">{formatDate(w.lastSyncedAt, locale)}</td>
                    <td className="t-td text-right">
                      {w.monitored && (
                        <button
                          className="text-xs text-faint hover:text-negative"
                          onClick={async () => {
                            await apiPost(`/wallets/${w.id}/deactivate`);
                            wallets.reload();
                          }}
                        >
                          {t("wallets.deactivate")}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {open && (
        <WalletModal
          onClose={() => setOpen(false)}
          onCreated={() => {
            setOpen(false);
            wallets.reload();
          }}
        />
      )}
    </div>
  );
}

function WalletModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const { t } = useI18n();
  const [label, setLabel] = useState("");
  const [address, setAddress] = useState("");
  const [network, setNetwork] = useState<(typeof NETWORKS)[number]>("ethereum");
  const [asset, setAsset] = useState<(typeof ASSETS)[number]>("USDC");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await apiPost("/wallets", { label, address, network, asset, monitored: true });
      onCreated();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div className="panel w-full max-w-md shadow-pop" onClick={(e) => e.stopPropagation()}>
        <div className="hairline px-5 py-4 text-sm font-semibold text-ink-strong">{t("wallets.create")}</div>
        <div className="space-y-4 p-5">
          <Field label={t("wallets.label")}>
            <input className="input w-full" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Treasury · Ethereum (USDC)" />
          </Field>
          <Field label={t("wallets.address")}>
            <input className="input w-full font-mono text-xs" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="0x…" />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label={t("common.network")}>
              <select className="input w-full capitalize" value={network} onChange={(e) => setNetwork(e.target.value as typeof network)}>
                {NETWORKS.map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </Field>
            <Field label={t("common.asset")}>
              <select className="input w-full" value={asset} onChange={(e) => setAsset(e.target.value as typeof asset)}>
                {ASSETS.map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            </Field>
          </div>
          {error && <div className="text-xs text-negative">{error}</div>}
        </div>
        <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
          <button className="btn" onClick={onClose}>{t("common.close")}</button>
          <button className="btn btn-primary" disabled={busy || !label || !address} onClick={submit}>
            {t("wallets.create")}
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <div className="label mb-1.5">{label}</div>
      {children}
    </label>
  );
}
