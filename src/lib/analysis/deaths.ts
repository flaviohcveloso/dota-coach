import { mmss } from "../format";
import type { DataSource, DeathAnalysis, EvidenceItem, FightAnalysis, Finding, ObjectiveEvent, PatternTag } from "../types";
import { abilityLabel, itemLabel, type Ctx } from "./context";
import { distanceCells, isEnemyHalf, zoneName } from "./geo";

const OBS_RADIUS_CELLS = 12; // ~1600 units day vision
const OBJECTIVE_WINDOW = 60; // seconds after a death in which a lost objective counts

export function analyzeDeaths(ctx: Ctx, fights: FightAnalysis[]): { deaths: DeathAnalysis[]; findings: Finding[] } {
  const { m, me } = ctx;
  const findings: Finding[] = [];
  const myDeaths = m.kills.filter((k) => k.victimSlot === me.slot);
  const allyWards = m.players
    .filter((p) => p.team === me.team)
    .flatMap((p) => p.wards ?? [])
    .filter((w) => w.kind === "observer");
  const hasWardData = m.players.some((p) => p.wards != null);

  const deaths: DeathAnalysis[] = myDeaths.map((k, index) => {
    const fight = fights.find((f) => k.time >= f.start - 1 && k.time <= f.end + 1) ?? null;
    const deep = m.deep?.deaths.find((d) => d.victimSlot === me.slot && Math.abs(d.time - k.time) <= 2) ?? null;
    const location = k.location ?? null;
    const zone = zoneName(location);
    const tags: PatternTag[] = [];

    // Allies nearby
    let alliesNearby: number[] | null = null;
    let alliesNearbySource: DataSource | null = null;
    let enemiesNearby: number[] | null = null;
    if (deep) {
      alliesNearby = deep.alliesNearby;
      enemiesNearby = deep.enemiesNearby;
      alliesNearbySource = "replay_deep";
    } else if (fight) {
      alliesNearby = fight.allies.filter((s) => s !== me.slot);
      enemiesNearby = fight.enemies;
      alliesNearbySource = "replay";
    } else {
      // Not part of a teamfight. If nobody else died within 15 s, treat it as an isolated pick-off.
      // Laning-phase deaths are handled by the laning analysis (being "alone" in lane is normal).
      const othersDying = m.kills.some((x) => x !== k && Math.abs(x.time - k.time) <= 15);
      if (!othersDying && k.time > 600) {
        alliesNearby = [];
        alliesNearbySource = "inferred";
      }
    }
    if (alliesNearby && alliesNearby.length === 0) tags.push("dying_alone");

    // Vision: was an allied observer ward up near the death?
    let hadVision: boolean | null = null;
    if (location && hasWardData) {
      hadVision = allyWards.some(
        (w) => w.time <= k.time && (w.endTime == null ? k.time - w.time < 360 : w.endTime >= k.time) && distanceCells(w.location, location) <= OBS_RADIUS_CELLS,
      );
      if (!hadVision && !fight) tags.push("death_without_vision");
    }

    if (location && isEnemyHalf(location, me.team) && (!fight || fight.outcome === "lost")) tags.push("overextension");

    // Objectives lost shortly after.
    // Deaths in fights your team won don't "give" objectives.
    const objectiveLost: ObjectiveEvent[] = fight?.outcome === "won" ? [] : (m.objectives ?? []).filter((o) => {
      if (o.time < k.time || o.time > k.time + OBJECTIVE_WINDOW) return false;
      if (["tower", "barracks", "ancient"].includes(o.kind)) return o.team === me.team;
      if (o.kind === "roshan" || o.kind === "tormentor") return o.team != null && o.team !== me.team;
      return false;
    });
    if (objectiveLost.length) tags.push("death_gave_objective");

    // Teleport scroll availability (deep replay only, approximate).
    let tpAvailable: boolean | null = null;
    if (m.deep && me.purchases) {
      const bought = me.purchases.filter((p) => p.item === "tpscroll" && p.time <= k.time).length + 1; // + starting TP
      const used = m.deep.tpUses.filter((u) => u.slot === me.slot && u.time <= k.time).length;
      tpAvailable = bought > used;
      if (!tpAvailable && !fight) tags.push("no_tp_escape");
    }

    if (fight?.outcome === "lost" && fight.playerDeathOrder != null && fight.playerDeathOrder <= 2) tags.push("early_fight_entry");

    let avoidable: DeathAnalysis["avoidable"] = "unknown";
    if (tags.includes("dying_alone") || tags.includes("overextension") || tags.includes("early_fight_entry")) avoidable = "likely";
    else if (fight?.outcome === "won") avoidable = "unlikely";
    else if (tags.length || fight) avoidable = "possibly";

    const impact = Math.min(
      100,
      25 +
        Math.min(2, objectiveLost.length) * 10 +
        (fight?.outcome === "lost" ? 15 : 0) +
        (k.time > 30 * 60 ? 12 : k.time > 20 * 60 ? 6 : 0) +
        (avoidable === "likely" ? 15 : 0),
    );

    return {
      index,
      time: k.time,
      location,
      zone,
      locationSource: k.locationSource ?? null,
      killers: k.killerSlot != null ? [k.killerSlot] : [],
      killerNonHero: null,
      alliesNearby,
      alliesNearbySource,
      enemiesNearby,
      inTeamfight: fight?.index ?? null,
      abilitiesUsedBefore: m.deep
        ? m.deep.casts.filter((c) => c.casterSlot === me.slot && c.time <= k.time && c.time >= k.time - 10).map((c) => c.ability)
        : null,
      damageSources: deep ? deep.damageTaken.map((d) => ({ name: `${d.attackerSlot != null ? ctx.hero(d.attackerSlot) : d.attacker}${d.inflictor ? ` – ${d.inflictor}` : ""}`, amount: d.amount })) : null,
      objectiveLost,
      hadVision,
      tpAvailable,
      avoidable,
      tags,
      goldLost: null,
      impact,
      findingId: `death-${index + 1}`,
    };
  });

  for (const d of deaths) {
    const ev: EvidenceItem[] = [
      { label: "Time", value: mmss(d.time), time: d.time, source: "replay" },
      { label: "Killing blow", value: d.killers.length ? ctx.hero(d.killers[0]) : "unknown", source: "replay" },
    ];
    if (d.zone) ev.push({ label: "Location", value: d.zone, source: d.locationSource === "replay_deep" ? "replay_deep" : "inferred" });
    if (d.inTeamfight != null) {
      const f = fights[d.inTeamfight];
      ev.push({ label: "Part of teamfight", value: `${mmss(f.start)} (${f.outcome}, deaths ${f.allyDeaths}–${f.enemyDeaths})`, time: f.start, source: "replay" });
    } else ev.push({ label: "Part of teamfight", value: "no (isolated death)", source: "replay" });
    if (d.alliesNearby) ev.push({ label: "Allies involved nearby", value: d.alliesNearby.length ? d.alliesNearby.map(ctx.hero).join(", ") : "none", source: d.alliesNearbySource ?? "inferred" });
    if (d.enemiesNearby) ev.push({ label: "Enemies involved", value: d.enemiesNearby.map(ctx.hero).join(", "), source: d.alliesNearbySource ?? "inferred" });
    if (d.hadVision != null) ev.push({ label: "Allied observer ward covering the spot", value: d.hadVision ? "yes" : "no", source: "replay" });
    for (const o of d.objectiveLost) ev.push({ label: "Objective lost afterwards", value: `${o.key.replace(/^npc_dota_/, "")} at ${mmss(o.time)}`, time: o.time, source: "replay" });
    if (d.damageSources?.length) ev.push({ label: "Damage taken in last 8 s", value: d.damageSources.slice(0, 4).map((s) => `${s.name}: ${Math.round(s.amount)}`).join("; "), source: "replay_deep" });
    if (d.abilitiesUsedBefore?.length) ev.push({ label: "Your casts in the 10 s before", value: d.abilitiesUsedBefore.map((a) => (a.startsWith("item_") ? itemLabel(ctx.c, a) : abilityLabel(ctx.c, a))).join(", "), source: "replay_deep" });
    if (d.tpAvailable != null) ev.push({ label: "Teleport Scroll available (estimate)", value: d.tpAvailable ? "probably yes" : "probably no", source: "inferred" });

    const reasons: string[] = [];
    if (d.tags.includes("dying_alone")) reasons.push("no allies were involved");
    if (d.tags.includes("overextension")) reasons.push("it happened on the enemy half of the map");
    if (d.tags.includes("death_without_vision")) reasons.push("there was no allied observer ward covering the area");
    if (d.tags.includes("early_fight_entry")) reasons.push("you were one of the first deaths in a fight your team lost");
    if (d.tags.includes("death_gave_objective")) reasons.push(`the enemy took ${d.objectiveLost.length} objective(s) within ${OBJECTIVE_WINDOW} s`);
    if (d.tags.includes("no_tp_escape")) reasons.push("you likely had no Teleport Scroll");

    findings.push({
      id: d.findingId,
      category: "death",
      polarity: d.avoidable === "unlikely" ? "neutral" : "mistake",
      impact: d.impact,
      time: d.time,
      title: `Death at ${mmss(d.time)}${d.zone ? ` – ${d.zone}` : ""}`,
      detail: reasons.length ? `Notable because ${reasons.join("; ")}.` : "Not enough positional data to judge this death in detail.",
      evidence: ev,
      source: d.alliesNearbySource === "replay_deep" ? "replay_deep" : d.tags.length ? "inferred" : "replay",
      patternTags: d.tags,
    });
  }
  return { deaths, findings };
}

