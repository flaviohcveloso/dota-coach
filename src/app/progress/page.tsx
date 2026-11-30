import Link from "next/link";
import clsx from "clsx";
import { AssignmentCard } from "@/components/assignment-card";
import { MetricTrend } from "@/components/charts";
import { HeroPortrait } from "@/components/media";
import { Card, Empty, PageHeader, Pill, SectionTitle, Stat } from "@/components/ui";
import { currentProfile } from "@/lib/auth/current";
import { mmss } from "@/lib/format";
import { summarizeProgress } from "@/lib/progress";
import { getStore } from "@/lib/store";

export default async function ProgressPage() {
  const profile = await currentProfile();
  const store = getStore();
  const [analyses, assignments] = await Promise.all([store.listAnalyses(profile.id, 200), store.listAssignments(profile.id)]);
  const p = summarizeProgress(analyses, assignments);
  if (!p.matches) {
    return (
      <>
        <PageHeader title="My progress" />
        <Empty title="No data yet">Analyse a few of your matches and your trends, recurring mistakes and assignments will appear here.</Empty>
      </>
    );
  }
  const s = p.series.map((x) => ({ ...x, label: `${x.hero} · ${x.matchId}` }));
  const pick = (k: keyof (typeof s)[number]) => s.map((x) => ({ label: x.label, value: x[k] as number | null }));

  return (
    <>
      <PageHeader title="My progress" subtitle="How your play is changing across analysed matches." />
      <div className="grid grid-cols-2 gap-5 md:grid-cols-5">
        <Card><Stat label="Matches" value={p.matches} /></Card>
        <Card><Stat label="Win rate" value={`${p.winRate}%`} /></Card>
        <Card><Stat label="Avg score" value={p.avgScore?.toFixed(1)} /></Card>
        <Card><Stat label="Avg KDA" value={p.avgKda?.toFixed(2)} /></Card>
        <Card><Stat label="Avg deaths" value={p.avgDeaths?.toFixed(1)} /></Card>
      </div>

      <h2 className="mb-3 mt-8 text-lg font-semibold">Recurring mistakes</h2>
      <Card>
        {p.recurring.length === 0 ? (
          <p className="text-sm text-muted">No patterns yet.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] uppercase tracking-wider text-faint">
              <tr>
                <th className="pb-2 font-normal">Pattern</th>
                <th className="pb-2 font-normal">Matches</th>
                <th className="pb-2 font-normal">Last 5</th>
                <th className="pb-2 font-normal">Previous 5</th>
                <th className="pb-2 font-normal">Trend</th>
              </tr>
            </thead>
            <tbody>
              {p.recurring.map((r) => (
                <tr key={r.tag} className="border-t border-line">
                  <td className="py-2.5">
                    <span className={clsx("mr-2 inline-block h-2 w-2 rounded-full", r.positive ? "bg-good" : "bg-bad")} />
                    {r.label}
                  </td>
                  <td className="tabular">{r.matches}</td>
                  <td className="tabular">{r.recent}%</td>
                  <td className="tabular text-muted">{r.trend === "new" ? "—" : `${r.previous}%`}</td>
                  <td>
                    <Pill tone={r.trend === "improving" ? "good" : r.trend === "worsening" ? "bad" : "neutral"}>{r.trend}</Pill>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <h2 className="mb-3 mt-8 text-lg font-semibold">Trends</h2>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <MetricTrend title="Performance score" data={pick("score")} />
        <MetricTrend title="KDA" data={pick("kda")} />
        <MetricTrend title="GPM" data={pick("gpm")} format={(v) => String(Math.round(v))} />
        <MetricTrend title="XPM" data={pick("xpm")} format={(v) => String(Math.round(v))} />
        <MetricTrend title="Deaths per game" data={pick("deaths")} lowerIsBetter color="#f0605a" />
        <MetricTrend title="Deaths before 15:00" data={pick("deathsBefore15")} lowerIsBetter color="#f0605a" />
        <MetricTrend title="Teamfight participation %" data={pick("fightParticipationPct")} format={(v) => `${Math.round(v)}%`} />
        <MetricTrend title="Early deaths in lost fights" data={pick("firstOrSecondDeathInLostFights")} lowerIsBetter color="#f0605a" />
        <MetricTrend title="First core item timing" data={pick("firstCoreItemTime")} format={(v) => mmss(v)} lowerIsBetter color="#c4b5fd" />
      </div>

      <div className="mt-8 grid gap-5 lg:grid-cols-2">
        <Card>
          <SectionTitle title="Performance by hero" />
          <div className="space-y-2">
            {p.byHero.map((h) => (
              <Link key={h.heroId} href={`/heroes/${h.heroId}`} className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-white/[0.03]">
                <HeroPortrait heroName={h.heroName} className="h-7 w-12" />
                <span className="flex-1 text-sm">{h.hero}</span>
                <span className="tabular text-xs text-muted">{h.games} games</span>
                <span className="tabular w-14 text-right text-xs">{Math.round((h.wins / h.games) * 100)}% W</span>
                <span className="tabular w-10 text-right text-sm font-semibold">{h.avgScore.toFixed(1)}</span>
              </Link>
            ))}
          </div>
        </Card>
        <Card>
          <SectionTitle title="Performance by position" />
          <div className="space-y-2">
            {p.byPosition.map((x) => (
              <div key={x.position} className="flex items-center gap-3 px-2 py-1.5">
                <span className="flex-1 text-sm">{x.position}</span>
                <span className="tabular text-xs text-muted">{x.games} games</span>
                <span className="tabular w-14 text-right text-xs">{Math.round((x.wins / x.games) * 100)}% W</span>
                <span className="tabular w-10 text-right text-sm font-semibold">{x.avgScore.toFixed(1)}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <h2 className="mb-3 mt-8 text-lg font-semibold">Training assignments</h2>
      <div className="grid gap-4 md:grid-cols-2">
        {p.assignments.map((a) => (
          <AssignmentCard key={a.id} a={a} compact={a.status !== "active"} />
        ))}
      </div>
    </>
  );
}
