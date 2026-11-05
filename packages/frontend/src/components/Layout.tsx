import { NavLink, Outlet } from "react-router-dom";
import { useI18n } from "@/i18n";
import type { Lang } from "@/i18n/dictionaries";

function NavItem({ to, index, label }: { to: string; index: string; label: string }) {
  return (
    <NavLink
      to={to}
      end={to === "/"}
      className={({ isActive }) =>
        `relative flex items-center gap-3 px-3 py-2 text-sm transition-colors ${
          isActive ? "bg-surface-3 text-ink-strong" : "text-muted hover:bg-surface-2 hover:text-ink"
        }`
      }
    >
      {({ isActive }) => (
        <>
          {isActive && <span className="absolute inset-y-1.5 left-0 w-px bg-copper" />}
          <span className={`font-mono text-2xs tracking-widest ${isActive ? "text-copper" : "text-faint"}`}>
            {index}
          </span>
          {label}
        </>
      )}
    </NavLink>
  );
}

function LanguageSwitcher() {
  const { lang, setLang } = useI18n();
  const langs: Lang[] = ["pt", "en"];
  return (
    <div className="inline-flex items-center border border-line bg-surface-2 text-xs">
      {langs.map((l, i) => (
        <button
          key={l}
          onClick={() => setLang(l)}
          className={`px-2.5 py-1 font-medium uppercase transition-colors ${i === 0 ? "border-r border-line" : ""} ${
            lang === l ? "bg-surface-3 text-ink-strong" : "text-faint hover:text-ink"
          }`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-2.5 px-2">
      <div className="flex h-7 w-7 items-center justify-center border border-copper text-xs font-bold text-copper">
        S
      </div>
      <div className="leading-tight">
        <div className="text-sm font-semibold text-ink-strong">Stablecoin</div>
        <div className="label !tracking-[0.22em]">Treasury</div>
      </div>
    </div>
  );
}

export function Layout() {
  const { t } = useI18n();
  const groups: { section: string; items: { to: string; index: string; name: string }[] }[] = [
    {
      section: t("sections.operations"),
      items: [
        { to: "/", index: "01", name: "overview" },
        { to: "/treasury", index: "02", name: "treasury" },
        { to: "/liquidity", index: "03", name: "liquidity" },
      ],
    },
    {
      section: t("sections.infrastructure"),
      items: [
        { to: "/wallets", index: "04", name: "wallets" },
        { to: "/transactions", index: "05", name: "transactions" },
      ],
    },
    {
      section: t("sections.finance"),
      items: [
        { to: "/reconciliation", index: "06", name: "reconciliation" },
        { to: "/onofframp", index: "07", name: "onofframp" },
        { to: "/activity", index: "08", name: "activity" },
      ],
    },
  ];

  return (
    <div className="flex min-h-screen">
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-line bg-surface md:flex">
        <div className="flex h-16 items-center border-b border-line">
          <Brand />
        </div>
        <nav className="flex-1 space-y-7 overflow-y-auto px-3 py-6">
          {groups.map((g) => (
            <div key={g.section}>
              <div className="px-3 pb-2.5">
                <span className="label">{g.section}</span>
              </div>
              <div className="space-y-0.5">
                {g.items.map((it) => (
                  <NavItem key={it.to} to={it.to} index={it.index} label={t(`nav.${it.name}`)} />
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="border-t border-line p-4 text-2xs text-faint">
          <div className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 bg-positive" /> Demo environment
          </div>
          <div className="mt-1.5">v0.1.0 · MVP</div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col md:pl-64">
        <header className="sticky top-0 z-10 flex h-16 items-center justify-between gap-4 border-b border-line bg-bg/85 px-5 backdrop-blur-sm md:px-8">
          <div className="text-xs text-muted">
            <span className="hidden sm:inline">USDC · USDT · 5 networks</span>
          </div>
          <LanguageSwitcher />
        </header>
        <main className="flex-1 px-5 py-6 md:px-8 md:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
