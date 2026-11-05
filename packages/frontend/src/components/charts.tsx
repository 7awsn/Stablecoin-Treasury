import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export const CHART_COLORS = [
  "var(--copper)",
  "var(--navy)",
  "var(--positive)",
  "var(--violet)",
  "var(--brand)",
  "var(--warning)",
];

const axisTick = { fontSize: 10, fill: "var(--faint)", fontFamily: "'JetBrains Mono', monospace" };
const gridStroke = "var(--border)";

function TooltipBox({ active, payload, label, formatter }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="border border-line-strong bg-surface-2 px-3 py-2 font-mono text-xs shadow-pop">
      {label && <div className="mb-1 uppercase tracking-wider text-ink-strong">{label}</div>}
      {payload.map((p: any) => (
        <div key={p.dataKey ?? p.name} className="flex items-center gap-2 text-muted tnum">
          <span className="h-2 w-2" style={{ backgroundColor: p.color ?? p.fill }} />
          <span className="text-ink">{p.name}:</span>
          <span className="text-ink-strong">{formatter ? formatter(p.value) : p.value}</span>
        </div>
      ))}
    </div>
  );
}

export function AreaTrend({
  data,
  formatter,
  height = 240,
}: {
  data: { label: string; value: number }[];
  formatter?: (v: number) => string;
  height?: number;
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
        <CartesianGrid stroke={gridStroke} strokeDasharray="2 4" vertical={false} />
        <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={{ stroke: gridStroke }} minTickGap={32} />
        <YAxis
          tick={axisTick}
          tickLine={false}
          axisLine={false}
          width={56}
          tickFormatter={(v) => (formatter ? formatter(v) : String(v))}
        />
        <Tooltip content={<TooltipBox formatter={formatter} />} cursor={{ stroke: "var(--border-strong)", strokeDasharray: "3 3" }} />
        <Area
          type="linear"
          dataKey="value"
          name="NAV"
          stroke="var(--copper)"
          strokeWidth={1.5}
          fill="var(--copper)"
          fillOpacity={0.06}
          dot={false}
          activeDot={{ r: 3, fill: "var(--copper)", stroke: "var(--bg)" }}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function FlowsBars({
  data,
  formatter,
  height = 240,
}: {
  data: { label: string; inflow: number; outflow: number }[];
  formatter?: (v: number) => string;
  height?: number;
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 0 }} barGap={2}>
        <CartesianGrid stroke={gridStroke} strokeDasharray="2 4" vertical={false} />
        <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={{ stroke: gridStroke }} minTickGap={24} />
        <YAxis
          tick={axisTick}
          tickLine={false}
          axisLine={false}
          width={56}
          tickFormatter={(v) => (formatter ? formatter(v) : String(v))}
        />
        <Tooltip content={<TooltipBox formatter={formatter} />} cursor={{ fill: "rgba(255,255,255,0.03)" }} />
        <Bar dataKey="inflow" name="Inflow" fill="var(--positive)" maxBarSize={18} />
        <Bar dataKey="outflow" name="Outflow" fill="var(--negative)" maxBarSize={18} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function Donut({
  data,
  formatter,
  height = 220,
}: {
  data: { name: string; value: number }[];
  formatter?: (v: number) => string;
  height?: number;
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <PieChart>
        <Pie
          data={data}
          dataKey="value"
          nameKey="name"
          innerRadius="64%"
          outerRadius="86%"
          paddingAngle={1}
          stroke="var(--surface)"
          strokeWidth={1}
        >
          {data.map((_, i) => (
            <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
          ))}
        </Pie>
        <Tooltip content={<TooltipBox formatter={formatter} />} />
      </PieChart>
    </ResponsiveContainer>
  );
}

export function Legend({ items }: { items: { name: string; color: string; value?: string }[] }) {
  return (
    <ul className="space-y-2 font-mono">
      {items.map((it) => (
        <li key={it.name} className="flex items-center justify-between text-xs">
          <span className="flex items-center gap-2 text-muted">
            <span className="h-2.5 w-2.5" style={{ backgroundColor: it.color }} />
            {it.name}
          </span>
          {it.value && <span className="text-ink-strong tnum">{it.value}</span>}
        </li>
      ))}
    </ul>
  );
}
