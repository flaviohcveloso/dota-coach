import { mmss } from "../format";
import type { FightAnalysis, Finding, MapAnalysis } from "../types";
import type { Ctx } from "./context";
import { heatmapPoints } from "./normalize";
import { zoneName } from "./geo";

export function analyzeMap(ctx: Ctx, fights: FightAnalysis[]): { map: MapAnalysis; findings: Finding[] } {
  const { m, me } = ctx;
  const findings: Finding[] = [];
  const objectives = m.objectives ?? [];
  const roshanKills = objectives.filter((o) => o.kind === "roshan").map((o) => ({ time: o.time, team: o.team }));

  // Zone distribution
  let zoneDistribution: MapAnalysis["zoneDistribution"] = null;
  let zoneSource: MapAnalysis["zoneSource"] = null;
  const counts = new Map<string, number>();
  if (m.deep) {
    for (const s of m.deep.positions.samples) if (s.slot === me.slot && s.alive) counts.set(zoneName(s) ?? "Unknown", (counts.get(zoneName(s) ?? "Unknown") ?? 0) + 1);
    zoneSource = "replay_deep";
  } else if (me.lanePos) {
    for (const p of heatmapPoints(me.lanePos)) counts.set(zoneName(p) ?? "Unknown", (counts.get(zoneName(p) ?? "Unknown") ?? 0) + p.n);
    zoneSource = "replay";
  }
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  if (total) {
    zoneDistribution = [...counts.entries()]
      .map(([zone, n]) => ({ zone, pct: Math.round((n / total) * 1000) / 10 }))
      .sort((a, b) => b.pct - a.pct);
  }

  // Time fighting vs everything else (teamfight windows the player took part in).
  const fightSecs = fights.filter((f) => f.playerParticipated).reduce((a, f) => a + Math.max(5, f.end - f.start), 0);
  const farmVsFightPct = m.teamfights
    ? { fight: Math.round((fightSecs / m.duration) * 1000) / 10, farm: Math.round((1 - fightSecs / m.duration) * 1000) / 10 }
    : null;

  // Low-income minutes after 10:00 not explained by deaths or fights.
  let idleMinutes: number[] | null = null;
  if (me.goldT && me.goldT.length > 12) {
    const gains = me.goldT.slice(1).map((g, i) => g - me.goldT![i]);
    const avg = gains.slice(10).reduce((a, b) => a + b, 0) / Math.max(1, gains.length - 10);
    idleMinutes = [];
    for (let i = 10; i < gains.length; i++) {
      const t0 = i * 60,
        t1 = t0 + 60;
      const died = m.kills.some((k) => k.victimSlot === me.slot && k.time >= t0 - 40 && k.time < t1);
      const fought = fights.some((f) => f.playerParticipated && f.start < t1 && f.end > t0);
      if (!died && !fought && gains[i] < avg * 0.4) idleMinutes.push(i);
    }
  }

  let wardsPlaced: MapAnalysis["wardsPlaced"] = null;
  if (me.wards) wardsPlaced = { observer: me.wards.filter((w) => w.kind === "observer").length, sentry: me.wards.filter((w) => w.kind === "sentry").length };

  const map: MapAnalysis = {
    available: Boolean(m.teamfights || me.lanePos),
    zoneDistribution,
    zoneSource,
    farmVsFightPct,
    objectives,
    roshanKills,
    wardsPlaced,
    idleMinutes,
  };

  // ---- Findings -----------------------------------------------------------
  const isCore = me.position != null && me.position <= 3;
  if (isCore && idleMinutes && idleMinutes.length >= 4) {
    findings.push({
      id: "map-idle",
      category: "map",
      polarity: "mistake",
      impact: 25 + Math.min(35, idleMinutes.length * 4),
      time: idleMinutes[0] * 60,
      title: `${idleMinutes.length} minutes with very low income`,
      detail: `In minutes ${idleMinutes.map((x) => `${x}:00`).join(", ")} you earned under 40% of your average gold per minute, without dying or taking part in a teamfight. That usually means walking between areas, waiting, or farming contested spots.`,
      evidence: idleMinutes.slice(0, 6).map((x) => ({
        label: `Gold earned ${x}:00–${x + 1}:00`,
        value: me.goldT![x + 1] - me.goldT![x],
        time: x * 60,
        source: "replay" as const,
      })),
      source: "inferred",
      patternTags: ["passive_farming", "low_farm_efficiency"],
    });
  }
  if (isCore && m.duration > 30 * 60 && me.towerDamage < 1500 && !me.win) {
    findings.push({
      id: "map-tower-damage",
      category: "map",
      polarity: "mistake",
      impact: 30,
      title: `Low objective pressure (${me.towerDamage} tower damage)`,
      detail: `In a ${Math.round(m.duration / 60)}-minute loss you dealt ${me.towerDamage} damage to buildings. Cores that never convert farm into towers give the enemy time to out-scale or regroup.`,
      evidence: [{ label: "Tower damage", value: me.towerDamage, source: "api" }],
      source: "api",
      patternTags: ["passive_farming"],
    });
  }
  const myTeamRosh = roshanKills.filter((r) => r.team === me.team);
  const enemyRosh = roshanKills.filter((r) => r.team && r.team !== me.team);
  if (enemyRosh.length >= 2 && myTeamRosh.length === 0) {
    findings.push({
      id: "map-roshan",
      category: "map",
      polarity: "neutral",
      impact: 25,
      time: enemyRosh[0].time,
      title: `Enemy took all ${enemyRosh.length} Roshans`,
      detail: `Roshan kills by the enemy at ${enemyRosh.map((r) => mmss(r.time)).join(", ")}; your team took none.`,
      evidence: enemyRosh.map((r) => ({ label: "Enemy Roshan kill", value: mmss(r.time), time: r.time, source: "replay" as const })),
      source: "replay",
      patternTags: [],
    });
  }
  return { map, findings };
}
