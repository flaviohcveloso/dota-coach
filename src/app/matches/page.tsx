import { MatchRow } from "@/components/match-row";
import { Empty, LinkButton, PageHeader } from "@/components/ui";
import { currentProfile } from "@/lib/auth/current";
import { getStore } from "@/lib/store";

export default async function MatchHistory() {
  const profile = await currentProfile();
  const analyses = await getStore().listAnalyses(profile.id, 200);
  return (
    <>
      <PageHeader title="Match history" subtitle={`${analyses.length} analysed match${analyses.length === 1 ? "" : "es"}`} right={<LinkButton href="/analyze">Analyze a match</LinkButton>} />
      {analyses.length === 0 ? (
        <Empty title="Nothing here yet">Your analysed matches will show up here.</Empty>
      ) : (
        <div className="card p-2">
          <div className="flex items-center gap-4 px-3 pb-2 pt-1 text-[11px] uppercase tracking-wider text-faint">
            <span className="w-1" />
            <span className="w-16" />
            <span className="flex-1">Hero</span>
            <span className="hidden w-24 text-right sm:block">K/D/A</span>
            <span className="hidden w-20 text-right md:block">GPM</span>
            <span className="w-12 text-right">Score</span>
          </div>
          {analyses.map((a) => (
            <MatchRow key={a.id} a={a} />
          ))}
        </div>
      )}
    </>
  );
}
