import Link from "next/link";
import clsx from "clsx";
import { mmss } from "@/lib/format";
import { POSITION_NAMES, type StoredAnalysis } from "@/lib/types";
import { HeroPortrait } from "./media";

export function MatchRow({ a }: { a: StoredAnalysis }) {
  const o = a.analysis.overview;
  const date = new Date(o.startTime * 1000);
  return (
    <Link href={`/matches/${a.id}`} className="group flex items-center gap-4 rounded-xl border border-transparent px-3 py-2.5 transition hover:border-line hover:bg-white/[0.02]">
      <span className={clsx("h-9 w-1 rounded-full", a.win ? "bg-good" : "bg-bad")} />
      <HeroPortrait heroName={o.heroName} className="h-9 w-16" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{o.hero}</div>
        <div className="text-xs text-muted">
          {o.position ? POSITION_NAMES[o.position] : "—"} · {date.toLocaleDateString()} · {mmss(o.duration)}
        </div>
      </div>
      <div className="tabular hidden w-24 text-right text-sm sm:block">
        {o.kills}/<span className="text-bad">{o.deaths}</span>/{o.assists}
      </div>
      <div className="tabular hidden w-20 text-right text-xs text-muted md:block">{o.gpm} GPM</div>
      <div className={clsx("tabular w-12 text-right text-sm font-semibold", a.score >= 7 ? "text-good" : a.score >= 5 ? "text-warn" : "text-bad")}>{a.score.toFixed(1)}</div>
    </Link>
  );
}
