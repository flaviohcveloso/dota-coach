"use client";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const AXIS = { stroke: "#5d6275", fontSize: 11, tickLine: false, axisLine: false } as const;
const GRID = { stroke: "#1e2230", strokeDasharray: "0", vertical: false } as const;
const TT = {
  contentStyle: { background: "#13161f", border: "1px solid #2a2f40", borderRadius: 8, fontSize: 12, color: "#e9eaf0" },
  labelStyle: { color: "#8b90a3" },
  cursor: { stroke: "#2a2f40" },
} as const;

/** Single-series sparkline of scores with win/loss dots. */
export function Sparkline({ data }: { data: Array<{ x: number; y: number; win: boolean }> }) {
  if (data.length < 2) return <div className="text-xs text-faint">Analyse at least two matches to see a trend.</div>;
  return (
    <div className="h-28">
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -24 }}>
          <CartesianGrid {...GRID} />
          <XAxis dataKey="x" hide />
          <YAxis domain={[1, 10]} {...AXIS} ticks={[1, 5, 10]} />
          <Tooltip {...TT} formatter={(v) => [Number(v).toFixed(1), "Score"]} labelFormatter={(l) => `Match ${l}`} />
          <Line
            type="monotone"
            dataKey="y"
            stroke="#f2a33a"
            strokeWidth={2}
            dot={(p: { cx?: number; cy?: number; payload?: { win: boolean }; index?: number }) => (
              <circle key={p.index} cx={p.cx} cy={p.cy} r={4} fill={p.payload?.win ? "#3ccf91" : "#f0605a"} stroke="#0d0f15" strokeWidth={2} />
            )}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** A small single-metric trend chart (one series, one axis). */
export function MetricTrend({
  title,
  data,
  format,
  color = "#f2a33a",
  lowerIsBetter,
}: {
  title: string;
  data: Array<{ label: string; value: number | null }>;
  format?: "decimal" | "int" | "pct" | "time";
  color?: string;
  lowerIsBetter?: boolean;
}) {
  const pts = data.filter((d) => d.value != null) as Array<{ label: string; value: number }>;
  const fmt = (v: number) =>
    format === "int" ? String(Math.round(v)) : format === "pct" ? `${Math.round(v)}%` : format === "time" ? `${Math.floor(v / 60)}:${String(Math.round(v % 60)).padStart(2, "0")}` : String(Math.round(v * 100) / 100);
  const first = pts[0]?.value;
  const last = pts[pts.length - 1]?.value;
  const better = first != null && last != null && last !== first ? (lowerIsBetter ? last < first : last > first) : null;
  const gid = `g-${title.replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <div className="card p-4">
      <div className="mb-2 flex items-baseline justify-between">
        <span className="text-sm font-medium">{title}</span>
        {last != null && (
          <span className="tabular text-xs text-muted">
            latest <span className="text-ink">{fmt(last)}</span>
            {better != null && pts.length > 1 && <span className={better ? "ml-1 text-good" : "ml-1 text-bad"}>{better ? "▲" : "▼"}</span>}
          </span>
        )}
      </div>
      {pts.length < 2 ? (
        <div className="grid h-28 place-items-center text-xs text-faint">Not enough data yet</div>
      ) : (
        <div className="h-28">
          <ResponsiveContainer>
            <AreaChart data={pts} margin={{ top: 6, right: 6, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={color} stopOpacity={0.25} />
                  <stop offset="100%" stopColor={color} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid {...GRID} />
              <XAxis dataKey="label" hide />
              <YAxis {...AXIS} width={44} tickFormatter={(v) => fmt(Number(v))} />
              <Tooltip {...TT} formatter={(v) => [fmt(Number(v)), title]} />
              <Area type="monotone" dataKey="value" stroke={color} strokeWidth={2} fill={`url(#${gid})`} isAnimationActive={false} dot={{ r: 3, fill: color, stroke: "#0d0f15", strokeWidth: 2 }} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

/** Lane difference vs opponent per minute (single series, diverging around 0). */
export function DiffBars({ data, dataKey, title }: { data: Array<Record<string, number>>; dataKey: string; title: string }) {
  return (
    <div>
      <div className="mb-1 text-xs text-muted">{title}</div>
      <div className="h-32">
        <ResponsiveContainer>
          <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -14 }}>
            <CartesianGrid {...GRID} />
            <XAxis dataKey="minute" {...AXIS} tickFormatter={(m) => `${m}'`} />
            <YAxis {...AXIS} width={44} />
            <ReferenceLine y={0} stroke="#2a2f40" />
            <Tooltip {...TT} cursor={{ fill: "rgba(255,255,255,0.03)" }} labelFormatter={(m) => `Minute ${m}`} formatter={(v) => [`${Number(v) > 0 ? "+" : ""}${v}`, title]} />
            <Bar dataKey={dataKey} radius={[3, 3, 3, 3]} isAnimationActive={false}>
              {data.map((d, i) => (
                <Cell key={i} fill={d[dataKey] >= 0 ? "#3ccf91" : "#f0605a"} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Team net-worth advantage over time from the player's perspective. */
export function AdvantageChart({ data }: { data: Array<{ minute: number; adv: number }> }) {
  return (
    <div className="h-40">
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 6, right: 6, bottom: 0, left: -10 }}>
          <defs>
            <linearGradient id="adv" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3ccf91" stopOpacity={0.3} />
              <stop offset="50%" stopColor="#3ccf91" stopOpacity={0} />
              <stop offset="50%" stopColor="#f0605a" stopOpacity={0} />
              <stop offset="100%" stopColor="#f0605a" stopOpacity={0.3} />
            </linearGradient>
          </defs>
          <CartesianGrid {...GRID} />
          <XAxis dataKey="minute" {...AXIS} tickFormatter={(m) => `${m}'`} />
          <YAxis {...AXIS} width={52} tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`} />
          <ReferenceLine y={0} stroke="#2a2f40" />
          <Tooltip {...TT} labelFormatter={(m) => `Minute ${m}`} formatter={(v) => [`${Number(v) > 0 ? "+" : ""}${v}`, "Your team's gold lead"]} />
          <Area type="monotone" dataKey="adv" stroke="#8b90a3" strokeWidth={2} fill="url(#adv)" isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
