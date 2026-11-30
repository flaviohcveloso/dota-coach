import { PATTERN_LABELS, POSITION_NAMES, type Assignment, type PatternTag, type StoredAnalysis } from "./types";

export interface ProgressSummary {
  matches: number;
  winRate: number | null;
  avgScore: number | null;
  avgKda: number | null;
  avgDeaths: number | null;
  series: Array<{
    matchId: number;
    date: number;
    hero: string;
    win: boolean;
    score: number;
    kda: number;
    gpm: number;
    xpm: number;
    deaths: number;
    deathsBefore15: number | null;
    fightParticipationPct: number | null;
    firstCoreItemTime: number | null;
    firstOrSecondDeathInLostFights: number | null;
  }>;
  byHero: Array<{ heroId: number; hero: string; heroName: string; games: number; wins: number; avgScore: number }>;
  byPosition: Array<{ position: string; games: number; wins: number; avgScore: number }>;
  recurring: Array<{ tag: PatternTag; label: string; matches: number; recent: number; previous: number; trend: "improving" | "worsening" | "steady" | "new"; positive: boolean }>;
  assignments: Assignment[];
}

const POSITIVE: PatternTag[] = ["good_fight_impact", "strong_laning", "efficient_farming"];
const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100) / 100 : null);

export function summarizeProgress(analyses: StoredAnalysis[], assignments: Assignment[]): ProgressSummary {
  const sorted = [...analyses].sort((a, b) => a.analysis.overview.startTime - b.analysis.overview.startTime);
  const series = sorted.map((a) => ({
    matchId: a.matchId,
    date: a.analysis.overview.startTime,
    hero: a.analysis.overview.hero,
    win: a.win,
    score: a.score,
    kda: a.analysis.metrics.kda,
    gpm: a.analysis.metrics.gpm,
    xpm: a.analysis.metrics.xpm,
    deaths: a.analysis.metrics.deaths,
    deathsBefore15: a.analysis.metrics.deathsBefore15,
    fightParticipationPct: a.analysis.metrics.fightParticipationPct,
    firstCoreItemTime: a.analysis.metrics.firstCoreItemTime,
    firstOrSecondDeathInLostFights: a.analysis.metrics.firstOrSecondDeathInLostFights,
  }));

  const heroMap = new Map<number, { hero: string; heroName: string; games: number; wins: number; scores: number[] }>();
  const posMap = new Map<string, { games: number; wins: number; scores: number[] }>();
  for (const a of sorted) {
    const h = heroMap.get(a.heroId) ?? { hero: a.analysis.overview.hero, heroName: a.analysis.overview.heroName, games: 0, wins: 0, scores: [] };
    h.games++;
    if (a.win) h.wins++;
    h.scores.push(a.score);
    heroMap.set(a.heroId, h);
    const pk = a.position ? POSITION_NAMES[a.position] : "Unknown";
    const p = posMap.get(pk) ?? { games: 0, wins: 0, scores: [] };
    p.games++;
    if (a.win) p.wins++;
    p.scores.push(a.score);
    posMap.set(pk, p);
  }

  // Recurring patterns: in how many matches each tag appears; recent 5 vs previous 5.
  const tagsPerMatch = sorted.map((a) => new Set(a.analysis.patterns.map((p) => p.tag)));
  const recentSets = tagsPerMatch.slice(-5);
  const prevSets = tagsPerMatch.slice(-10, -5);
  const all = new Set(tagsPerMatch.flatMap((s) => [...s]));
  const recurring = [...all]
    .map((tag) => {
      const matches = tagsPerMatch.filter((s) => s.has(tag)).length;
      const recent = recentSets.filter((s) => s.has(tag)).length / Math.max(1, recentSets.length);
      const previous = prevSets.length ? prevSets.filter((s) => s.has(tag)).length / prevSets.length : -1;
      const positive = POSITIVE.includes(tag);
      let trend: ProgressSummary["recurring"][number]["trend"] = "steady";
      if (previous < 0) trend = "new";
      else if (recent < previous - 0.15) trend = positive ? "worsening" : "improving";
      else if (recent > previous + 0.15) trend = positive ? "improving" : "worsening";
      return { tag, label: PATTERN_LABELS[tag], matches, recent: Math.round(recent * 100), previous: previous < 0 ? 0 : Math.round(previous * 100), trend, positive };
    })
    .sort((a, b) => b.matches - a.matches);

  return {
    matches: sorted.length,
    winRate: sorted.length ? Math.round((sorted.filter((a) => a.win).length / sorted.length) * 100) : null,
    avgScore: avg(sorted.map((a) => a.score)),
    avgKda: avg(sorted.map((a) => a.analysis.metrics.kda)),
    avgDeaths: avg(sorted.map((a) => a.analysis.metrics.deaths)),
    series,
    byHero: [...heroMap.entries()].map(([heroId, h]) => ({ heroId, hero: h.hero, heroName: h.heroName, games: h.games, wins: h.wins, avgScore: avg(h.scores) ?? 0 })).sort((a, b) => b.games - a.games),
    byPosition: [...posMap.entries()].map(([position, p]) => ({ position, games: p.games, wins: p.wins, avgScore: avg(p.scores) ?? 0 })).sort((a, b) => b.games - a.games),
    recurring,
    assignments,
  };
}
