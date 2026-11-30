import type { Constants } from "../data/constants";
import { kda, mmss } from "../format";
import { heroChecks } from "../hero-intel/checks";
import type {
  Finding,
  MatchMetrics,
  NormalizedMatch,
  PatternTag,
  StructuredAnalysis,
  TimelineEvent,
} from "../types";
import { itemLabel, makeCtx, type Ctx, type HeroBenchmarks } from "./context";
import { analyzeDeaths } from "./deaths";
import { analyzeFights } from "./fights";
import { analyzeItems } from "./items";
import { analyzeLaning } from "./laning";
import { analyzeMap } from "./map";

export const ANALYSIS_VERSION = 1;

/**
 * Runs the full deterministic analysis for one player in one match.
 * Output contains only facts and evidence-backed findings; no LLM involved.
 */
export function analyzeMatch(m: NormalizedMatch, slot: number, c: Constants, bench: HeroBenchmarks | null = null): StructuredAnalysis {
  const ctx = makeCtx(m, slot, c, bench);
  const { me } = ctx;

  const { laning, findings: laneF } = analyzeLaning(ctx);
  const { fights, findings: fightF } = analyzeFights(ctx);
  const { deaths, findings: deathF } = analyzeDeaths(ctx, fights);
  const { items, findings: itemF } = analyzeItems(ctx);
  const { map, findings: mapF } = analyzeMap(ctx, fights);
  const heroF = heroChecks(ctx, fights);
  const overallF = overallFindings(ctx, fights.length ? fights.filter((f) => f.playerParticipated).length / Math.max(1, fights.length) : null);

  const findings = [...overallF, ...laneF, ...fightF, ...deathF, ...itemF, ...mapF, ...heroF].map((f) => ({
    ...f,
    impact: Math.round(Math.max(0, Math.min(100, f.impact))),
  }));

  // Patterns: aggregate tags across mistake findings.
  const patternMap = new Map<PatternTag, { count: number; weight: number; findingIds: string[] }>();
  for (const f of findings) {
    for (const t of f.patternTags) {
      const e = patternMap.get(t) ?? { count: 0, weight: 0, findingIds: [] };
      e.count++;
      e.weight += f.impact;
      e.findingIds.push(f.id);
      patternMap.set(t, e);
    }
  }
  const patterns = [...patternMap.entries()].map(([tag, v]) => ({ tag, ...v })).sort((a, b) => b.weight - a.weight);

  // Metrics
  const lostFights = fights.filter((f) => f.outcome === "lost");
  const participated = fights.filter((f) => f.playerParticipated);
  const firstCore = items.timings[0] ?? null;
  const metricsBase: Omit<MatchMetrics, "performanceScore"> = {
    kda: kda(me.kills, me.deaths, me.assists),
    kills: me.kills,
    deaths: me.deaths,
    assists: me.assists,
    gpm: me.gpm,
    xpm: me.xpm,
    lastHits: me.lastHits,
    heroDamage: me.heroDamage,
    win: me.win,
    deathsBefore15: m.availability.replayParsed ? m.kills.filter((k) => k.victimSlot === me.slot && k.time < 900).length : null,
    lhAt10: laning.available ? laning.lh : null,
    goldDiffAt10: laning.goldDiff,
    xpDiffAt10: laning.xpDiff,
    fightParticipationPct: fights.length ? Math.round((participated.length / fights.length) * 100) : null,
    firstOrSecondDeathInLostFights: m.teamfights ? lostFights.filter((f) => f.playerDeathOrder != null && f.playerDeathOrder <= 2).length : null,
    firstToDieInFights: m.teamfights ? fights.filter((f) => f.playerDeathOrder === 1).length : null,
    soloDeaths: m.availability.replayParsed ? deaths.filter((d) => d.tags.includes("dying_alone")).length : null,
    deathsWithoutVision: deaths.some((d) => d.hadVision != null) ? deaths.filter((d) => d.hadVision === false).length : null,
    deathsGivingObjectives: m.objectives ? deaths.filter((d) => d.objectiveLost.length > 0).length : null,
    firstCoreItemTime: firstCore?.time ?? null,
    firstCoreItem: firstCore?.item ?? null,
    runesBefore10: laning.available ? laning.runes.mine : null,
  };
  const { score, breakdown } = performanceScore(ctx, laning.laneOutcome, metricsBase.fightParticipationPct);
  const metrics: MatchMetrics = { ...metricsBase, performanceScore: score };

  const allies = m.players.filter((p) => p.team === me.team).map((p) => ({ slot: p.slot, hero: p.heroLocalized, heroId: p.heroId, position: p.position }));
  const enemies = m.players.filter((p) => p.team !== me.team).map((p) => ({ slot: p.slot, hero: p.heroLocalized, heroId: p.heroId, position: p.position }));

  return {
    version: ANALYSIS_VERSION,
    matchId: m.matchId,
    playerSlot: slot,
    accountId: me.accountId,
    generatedAt: new Date().toISOString(),
    availability: m.availability,
    overview: {
      hero: me.heroLocalized,
      heroId: me.heroId,
      heroName: me.heroName,
      rankTier: me.rankTier,
      position: me.position,
      positionSource: me.positionSource,
      win: me.win,
      duration: m.duration,
      startTime: m.startTime,
      team: me.team,
      kills: me.kills,
      deaths: me.deaths,
      assists: me.assists,
      gpm: me.gpm,
      xpm: me.xpm,
      lastHits: me.lastHits,
      denies: me.denies,
      heroDamage: me.heroDamage,
      towerDamage: me.towerDamage,
      heroHealing: me.heroHealing,
      netWorth: me.netWorth,
      level: me.level,
      items: me.items,
      neutralItem: me.neutralItem,
      skillBuild: me.skillBuild,
      benchmarks: me.benchmarks,
      score,
      scoreBreakdown: breakdown,
      allies,
      enemies,
    },
    laning,
    fights,
    deaths,
    items,
    map,
    findings: findings.filter((f) => f.category !== "hero"),
    heroNotes: findings.filter((f) => f.category === "hero"),
    patterns,
    metrics,
    timeline: buildTimeline(ctx, findings, fights, items.timings),
  };
}

function overallFindings(ctx: Ctx, participation: number | null): Finding[] {
  const { me } = ctx;
  const out: Finding[] = [];
  const b = me.benchmarks;
  const isSupport = me.position === 4 || me.position === 5;
  if (b) {
    const label: Record<string, string> = {
      gold_per_min: "GPM",
      xp_per_min: "XPM",
      hero_damage_per_min: "Hero damage/min",
      last_hits_per_min: "Last hits/min",
      kills_per_min: "Kills/min",
      tower_damage: "Tower damage",
      hero_healing_per_min: "Healing/min",
    };
    const relevant = isSupport ? ["xp_per_min", "hero_damage_per_min", "hero_healing_per_min"] : ["gold_per_min", "xp_per_min", "last_hits_per_min", "hero_damage_per_min"];
    const ev = relevant
      .filter((k) => b[k])
      .map((k) => ({ label: `${label[k]} percentile vs all ${me.heroLocalized} players`, value: `${Math.round(b[k].pct * 100)}th (${Math.round(b[k].raw * 10) / 10})`, source: "benchmark" as const }));
    const avg = relevant.filter((k) => b[k]).reduce((a, k) => a + b[k].pct, 0) / Math.max(1, relevant.filter((k) => b[k]).length);
    if (ev.length && avg <= 0.3) {
      out.push({
        id: "overall-benchmarks",
        category: "overall",
        polarity: "mistake",
        impact: 45 + (0.3 - avg) * 100,
        title: `Below-average output for ${me.heroLocalized} (avg ${Math.round(avg * 100)}th percentile)`,
        detail: `Compared with other ${me.heroLocalized} games on OpenDota (all ranks), your key stats were low.`,
        evidence: ev,
        source: "benchmark",
        patternTags: isSupport ? [] : ["low_farm_efficiency"],
      });
    } else if (ev.length && avg >= 0.7) {
      out.push({
        id: "overall-benchmarks",
        category: "overall",
        polarity: "strength",
        impact: 40 + (avg - 0.7) * 100,
        title: `Strong output for ${me.heroLocalized} (avg ${Math.round(avg * 100)}th percentile)`,
        detail: `Compared with other ${me.heroLocalized} games on OpenDota (all ranks), your key stats were high.`,
        evidence: ev,
        source: "benchmark",
        patternTags: isSupport ? [] : ["efficient_farming"],
      });
    }
  }
  if (participation != null && participation < 0.4 && ctx.m.teamfights && ctx.m.teamfights.length >= 3) {
    out.push({
      id: "overall-participation",
      category: "teamfight",
      polarity: "mistake",
      impact: 40,
      title: `Took part in only ${Math.round(participation * 100)}% of teamfights`,
      detail: `There were ${ctx.m.teamfights.length} teamfights; the replay shows you involved in ${Math.round(participation * ctx.m.teamfights.length)}.`,
      evidence: [{ label: "Teamfight participation", value: `${Math.round(participation * 100)}%`, source: "replay" }],
      source: "replay",
      patternTags: ["low_fight_participation"],
    });
  }
  return out;
}

function performanceScore(ctx: Ctx, laneOutcome: string | null, participation: number | null) {
  const { me, m } = ctx;
  const parts: Array<{ label: string; value: number; weight: number }> = [];
  const b = me.benchmarks;
  const isSupport = me.position === 4 || me.position === 5;
  if (b) {
    const keys = isSupport ? ["xp_per_min", "hero_damage_per_min", "hero_healing_per_min"] : ["gold_per_min", "xp_per_min", "last_hits_per_min", "hero_damage_per_min"];
    const vals = keys.filter((k) => b[k]).map((k) => b[k].pct);
    if (vals.length) parts.push({ label: "Hero benchmarks", value: vals.reduce((a, x) => a + x, 0) / vals.length, weight: 0.35 });
  }
  parts.push({ label: "KDA", value: Math.min(1, kda(me.kills, me.deaths, me.assists) / 5), weight: 0.2 });
  const deathsPer10 = me.deaths / Math.max(1, m.duration / 600);
  parts.push({ label: "Deaths per 10 min", value: Math.max(0, 1 - deathsPer10 / 3), weight: 0.15 });
  if (participation != null) parts.push({ label: "Teamfight participation", value: participation / 100, weight: 0.15 });
  if (laneOutcome) parts.push({ label: "Laning result", value: laneOutcome === "won" ? 1 : laneOutcome === "even" ? 0.6 : 0.2, weight: 0.15 });
  const wsum = parts.reduce((a, p) => a + p.weight, 0);
  let raw = parts.reduce((a, p) => a + p.value * p.weight, 0) / wsum;
  if (me.win) raw = Math.min(1, raw + 0.03);
  const score = Math.round((1 + 9 * raw) * 10) / 10;
  return { score, breakdown: parts.map((p) => ({ ...p, value: Math.round(p.value * 100) / 100, weight: Math.round((p.weight / wsum) * 100) / 100 })) };
}

function buildTimeline(
  ctx: Ctx,
  findings: Finding[],
  fights: StructuredAnalysis["fights"],
  timings: StructuredAnalysis["items"]["timings"],
): TimelineEvent[] {
  const { m, me } = ctx;
  const ev: TimelineEvent[] = [];
  for (const k of m.kills) {
    if (k.killerSlot === me.slot) ev.push({ time: k.time, kind: "kill", label: `You killed ${ctx.hero(k.victimSlot)}`, severity: "good", source: k.source });
    if (k.victimSlot === me.slot)
      ev.push({ time: k.time, kind: "death", label: `Killed by ${k.killerSlot != null ? ctx.hero(k.killerSlot) : "non-hero"}`, severity: "bad", source: k.source, findingId: `death-${m.kills.filter((x) => x.victimSlot === me.slot).indexOf(k) + 1}` });
  }
  for (const f of fights)
    ev.push({
      time: f.start,
      kind: "fight",
      label: `Teamfight ${f.outcome} (${f.allyDeaths}–${f.enemyDeaths})`,
      detail: `${mmss(f.start)}–${mmss(f.end)}${f.zone ? ` · ${f.zone}` : ""}${f.playerParticipated ? "" : " · you were not involved"}`,
      severity: f.outcome === "won" ? "good" : f.outcome === "lost" ? "bad" : "neutral",
      source: f.source,
    });
  for (const o of m.objectives ?? []) {
    if (!["tower", "barracks", "roshan", "ancient", "first_blood", "tormentor"].includes(o.kind)) continue;
    const ours = o.kind === "roshan" || o.kind === "tormentor" || o.kind === "first_blood" ? o.team === me.team : o.team !== me.team;
    ev.push({ time: o.time, kind: "objective", label: `${ours ? "Your team" : "Enemy"}: ${o.kind.replace("_", " ")}${o.kind === "tower" || o.kind === "barracks" ? ` (${o.key.replace(/^npc_dota_(goodguys|badguys)_/, "")})` : ""}`, severity: ours ? "good" : "bad", source: "replay" });
  }
  for (const t of timings) ev.push({ time: t.time, kind: "item", label: itemLabel(ctx.c, t.item), severity: "neutral", source: "replay" });
  for (const f of findings) if (f.time != null && f.category !== "death") ev.push({ time: f.time, kind: "finding", label: f.title, severity: f.polarity === "strength" ? "good" : f.polarity === "mistake" ? "bad" : "neutral", findingId: f.id, source: f.source });
  return ev.sort((a, b) => a.time - b.time);
}
