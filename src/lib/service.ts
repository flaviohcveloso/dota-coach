import "server-only";
import { analyzeMatch } from "./analysis/analyze";
import type { HeroBenchmarks } from "./analysis/context";
import { normalizeMatch } from "./analysis/normalize";
import { applyMatchToAssignment } from "./coach/assignments";
import type { CoachHistory } from "./coach/prompt";
import { generateCoachReport } from "./coach/report";
import { getConstants } from "./data/constants";
import { DataSourceError } from "./data/http";
import { isParsed, opendota, type ODMatch } from "./data/opendota";
import { fetchDeepReplay } from "./data/replay-service";
import { stratzPositions } from "./data/stratz";
import { getStore } from "./store";
import type { Assignment, CoachMemory, PatternTag, Profile, StoredAnalysis } from "./types";

/** Hero names, plus item/ability names (so "Monkey King Bar" isn't mistaken for the hero). */
export function groundingNames(c: Awaited<ReturnType<typeof getConstants>>): [string[], string[]] {
  return [
    Object.values(c.heroes).map((h) => h.localized_name),
    [...Object.values(c.items).map((i) => i.dname ?? ""), ...Object.values(c.abilities).map((x) => x.dname ?? "")].filter(Boolean),
  ];
}

const UNPARSED_TTL_MS = 10 * 60 * 1000;

/** Loads a match from cache or OpenDota. Parsed matches are cached forever. */
export async function loadMatch(matchId: number, opts: { refresh?: boolean } = {}): Promise<ODMatch> {
  const store = getStore();
  const cached = await store.getCachedMatch(matchId);
  if (cached && !opts.refresh && (cached.parsed || Date.now() - Date.parse(cached.fetchedAt) < UNPARSED_TTL_MS)) return cached.data;
  try {
    const data = await opendota.match(matchId);
    if (!data?.players?.length) throw new DataSourceError("Match has no player data", "not_found", "OpenDota");
    await store.putCachedMatch({ matchId, data, parsed: isParsed(data), fetchedAt: new Date().toISOString() });
    return data;
  } catch (e) {
    if (cached) return cached.data; // serve stale on network/rate-limit errors
    throw e;
  }
}

export async function requestParse(matchId: number) {
  const store = getStore();
  const existing = await store.getParseJob(matchId);
  if (existing?.status === "pending" && Date.now() - Date.parse(existing.requestedAt) < 15 * 60 * 1000) return existing;
  const res = await opendota.requestParse(matchId);
  const job = { matchId, jobId: res.job?.jobId ?? null, requestedAt: new Date().toISOString(), status: "pending" as const };
  await store.putParseJob(job);
  return job;
}

/** Checks whether a parse finished. Returns the fresh match when it did. */
export async function parseStatus(matchId: number): Promise<{ status: "pending" | "done" | "failed" | "none"; parsed: boolean }> {
  const store = getStore();
  const job = await store.getParseJob(matchId);
  if (!job) {
    const m = await loadMatch(matchId);
    return { status: "none", parsed: isParsed(m) };
  }
  if (job.status !== "pending") return { status: job.status, parsed: job.status === "done" };
  let stillRunning = false;
  if (job.jobId != null) {
    try {
      stillRunning = (await opendota.parseJob(job.jobId)) != null;
    } catch {
      stillRunning = true;
    }
  }
  if (stillRunning) return { status: "pending", parsed: false };
  const m = await loadMatch(matchId, { refresh: true });
  if (isParsed(m)) {
    await store.putParseJob({ ...job, status: "done" });
    return { status: "done", parsed: true };
  }
  // The job finished but no parsed data: replay likely expired or unavailable.
  if (Date.now() - Date.parse(job.requestedAt) > 5 * 60 * 1000) {
    await store.putParseJob({ ...job, status: "failed", error: "OpenDota could not parse this replay (it may have expired — Valve keeps replays for roughly 2 weeks)." });
    return { status: "failed", parsed: false };
  }
  return { status: "pending", parsed: false };
}

const benchCache = new Map<number, HeroBenchmarks | null>();
export async function heroBenchmarks(heroId: number): Promise<HeroBenchmarks | null> {
  if (benchCache.has(heroId)) return benchCache.get(heroId)!;
  try {
    const r = await opendota.benchmarks(heroId);
    const out: HeroBenchmarks = {};
    for (const [k, arr] of Object.entries(r.result ?? {})) out[k] = Object.fromEntries(arr.map((x) => [String(x.percentile), x.value]));
    benchCache.set(heroId, out);
    return out;
  } catch {
    return null;
  }
}

function updateMemory(mem: CoachMemory, a: StoredAnalysis): CoachMemory {
  const bump = (list: CoachMemory["strengths"], tag: PatternTag) => {
    const e = list.find((x) => x.tag === tag);
    if (e) {
      e.count++;
      e.lastSeen = a.matchId;
    } else list.push({ tag, count: 1, lastSeen: a.matchId });
  };
  const strengths = [...mem.strengths.map((x) => ({ ...x }))];
  const weaknesses = [...mem.weaknesses.map((x) => ({ ...x }))];
  const positive: PatternTag[] = ["good_fight_impact", "strong_laning", "efficient_farming"];
  for (const p of a.analysis.patterns.slice(0, 4)) bump(positive.includes(p.tag) ? strengths : weaknesses, p.tag);
  strengths.sort((x, y) => y.count - x.count);
  weaknesses.sort((x, y) => y.count - x.count);
  return { ...mem, strengths: strengths.slice(0, 12), weaknesses: weaknesses.slice(0, 12) };
}

export async function buildHistory(profile: Profile, excludeMatchId?: number): Promise<CoachHistory> {
  const store = getStore();
  const [analyses, assignments] = await Promise.all([store.listAnalyses(profile.id, 30), store.listAssignments(profile.id)]);
  return {
    previous: analyses
      .filter((a) => a.matchId !== excludeMatchId)
      .map((a) => ({
        matchId: a.matchId,
        hero: a.analysis.overview.hero,
        win: a.win,
        score: a.score,
        metrics: a.analysis.metrics,
        topPatterns: a.analysis.patterns.slice(0, 3).map((p) => p.tag),
        createdAt: a.createdAt,
      })),
    activeAssignment: assignments.find((x) => x.status === "active") ?? null,
    memory: profile.coachMemory,
  };
}

/**
 * The full pipeline: fetch → normalize (+STRATZ, +deep replay) → deterministic analysis →
 * AI coach report (grounded) → persist → update assignments & coach memory.
 */
export async function runAnalysis(profile: Profile, matchId: number, playerSlot: number, opts: { force?: boolean } = {}): Promise<StoredAnalysis> {
  const store = getStore();
  if (!opts.force) {
    const existing = await store.findAnalysis(profile.id, matchId, playerSlot);
    if (existing) return existing;
  }
  const [raw, c] = await Promise.all([loadMatch(matchId), getConstants()]);
  const heroId = raw.players.find((p) => (p.player_slot >= 128 ? p.player_slot - 123 : p.player_slot) === playerSlot)?.hero_id;
  const [positions, deep, bench] = await Promise.all([
    stratzPositions(matchId),
    isParsed(raw) ? fetchDeepReplay(raw, Object.fromEntries(Object.values(c.heroes).map((h) => [h.id, h.name]))) : Promise.resolve(null),
    heroId ? heroBenchmarks(heroId) : Promise.resolve(null),
  ]);
  const normalized = normalizeMatch(raw, c, { stratzPositions: positions, deep });
  const analysis = analyzeMatch(normalized, playerSlot, c, bench);
  const history = await buildHistory(profile, matchId);
  const report = await generateCoachReport(analysis, history, ...groundingNames(c));

  const stored: StoredAnalysis = {
    id: `${profile.id.replace(/[^a-z0-9]/gi, "")}-${matchId}-${playerSlot}`,
    matchId,
    accountId: analysis.accountId,
    playerSlot,
    ownerId: profile.id,
    createdAt: new Date().toISOString(),
    heroId: analysis.overview.heroId,
    win: analysis.overview.win,
    score: analysis.overview.score,
    position: analysis.overview.position,
    analysis,
    report,
  };
  await store.saveAnalysis(stored);

  // Assignments: score this match against the active assignment, then activate a new one if needed.
  const assignments = await store.listAssignments(profile.id);
  let active = assignments.find((a) => a.status === "active") ?? null;
  if (active) {
    const updated = applyMatchToAssignment(active, matchId, analysis.metrics);
    if (updated !== active) await store.saveAssignment(profile.id, updated);
    active = updated.status === "active" ? updated : null;
  }
  if (!active) {
    const fresh: Assignment = {
      ...report.assignment,
      id: `asg-${matchId}-${playerSlot}-${Date.now().toString(36)}`,
      accountId: analysis.accountId,
      createdFromMatchId: matchId,
      createdAt: new Date().toISOString(),
      results: [],
      status: "active",
    };
    await store.saveAssignment(profile.id, fresh);
  }

  await store.upsertProfile({ ...profile, coachMemory: updateMemory(profile.coachMemory, stored) });
  return stored;
}
