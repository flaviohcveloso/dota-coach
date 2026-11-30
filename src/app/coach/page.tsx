import { PageHeader } from "@/components/ui";
import { currentProfile } from "@/lib/auth/current";
import { capabilities } from "@/lib/env";
import { getStore } from "@/lib/store";
import { CoachChat } from "./chat";

export default async function CoachPage() {
  const profile = await currentProfile();
  const analyses = await getStore().listAnalyses(profile.id, 30);
  const matches = analyses.map((a) => ({
    matchId: a.matchId,
    label: `${a.analysis.overview.hero} · ${a.win ? "W" : "L"} · ${new Date(a.analysis.overview.startTime * 1000).toLocaleDateString()} · ${a.matchId}`,
  }));
  return (
    <>
      <PageHeader title="AI Coach" subtitle="Ask anything about your matches, mistakes and progress." />
      <CoachChat matches={matches} llm={capabilities().llm} />
    </>
  );
}
