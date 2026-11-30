import { mmss, signed } from "../format";
import type { Finding, LaningAnalysis, NormalizedPlayer } from "../types";
import type { Ctx } from "./context";
import { laneName, lanePressure } from "./geo";
import { heatmapPoints } from "./normalize";

const LANE_END = 10; // minute used for the headline comparison

function at(arr: number[] | null, minute: number): number | null {
  if (!arr || arr.length === 0) return null;
  return arr[Math.min(minute, arr.length - 1)] ?? null;
}

/** Picks the enemy we laned against: same physical lane, the one with most last hits at 10. */
function laneOpponents(ctx: Ctx): NormalizedPlayer[] {
  const { me, enemies } = ctx;
  if (me.lane == null) return [];
  return enemies.filter((e) => e.lane === me.lane);
}

export function analyzeLaning(ctx: Ctx): { laning: LaningAnalysis; findings: Finding[] } {
  const { me, m } = ctx;
  const findings: Finding[] = [];
  const empty: LaningAnalysis = {
    available: false,
    lane: laneName(me.lane),
    opponents: [],
    primaryOpponentSlot: null,
    atMinute: LANE_END,
    lh: null,
    opponentLh: null,
    denies: null,
    opponentDenies: null,
    goldDiff: null,
    xpDiff: null,
    goldDiffSeries: [],
    deathsInLane: [],
    killsInLane: [],
    runes: { mine: 0, rankInMatch: null, ofPlayers: 10 },
    lanePressure: null,
    lhEfficiencyByWindow: [],
    laneOutcome: null,
    benchmarkLhPct: me.benchmarks?.last_hits_per_min?.pct ?? null,
  };
  if (!me.lhT || !me.goldT || !me.xpT) {
    return { laning: { ...empty, reason: "Per-minute laning data requires a parsed replay." }, findings };
  }
  const minute = Math.min(LANE_END, me.lhT.length - 1);
  const opps = laneOpponents(ctx);
  const primary = [...opps].sort((a, b) => (at(b.lhT, minute) ?? 0) - (at(a.lhT, minute) ?? 0))[0] ?? null;

  const series: LaningAnalysis["goldDiffSeries"] = [];
  for (let t = 0; t <= Math.min(15, me.goldT.length - 1); t++) {
    series.push({
      minute: t,
      gold: primary ? (at(me.goldT, t) ?? 0) - (at(primary.goldT, t) ?? 0) : 0,
      xp: primary ? (at(me.xpT, t) ?? 0) - (at(primary.xpT, t) ?? 0) : 0,
      lh: primary ? (at(me.lhT, t) ?? 0) - (at(primary.lhT, t) ?? 0) : 0,
    });
  }

  const lh = at(me.lhT, minute);
  const opponentLh = primary ? at(primary.lhT, minute) : null;
  const denies = at(me.dnT, minute);
  const opponentDenies = primary ? at(primary.dnT, minute) : null;
  const goldDiff = primary ? (at(me.goldT, minute) ?? 0) - (at(primary.goldT, minute) ?? 0) : null;
  const xpDiff = primary ? (at(me.xpT, minute) ?? 0) - (at(primary.xpT, minute) ?? 0) : null;

  // Kill / death events during the laning phase (first 10 min).
  const deathsInLane = m.kills.filter((k) => k.victimSlot === me.slot && k.time <= LANE_END * 60);
  const killsInLane = m.kills.filter((k) => k.killerSlot === me.slot && k.time <= LANE_END * 60);

  // Runes before 10:00 compared to all players.
  const runeCounts = m.players.map((p) => ({ slot: p.slot, n: (p.runes ?? []).filter((r) => r.time <= LANE_END * 60).length }));
  const mine = runeCounts.find((r) => r.slot === me.slot)?.n ?? 0;
  const better = runeCounts.filter((r) => r.slot !== me.slot && r.n < mine).length;
  const runes = { mine, rankInMatch: better, ofPlayers: m.players.length - 1 };

  // Lane pressure from lane_pos heatmap (positions during the laning phase).
  const pts = heatmapPoints(me.lanePos);
  const pressure = lanePressure(pts, me.team, me.lane);
  const lanePress = pressure == null ? null : {
    value: pressure,
    label: pressure > 0.6 ? "Aggressive (lane pushed toward enemy tower)" : pressure < 0.3 ? "Passive (lane near your own tower)" : "Neutral (around the middle of the lane)",
    source: "inferred" as const,
  };

  // Last-hit efficiency windows.
  const windows: LaningAnalysis["lhEfficiencyByWindow"] = [];
  for (const [from, to] of [[0, 3], [3, 6], [6, 10]] as const) {
    if (me.lhT.length <= to) break;
    windows.push({
      from,
      to,
      lh: (at(me.lhT, to) ?? 0) - (at(me.lhT, from) ?? 0),
      opponentLh: primary ? (at(primary.lhT, to) ?? 0) - (at(primary.lhT, from) ?? 0) : null,
    });
  }

  // Lane outcome. Supports are judged on XP + deaths rather than last hits.
  const isSupport = me.position === 4 || me.position === 5;
  let laneOutcome: LaningAnalysis["laneOutcome"] = null;
  if (primary && goldDiff != null && xpDiff != null) {
    const scoreNum = isSupport ? xpDiff / 400 - deathsInLane.length * 0.8 : goldDiff / 600 + xpDiff / 800 - deathsInLane.length * 0.5;
    laneOutcome = scoreNum > 0.75 ? "won" : scoreNum < -0.75 ? "lost" : "even";
  }

  const laning: LaningAnalysis = {
    available: true,
    lane: laneName(me.lane),
    opponents: opps.map((o) => ({ slot: o.slot, hero: o.heroLocalized, heroId: o.heroId })),
    primaryOpponentSlot: primary?.slot ?? null,
    atMinute: minute,
    lh,
    opponentLh,
    denies,
    opponentDenies,
    goldDiff,
    xpDiff,
    goldDiffSeries: series,
    deathsInLane,
    killsInLane,
    runes,
    lanePressure: lanePress,
    lhEfficiencyByWindow: windows,
    laneOutcome,
    benchmarkLhPct: me.benchmarks?.last_hits_per_min?.pct ?? null,
  };
  if (!primary) laning.reason = me.lane && me.lane > 3 ? "You spent the laning phase in the jungle, so there is no direct lane opponent." : "No enemy hero shared your lane, so head-to-head lane stats are unavailable.";

  // ---- Findings -----------------------------------------------------------
  const oppName = primary?.heroLocalized ?? "your lane opponent";
  if (primary && goldDiff != null && xpDiff != null) {
    const evidence = [
      { label: `Gold vs ${oppName} at ${minute}:00`, value: signed(goldDiff), time: minute * 60, source: "replay" as const },
      { label: `XP vs ${oppName} at ${minute}:00`, value: signed(xpDiff), time: minute * 60, source: "replay" as const },
      { label: `Last hits at ${minute}:00`, value: `${lh} vs ${opponentLh}`, time: minute * 60, source: "replay" as const },
      { label: `Deaths before ${minute}:00`, value: deathsInLane.length, source: "replay" as const },
    ];
    if (laneOutcome === "lost") {
      findings.push({
        id: "lane-result",
        category: "laning",
        polarity: "mistake",
        impact: Math.min(90, 40 + Math.abs(goldDiff) / 40),
        time: minute * 60,
        title: `Lost the lane against ${oppName}`,
        detail: `At ${minute}:00 you were ${signed(goldDiff)} gold and ${signed(xpDiff)} XP versus ${oppName}, with ${lh} last hits to their ${opponentLh}.`,
        evidence,
        source: "replay",
        patternTags: ["laning_deficit"],
      });
    } else if (laneOutcome === "won") {
      findings.push({
        id: "lane-result",
        category: "laning",
        polarity: "strength",
        impact: Math.min(80, 35 + Math.abs(goldDiff) / 50),
        time: minute * 60,
        title: `Won the lane against ${oppName}`,
        detail: `At ${minute}:00 you were ${signed(goldDiff)} gold and ${signed(xpDiff)} XP ahead of ${oppName}, with ${lh} last hits to their ${opponentLh}.`,
        evidence,
        source: "replay",
        patternTags: ["strong_laning"],
      });
    } else {
      findings.push({
        id: "lane-result",
        category: "laning",
        polarity: "neutral",
        impact: 20,
        time: minute * 60,
        title: `Even lane against ${oppName}`,
        detail: `At ${minute}:00 you were ${signed(goldDiff)} gold and ${signed(xpDiff)} XP versus ${oppName}.`,
        evidence,
        source: "replay",
        patternTags: [],
      });
    }
    // Worst last-hit window for cores.
    if (!isSupport && windows.length) {
      const worst = windows
        .filter((w) => w.opponentLh != null)
        .map((w) => ({ ...w, gap: w.lh - (w.opponentLh ?? 0) }))
        .sort((a, b) => a.gap - b.gap)[0];
      if (worst && worst.gap <= -4) {
        findings.push({
          id: "lane-lh-window",
          category: "laning",
          polarity: "mistake",
          impact: 35 + Math.min(30, -worst.gap * 2),
          time: worst.from * 60,
          endTime: worst.to * 60,
          title: `Fell behind on last hits between ${worst.from}:00 and ${worst.to}:00`,
          detail: `You got ${worst.lh} last hits in that window while ${oppName} got ${worst.opponentLh}.`,
          evidence: [
            { label: `Your last hits ${worst.from}:00–${worst.to}:00`, value: worst.lh, time: worst.from * 60, source: "replay" },
            { label: `${oppName} last hits ${worst.from}:00–${worst.to}:00`, value: worst.opponentLh ?? 0, time: worst.to * 60, source: "replay" },
          ],
          source: "replay",
          patternTags: ["laning_deficit", "low_farm_efficiency"],
        });
      }
    }
  }
  if (deathsInLane.length >= 2) {
    findings.push({
      id: "lane-deaths",
      category: "laning",
      polarity: "mistake",
      impact: 30 + deathsInLane.length * 12,
      time: deathsInLane[0].time,
      title: `Died ${deathsInLane.length} times before 10:00`,
      detail: `Laning-phase deaths at ${deathsInLane.map((d) => mmss(d.time)).join(", ")}.`,
      evidence: deathsInLane.map((d) => ({
        label: `Killed by ${d.killerSlot != null ? ctx.hero(d.killerSlot) : "non-hero"}`,
        value: mmss(d.time),
        time: d.time,
        source: d.source,
      })),
      source: "replay",
      patternTags: ["laning_deaths"],
    });
  }
  if (runes.rankInMatch != null) {
    const bestRunes = Math.max(...runeCounts.map((r) => r.n));
    if (mine > 0 && mine === bestRunes && mine >= 3) {
      findings.push({
        id: "lane-runes",
        category: "laning",
        polarity: "strength",
        impact: 25,
        title: `Best rune control in the match (${mine} runes before 10:00)`,
        detail: `You picked up ${mine} runes before 10:00, more than or equal to every other player.`,
        evidence: [{ label: "Runes picked up before 10:00", value: mine, source: "replay" }],
        source: "replay",
        patternTags: [],
      });
    } else if ((me.position === 2 || me.position === 4 || me.position === 5) && mine <= 1 && bestRunes >= 3) {
      findings.push({
        id: "lane-runes",
        category: "laning",
        polarity: "mistake",
        impact: 20,
        title: `Weak rune control (${mine} runes before 10:00)`,
        detail: `You picked up ${mine} rune(s) before 10:00 while the best player in the match took ${bestRunes}.`,
        evidence: [
          { label: "Your runes before 10:00", value: mine, source: "replay" },
          { label: "Most runes by any player", value: bestRunes, source: "replay" },
        ],
        source: "replay",
        patternTags: ["low_rune_control"],
      });
    }
  }
  return { laning, findings };
}
