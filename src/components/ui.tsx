import clsx from "clsx";
import type { ReactNode } from "react";
import { SOURCE_LABELS, mmss } from "@/lib/format";
import type { DataSource, EvidenceItem } from "@/lib/types";

export function Card({ children, className, id }: { children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={clsx("card p-5", className)}>
      {children}
    </section>
  );
}

export function SectionTitle({ eyebrow, title, right, source }: { eyebrow?: string; title: string; right?: ReactNode; source?: DataSource[] }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <div>
        {eyebrow && <div className="mb-1 text-[11px] font-medium uppercase tracking-[0.14em] text-faint">{eyebrow}</div>}
        <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          {title}
          {source?.map((s) => <SourceBadge key={s} source={s} />)}
        </h2>
      </div>
      {right}
    </div>
  );
}

export function PageHeader({ title, subtitle, right }: { title: string; subtitle?: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight md:text-[28px]">{title}</h1>
        {subtitle && <p className="mt-1.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "good" | "bad" | "neutral" }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] uppercase tracking-wider text-faint">{label}</div>
      <div className={clsx("tabular mt-1 text-xl font-semibold", tone === "good" && "text-good", tone === "bad" && "text-bad")}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-muted">{sub}</div>}
    </div>
  );
}

const SOURCE_STYLE: Record<DataSource, string> = {
  api: "border-sky-500/30 text-sky-300 bg-sky-500/10",
  replay: "border-emerald-500/30 text-emerald-300 bg-emerald-500/10",
  replay_deep: "border-violet-400/30 text-violet-300 bg-violet-500/10",
  benchmark: "border-cyan-400/30 text-cyan-300 bg-cyan-500/10",
  inferred: "border-amber-400/30 text-amber-300 bg-amber-500/10",
  ai: "border-rose-400/30 text-rose-300 bg-rose-500/10",
};

export function SourceBadge({ source }: { source: DataSource }) {
  return (
    <span title={SOURCE_LABELS[source]?.long} className={clsx("inline-flex items-center rounded-full border px-1.5 py-px text-[10px] font-medium uppercase tracking-wide", SOURCE_STYLE[source])}>
      {SOURCE_LABELS[source]?.short ?? source}
    </span>
  );
}

export function Pill({ children, tone = "neutral" }: { children: ReactNode; tone?: "good" | "bad" | "neutral" | "warn" }) {
  return (
    <span
      className={clsx(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
        tone === "good" && "bg-good/15 text-good",
        tone === "bad" && "bg-bad/15 text-bad",
        tone === "warn" && "bg-warn/15 text-warn",
        tone === "neutral" && "bg-white/[0.06] text-muted",
      )}
    >
      {children}
    </span>
  );
}

export function EvidenceList({ items }: { items: EvidenceItem[] }) {
  return (
    <ul className="mt-3 space-y-1.5 border-l border-line pl-3">
      {items.map((e, i) => (
        <li key={i} className="flex flex-wrap items-baseline gap-x-2 text-xs">
          <span className="text-muted">{e.label}:</span>
          <span className="tabular text-ink">{e.value}</span>
          {e.time != null && <span className="font-mono text-faint">@{mmss(e.time)}</span>}
          <SourceBadge source={e.source} />
        </li>
      ))}
    </ul>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center px-6 py-14 text-center">
      <div className="mb-3 h-10 w-10 rounded-full bg-gradient-to-br from-accent/40 to-accent-2/30" />
      <h3 className="text-base font-semibold">{title}</h3>
      {children && <div className="mt-2 max-w-md text-sm text-muted">{children}</div>}
    </div>
  );
}

export function ScoreRing({ score, size = 76 }: { score: number; size?: number }) {
  const r = size / 2 - 6;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, (score - 1) / 9));
  const color = score >= 7 ? "var(--color-good)" : score >= 5 ? "var(--color-warn)" : "var(--color-bad)";
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--color-line)" strokeWidth={6} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={6} fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct)} />
      </svg>
      <div className="absolute inset-0 grid place-items-center">
        <span className="tabular text-xl font-bold">{score.toFixed(1)}</span>
      </div>
    </div>
  );
}

export function LinkButton({ href, children, variant = "primary" }: { href: string; children: ReactNode; variant?: "primary" | "ghost" }) {
  return (
    <a
      href={href}
      className={clsx(
        "inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition",
        variant === "primary" ? "bg-gradient-to-r from-accent to-accent-2 text-black hover:opacity-90" : "border border-line text-ink hover:bg-white/[0.04]",
      )}
    >
      {children}
    </a>
  );
}
