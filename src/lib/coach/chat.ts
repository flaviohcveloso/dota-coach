import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { env } from "../env";
import { mmss, rankName } from "../format";
import { summarizeProgress } from "../progress";
import { getStore } from "../store";
import { PATTERN_LABELS, type Profile, type StoredAnalysis } from "../types";
import { buildGroundingContext, groundText } from "./grounding";
import { buildCoachPayload } from "./prompt";
import { getConstants } from "../data/constants";
import { groundingNames } from "../service";

const CHAT_SYSTEM = `You are the player's personal Immortal-rank Dota 2 coach inside a coaching app. You answer questions about their matches using ONLY the data provided below: their analysed matches (deterministic analysis + findings with timestamps and data sources), their progress summary and their training assignments.

Rules:
- Never invent events, timestamps, items, ability casts or heroes. If the data does not contain the answer, say what data is missing (e.g. "that match isn't parsed", "I don't have cast order for that fight") and what you can say instead.
- Quote timestamps exactly as they appear (mm:ss) and say which match you are talking about.
- Respect data sources: "inferred" means estimate, "benchmark" means compared with other players of the same hero, "replay_deep" means exact combat-log data.
- Be direct, specific and constructive. Prefer concrete advice tied to the evidence over generic tips.
- For "am I improving?" questions, use the numbers in the progress summary and recurring-pattern trends.
- If the user asks about a match that is not in the list, tell them to analyse it first on the Analyze Match page.
- Keep answers focused: usually 80–250 words, use short paragraphs or bullets.`;

function compactAnalysis(a: StoredAnalysis) {
  const o = a.analysis.overview;
  return {
    matchId: a.matchId,
    date: new Date(o.startTime * 1000).toISOString().slice(0, 10),
    hero: o.hero,
    result: o.win ? "W" : "L",
    kda: `${o.kills}/${o.deaths}/${o.assists}`,
    score: o.score,
    replayParsed: a.analysis.availability.replayParsed,
    topPatterns: a.analysis.patterns.slice(0, 3).map((p) => PATTERN_LABELS[p.tag]),
    topMistakes: [...a.analysis.findings, ...a.analysis.heroNotes]
      .filter((f) => f.polarity === "mistake")
      .sort((x, y) => y.impact - x.impact)
      .slice(0, 3)
      .map((f) => `${f.time != null ? mmss(f.time) + " " : ""}${f.title}`),
    takeaway: a.report.takeaway.summary,
  };
}

export async function chatStream(profile: Profile, question: string, focusMatchId: number | null): Promise<ReadableStream<Uint8Array>> {
  const store = getStore();
  const [analyses, assignments, history] = await Promise.all([store.listAnalyses(profile.id, 30), store.listAssignments(profile.id), store.listChat(profile.id, 12)]);
  const enc = new TextEncoder();

  if (!env.anthropicKey) {
    return new ReadableStream({
      start(c) {
        c.enqueue(enc.encode("The AI coach chat needs an Anthropic API key. Add ANTHROPIC_API_KEY to your environment (see Settings → Setup) and restart the app."));
        c.close();
      },
    });
  }

  // Which match is the question about? Explicit id > mentioned id > most recent.
  const mentioned = question.match(/\b(\d{8,12})\b/);
  const focusId = focusMatchId ?? (mentioned ? Number(mentioned[1]) : null);
  const focus = (focusId ? analyses.find((a) => a.matchId === focusId) : null) ?? analyses[0] ?? null;
  const progress = summarizeProgress(analyses, assignments);

  const context = {
    player: { rank: rankName(profile.rankTier), accountId: profile.accountId },
    focusedMatch: focus ? buildCoachPayload(focus.analysis, null, []) : null,
    focusedMatchReport: focus ? { takeaway: focus.report.takeaway, assignment: focus.report.assignment } : null,
    otherMatches: analyses.filter((a) => a !== focus).slice(0, 15).map(compactAnalysis),
    progress: {
      matches: progress.matches,
      winRate: progress.winRate,
      avgScore: progress.avgScore,
      avgDeaths: progress.avgDeaths,
      lastScores: progress.series.slice(-10).map((s) => ({ matchId: s.matchId, hero: s.hero, score: s.score, deaths: s.deaths, win: s.win })),
      recurringPatterns: progress.recurring.slice(0, 8),
    },
    assignments: assignments.slice(0, 5).map((x) => ({ title: x.title, status: x.status, metric: x.successMetric.description, results: x.results })),
    coachMemory: profile.coachMemory,
  };

  const messages: Anthropic.Beta.BetaMessageParam[] = [];
  for (const m of history) messages.push({ role: m.role, content: m.content });
  messages.push({ role: "user", content: question });
  // Ensure alternation starts with a user turn.
  while (messages.length && messages[0].role !== "user") messages.shift();

  const client = new Anthropic({ apiKey: env.anthropicKey });
  const stream = client.beta.messages.stream({
    model: env.anthropicModel,
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low" },
    system: `${CHAT_SYSTEM}\n\n<player_data>\n${JSON.stringify(context)}\n</player_data>`,
    messages,
  });

  const c = await getConstants();
  const grounding = focus ? buildGroundingContext(focus.analysis, ...groundingNames(c)) : null;
  // Times from other matches are valid too.
  if (grounding) for (const a of analyses) for (const t of a.analysis.timeline) grounding.times.push(t.time);

  return new ReadableStream({
    async start(ctrl) {
      let full = "";
      try {
        for await (const ev of stream) {
          if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") {
            full += ev.delta.text;
            ctrl.enqueue(enc.encode(ev.delta.text));
          }
        }
        const final = await stream.finalMessage();
        if (final.stop_reason === "refusal") ctrl.enqueue(enc.encode("\n\n_The coach couldn't answer that one._"));
        if (grounding) {
          const removed: string[] = [];
          groundText(full, grounding, removed);
          if (removed.length) ctrl.enqueue(enc.encode(`\n\n> ⚠️ Fact-check: ${removed.length} statement(s) above reference a timestamp or hero that isn't in your match data. Treat them with caution.`));
        }
        const now = new Date().toISOString();
        await store.addChat({ id: `u-${Date.now()}`, ownerId: profile.id, role: "user", content: question, createdAt: now, matchId: focus?.matchId ?? null });
        await store.addChat({ id: `a-${Date.now()}`, ownerId: profile.id, role: "assistant", content: full, createdAt: now, matchId: focus?.matchId ?? null });
      } catch (e) {
        ctrl.enqueue(enc.encode(`\n\n_Coach error: ${(e as Error).message}_`));
      } finally {
        ctrl.close();
      }
    },
  });
}
