import { notFound } from "next/navigation";
import { MatchRow } from "@/components/match-row";
import { HeroPortrait, ItemIcon } from "@/components/media";
import { Card, PageHeader, SectionTitle, SourceBadge, Stat } from "@/components/ui";
import { currentProfile } from "@/lib/auth/current";
import { getConstants } from "@/lib/data/constants";
import { opendota } from "@/lib/data/opendota";
import { HERO_PROFILES, ROLE_TEMPLATES } from "@/lib/hero-intel/profiles";
import { prettyName } from "@/lib/format";
import { heroBenchmarks } from "@/lib/service";
import { getStore } from "@/lib/store";

export default async function HeroPage({ params }: { params: Promise<{ id: string }> }) {
  const heroId = Number((await params).id);
  const c = await getConstants().catch(() => null);
  const hero = c?.heroes[heroId];
  if (!c || !hero) notFound();
  const profile = await currentProfile();
  const key = hero.name.replace("npc_dota_hero_", "");
  const curated = HERO_PROFILES[key];

  const [matchups, items, bench, analyses] = await Promise.all([
    opendota.heroMatchups(heroId).catch(() => null),
    opendota.heroItemPopularity(heroId).catch(() => null),
    heroBenchmarks(heroId),
    getStore().listAnalyses(profile.id, 200),
  ]);
  const mine = analyses.filter((a) => a.heroId === heroId);
  const ranked = (matchups ?? []).filter((m) => m.games_played >= 20).map((m) => ({ ...m, wr: m.wins / m.games_played }));
  const counters = [...ranked].sort((a, b) => a.wr - b.wr).slice(0, 6);
  const goodVs = [...ranked].sort((a, b) => b.wr - a.wr).slice(0, 6);
  const topItems = (obj: Record<string, number> | undefined) =>
    Object.entries(obj ?? {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([id]) => c.itemIds[Number(id)])
      .filter(Boolean);

  // Recurring hero-specific findings across the player's games.
  const heroFindings = new Map<string, number>();
  for (const a of mine) for (const f of a.analysis.heroNotes) heroFindings.set(f.title.replace(/\(.*?\)/g, "").trim(), (heroFindings.get(f.title.replace(/\(.*?\)/g, "").trim()) ?? 0) + 1);

  return (
    <>
      <PageHeader
        title={hero.localized_name}
        subtitle={`${hero.attack_type} · ${prettyName(hero.primary_attr === "all" ? "universal" : hero.primary_attr)} · ${hero.roles.join(", ")}`}
        right={<HeroPortrait heroName={hero.name} className="h-16 w-28 rounded-xl" />}
      />
      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <SectionTitle title="Coaching profile" right={<span className="text-[11px] text-faint">General guidance · may vary by patch</span>} />
          {curated ? (
            <div className="grid gap-5 text-sm md:grid-cols-2">
              <Block title="Responsibilities" items={curated.responsibilities} />
              <Block title="Skill priority" items={[curated.skillPriority]} />
              <Block title="Ability usage" items={curated.abilityUsage} />
              <Block title="Power spikes" items={curated.powerSpikes} />
              <Block title="Laning" items={curated.laning} />
              <Block title="Teamfights" items={curated.teamfight} />
              <Block title="Positioning" items={curated.positioning} />
              <Block title="Common mistakes" items={curated.commonMistakes} />
              <Block title="What the analyzer checks on this hero" items={curated.checks} />
            </div>
          ) : (
            <div className="text-sm text-muted">
              <p>A detailed profile for {hero.localized_name} isn&apos;t written yet. General role guidance:</p>
              {Object.entries(ROLE_TEMPLATES)
                .filter(([role]) => hero.roles.some((r) => (role === "Carry" ? r === "Carry" : role.includes("Support") ? r === "Support" : role === "Offlane" ? r === "Initiator" : false)))
                .slice(0, 2)
                .map(([role, t]) => (
                  <div key={role} className="mt-4">
                    <div className="text-ink">{role}</div>
                    <Block title="Responsibilities" items={t.responsibilities} />
                    <Block title="Common mistakes" items={t.commonMistakes} />
                  </div>
                ))}
            </div>
          )}
        </Card>

        <div className="space-y-5">
          <Card>
            <SectionTitle title="Your record" />
            <div className="grid grid-cols-2 gap-4">
              <Stat label="Games analysed" value={mine.length} />
              <Stat label="Avg score" value={mine.length ? (mine.reduce((a, x) => a + x.score, 0) / mine.length).toFixed(1) : "—"} />
            </div>
            {heroFindings.size > 0 && (
              <ul className="mt-4 space-y-1 text-xs">
                {[...heroFindings.entries()].map(([t, n]) => (
                  <li key={t} className="flex justify-between gap-2">
                    <span className="text-muted">{t}</span>
                    <span className="tabular">{n}×</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <SectionTitle title="Median benchmarks" source={["benchmark"]} />
            {bench ? (
              <div className="grid grid-cols-2 gap-4">
                <Stat label="GPM" value={Math.round(bench.gold_per_min?.["0.5"] ?? 0) || "—"} />
                <Stat label="XPM" value={Math.round(bench.xp_per_min?.["0.5"] ?? 0) || "—"} />
                <Stat label="LH / min" value={(bench.last_hits_per_min?.["0.5"] ?? 0).toFixed(1)} />
                <Stat label="Hero dmg / min" value={Math.round(bench.hero_damage_per_min?.["0.5"] ?? 0)} />
              </div>
            ) : (
              <p className="text-xs text-muted">Unavailable.</p>
            )}
            <p className="mt-3 text-[11px] text-faint">50th percentile of recent public {hero.localized_name} games on OpenDota, all ranks.</p>
          </Card>
        </div>

        <Card>
          <SectionTitle title="Popular items" source={["api"]} />
          {items ? (
            <div className="space-y-3 text-xs">
              {(
                [
                  ["Start", items.start_game_items],
                  ["Early", items.early_game_items],
                  ["Mid", items.mid_game_items],
                  ["Late", items.late_game_items],
                ] as const
              ).map(([label, obj]) => (
                <div key={label}>
                  <div className="mb-1 text-muted">{label}</div>
                  <div className="flex flex-wrap gap-1">{topItems(obj).map((i) => <ItemIcon key={i} item={i} />)}</div>
                </div>
              ))}
              <p className="text-[11px] text-faint">From professional matches (OpenDota). Adapt to your lineup — your match reports flag counter-items you were missing.</p>
            </div>
          ) : (
            <p className="text-xs text-muted">Unavailable.</p>
          )}
        </Card>
        <Card>
          <SectionTitle title="Struggles against" source={["api"]} />
          <MatchupList list={counters} heroes={c.heroes} />
        </Card>
        <Card>
          <SectionTitle title="Strong against" source={["api"]} />
          <MatchupList list={goodVs} heroes={c.heroes} />
        </Card>
      </div>

      {mine.length > 0 && (
        <Card className="mt-5">
          <SectionTitle title={`Your ${hero.localized_name} games`} />
          <div className="-mx-3">{mine.map((a) => <MatchRow key={a.id} a={a} />)}</div>
        </Card>
      )}
    </>
  );
}

function Block({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <div className="mb-1 text-[11px] uppercase tracking-wider text-faint">{title}</div>
      <ul className="space-y-1 text-ink/85">
        {items.map((i, k) => (
          <li key={k}>• {i}</li>
        ))}
      </ul>
    </div>
  );
}

function MatchupList({ list, heroes }: { list: Array<{ hero_id: number; games_played: number; wr: number }>; heroes: Record<number, { name: string; localized_name: string }> }) {
  if (!list.length) return <p className="text-xs text-muted">Unavailable.</p>;
  return (
    <div className="space-y-1.5">
      {list.map((m) => (
        <div key={m.hero_id} className="flex items-center gap-2 text-xs">
          <HeroPortrait heroName={heroes[m.hero_id]?.name ?? ""} className="h-6 w-10" />
          <span className="flex-1">{heroes[m.hero_id]?.localized_name}</span>
          <span className="tabular text-muted">{Math.round(m.wr * 100)}%</span>
          <span className="tabular w-14 text-right text-faint">{m.games_played} g</span>
        </div>
      ))}
      <p className="pt-1 text-[11px] text-faint">
        Win rate in professional matches <SourceBadge source="api" />
      </p>
    </div>
  );
}
