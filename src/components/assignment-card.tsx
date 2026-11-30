import clsx from "clsx";
import type { Assignment } from "@/lib/types";
import { PATTERN_LABELS } from "@/lib/types";
import { Pill } from "./ui";

export function AssignmentCard({ a, compact }: { a: Assignment; compact?: boolean }) {
  const done = a.results.length;
  return (
    <div className={clsx("relative overflow-hidden rounded-xl border p-5", a.status === "active" ? "border-accent/40 bg-gradient-to-br from-accent/[0.08] to-transparent" : "border-line")}>
      <div className="mb-2 flex items-center justify-between gap-3">
        <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-2">Your next {a.games} games</span>
        <Pill tone={a.status === "passed" ? "good" : a.status === "failed" ? "bad" : "neutral"}>{a.status === "active" ? `${done}/${a.games} played` : a.status}</Pill>
      </div>
      <h3 className="text-base font-semibold">{a.title}</h3>
      {!compact && <p className="mt-2 text-sm leading-relaxed text-ink/85">{a.instruction}</p>}
      <div className="mt-3 rounded-lg bg-black/25 px-3 py-2 text-xs">
        <span className="text-muted">Success metric: </span>
        {a.successMetric.description}
      </div>
      <div className="mt-3 flex gap-1.5">
        {Array.from({ length: a.games }).map((_, i) => {
          const r = a.results[i];
          return (
            <div
              key={i}
              title={r ? `Match ${r.matchId}: ${r.value ?? "n/a"}` : "Not played yet"}
              className={clsx("h-1.5 flex-1 rounded-full", !r ? "bg-line" : r.passed ? "bg-good" : r.passed === false ? "bg-bad" : "bg-faint")}
            />
          );
        })}
      </div>
      {!compact && <div className="mt-2 text-[11px] text-faint">Targets: {PATTERN_LABELS[a.pattern]}</div>}
    </div>
  );
}
