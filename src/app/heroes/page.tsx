import Link from "next/link";
import { HeroPortrait } from "@/components/media";
import { Empty, PageHeader } from "@/components/ui";
import { currentProfile } from "@/lib/auth/current";
import { getConstants } from "@/lib/data/constants";
import { HERO_PROFILES } from "@/lib/hero-intel/profiles";
import { getStore } from "@/lib/store";

export default async function HeroesPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const profile = await currentProfile();
  let heroes;
  try {
    heroes = Object.values((await getConstants()).heroes).sort((a, b) => a.localized_name.localeCompare(b.localized_name));
  } catch {
    return (
      <>
        <PageHeader title="Heroes" />
        <Empty title="Couldn't load hero data">OpenDota is unreachable right now. Try again in a minute.</Empty>
      </>
    );
  }
  const analyses = await getStore().listAnalyses(profile.id, 200);
  const games = new Map<number, number>();
  for (const a of analyses) games.set(a.heroId, (games.get(a.heroId) ?? 0) + 1);
  const filtered = q ? heroes.filter((h) => h.localized_name.toLowerCase().includes(q.toLowerCase())) : heroes;
  const mine = filtered.filter((h) => games.has(h.id));

  return (
    <>
      <PageHeader
        title="Heroes"
        subtitle="Hero-specific coaching: responsibilities, power spikes, matchups and your own record."
        right={
          <form>
            <input name="q" defaultValue={q} placeholder="Search heroes…" className="rounded-lg bg-black/30 px-3 py-2 text-sm outline-none ring-1 ring-line focus:ring-accent/60" />
          </form>
        }
      />
      {mine.length > 0 && (
        <>
          <h2 className="mb-3 text-sm font-medium text-muted">Your heroes</h2>
          <div className="mb-8 grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
            {mine.map((h) => (
              <Link key={h.id} href={`/heroes/${h.id}`} className="group relative overflow-hidden rounded-xl border border-line">
                <HeroPortrait heroName={h.name} className="aspect-[16/9] h-auto w-full rounded-none transition group-hover:scale-105" />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent px-2 pb-1.5 pt-4 text-xs">
                  {h.localized_name} <span className="text-muted">· {games.get(h.id)}</span>
                </div>
              </Link>
            ))}
          </div>
        </>
      )}
      <h2 className="mb-3 text-sm font-medium text-muted">All heroes</h2>
      <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5 md:grid-cols-7 lg:grid-cols-9">
        {filtered.map((h) => (
          <Link key={h.id} href={`/heroes/${h.id}`} className="group relative overflow-hidden rounded-lg border border-line">
            <HeroPortrait heroName={h.name} className="aspect-[16/9] h-auto w-full rounded-none opacity-80 transition group-hover:opacity-100" />
            <div className="truncate px-1.5 py-1 text-[11px]">
              {h.localized_name}
              {HERO_PROFILES[h.name.replace("npc_dota_hero_", "")] && <span className="ml-1 text-accent-2">★</span>}
            </div>
          </Link>
        ))}
      </div>
      <p className="mt-4 text-xs text-faint">★ = detailed coaching profile with hero-specific replay checks.</p>
    </>
  );
}
