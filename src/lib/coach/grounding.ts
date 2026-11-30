import { mmss, parseMmss } from "../format";
import type { StructuredAnalysis } from "../types";

/**
 * Anti-fabrication guard. Every statement the AI writes is checked against the analysis:
 *  - every mm:ss timestamp must match (±5 s) a time that exists in the evidence;
 *  - every hero named must be one of the ten heroes in the match;
 *  - cited finding IDs must exist.
 * Sentences that fail are removed and recorded so the UI can show what was dropped.
 */
export interface GroundingContext {
  times: number[];
  heroesInMatch: Set<string>;
  allHeroNames: string[];
  findingIds: Set<string>;
  /** Item/ability names that contain hero names (e.g. "Monkey King Bar"); masked before the hero check. */
  masks: string[];
}

export function buildGroundingContext(a: StructuredAnalysis, allHeroNames: string[], otherNames: string[] = []): GroundingContext {
  const times = new Set<number>();
  const add = (t: number | undefined | null) => {
    if (t != null && Number.isFinite(t)) times.add(Math.round(t));
  };
  for (const f of [...a.findings, ...a.heroNotes]) {
    add(f.time);
    add(f.endTime);
    for (const e of f.evidence) {
      add(e.time);
      if (typeof e.value === "string") for (const m of e.value.matchAll(/-?\d{1,2}:\d{2}/g)) add(parseMmss(m[0]));
    }
  }
  for (const f of a.fights) {
    add(f.start);
    add(f.end);
    f.deathOrder.forEach((d) => add(d.time));
    f.castOrder?.forEach((c) => add(c.time));
  }
  a.deaths.forEach((d) => {
    add(d.time);
    d.objectiveLost.forEach((o) => add(o.time));
  });
  a.items.timings.forEach((t) => {
    add(t.time);
    add(t.benchmarkTime);
  });
  a.timeline.forEach((t) => add(t.time));
  a.map.objectives.forEach((o) => add(o.time));
  // Whole minutes are always fine (e.g. "by 10:00", "after 20:00").
  for (let mnt = 0; mnt <= Math.ceil(a.overview.duration / 60) + 1; mnt++) add(mnt * 60);
  add(a.overview.duration);
  const heroesInMatch = new Set([...a.overview.allies, ...a.overview.enemies].map((h) => h.hero.toLowerCase()));
  return {
    times: [...times],
    heroesInMatch,
    allHeroNames: allHeroNames.map((h) => h.toLowerCase()),
    findingIds: new Set([...a.findings, ...a.heroNotes].map((f) => f.id)),
    masks: [...new Set(["monkey king bar", ...otherNames.map((n) => n.toLowerCase())])].filter((n) =>
      allHeroNames.some((h) => h.length >= 3 && n !== h.toLowerCase() && n.includes(h.toLowerCase())),
    ),
  };
}

function sentenceProblem(s: string, g: GroundingContext): string | null {
  for (const m of s.matchAll(/(?<![\d:])((?:(?<=^|[\s(])-)?\d{1,2}:\d{2})(?![\d:])/g)) {
    const t = parseMmss(m[1]);
    if (t == null) continue;
    if (!g.times.some((x) => Math.abs(x - t) <= 5)) return `timestamp ${m[1]} not found in match evidence`;
  }
  let lower = s.toLowerCase();
  for (const mask of g.masks) lower = lower.split(mask).join(" ");
  for (const h of g.allHeroNames) {
    if (h.length < 3 || g.heroesInMatch.has(h)) continue;
    // Whole-word match to avoid e.g. "Io" in "position"
    const re = new RegExp(`(^|[^a-z])${h.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z]|$)`);
    if (re.test(lower)) return `hero "${h}" was not in this match`;
  }
  return null;
}

export function groundText(text: string, g: GroundingContext, removed: string[]): string {
  const sentences = text.match(/[^.!?\n]+[.!?]*\s*|\n+/g) ?? [text];
  const kept: string[] = [];
  for (const s of sentences) {
    const p = sentenceProblem(s, g);
    if (p) removed.push(`${s.trim()} — removed: ${p}`);
    else kept.push(s);
  }
  return kept.join("").trim();
}

export function validIds(ids: string[], g: GroundingContext): string[] {
  return ids.filter((id) => g.findingIds.has(id));
}

export { mmss };
