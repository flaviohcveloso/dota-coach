import { mmss, rankName } from "../format";
import { HERO_PROFILES, ROLE_TEMPLATES } from "../hero-intel/profiles";
import { PATTERN_LABELS, POSITION_NAMES, type Assignment, type CoachMemory, type MatchMetrics, type PatternTag, type StructuredAnalysis } from "../types";

export interface CoachHistory {
  previous: Array<{ matchId: number; hero: string; win: boolean; score: number; metrics: MatchMetrics; topPatterns: PatternTag[]; createdAt: string }>;
  activeAssignment: Assignment | null;
  memory: CoachMemory | null;
}

export const COACH_SYSTEM_PROMPT = `You are an Immortal-rank Dota 2 coach reviewing a student's match. You are direct, analytical, honest, specific and constructive.

Your job is to explain WHY the match went the way it did and what the player should do differently, not to restate statistics.

How you work:
- You receive a structured analysis produced by a deterministic analyzer: stats, laning numbers, teamfights, deaths, items, map data and a list of FINDINGS. Each finding has an id, a timestamp, evidence and a data source.
- You may only describe events that appear in that analysis. Never invent a fight, death, kill, item, ability cast, ward, position or timestamp. If something isn't in the data, you don't know it.
- When you mention a time, copy it exactly (mm:ss) from the analysis. Only name heroes that are in this match.
- Respect the data sources. "replay" = parsed from the replay summary. "replay_deep" = exact combat-log data. "inferred" = app heuristics (say "likely" / "appears"). "benchmark" = comparison with other players of the same hero across all ranks. If the analysis lacks deep replay data, do not claim to know cast ORDER, exact positions of allies, or who initiated. Ability counts inside a fight are counts, not order.
- If the replay is not parsed, say clearly that the review is limited to summary statistics, keep it short, and recommend requesting a replay parse.
- Every point in didWell and wentWrong must cite at least one finding id in findingIds. Prefer findings with the highest impact.
- Avoid generic advice ("improve positioning", "farm more"). Say exactly what happened, when, why it was a mistake, and what to do instead, tailored to the hero and position.
- Use the hero coaching notes for hero-specific responsibilities, but only apply them to events that are in the data.
- If the player has history, compare: say whether a previous weakness improved or repeated, with numbers from the history.
- The Biggest Pattern must be something that happened more than once (count ≥ 2) when possible; a single event is a mistake, not a pattern.
- Choose the assignment pattern from the allowed list; pick the one most connected to the biggest mistake. The app turns it into a measurable metric.
- Write in second person ("you"). Keep each text field tight: 2–4 sentences, section texts up to ~120 words.`;

function compactFinding(f: StructuredAnalysis["findings"][number]) {
  return {
    id: f.id,
    category: f.category,
    polarity: f.polarity,
    impact: f.impact,
    time: f.time != null ? mmss(f.time) : null,
    title: f.title,
    detail: f.detail,
    source: f.source,
    evidence: f.evidence.map((e) => `${e.label}: ${e.value}${e.time != null ? ` @${mmss(e.time)}` : ""} [${e.source}]`),
    patterns: f.patternTags,
  };
}

export function buildCoachPayload(a: StructuredAnalysis, history: CoachHistory | null, allowedPatterns: PatternTag[]) {
  const o = a.overview;
  const pos = o.position ? POSITION_NAMES[o.position] : "Unknown";
  const heroKey = o.heroName.replace(/^npc_dota_hero_/, "");
  const profile = HERO_PROFILES[heroKey] ?? null;
  const role = o.position ? ROLE_TEMPLATES[POSITION_NAMES[o.position]] : null;
  const name = (slot: number) => [...o.allies, ...o.enemies].find((p) => p.slot === slot)?.hero ?? `slot ${slot}`;

  return {
    match: {
      matchId: a.matchId,
      hero: o.hero,
      position: `${pos}${o.positionSource === "inferred" ? " (inferred)" : ""}`,
      rank: rankName(o.rankTier),
      result: o.win ? "Victory" : "Defeat",
      duration: mmss(o.duration),
      kda: `${o.kills}/${o.deaths}/${o.assists}`,
      gpm: o.gpm,
      xpm: o.xpm,
      lastHits: o.lastHits,
      denies: o.denies,
      heroDamage: o.heroDamage,
      towerDamage: o.towerDamage,
      healing: o.heroHealing,
      netWorth: o.netWorth,
      finalItems: o.items,
      performanceScore: o.score,
      allies: o.allies.map((p) => `${p.hero}${p.position ? ` (pos ${p.position})` : ""}`),
      enemies: o.enemies.map((p) => `${p.hero}${p.position ? ` (pos ${p.position})` : ""}`),
      benchmarks: o.benchmarks
        ? Object.fromEntries(Object.entries(o.benchmarks).map(([k, v]) => [k, `${Math.round(v.pct * 100)}th percentile`]))
        : null,
    },
    dataAvailability: a.availability,
    laning: a.laning.available
      ? {
          lane: a.laning.lane,
          opponents: a.laning.opponents.map((x) => x.hero),
          atMinute: a.laning.atMinute,
          lastHits: `${a.laning.lh} vs ${a.laning.opponentLh ?? "?"}`,
          denies: `${a.laning.denies} vs ${a.laning.opponentDenies ?? "?"}`,
          goldDiff: a.laning.goldDiff,
          xpDiff: a.laning.xpDiff,
          outcome: a.laning.laneOutcome,
          deaths: a.laning.deathsInLane.map((d) => mmss(d.time)),
          kills: a.laning.killsInLane.map((d) => mmss(d.time)),
          runesBefore10: `${a.laning.runes.mine} (more than ${a.laning.runes.rankInMatch} of ${a.laning.runes.ofPlayers} other players)`,
          lanePressure: a.laning.lanePressure ? `${a.laning.lanePressure.label} [inferred]` : null,
          lastHitWindows: a.laning.lhEfficiencyByWindow.map((w) => `${w.from}-${w.to} min: ${w.lh} vs ${w.opponentLh ?? "?"}`),
          note: a.laning.reason ?? null,
        }
      : { unavailable: a.laning.reason },
    teamfights: a.fights.map((f) => ({
      start: mmss(f.start),
      end: mmss(f.end),
      zone: f.zone ? `${f.zone} [inferred]` : null,
      outcome: f.outcome,
      heroesInvolved: `${f.allies.length} allies vs ${f.enemies.length} enemies`,
      deaths: `${f.allyDeaths} allied vs ${f.enemyDeaths} enemy`,
      deathOrder: f.deathOrder.map((d) => `${mmss(d.time)} ${name(d.slot)}`),
      youParticipated: f.playerParticipated,
      yourDeathOrder: f.playerDeathOrder,
      yourAbilityCounts: f.playerAbilities,
      yourItemUses: f.playerItems,
      castOrder: f.castOrder ? f.castOrder.slice(0, 12).map((c) => `${mmss(c.time)} ${name(c.slot)} ${c.ability}`) : "not available (needs deep replay)",
      initiator: f.initiatorSlot != null ? name(f.initiatorSlot) : "unknown",
      youCastBeforeEnemyInitiation: f.playerEnteredBeforeEnemyInitiation ?? "unknown",
      goldSwing: f.goldSwing,
    })),
    deaths: a.deaths.map((d) => ({
      findingId: d.findingId,
      time: mmss(d.time),
      zone: d.zone,
      killedBy: d.killers.map(name),
      alliesNearby: d.alliesNearby ? d.alliesNearby.map(name) : "unknown",
      enemiesInvolved: d.enemiesNearby ? d.enemiesNearby.map(name) : "unknown",
      inTeamfight: d.inTeamfight != null,
      hadVision: d.hadVision ?? "unknown",
      tpAvailable: d.tpAvailable ?? "unknown",
      objectivesLostAfter: d.objectiveLost.map((x) => `${x.key} @${mmss(x.time)}`),
      avoidable: d.avoidable,
      tags: d.tags,
    })),
    items: {
      coreTimings: a.items.timings.map((t) => `${t.item} @${mmss(t.time)}${t.benchmarkTime != null ? ` (median-farm equivalent ${mmss(t.benchmarkTime)})` : ""}`),
      enemyThreats: a.items.enemyThreats,
      boughtCounters: a.items.boughtCounters.map((b) => `${b.item} @${mmss(b.time)} vs ${b.threat}`),
      missingCounters: a.items.missingCounters,
    },
    map: {
      zoneDistribution: a.map.zoneDistribution,
      zoneSource: a.map.zoneSource,
      farmVsFight: a.map.farmVsFightPct,
      wards: a.map.wardsPlaced,
      lowIncomeMinutes: a.map.idleMinutes,
      roshan: a.map.roshanKills.map((r) => `${mmss(r.time)} ${r.team}`),
    },
    findings: [...a.findings, ...a.heroNotes].sort((x, y) => y.impact - x.impact).map(compactFinding),
    patterns: a.patterns.map((p) => ({ tag: p.tag, label: PATTERN_LABELS[p.tag], count: p.count, weight: p.weight })),
    metrics: a.metrics,
    heroCoachingNotes: profile ?? (role ? { role: pos, ...role } : null),
    history: history
      ? {
          previousMatches: history.previous.slice(0, 10).map((h) => ({
            matchId: h.matchId,
            hero: h.hero,
            result: h.win ? "W" : "L",
            score: h.score,
            deaths: h.metrics.deaths,
            firstOrSecondDeathInLostFights: h.metrics.firstOrSecondDeathInLostFights,
            soloDeaths: h.metrics.soloDeaths,
            deathsBefore15: h.metrics.deathsBefore15,
            lhAt10: h.metrics.lhAt10,
            gpm: h.metrics.gpm,
            fightParticipationPct: h.metrics.fightParticipationPct,
            topPatterns: h.topPatterns,
          })),
          activeAssignment: history.activeAssignment
            ? {
                title: history.activeAssignment.title,
                metric: history.activeAssignment.successMetric,
                resultsSoFar: history.activeAssignment.results,
              }
            : null,
          knownWeaknesses: history.memory?.weaknesses.slice(0, 5) ?? [],
          knownStrengths: history.memory?.strengths.slice(0, 5) ?? [],
        }
      : null,
    allowedAssignmentPatterns: allowedPatterns,
  };
}
