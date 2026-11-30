import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { env } from "../env";
import { mmss } from "../format";
import { PATTERN_LABELS, POSITION_NAMES, type CoachPoint, type CoachReport, type Finding, type PatternTag, type StructuredAnalysis } from "../types";
import { assignmentPatterns, buildAssignment } from "./assignments";
import { buildGroundingContext, groundText, validIds } from "./grounding";
import { buildCoachPayload, COACH_SYSTEM_PROMPT, type CoachHistory } from "./prompt";

const PatternEnum = z.enum(Object.keys(PATTERN_LABELS) as [PatternTag, ...PatternTag[]]);

const Point = z.object({
  title: z.string().describe("Short headline, max ~10 words"),
  text: z.string().describe("2-4 sentences: what happened, why it mattered, what to do instead"),
  findingIds: z.array(z.string()).describe("IDs of the findings this point is based on"),
});

export const CoachSchema = z.object({
  takeaway: z.object({
    summary: z.string().describe("3-5 sentences on the single most important factor in this match"),
    biggestStrength: z.string(),
    biggestWeakness: z.string(),
    mostImportantMistake: z.string(),
    keySkill: z.string().describe("The one skill that would most improve results"),
  }),
  didWell: z.array(Point).describe("2-3 specific positive decisions"),
  wentWrong: z.array(Point).describe("The 3 most impactful mistakes"),
  biggestPattern: z.object({ tag: PatternEnum, text: z.string(), findingIds: z.array(z.string()) }),
  sections: z.object({
    laning: z.string(),
    teamfights: z.string(),
    deaths: z.string(),
    itemization: z.string(),
    map: z.string(),
    hero: z.string().describe("Hero- and position-specific coaching for this match"),
  }),
  progressNote: z.string().nullable().describe("Comparison with previous matches, or null if no history"),
  assignment: z.object({
    pattern: PatternEnum.describe("Must be one of allowedAssignmentPatterns"),
    instruction: z.string().describe("One specific, actionable instruction for the next 3 games, tailored to hero and lineup"),
  }),
});
type CoachOut = z.infer<typeof CoachSchema>;

let client: Anthropic | null = null;
function anthropic() {
  if (!client) client = new Anthropic({ apiKey: env.anthropicKey });
  return client;
}

function firstTime(ids: string[], a: StructuredAnalysis): number | null {
  const all = [...a.findings, ...a.heroNotes];
  const times = ids.map((id) => all.find((f) => f.id === id)?.time).filter((t): t is number => t != null);
  return times.length ? Math.min(...times) : null;
}

export async function generateCoachReport(a: StructuredAnalysis, history: CoachHistory | null, heroNames: string[], otherNames: string[] = []): Promise<CoachReport> {
  const allowed = assignmentPatterns().filter((p) => a.patterns.some((x) => x.tag === p));
  const allowedOrAll = allowed.length ? allowed : assignmentPatterns();
  let out: CoachOut | null = null;
  let model: string | null = null;
  const warnings: string[] = [];

  if (env.anthropicKey) {
    try {
      const payload = buildCoachPayload(a, history, allowedOrAll);
      const res = await anthropic().beta.messages.parse({
        model: env.anthropicModel,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "high", format: betaZodOutputFormat(CoachSchema) },
        system: COACH_SYSTEM_PROMPT,
        messages: [
          {
            role: "user",
            content: `Here is the structured analysis of the match. Write the coaching report.\n\n<analysis>\n${JSON.stringify(payload)}\n</analysis>`,
          },
        ],
      });
      if (res.stop_reason === "refusal") warnings.push("The AI model declined to write this report; showing the rule-based report instead.");
      else if (res.parsed_output) {
        out = res.parsed_output;
        model = res.model;
      } else warnings.push("The AI response could not be parsed; showing the rule-based report instead.");
    } catch (e) {
      warnings.push(`AI coach unavailable (${(e as Error).message}); showing the rule-based report instead.`);
    }
  }
  if (!out) out = deterministicReport(a, history, allowedOrAll);

  // ---- Grounding: strip anything the data cannot back up ------------------
  const g = buildGroundingContext(a, heroNames, otherNames);
  const removed: string[] = [];
  const gt = (s: string) => groundText(s, g, removed);
  const toPoints = (ps: CoachOut["didWell"]): CoachPoint[] =>
    ps
      .map((p) => ({ title: gt(p.title), text: gt(p.text), findingIds: validIds(p.findingIds, g) }))
      .filter((p) => {
        if (!p.findingIds.length) {
          removed.push(`${p.title} — removed: not linked to any finding`);
          return false;
        }
        return p.text.length > 0;
      })
      .map((p) => ({ ...p, time: firstTime(p.findingIds, a) }));

  const pattern = allowedOrAll.includes(out.assignment.pattern) ? out.assignment.pattern : allowedOrAll[0] ?? null;
  const base = buildAssignment(pattern, a);
  const instruction = gt(out.assignment.instruction) || base.instruction;

  return {
    model,
    takeaway: {
      score: a.overview.score,
      summary: gt(out.takeaway.summary),
      biggestStrength: gt(out.takeaway.biggestStrength),
      biggestWeakness: gt(out.takeaway.biggestWeakness),
      mostImportantMistake: gt(out.takeaway.mostImportantMistake),
      keySkill: gt(out.takeaway.keySkill),
    },
    didWell: toPoints(out.didWell),
    wentWrong: toPoints(out.wentWrong),
    biggestPattern: out.biggestPattern
      ? { tag: out.biggestPattern.tag, text: gt(out.biggestPattern.text), findingIds: validIds(out.biggestPattern.findingIds, g) }
      : null,
    sections: {
      laning: gt(out.sections.laning),
      teamfights: gt(out.sections.teamfights),
      deaths: gt(out.sections.deaths),
      itemization: gt(out.sections.itemization),
      map: gt(out.sections.map),
      hero: gt(out.sections.hero),
    },
    progressNote: out.progressNote ? gt(out.progressNote) : null,
    assignment: { ...base, instruction },
    grounding: { removedClaims: removed, checkedTimestamps: g.times.length, warnings },
  };
}

// ---------------------------------------------------------------------------
// Deterministic fallback (no LLM key, or LLM failure). Built only from findings.
// ---------------------------------------------------------------------------
function deterministicReport(a: StructuredAnalysis, history: CoachHistory | null, allowed: PatternTag[]): CoachOut {
  const all = [...a.findings, ...a.heroNotes];
  const strengths = all.filter((f) => f.polarity === "strength").sort((x, y) => y.impact - x.impact);
  const mistakes = all.filter((f) => f.polarity === "mistake").sort((x, y) => y.impact - x.impact);
  const top = mistakes[0];
  const negative = a.patterns.filter((p) => allowed.includes(p.tag) && !["good_fight_impact", "strong_laning", "efficient_farming"].includes(p.tag));
  // A "pattern" should recur: prefer tags seen at least twice in the match.
  const topPattern = negative.find((p) => p.count >= 2) ?? negative[0];
  const pt = (f: Finding) => ({ title: f.title, text: `${f.detail}${f.time != null ? ` (${mmss(f.time)})` : ""}`, findingIds: [f.id] });
  const o = a.overview;
  const pos = o.position ? POSITION_NAMES[o.position] : "your role";

  let progressNote: string | null = null;
  if (history?.previous.length && topPattern) {
    const prevCounts = history.previous.slice(0, 5).filter((h) => h.topPatterns.includes(topPattern.tag)).length;
    progressNote = prevCounts
      ? `"${PATTERN_LABELS[topPattern.tag]}" also showed up in ${prevCounts} of your last ${Math.min(5, history.previous.length)} analysed matches.`
      : `"${PATTERN_LABELS[topPattern.tag]}" did not show up in your last ${Math.min(5, history.previous.length)} analysed matches.`;
  }

  const section = (cat: Finding["category"], empty: string) => {
    const fs = all.filter((f) => f.category === cat).sort((x, y) => y.impact - x.impact).slice(0, 3);
    return fs.length ? fs.map((f) => `${f.title}. ${f.detail}`).join(" ") : empty;
  };

  return {
    takeaway: {
      summary: a.availability.replayParsed
        ? `${o.win ? "Victory" : "Defeat"} as ${o.hero} (${pos}). ${top ? `The most important problem was: ${top.title.toLowerCase()}.` : "No major mistakes were detected in the available data."} ${strengths[0] ? `Your best contribution: ${strengths[0].title.toLowerCase()}.` : ""}`
        : `Only summary statistics are available for this match because the replay has not been parsed. Request a replay parse for a full review.`,
      biggestStrength: strengths[0]?.title ?? "Not enough evidence to name a clear strength.",
      biggestWeakness: topPattern ? PATTERN_LABELS[topPattern.tag] : top?.title ?? "No clear weakness found in the available data.",
      mostImportantMistake: top ? `${top.title}. ${top.detail}` : "None detected.",
      keySkill: topPattern ? PATTERN_LABELS[topPattern.tag].replace(/^(Entering|Dying|Losing|Low|Missing|Delayed|No|Taking|Farming|Weak|Overextending)/, "Fixing: $1") : "Consistency",
    },
    didWell: strengths.slice(0, 3).map(pt),
    wentWrong: mistakes.slice(0, 3).map(pt),
    biggestPattern: {
      tag: topPattern?.tag ?? allowed[0] ?? "unfavorable_fights",
      text: topPattern ? `${PATTERN_LABELS[topPattern.tag]} appeared ${topPattern.count} time(s) in this match.` : "No recurring pattern stood out.",
      findingIds: topPattern?.findingIds ?? [],
    },
    sections: {
      laning: section("laning", a.laning.reason ?? "No notable laning findings."),
      teamfights: section("teamfight", a.fights.length ? "No notable teamfight findings." : "Teamfight data requires a parsed replay."),
      deaths: section("death", "No deaths with enough data to analyse."),
      itemization: section("itemization", "No notable itemization findings."),
      map: section("map", "No notable map findings."),
      hero: section("hero", "No hero-specific findings for this match."),
    },
    progressNote,
    assignment: { pattern: topPattern?.tag ?? allowed[0] ?? "unfavorable_fights", instruction: "" },
  };
}
