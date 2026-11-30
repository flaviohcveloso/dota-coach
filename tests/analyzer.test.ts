import { describe, expect, it } from "vitest";
import { analyzeMatch } from "@/lib/analysis/analyze";
import { normalizeMatch } from "@/lib/analysis/normalize";
import { zoneName } from "@/lib/analysis/geo";
import { applyMatchToAssignment, buildAssignment } from "@/lib/coach/assignments";
import { buildGroundingContext, groundText } from "@/lib/coach/grounding";
import { parseMatchInput } from "@/lib/data/match-id";
import { mmss, parseMmss, rankName } from "@/lib/format";
import type { Assignment } from "@/lib/types";
import { syntheticConstants, syntheticMatch } from "./fixtures/synthetic";

const c = syntheticConstants();
const bench = { gold_per_min: { "0.5": 520 } };

function run(slot = 0) {
  const m = normalizeMatch(syntheticMatch(), c);
  return { m, a: analyzeMatch(m, slot, c, bench) };
}

describe("input parsing & formatting", () => {
  it("parses match IDs and URLs", () => {
    expect(parseMatchInput("7999999999")).toBe(7999999999);
    expect(parseMatchInput("https://www.dotabuff.com/matches/7999999999")).toBe(7999999999);
    expect(parseMatchInput("https://www.opendota.com/matches/7999999999/overview")).toBe(7999999999);
    expect(parseMatchInput("stratz.com/matches/7999999999")).toBe(7999999999);
    expect(parseMatchInput("hello")).toBeNull();
  });
  it("formats times and ranks", () => {
    expect(mmss(1483)).toBe("24:43");
    expect(parseMmss("24:43")).toBe(1483);
    expect(rankName(54)).toBe("Legend 4");
    expect(rankName(80)).toBe("Immortal");
    expect(rankName(null)).toBe("Unranked");
  });
  it("names map zones", () => {
    expect(zoneName({ x: 70, y: 70 })).toBe("Radiant base");
    expect(zoneName({ x: 128, y: 128 })).toBe("Mid lane (river)");
  });
});

describe("normalization", () => {
  it("maps slots, kills and death locations from the replay data", () => {
    const { m } = run();
    expect(m.players).toHaveLength(10);
    expect(m.players[5].team).toBe("dire");
    const vsDeaths = m.kills.filter((k) => k.victimSlot === 0);
    expect(vsDeaths.map((k) => k.time)).toEqual([250, 510, 1488, 1860]);
    expect(vsDeaths[2].location).toEqual({ x: 110, y: 84 }); // from teamfight deaths_pos
    expect(vsDeaths[3].location).toBeUndefined(); // isolated death: no position in OpenDota data
    expect(m.availability.replayParsed).toBe(true);
    expect(m.availability.notes.some((n) => n.includes("not credited"))).toBe(true);
  });
  it("infers positions 1–5 per team", () => {
    const { m } = run();
    const radiant = m.players.filter((p) => p.team === "radiant").map((p) => p.position);
    expect(new Set(radiant)).toEqual(new Set([1, 2, 3, 4, 5]));
    expect(m.players[0].position).toBe(2);
    expect(m.players[0].positionSource).toBe("inferred");
  });
  it("flags unparsed matches", () => {
    const raw = syntheticMatch();
    raw.players.forEach((p) => {
      p.purchase_log = null;
      p.gold_t = null;
    });
    raw.version = null;
    const m = normalizeMatch(raw, c);
    expect(m.availability.replayParsed).toBe(false);
    const a = analyzeMatch(m, 0, c, null);
    expect(a.laning.available).toBe(false);
    expect(a.metrics.deathsBefore15).toBeNull(); // unparsed: no replay-derived metrics
    expect(a.fights).toHaveLength(1); // teamfights still present in this fixture, but no lane data
  });
});

describe("analysis", () => {
  it("detects the lost mid lane with exact numbers", () => {
    const { a } = run();
    expect(a.laning.primaryOpponentSlot).toBe(5);
    expect(a.laning.lh).toBe(43);
    expect(a.laning.opponentLh).toBe(61);
    expect(a.laning.goldDiff).toBe(3350 - 4050);
    expect(a.laning.laneOutcome).toBe("lost");
    expect(a.laning.deathsInLane.map((d) => d.time)).toEqual([250, 510]);
    expect(a.findings.find((f) => f.id === "lane-result")?.polarity).toBe("mistake");
  });
  it("reconstructs the lost teamfight and the player's death order", () => {
    const { a } = run();
    const f = a.fights[0];
    expect(f.outcome).toBe("lost");
    expect(f.playerDeathOrder).toBe(2);
    expect(f.deathOrder.map((d) => d.slot)).toEqual([2, 0, 3]);
    expect(f.enemies).toHaveLength(5);
    expect(f.allies).toHaveLength(3);
    expect(f.castOrder).toBeNull(); // no deep replay: never pretend to know cast order
    expect(f.playerEnteredBeforeEnemyInitiation).toBeNull();
    const finding = a.findings.find((x) => x.id === "fight-0-early-death");
    expect(finding?.patternTags).toContain("early_fight_entry");
  });
  it("analyses deaths: isolated death that gave away a tower", () => {
    const { a } = run();
    const d = a.deaths.find((x) => x.time === 1860)!;
    expect(d.tags).toContain("dying_alone");
    expect(d.tags).toContain("death_gave_objective");
    expect(d.objectiveLost[0].key).toBe("npc_dota_goodguys_tower2_mid");
    expect(d.location).toBeNull();
    expect(d.avoidable).toBe("likely");
  });
  it("produces hero-specific Void Spirit checks from fight data", () => {
    const { a } = run();
    expect(a.heroNotes.some((f) => f.id === "hero-vs-burned-escapes")).toBe(true);
  });
  it("computes metrics and a 1–10 score", () => {
    const { a } = run();
    expect(a.metrics.deathsBefore15).toBe(2);
    expect(a.metrics.firstOrSecondDeathInLostFights).toBe(1);
    expect(a.metrics.soloDeaths).toBe(1);
    expect(a.overview.score).toBeGreaterThanOrEqual(1);
    expect(a.overview.score).toBeLessThanOrEqual(10);
    expect(a.items.timings[0].item).toBe("kaya_and_sange");
  });
  it("every finding has evidence with a data source", () => {
    const { a } = run();
    for (const f of [...a.findings, ...a.heroNotes]) {
      expect(f.evidence.length).toBeGreaterThan(0);
      for (const e of f.evidence) expect(["api", "replay", "replay_deep", "benchmark", "inferred", "ai"]).toContain(e.source);
    }
  });
});

describe("grounding (anti-fabrication)", () => {
  it("removes sentences with timestamps or heroes not in the data", () => {
    const { a } = run();
    const g = buildGroundingContext(a, Object.values(c.heroes).map((h) => h.localized_name));
    const removed: string[] = [];
    const out = groundText(
      "At 24:30 your team fought five enemies. At 33:17 you used Black King Bar perfectly. Invoker ganked you mid. You died to Dragon Knight at 4:10.",
      g,
      removed,
    );
    expect(out).toContain("At 24:30");
    expect(out).toContain("Dragon Knight at 4:10");
    expect(out).not.toContain("33:17");
    expect(out).not.toContain("Invoker");
    expect(removed).toHaveLength(2);
  });
  it("handles pre-horn times and item names that contain hero names", () => {
    const { a } = run();
    a.fights[0].start = -36;
    a.timeline.push({ time: -36, kind: "fight", label: "x", source: "replay" });
    const g = buildGroundingContext(a, ["Monkey King", "Dragon Knight"], ["Monkey King Bar"]);
    const removed: string[] = [];
    expect(groundText("The fight at -0:36 was good. Buy a Monkey King Bar.", g, removed)).toContain("Monkey King Bar");
    expect(removed).toEqual([]);
    // "24:30-24:55" is a range (not a negative time); -0:37 is within ±5 s of the -0:36 fight; 25:40 is not in the data.
    const out = groundText("Fight from 24:30-24:55 then -0:37. Then at 25:40 you misplayed.", g, removed);
    expect(out).toContain("24:30-24:55");
    expect(removed).toHaveLength(1);
  });
});

describe("assignments", () => {
  it("builds measurable assignments and evaluates them over 3 games", () => {
    const { a } = run();
    const base = buildAssignment("early_fight_entry", a);
    expect(base.successMetric.metric).toBe("firstOrSecondDeathInLostFights");
    let as: Assignment = { ...base, id: "x", accountId: 1, createdFromMatchId: 1, createdAt: "", results: [], status: "active" };
    const good = { ...a.metrics, firstOrSecondDeathInLostFights: 0 };
    const bad = { ...a.metrics, firstOrSecondDeathInLostFights: 3 };
    as = applyMatchToAssignment(as, 2, good);
    as = applyMatchToAssignment(as, 2, good); // duplicate ignored
    as = applyMatchToAssignment(as, 3, bad);
    expect(as.status).toBe("active");
    as = applyMatchToAssignment(as, 4, good);
    expect(as.results).toHaveLength(3);
    expect(as.status).toBe("passed");
  });
});
