import type { Assignment, MatchMetrics, MetricKey, PatternTag, StructuredAnalysis } from "../types";

interface Template {
  metric: MetricKey;
  comparator: "<=" | ">=";
  target: (current: number | null, a: StructuredAnalysis) => number;
  title: string;
  instruction: string;
  describe: (target: number) => string;
}

const roundTo = (n: number, step: number) => Math.round(n / step) * step;

export const ASSIGNMENT_TEMPLATES: Partial<Record<PatternTag, Template>> = {
  early_fight_entry: {
    metric: "firstOrSecondDeathInLostFights",
    comparator: "<=",
    target: (c) => (c != null && c >= 3 ? 1 : 0),
    title: "Enter fights after the enemy commits",
    instruction:
      "Before every fight, identify the enemy's main initiation spell. Stay at the edge of the fight (just outside their cast range) until it is used, then enter with your full combo.",
    describe: (t) => `Be among the first two deaths in a lost teamfight at most ${t} time(s) per game.`,
  },
  unfavorable_fights: {
    metric: "firstOrSecondDeathInLostFights",
    comparator: "<=",
    target: (c) => (c != null && c >= 3 ? 1 : 0),
    title: "Only fight with the numbers",
    instruction: "Before committing, count visible allies and enemies. If your team has fewer heroes nearby, back off and wait for the group or for the enemy to split.",
    describe: (t) => `Be among the first two deaths in a lost teamfight at most ${t} time(s) per game.`,
  },
  dying_alone: {
    metric: "soloDeaths",
    comparator: "<=",
    target: (c) => Math.max(0, (c ?? 2) - 2),
    title: "Stop dying alone",
    instruction: "When three or more enemies are missing from the minimap, farm only on your side of the map or next to a teammate. Carry a Teleport Scroll at all times.",
    describe: (t) => `${t} or fewer isolated deaths (no allies involved) per game.`,
  },
  overextension: {
    metric: "soloDeaths",
    comparator: "<=",
    target: (c) => Math.max(0, (c ?? 2) - 2),
    title: "Respect the enemy half of the map",
    instruction: "Do not farm or walk past the river on the enemy side unless your team is pushing with you or you have vision and the enemy cores are shown elsewhere.",
    describe: (t) => `${t} or fewer isolated deaths per game.`,
  },
  death_without_vision: {
    metric: "deathsWithoutVision",
    comparator: "<=",
    target: (c) => Math.max(0, (c ?? 2) - 2),
    title: "Play inside your vision",
    instruction: "Before farming a jungle area or moving to an objective, check that an allied observer ward covers it; if not, place one or farm somewhere else.",
    describe: (t) => `${t} or fewer deaths without allied observer coverage per game.`,
  },
  death_gave_objective: {
    metric: "deathsGivingObjectives",
    comparator: "<=",
    target: () => 0,
    title: "Don't die before objectives",
    instruction: "When the enemy is grouped near one of your towers or Roshan is up, play defensively and stay with your team. Your death right before an objective costs a building.",
    describe: () => "No deaths followed by a lost building or Roshan within 75 seconds.",
  },
  laning_deficit: {
    metric: "lhAt10",
    comparator: ">=",
    target: (c) => roundTo((c ?? 30) + 8, 1),
    title: "Win your last-hit battles",
    instruction: "In lane, prioritise last hits over harass between 0:00 and 10:00. Stand where you can hit the creep the moment it drops low and deny when the opponent goes for a last hit.",
    describe: (t) => `At least ${t} last hits at 10:00.`,
  },
  laning_deaths: {
    metric: "deathsBefore15",
    comparator: "<=",
    target: (c) => Math.max(0, Math.min(1, (c ?? 2) - 1)),
    title: "Survive the laning phase",
    instruction: "Track the enemy supports' positions; when two or more are missing, step back behind your creep wave and keep a Teleport Scroll ready.",
    describe: (t) => `${t} or fewer deaths before 15:00.`,
  },
  low_farm_efficiency: {
    metric: "gpm",
    comparator: ">=",
    target: (c) => roundTo((c ?? 400) * 1.1, 10),
    title: "Farm with a plan",
    instruction: "After each fight, decide your next three farming stops (lane wave → nearby camps → next wave). Never walk across the map without farming on the way.",
    describe: (t) => `GPM of at least ${t}.`,
  },
  passive_farming: {
    metric: "gpm",
    comparator: ">=",
    target: (c) => roundTo((c ?? 400) * 1.1, 10),
    title: "Remove dead time",
    instruction: "Keep moving between farm and objectives. If you have a big item, use it within two minutes to take a tower or fight.",
    describe: (t) => `GPM of at least ${t}.`,
  },
  low_fight_participation: {
    metric: "fightParticipationPct",
    comparator: ">=",
    target: (c) => Math.min(80, Math.max(60, (c ?? 40) + 20)),
    title: "Show up to the fights",
    instruction: "Watch the minimap every few seconds. When your team groups for an objective, join or Teleport in instead of finishing your current camp.",
    describe: (t) => `Take part in at least ${t}% of teamfights.`,
  },
  late_core_items: {
    metric: "firstCoreItemTime",
    comparator: "<=",
    target: (c) => roundTo((c ?? 1200) - 120, 30),
    title: "Hit your first core item faster",
    instruction: "Plan your first core item before the game. Avoid buying non-essential items before it, and stack/farm camps between waves.",
    describe: (t) => `First core item completed by ${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}.`,
  },
  low_rune_control: {
    metric: "runesBefore10",
    comparator: ">=",
    target: () => 3,
    title: "Take control of the runes",
    instruction: "Set a mental alarm for every power rune (every 2 minutes) and bounty/wisdom rune; move to the rune 15 seconds early when your wave allows.",
    describe: (t) => `Pick up at least ${t} runes before 10:00.`,
  },
};

const FALLBACK: Template = {
  metric: "deaths",
  comparator: "<=",
  target: (c) => Math.max(2, (c ?? 6) - 2),
  title: "Cut down unnecessary deaths",
  instruction: "Before each move, ask: do I know where the enemy cores are, and can I escape if they show up? If the answer is no, wait or play with your team.",
  describe: (t) => `${t} or fewer deaths per game.`,
};

export function assignmentPatterns(): PatternTag[] {
  return Object.keys(ASSIGNMENT_TEMPLATES) as PatternTag[];
}

/** Builds a measurable assignment for a pattern from the match metrics. */
export function buildAssignment(pattern: PatternTag | null, a: StructuredAnalysis): Pick<Assignment, "pattern" | "title" | "instruction" | "successMetric" | "games"> {
  const t = (pattern && ASSIGNMENT_TEMPLATES[pattern]) || FALLBACK;
  // A metric that's unavailable (e.g. unparsed replay) falls back to deaths.
  const metricVal = a.metrics[t.metric] as number | null;
  const tpl = metricVal == null && t !== FALLBACK ? FALLBACK : t;
  const current = a.metrics[tpl.metric] as number | null;
  const target = tpl.target(current, a);
  return {
    pattern: pattern ?? "unfavorable_fights",
    title: tpl.title,
    instruction: tpl.instruction,
    successMetric: { metric: tpl.metric, comparator: tpl.comparator, target, description: tpl.describe(target) },
    games: 3,
  };
}

export function evaluateMetric(metrics: MatchMetrics, sm: Assignment["successMetric"]): { value: number | null; passed: boolean | null } {
  const v = metrics[sm.metric] as number | null;
  if (v == null) return { value: null, passed: null };
  return { value: v, passed: sm.comparator === "<=" ? v <= sm.target : v >= sm.target };
}

/** Applies a newly analysed match to an active assignment and updates its status. */
export function applyMatchToAssignment(as: Assignment, matchId: number, metrics: MatchMetrics): Assignment {
  if (as.status !== "active" || as.results.some((r) => r.matchId === matchId) || matchId === as.createdFromMatchId) return as;
  const r = evaluateMetric(metrics, as.successMetric);
  const results = [...as.results, { matchId, ...r }];
  let status: Assignment["status"] = "active";
  const scored = results.filter((x) => x.passed != null);
  if (scored.length >= as.games) {
    const passes = scored.filter((x) => x.passed).length;
    status = passes >= Math.ceil(as.games * 0.66) ? "passed" : "failed";
  }
  return { ...as, results, status };
}
