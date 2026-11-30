"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { HeroPortrait, RankBadge } from "@/components/media";
import { Pill } from "@/components/ui";
import { mmss } from "@/lib/format";
import { POSITION_NAMES, type Position } from "@/lib/types";

interface MatchSummary {
  matchId: number;
  parsed: boolean;
  parseJob: { status: string } | null;
  duration: number;
  startTime: number;
  radiantWin: boolean;
  radiantScore: number;
  direScore: number;
  avgRankTier: number | null;
  notes: string[];
  replayAvailable: boolean;
  players: Array<{
    slot: number;
    team: "radiant" | "dire";
    heroId: number;
    heroName: string;
    hero: string;
    accountId: number | null;
    personaName: string | null;
    rankTier: number | null;
    kills: number;
    deaths: number;
    assists: number;
    netWorth: number;
    position: Position | null;
  }>;
}

const STEPS = ["Fetching match data", "Reconstructing laning, fights and deaths", "Checking against benchmarks", "Writing your coaching report", "Fact-checking every claim"];

export function AnalyzeFlow({ myAccountId, initial }: { myAccountId: number | null; initial?: string }) {
  const router = useRouter();
  const [input, setInput] = useState(initial ?? "");
  const [match, setMatch] = useState<MatchSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [slot, setSlot] = useState<number | null>(null);
  const [parseState, setParseState] = useState<"idle" | "pending" | "failed">("idle");
  const [running, setRunning] = useState(false);
  const [step, setStep] = useState(0);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(
    async (value: string) => {
      setError(null);
      setMatch(null);
      setSlot(null);
      setLoading(true);
      try {
        const res = await fetch(`/api/match/${encodeURIComponent(value.trim())}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Could not load match");
        setMatch(data);
        const mine = data.players.find((p: MatchSummary["players"][number]) => myAccountId && p.accountId === myAccountId);
        if (mine) setSlot(mine.slot);
        setParseState(data.parseJob?.status === "pending" ? "pending" : "idle");
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [myAccountId],
  );

  useEffect(() => {
    if (initial) load(initial);
  }, [initial, load]);

  // Poll parse status while pending.
  useEffect(() => {
    if (parseState !== "pending" || !match) return;
    pollRef.current = setInterval(async () => {
      const r = await fetch(`/api/match/${match.matchId}/parse`).then((x) => x.json()).catch(() => null);
      if (r?.parsed) {
        setParseState("idle");
        load(String(match.matchId));
      } else if (r?.status === "failed") setParseState("failed");
    }, 8000);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [parseState, match, load]);

  async function requestParse() {
    if (!match) return;
    setParseState("pending");
    const r = await fetch(`/api/match/${match.matchId}/parse`, { method: "POST" });
    if (!r.ok) {
      setParseState("failed");
      setError((await r.json()).error ?? "Parse request failed");
    }
  }

  async function analyze() {
    if (!match || slot == null) return;
    setRunning(true);
    setError(null);
    setStep(0);
    const timer = setInterval(() => setStep((s) => Math.min(STEPS.length - 1, s + 1)), 4500);
    try {
      const res = await fetch("/api/analyze", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ matchId: match.matchId, playerSlot: slot }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Analysis failed");
      router.push(`/matches/${data.id}`);
    } catch (e) {
      setError((e as Error).message);
      setRunning(false);
    } finally {
      clearInterval(timer);
    }
  }

  return (
    <div className="space-y-5">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (input.trim()) load(input);
        }}
        className="card flex flex-col gap-3 p-3 sm:flex-row"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Match ID or link — e.g. 8012345678 or https://www.dotabuff.com/matches/8012345678"
          className="flex-1 rounded-lg bg-black/30 px-4 py-3 text-sm outline-none ring-1 ring-line placeholder:text-faint focus:ring-accent/60"
        />
        <button disabled={loading} className="rounded-lg bg-gradient-to-r from-accent to-accent-2 px-6 py-3 text-sm font-semibold text-black disabled:opacity-50">
          {loading ? "Loading…" : "Find match"}
        </button>
      </form>

      {error && <div className="rounded-lg border border-bad/40 bg-bad/10 px-4 py-3 text-sm text-bad">{error}</div>}

      {match && (
        <>
          <div className="card flex flex-wrap items-center justify-between gap-4 p-5">
            <div>
              <div className="text-xs text-muted">Match {match.matchId}</div>
              <div className="mt-1 text-lg font-semibold">
                <span className="text-radiant">Radiant {match.radiantScore}</span> <span className="text-faint">–</span> <span className="text-dire">{match.direScore} Dire</span>
              </div>
              <div className="mt-1 text-xs text-muted">
                {match.radiantWin ? "Radiant victory" : "Dire victory"} · {mmss(match.duration)} · {new Date(match.startTime * 1000).toLocaleString()}
              </div>
            </div>
            <div className="flex items-center gap-3">
              {match.avgRankTier && <RankBadge rankTier={match.avgRankTier} size="sm" />}
              {match.parsed ? <Pill tone="good">Replay parsed</Pill> : <Pill tone="warn">Summary only</Pill>}
            </div>
          </div>

          {!match.parsed && (
            <div className="card border-warn/30 p-5">
              <div className="text-sm font-medium text-warn">This match&apos;s replay hasn&apos;t been parsed yet</div>
              <p className="mt-1 text-sm text-muted">
                Without the replay we only have end-of-game statistics: no laning timeline, teamfights, death timings or item timings. Ask OpenDota to parse it (usually 1–5 minutes). Replays are only kept by Valve for about two weeks.
              </p>
              <div className="mt-3 flex items-center gap-3">
                <button onClick={requestParse} disabled={parseState === "pending"} className="rounded-lg border border-warn/40 px-4 py-2 text-sm text-warn hover:bg-warn/10 disabled:opacity-60">
                  {parseState === "pending" ? "Parsing… checking every 8 s" : "Request replay parse"}
                </button>
                {parseState === "failed" && <span className="text-xs text-bad">The parse did not complete. The replay may have expired.</span>}
              </div>
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            {(["radiant", "dire"] as const).map((team) => (
              <div key={team} className="card p-3">
                <div className={clsx("px-2 pb-2 text-xs font-semibold uppercase tracking-wider", team === "radiant" ? "text-radiant" : "text-dire")}>
                  {team} {match.radiantWin === (team === "radiant") ? "· Victory" : ""}
                </div>
                {match.players
                  .filter((p) => p.team === team)
                  .map((p) => (
                    <button
                      key={p.slot}
                      onClick={() => setSlot(p.slot)}
                      className={clsx(
                        "flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition",
                        slot === p.slot ? "bg-accent/15 ring-1 ring-accent/50" : "hover:bg-white/[0.03]",
                      )}
                    >
                      <HeroPortrait heroName={p.heroName} className="h-8 w-14" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm">{p.hero}</div>
                        <div className="truncate text-xs text-muted">
                          {p.personaName ?? (p.accountId ? `Account ${p.accountId}` : "Private profile")}
                          {myAccountId && p.accountId === myAccountId ? " · you" : ""}
                          {p.position ? ` · ${POSITION_NAMES[p.position]}` : ""}
                        </div>
                      </div>
                      <span className="tabular text-xs text-muted">
                        {p.kills}/{p.deaths}/{p.assists}
                      </span>
                      {p.rankTier ? <RankBadge rankTier={p.rankTier} size="sm" /> : null}
                    </button>
                  ))}
              </div>
            ))}
          </div>

          {match.notes.length > 0 && (
            <ul className="space-y-1 text-xs text-muted">
              {match.notes.map((n, i) => (
                <li key={i}>• {n}</li>
              ))}
            </ul>
          )}

          <div className="flex flex-wrap items-center gap-4">
            <button
              onClick={analyze}
              disabled={slot == null || running}
              className="rounded-lg bg-gradient-to-r from-accent to-accent-2 px-6 py-3 text-sm font-semibold text-black disabled:opacity-40"
            >
              {running ? "Analysing…" : slot == null ? "Select your hero" : "Analyse my game"}
            </button>
            {running && (
              <div className="text-sm text-muted">
                {STEPS.map((s, i) => (
                  <div key={s} className={clsx(i < step ? "text-good" : i === step ? "text-ink" : "text-faint")}>
                    {i < step ? "✓" : i === step ? "•" : "○"} {s}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
