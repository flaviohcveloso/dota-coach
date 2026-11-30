/**
 * Core domain types.
 *
 * Every fact that reaches the UI or the AI coach carries a `DataSource` tag so the
 * product can always tell the player WHERE a statement came from:
 *
 *  - "api"          Match summary data from OpenDota / Valve (available for any public match).
 *  - "replay"       Replay-derived data that OpenDota's parser extracted (purchase log, kill log,
 *                   rune log, ward log, per-minute timelines, teamfights, objectives). Only present
 *                   once the match has been parsed.
 *  - "replay_deep"  Data from our own replay-parser service (exact cast order, unit positions at
 *                   each death, nearby allies/enemies, damage sources). Only present when the
 *                   replay service is configured and the replay file was still downloadable.
 *  - "benchmark"    Percentiles compared against other players (OpenDota hero benchmarks).
 *  - "inferred"     Deterministic heuristics computed by this app from the data above
 *                   (e.g. position 1–5 inference, map zone names, lane pressure estimate).
 *  - "ai"           Natural-language interpretation written by the LLM. Never a source of facts.
 */
export type DataSource = "api" | "replay" | "replay_deep" | "benchmark" | "inferred" | "ai";

export type Team = "radiant" | "dire";

export type Position = 1 | 2 | 3 | 4 | 5;

export const POSITION_NAMES: Record<Position, string> = {
  1: "Carry",
  2: "Mid",
  3: "Offlane",
  4: "Soft Support",
  5: "Hard Support",
};

/** Coordinates in OpenDota's 0–256 cell grid (playable area is roughly 64–192). */
export interface MapPoint {
  x: number;
  y: number;
}

export interface TimedEvent {
  /** Game time in seconds (0 = horn). Negative values are pre-horn. */
  time: number;
}

export interface PurchaseEvent extends TimedEvent {
  item: string; // internal name without "item_" prefix, e.g. "black_king_bar"
}

export interface KillEvent extends TimedEvent {
  killerSlot: number | null; // null when killer is not a hero (tower, creep, neutral) or unknown
  victimSlot: number;
  source: DataSource;
  /** Location of the death if known. */
  location?: MapPoint;
  locationSource?: DataSource;
}

export interface RuneEvent extends TimedEvent {
  slot: number;
  rune: string;
}

export interface WardEvent extends TimedEvent {
  slot: number;
  kind: "observer" | "sentry";
  location: MapPoint;
  /** Time the ward expired or was destroyed, if known. */
  endTime?: number;
}

export interface ObjectiveEvent extends TimedEvent {
  kind: "tower" | "barracks" | "ancient" | "roshan" | "aegis" | "first_blood" | "tormentor" | "other";
  /** Team that LOST the building / was the victim side; for roshan/aegis the team that took it. */
  team: Team | null;
  /** Raw key, e.g. "npc_dota_goodguys_tower1_mid". */
  key: string;
  slot?: number | null;
}

export interface TeamfightPlayer {
  slot: number;
  participated: boolean;
  deaths: number;
  kills: number;
  damage: number;
  healing: number;
  goldDelta: number;
  xpDelta: number;
  abilityUses: Record<string, number>; // ability name -> count (no order from OpenDota)
  itemUses: Record<string, number>;
  deathLocations: MapPoint[];
}

export interface Teamfight {
  start: number;
  end: number;
  lastDeath: number;
  deaths: number;
  players: TeamfightPlayer[];
  source: DataSource;
}

/** Deep replay data from our own replay-parser service. */
export interface DeepReplay {
  version: number;
  matchId: number;
  casts: Array<{ time: number; casterSlot: number; ability: string; targetSlot: number | null; kind: "ability" | "item" }>;
  deaths: Array<{
    time: number;
    victimSlot: number;
    killerSlot: number | null;
    killerName: string;
    inflictor: string | null;
    location: MapPoint | null;
    alliesNearby: number[]; // slots within ~1200 units (≈ 9 grid cells)
    enemiesNearby: number[];
    /** Damage received in the 8 s before death, grouped by source (hero slot or unit name) + inflictor. */
    damageTaken: Array<{ attacker: string; attackerSlot: number | null; inflictor: string | null; amount: number }>;
  }>;
  /** Sampled hero positions, one sample per player every `sampleInterval` seconds. */
  positions: { sampleInterval: number; samples: Array<{ time: number; slot: number; x: number; y: number; alive: boolean }> };
  tpUses: Array<{ time: number; slot: number }>;
}

export interface NormalizedPlayer {
  slot: number; // 0-9 (0-4 radiant, 5-9 dire)
  playerSlotRaw: number; // OpenDota/Valve player_slot (0-4, 128-132)
  team: Team;
  accountId: number | null;
  personaName: string | null;
  heroId: number;
  heroName: string; // npc_dota_hero_x
  heroLocalized: string;
  rankTier: number | null;
  win: boolean;
  kills: number;
  deaths: number;
  assists: number;
  gpm: number;
  xpm: number;
  lastHits: number;
  denies: number;
  heroDamage: number;
  towerDamage: number;
  heroHealing: number;
  netWorth: number;
  level: number;
  items: string[]; // final inventory, internal names
  backpack: string[];
  neutralItem: string | null;
  skillBuild: Array<{ level: number; ability: string; time?: number }>;
  /** OpenDota lane (1 bot,2 mid,3 top,4/5 jungle) — replay-derived. */
  lane: number | null;
  laneRole: number | null;
  isRoaming: boolean | null;
  position: Position | null;
  positionSource: DataSource | null;
  // Per-minute timelines (replay)
  goldT: number[] | null;
  xpT: number[] | null;
  lhT: number[] | null;
  dnT: number[] | null;
  purchases: PurchaseEvent[] | null;
  runes: RuneEvent[] | null;
  wards: WardEvent[] | null;
  lanePos: Record<string, Record<string, number>> | null;
  abilityUsesTotal: Record<string, number> | null;
  itemUsesTotal: Record<string, number> | null;
  damageTakenBySource: Record<string, number> | null;
  killedBy: Record<string, number> | null;
  campsStacked: number | null;
  stuns: number | null;
  benchmarks: Record<string, { raw: number; pct: number }> | null;
  buybacks: number[] | null;
}

export interface NormalizedMatch {
  matchId: number;
  startTime: number; // unix seconds
  duration: number;
  radiantWin: boolean;
  gameMode: number;
  lobbyType: number;
  patch: number | null;
  region: number | null;
  avgRankTier: number | null;
  radiantScore: number;
  direScore: number;
  players: NormalizedPlayer[];
  kills: KillEvent[];
  teamfights: Teamfight[] | null;
  objectives: ObjectiveEvent[] | null;
  radiantGoldAdv: number[] | null;
  radiantXpAdv: number[] | null;
  deep: DeepReplay | null;
  availability: DataAvailability;
  replayUrl: string | null;
}

export interface DataAvailability {
  /** Basic summary stats (always true for a valid match). */
  summary: boolean;
  /** OpenDota parsed replay data present. */
  replayParsed: boolean;
  /** Our deep replay service data present. */
  deepReplay: boolean;
  /** STRATZ enrichment (exact positions) present. */
  stratz: boolean;
  /** Human-readable notes about missing data (private profiles, unparsed replay, expired replay...). */
  notes: string[];
}

// ---------------------------------------------------------------------------
// Analysis output
// ---------------------------------------------------------------------------

export type Category = "overall" | "laning" | "teamfight" | "death" | "itemization" | "map" | "hero";

export interface EvidenceItem {
  label: string;
  value: string | number;
  time?: number;
  source: DataSource;
}

/**
 * A finding is a deterministic, evidence-backed observation produced by the analyzer.
 * The AI coach can only talk about findings; it cannot create new ones.
 */
export interface Finding {
  id: string; // stable within an analysis, e.g. "death-3"
  category: Category;
  polarity: "strength" | "mistake" | "neutral";
  /** 0-100: estimated impact on the match outcome / improvement potential. */
  impact: number;
  time?: number;
  endTime?: number;
  title: string;
  detail: string;
  evidence: EvidenceItem[];
  source: DataSource; // the weakest/most-derived source among its evidence
  patternTags: PatternTag[];
}

export type PatternTag =
  | "early_fight_entry"
  | "dying_alone"
  | "death_without_vision"
  | "death_gave_objective"
  | "overextension"
  | "laning_deficit"
  | "laning_deaths"
  | "low_farm_efficiency"
  | "low_fight_participation"
  | "late_core_items"
  | "no_tp_escape"
  | "unfavorable_fights"
  | "passive_farming"
  | "low_rune_control"
  | "good_fight_impact"
  | "strong_laning"
  | "efficient_farming";

export const PATTERN_LABELS: Record<PatternTag, string> = {
  early_fight_entry: "Entering teamfights too early",
  dying_alone: "Dying alone / without allies nearby",
  death_without_vision: "Dying without vision",
  death_gave_objective: "Deaths that gave away objectives",
  overextension: "Overextending into enemy territory",
  laning_deficit: "Losing the lane on farm/XP",
  laning_deaths: "Dying during the laning phase",
  low_farm_efficiency: "Low farming efficiency",
  low_fight_participation: "Missing teamfights",
  late_core_items: "Delayed core item timings",
  no_tp_escape: "No Teleport Scroll available",
  unfavorable_fights: "Taking unfavorable fights",
  passive_farming: "Farming too passively",
  low_rune_control: "Weak rune control",
  good_fight_impact: "High teamfight impact",
  strong_laning: "Strong laning",
  efficient_farming: "Efficient farming",
};

/** Measurable per-match metrics used for progression + assignment tracking. */
export interface MatchMetrics {
  kda: number;
  kills: number;
  deaths: number;
  assists: number;
  gpm: number;
  xpm: number;
  lastHits: number;
  heroDamage: number;
  win: boolean;
  deathsBefore15: number | null;
  lhAt10: number | null;
  goldDiffAt10: number | null; // vs primary lane opponent
  xpDiffAt10: number | null;
  fightParticipationPct: number | null;
  firstOrSecondDeathInLostFights: number | null;
  firstToDieInFights: number | null;
  soloDeaths: number | null;
  deathsWithoutVision: number | null;
  deathsGivingObjectives: number | null;
  firstCoreItemTime: number | null;
  firstCoreItem: string | null;
  runesBefore10: number | null;
  performanceScore: number;
}

export type MetricKey = Exclude<keyof MatchMetrics, "win" | "firstCoreItem">;

export interface LaningAnalysis {
  available: boolean;
  reason?: string;
  lane: string | null;
  opponents: Array<{ slot: number; hero: string; heroId: number }>;
  primaryOpponentSlot: number | null;
  atMinute: number; // 10 normally
  lh: number | null;
  opponentLh: number | null;
  denies: number | null;
  opponentDenies: number | null;
  goldDiff: number | null;
  xpDiff: number | null;
  goldDiffSeries: Array<{ minute: number; gold: number; xp: number; lh: number }>;
  deathsInLane: KillEvent[];
  killsInLane: KillEvent[];
  runes: { mine: number; rankInMatch: number | null; ofPlayers: number };
  lanePressure: { value: number; label: string; source: DataSource } | null;
  lhEfficiencyByWindow: Array<{ from: number; to: number; lh: number; opponentLh: number | null }>;
  laneOutcome: "won" | "even" | "lost" | null;
  benchmarkLhPct: number | null;
}

export interface FightAnalysis {
  index: number;
  start: number;
  end: number;
  location: MapPoint | null;
  zone: string | null;
  allies: number[]; // participating ally slots
  enemies: number[];
  allyDeaths: number;
  enemyDeaths: number;
  playerParticipated: boolean;
  playerDied: boolean;
  playerDeathOrder: number | null; // 1-based among all deaths in the fight
  deathOrder: Array<{ time: number; slot: number }>;
  playerAbilities: Record<string, number>;
  playerItems: Record<string, number>;
  castOrder: Array<{ time: number; slot: number; ability: string }> | null; // deep replay only
  initiatorSlot: number | null;
  initiatorSource: DataSource | null;
  playerEnteredBeforeEnemyInitiation: boolean | null;
  outcome: "won" | "lost" | "even";
  goldSwing: number; // player's team perspective
  numbers: "advantage" | "even" | "disadvantage";
  playerDamage: number;
  source: DataSource;
}

export interface DeathAnalysis {
  index: number;
  time: number;
  location: MapPoint | null;
  zone: string | null;
  locationSource: DataSource | null;
  killers: number[]; // enemy slots credited (hero kill) or involved
  killerNonHero: string | null;
  alliesNearby: number[] | null; // null = unknown
  alliesNearbySource: DataSource | null;
  enemiesNearby: number[] | null;
  inTeamfight: number | null; // fight index
  abilitiesUsedBefore: string[] | null; // deep only
  damageSources: Array<{ name: string; amount: number }> | null; // deep only
  objectiveLost: ObjectiveEvent[];
  hadVision: boolean | null;
  tpAvailable: boolean | null;
  avoidable: "likely" | "possibly" | "unlikely" | "unknown";
  tags: PatternTag[];
  goldLost: number | null;
  impact: number;
  findingId: string;
}

export interface ItemTiming {
  item: string;
  time: number;
  cost: number | null;
  isCore: boolean;
  benchmarkTime: number | null; // inferred expected time at 50th pct GPM for this hero
  delta: number | null;
}

export interface ItemAnalysis {
  available: boolean;
  timings: ItemTiming[];
  finalItems: string[];
  enemyThreats: Array<{ kind: string; heroes: string[]; suggestion: string[] }>;
  missingCounters: Array<{ threat: string; items: string[]; heroes: string[] }>;
  boughtCounters: Array<{ threat: string; item: string; time: number }>;
}

export interface MapAnalysis {
  available: boolean;
  zoneDistribution: Array<{ zone: string; pct: number }> | null; // laning-phase lane_pos (replay) or deep positions
  zoneSource: DataSource | null;
  farmVsFightPct: { farm: number; fight: number } | null;
  objectives: ObjectiveEvent[];
  roshanKills: Array<{ time: number; team: Team | null }>;
  wardsPlaced: { observer: number; sentry: number } | null;
  idleMinutes: number[] | null; // minutes with very low gold gain (farming gaps)
}

export interface TimelineEvent {
  time: number;
  kind: "kill" | "death" | "assist" | "fight" | "objective" | "item" | "rune" | "ward" | "finding";
  label: string;
  detail?: string;
  severity?: "good" | "bad" | "neutral";
  findingId?: string;
  source: DataSource;
}

export interface StructuredAnalysis {
  version: number;
  matchId: number;
  playerSlot: number;
  accountId: number | null;
  generatedAt: string;
  availability: DataAvailability;
  overview: {
    hero: string;
    heroId: number;
    heroName: string;
    rankTier: number | null;
    position: Position | null;
    positionSource: DataSource | null;
    win: boolean;
    duration: number;
    startTime: number;
    team: Team;
    kills: number;
    deaths: number;
    assists: number;
    gpm: number;
    xpm: number;
    lastHits: number;
    denies: number;
    heroDamage: number;
    towerDamage: number;
    heroHealing: number;
    netWorth: number;
    level: number;
    items: string[];
    neutralItem: string | null;
    skillBuild: Array<{ level: number; ability: string; time?: number }>;
    benchmarks: Record<string, { raw: number; pct: number }> | null;
    score: number;
    scoreBreakdown: Array<{ label: string; value: number; weight: number }>;
    allies: Array<{ slot: number; hero: string; heroId: number; position: Position | null }>;
    enemies: Array<{ slot: number; hero: string; heroId: number; position: Position | null }>;
  };
  laning: LaningAnalysis;
  fights: FightAnalysis[];
  deaths: DeathAnalysis[];
  items: ItemAnalysis;
  map: MapAnalysis;
  findings: Finding[];
  patterns: Array<{ tag: PatternTag; count: number; weight: number; findingIds: string[] }>;
  metrics: MatchMetrics;
  timeline: TimelineEvent[];
  heroNotes: Finding[];
}

// ---------------------------------------------------------------------------
// AI coach output
// ---------------------------------------------------------------------------

export interface CoachPoint {
  title: string;
  text: string;
  time: number | null;
  findingIds: string[];
}

export interface Assignment {
  id: string;
  accountId: number | null;
  createdFromMatchId: number;
  createdAt: string;
  pattern: PatternTag;
  title: string;
  instruction: string;
  successMetric: { metric: MetricKey; comparator: "<=" | ">=" ; target: number; description: string };
  games: number; // 3
  results: Array<{ matchId: number; value: number | null; passed: boolean | null }>;
  status: "active" | "passed" | "failed" | "replaced";
}

export interface CoachReport {
  model: string | null; // null = deterministic fallback (no LLM configured)
  takeaway: {
    score: number;
    summary: string;
    biggestStrength: string;
    biggestWeakness: string;
    mostImportantMistake: string;
    keySkill: string;
  };
  didWell: CoachPoint[];
  wentWrong: CoachPoint[];
  biggestPattern: { tag: PatternTag; text: string; findingIds: string[] } | null;
  sections: {
    laning: string;
    teamfights: string;
    deaths: string;
    itemization: string;
    map: string;
    hero: string;
  };
  progressNote: string | null;
  assignment: Omit<Assignment, "id" | "accountId" | "createdFromMatchId" | "createdAt" | "results" | "status">;
  grounding: { removedClaims: string[]; checkedTimestamps: number; warnings: string[] };
}

export interface StoredAnalysis {
  id: string;
  matchId: number;
  accountId: number | null;
  playerSlot: number;
  ownerId: string; // profile id
  createdAt: string;
  heroId: number;
  win: boolean;
  score: number;
  position: Position | null;
  analysis: StructuredAnalysis;
  report: CoachReport;
}

export interface Profile {
  id: string; // "steam:<account_id>" or "local:<uuid>"
  accountId: number | null;
  steamVerified: boolean;
  personaName: string | null;
  avatarUrl: string | null;
  rankTier: number | null;
  createdAt: string;
  coachMemory: CoachMemory;
}

export interface CoachMemory {
  strengths: Array<{ tag: PatternTag; count: number; lastSeen: number }>;
  weaknesses: Array<{ tag: PatternTag; count: number; lastSeen: number }>;
  notes: string[];
}

export interface ChatMessage {
  id: string;
  ownerId: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  matchId: number | null;
}
