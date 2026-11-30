import { mmss } from "../format";
import { NON_CORE, THREATS } from "../hero-intel/knowledge";
import type { Finding, ItemAnalysis, ItemTiming } from "../types";
import { itemLabel, type Ctx } from "./context";

export function goldAtTime(goldT: number[] | null, t: number): number | null {
  if (!goldT?.length) return null;
  const mnt = t / 60;
  const i = Math.floor(mnt);
  if (i >= goldT.length - 1) return goldT[goldT.length - 1];
  if (i < 0) return goldT[0];
  return goldT[i] + (goldT[i + 1] - goldT[i]) * (mnt - i);
}

export function analyzeItems(ctx: Ctx): { items: ItemAnalysis; findings: Finding[] } {
  const { me, enemies, c, bench } = ctx;
  const findings: Finding[] = [];
  const short = (n: string) => n.replace(/^npc_dota_hero_/, "");
  const isSupport = me.position === 4 || me.position === 5;

  // Threats in the enemy lineup.
  const enemyThreats: ItemAnalysis["enemyThreats"] = [];
  for (const t of Object.values(THREATS)) {
    const heroes = enemies.filter((e) => t.heroes.includes(short(e.heroName))).map((e) => e.heroLocalized);
    if (heroes.length) enemyThreats.push({ kind: t.label, heroes, suggestion: (isSupport ? t.supportItems : t.coreItems).map((i) => itemLabel(c, i)) });
  }

  if (!me.purchases) {
    return {
      items: { available: false, timings: [], finalItems: me.items, enemyThreats, missingCounters: [], boughtCounters: [] },
      findings,
    };
  }

  const gpm50 = bench?.gold_per_min?.["0.5"] ?? null;
  const timings: ItemTiming[] = [];
  const seen = new Set<string>();
  for (const p of me.purchases) {
    const meta = c.items[p.item];
    const cost = meta?.cost ?? null;
    if (seen.has(p.item)) continue;
    const isCore = !!cost && cost >= 2000 && !NON_CORE.has(p.item) && !p.item.startsWith("recipe_");
    if (!isCore) continue;
    seen.add(p.item);
    let benchmarkTime: number | null = null;
    const g = goldAtTime(me.goldT, p.time);
    if (gpm50 && g != null) benchmarkTime = Math.round((g / gpm50) * 60);
    timings.push({ item: p.item, time: p.time, cost, isCore, benchmarkTime, delta: benchmarkTime != null ? p.time - benchmarkTime : null });
  }

  // Counter items.
  const missingCounters: ItemAnalysis["missingCounters"] = [];
  const boughtCounters: ItemAnalysis["boughtCounters"] = [];
  for (const t of Object.values(THREATS)) {
    const heroes = enemies.filter((e) => t.heroes.includes(short(e.heroName))).map((e) => e.heroLocalized);
    if (!heroes.length) continue;
    const candidates = isSupport ? t.supportItems : t.coreItems;
    if (!candidates.length) continue;
    const hit = me.purchases.find((p) => candidates.includes(p.item));
    if (hit) boughtCounters.push({ threat: t.label, item: hit.item, time: hit.time });
    else if (ctx.m.duration > 25 * 60) missingCounters.push({ threat: t.label, items: candidates, heroes });
  }

  const items: ItemAnalysis = { available: true, timings, finalItems: me.items, enemyThreats, missingCounters, boughtCounters };

  // ---- Findings -----------------------------------------------------------
  const first = timings[0];
  if (first?.delta != null && !isSupport) {
    if (first.delta > 240) {
      findings.push({
        id: "item-first-core",
        category: "itemization",
        polarity: "mistake",
        impact: Math.min(70, 30 + first.delta / 15),
        time: first.time,
        title: `${itemLabel(c, first.item)} came ${Math.round(first.delta / 60)} min later than a median-farm ${me.heroLocalized}`,
        detail: `You completed ${itemLabel(c, first.item)} at ${mmss(first.time)}. A ${me.heroLocalized} farming at the median GPM would have had the same total gold by about ${mmss(first.benchmarkTime!)}.`,
        evidence: [
          { label: `${itemLabel(c, first.item)} purchased`, value: mmss(first.time), time: first.time, source: "replay" },
          { label: "Same gold at median GPM", value: mmss(first.benchmarkTime!), source: "inferred" },
          { label: "Median GPM for this hero (all ranks)", value: Math.round(gpm50 ?? 0), source: "benchmark" },
        ],
        source: "inferred",
        patternTags: ["late_core_items", "low_farm_efficiency"],
      });
    } else if (first.delta < -180) {
      findings.push({
        id: "item-first-core",
        category: "itemization",
        polarity: "strength",
        impact: 35,
        time: first.time,
        title: `Fast ${itemLabel(c, first.item)} at ${mmss(first.time)}`,
        detail: `You were about ${Math.round(-first.delta / 60)} min ahead of a median-farm ${me.heroLocalized}.`,
        evidence: [
          { label: `${itemLabel(c, first.item)} purchased`, value: mmss(first.time), time: first.time, source: "replay" },
          { label: "Same gold at median GPM", value: mmss(first.benchmarkTime!), source: "inferred" },
        ],
        source: "inferred",
        patternTags: ["efficient_farming"],
      });
    }
  }
  for (const mc of missingCounters.slice(0, 2)) {
    findings.push({
      id: `item-counter-${mc.threat.toLowerCase().replace(/\W+/g, "-")}`,
      category: "itemization",
      polarity: "mistake",
      impact: 30,
      title: `No answer to ${mc.threat.toLowerCase()} (${mc.heroes.join(", ")})`,
      detail: `The enemy had ${mc.heroes.join(", ")}. You bought none of: ${mc.items.map((i) => itemLabel(c, i)).join(", ")}. This is a suggestion based on general itemization principles; whether it was the right buy depends on the game state.`,
      evidence: [
        { label: "Enemy heroes with this threat", value: mc.heroes.join(", "), source: "api" },
        { label: "Items purchased (replay)", value: [...new Set(me.purchases.map((p) => p.item))].filter((i) => (c.items[i]?.cost ?? 0) >= 1000).map((i) => itemLabel(c, i)).join(", ") || "none ≥1000 gold", source: "replay" },
      ],
      source: "inferred",
      patternTags: [],
    });
  }
  return { items, findings };
}
