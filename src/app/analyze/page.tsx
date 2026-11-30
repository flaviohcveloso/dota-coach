import { PageHeader } from "@/components/ui";
import { currentProfile } from "@/lib/auth/current";
import { AnalyzeFlow } from "./analyze-flow";

export default async function AnalyzePage({ searchParams }: { searchParams: Promise<{ match?: string }> }) {
  const profile = await currentProfile();
  const { match } = await searchParams;
  return (
    <>
      <PageHeader title="Analyze a match" subtitle="Paste a match ID or a Dotabuff / OpenDota / STRATZ link, pick your hero, and get a full coaching review." />
      <AnalyzeFlow myAccountId={profile.accountId} initial={match} />
    </>
  );
}
