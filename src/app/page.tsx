import Link from "next/link";
import { AssignmentCard } from "@/components/assignment-card";
import { Sparkline } from "@/components/charts";
import { MatchRow } from "@/components/match-row";
import { RankBadge } from "@/components/media";
import { Card, Empty, LinkButton, PageHeader, Pill, SectionTitle, Stat } from "@/components/ui";
import { currentProfile } from "@/lib/auth/current";
import { summarizeProgress } from "@/lib/progress";
import { getStore } from "@/lib/store";

export default async function Overview() {
  const profile = await currentProfile();
  const store = getStore();
  const [analyses, assignments] = await Promise.all([store.listAnalyses(profile.id, 50), store.listAssignments(profile.id)]);
  const progress = summarizeProgress(analyses, assignments);
  const active = assignments.find((a) => a.status === "active");
  const weaknesses = progress.recurring.filter((r) => !r.positive).slice(0, 4);

  return (
    <>
      <PageHeader
        title={profile.personaName ? `Welcome back, ${profile.personaName}` : "Your Dota coach"}
        subtitle="Paste a match, get an evidence-based review, and work on one thing at a time."
        right={<LinkButton href="/analyze">Analyze a match</LinkButton>}
      />

      {analyses.length === 0 ? (
        <Empty title="No matches analysed yet">
          Paste a match ID or a Dotabuff/OpenDota link on the <Link className="text-accent-2 underline" href="/analyze">Analyze Match</Link> page. Sign in with Steam in{" "}
          <Link className="text-accent-2 underline" href="/settings">Settings</Link> so the coach recognises you automatically.
        </Empty>
      ) : (
        <div className="grid gap-5 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <div className="flex flex-wrap items-center gap-6">
              <RankBadge rankTier={profile.rankTier} size="lg" />
              <div className="grid flex-1 grid-cols-2 gap-5 sm:grid-cols-4">
                <Stat label="Matches analysed" value={progress.matches} />
                <Stat label="Win rate" value={progress.winRate != null ? `${progress.winRate}%` : "—"} />
                <Stat label="Avg score" value={progress.avgScore?.toFixed(1) ?? "—"} />
                <Stat label="Avg KDA" value={progress.avgKda?.toFixed(2) ?? "—"} />
              </div>
            </div>
            <div className="mt-6">
              <div className="mb-2 text-xs text-muted">Performance score, oldest → newest</div>
              <Sparkline data={progress.series.map((s) => ({ x: s.matchId, y: s.score, win: s.win }))} />
            </div>
          </Card>

          {active ? (
            <AssignmentCard a={active} />
          ) : (
            <Card>
              <SectionTitle title="Training assignment" />
              <p className="text-sm text-muted">Analyse a match to get your next assignment.</p>
            </Card>
          )}

          <Card className="lg:col-span-2">
            <SectionTitle title="Recent matches" right={<Link href="/matches" className="text-xs text-muted hover:text-ink">View all →</Link>} />
            <div className="-mx-3">{analyses.slice(0, 6).map((a) => <MatchRow key={a.id} a={a} />)}</div>
          </Card>

          <Card>
            <SectionTitle title="Main weaknesses" right={<Link href="/progress" className="text-xs text-muted hover:text-ink">Progress →</Link>} />
            {weaknesses.length ? (
              <ul className="space-y-3">
                {weaknesses.map((w) => (
                  <li key={w.tag} className="flex items-center justify-between gap-3 text-sm">
                    <span>{w.label}</span>
                    <span className="flex items-center gap-2">
                      <span className="tabular text-xs text-muted">{w.matches}×</span>
                      <Pill tone={w.trend === "improving" ? "good" : w.trend === "worsening" ? "bad" : "neutral"}>{w.trend}</Pill>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">No recurring weaknesses yet.</p>
            )}
            {profile.coachMemory.strengths.length > 0 && (
              <>
                <div className="mb-2 mt-5 text-xs uppercase tracking-wider text-faint">Strengths</div>
                <div className="flex flex-wrap gap-1.5">
                  {progress.recurring.filter((r) => r.positive).slice(0, 3).map((s) => (
                    <Pill key={s.tag} tone="good">{s.label}</Pill>
                  ))}
                </div>
              </>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
