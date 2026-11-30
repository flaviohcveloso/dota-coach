"use client";
import { useMemo, useState } from "react";
import clsx from "clsx";
import { EvidenceList, SourceBadge } from "@/components/ui";
import { mmss } from "@/lib/format";
import type { Finding, TimelineEvent } from "@/lib/types";

const KINDS: Array<{ kind: TimelineEvent["kind"]; label: string; color: string }> = [
  { kind: "kill", label: "Kills", color: "#3ccf91" },
  { kind: "death", label: "Deaths", color: "#f0605a" },
  { kind: "fight", label: "Teamfights", color: "#f2a33a" },
  { kind: "objective", label: "Objectives", color: "#7dd3fc" },
  { kind: "item", label: "Core items", color: "#c4b5fd" },
  { kind: "finding", label: "Coach findings", color: "#e9eaf0" },
];

export function MatchTimeline({ events, duration, findings }: { events: TimelineEvent[]; duration: number; findings: Finding[] }) {
  const [active, setActive] = useState<Set<string>>(new Set(KINDS.map((k) => k.kind)));
  const [selected, setSelected] = useState<number | null>(() => {
    const i = events.findIndex((e) => e.kind === "finding" && e.severity === "bad");
    return i >= 0 ? i : null;
  });
  const visible = useMemo(() => events.map((e, i) => ({ e, i })).filter(({ e }) => active.has(e.kind)), [events, active]);
  const sel = selected != null ? events[selected] : null;
  const finding = sel?.findingId ? findings.find((f) => f.id === sel.findingId) : null;
  const lanes = KINDS.filter((k) => active.has(k.kind));
  const ticks = Array.from({ length: Math.floor(duration / 300) + 1 }, (_, i) => i * 300);

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {KINDS.map((k) => (
          <button
            key={k.kind}
            onClick={() => {
              const n = new Set(active);
              if (n.has(k.kind)) n.delete(k.kind);
              else n.add(k.kind);
              setActive(n);
            }}
            className={clsx("flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition", active.has(k.kind) ? "border-line-strong text-ink" : "border-line text-faint")}
          >
            <span className="h-2 w-2 rounded-full" style={{ background: active.has(k.kind) ? k.color : "#2a2f40" }} />
            {k.label}
          </button>
        ))}
      </div>

      <div className="relative overflow-x-auto">
        <div className="min-w-[640px]">
          {lanes.map((k) => (
            <div key={k.kind} className="relative h-7 border-b border-line/60">
              <span className="absolute left-0 top-1/2 w-20 -translate-y-1/2 text-[10px] uppercase tracking-wider text-faint">{k.label}</span>
              <div className="absolute inset-y-0 left-24 right-2">
                {visible
                  .filter(({ e }) => e.kind === k.kind)
                  .map(({ e, i }) => (
                    <button
                      key={i}
                      onClick={() => setSelected(i)}
                      title={`${mmss(e.time)} · ${e.label}`}
                      className={clsx("absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full transition hover:scale-150", selected === i && "ring-2 ring-white/70")}
                      style={{
                        left: `${Math.max(0, Math.min(100, (e.time / duration) * 100))}%`,
                        width: k.kind === "finding" || k.kind === "fight" ? 12 : 9,
                        height: k.kind === "finding" || k.kind === "fight" ? 12 : 9,
                        background: e.kind === "finding" ? (e.severity === "bad" ? "#f0605a" : e.severity === "good" ? "#3ccf91" : "#8b90a3") : k.color,
                        border: "2px solid #0d0f15",
                      }}
                    />
                  ))}
              </div>
            </div>
          ))}
          <div className="relative ml-24 mr-2 h-6">
            {ticks.map((t) => (
              <span key={t} className="tabular absolute top-1 -translate-x-1/2 text-[10px] text-faint" style={{ left: `${(t / duration) * 100}%` }}>
                {mmss(t)}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-3 min-h-[88px] rounded-xl border border-line bg-black/20 p-4">
        {sel ? (
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="tabular rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs">{mmss(sel.time)}</span>
              <span className={clsx("text-sm font-medium", sel.severity === "bad" && "text-bad", sel.severity === "good" && "text-good")}>{sel.label}</span>
              <SourceBadge source={sel.source} />
            </div>
            {sel.detail && <p className="mt-1.5 text-xs text-muted">{sel.detail}</p>}
            {finding && (
              <>
                <p className="mt-2 text-sm text-ink/85">{finding.detail}</p>
                <EvidenceList items={finding.evidence} />
              </>
            )}
          </div>
        ) : (
          <p className="text-sm text-faint">Click any marker to inspect the event and its evidence.</p>
        )}
      </div>
    </div>
  );
}
