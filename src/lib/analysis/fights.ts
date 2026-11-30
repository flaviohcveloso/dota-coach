import { INITIATION_ABILITIES } from "../hero-intel/knowledge";
import { mmss, signed } from "../format";
import type { EvidenceItem, FightAnalysis, Finding } from "../types";
import { abilityLabel, type Ctx } from "./context";
import { centroid, zoneName } from "./geo";

/** Rough respawn time by level (7.3x curve, ignoring buyback and talents). */
export function respawnTime(level: number): number {
  return Math.min(100, 12 + level * 3.2);
}

export function wasDeadAt(ctx: Ctx, slot: number, t: number): boolean {
  const lvl = ctx.m.players.find((p) => p.slot === slot)?.level ?? 15;
  return ctx.m.kills.some((k) => k.victimSlot === slot && k.time <= t && t - k.time < respawnTime(Math.min(lvl, 6 + k.time / 120)));
}

export function analyzeFights(ctx: Ctx): { fights: FightAnalysis[]; findings: Finding[] } {
  const { m, me } = ctx;
  const findings: Finding[] = [];
  if (!m.teamfights) return { fights: [], findings };
  const mine = (s: number) => (me.team === "radiant" ? s < 5 : s >= 5);

  const fights: FightAnalysis[] = m.teamfights.map((tf, index) => {
    const allies = tf.players.filter((p) => mine(p.slot) && p.participated).map((p) => p.slot);
    const enemies = tf.players.filter((p) => !mine(p.slot) && p.participated).map((p) => p.slot);
    const allyDeaths = tf.players.filter((p) => mine(p.slot)).reduce((a, p) => a + p.deaths, 0);
    const enemyDeaths = tf.players.filter((p) => !mine(p.slot)).reduce((a, p) => a + p.deaths, 0);
    const goldSwing =
      tf.players.filter((p) => mine(p.slot)).reduce((a, p) => a + p.goldDelta, 0) -
      tf.players.filter((p) => !mine(p.slot)).reduce((a, p) => a + p.goldDelta, 0);
    const deathOrder = m.kills
      .filter((k) => k.time >= tf.start - 1 && k.time <= tf.end + 1)
      .map((k) => ({ time: k.time, slot: k.victimSlot }));
    const myDeathIdx = deathOrder.findIndex((d) => d.slot === me.slot);
    const meTf = tf.players[me.slot];
    const outcome: FightAnalysis["outcome"] =
      enemyDeaths > allyDeaths ? "won" : enemyDeaths < allyDeaths ? "lost" : goldSwing > 300 ? "won" : goldSwing < -300 ? "lost" : "even";
    const numbers: FightAnalysis["numbers"] =
      allies.length > enemies.length ? "advantage" : allies.length < enemies.length ? "disadvantage" : "even";
    const location = centroid(tf.players.flatMap((p) => p.deathLocations));

    // Deep replay: exact cast order and initiation.
    let castOrder: FightAnalysis["castOrder"] = null;
    let initiatorSlot: number | null = null;
    let initiatorSource: FightAnalysis["initiatorSource"] = null;
    let enteredEarly: boolean | null = null;
    if (m.deep) {
      castOrder = m.deep.casts
        .filter((c) => c.time >= tf.start - 8 && c.time <= tf.end && c.kind === "ability")
        .map((c) => ({ time: c.time, slot: c.casterSlot, ability: c.ability }));
      const firstInit = castOrder.find((c) => INITIATION_ABILITIES.has(c.ability));
      if (firstInit) {
        initiatorSlot = firstInit.slot;
        initiatorSource = "replay_deep";
      }
      const enemyInit = castOrder.find((c) => !mine(c.slot) && INITIATION_ABILITIES.has(c.ability));
      const myFirst = castOrder.find((c) => c.slot === me.slot);
      if (myFirst && enemyInit) enteredEarly = myFirst.time < enemyInit.time;
      else if (myFirst && !enemyInit && enemies.some((e) => Object.keys(tf.players[e].abilityUses).some((a) => INITIATION_ABILITIES.has(a)))) enteredEarly = null;
    }

    return {
      index,
      start: tf.start,
      end: tf.end,
      location,
      zone: zoneName(location),
      allies,
      enemies,
      allyDeaths,
      enemyDeaths,
      playerParticipated: Boolean(meTf?.participated),
      playerDied: (meTf?.deaths ?? 0) > 0,
      playerDeathOrder: myDeathIdx >= 0 ? myDeathIdx + 1 : null,
      deathOrder,
      playerAbilities: meTf?.abilityUses ?? {},
      playerItems: meTf?.itemUses ?? {},
      castOrder,
      initiatorSlot,
      initiatorSource,
      playerEnteredBeforeEnemyInitiation: enteredEarly,
      outcome,
      goldSwing,
      numbers,
      playerDamage: meTf?.damage ?? 0,
      source: m.deep ? "replay_deep" : "replay",
    };
  });

  // ---- Findings -----------------------------------------------------------
  for (const f of fights) {
    const when = mmss(f.start);
    const base: EvidenceItem[] = [
      { label: "Fight window", value: `${mmss(f.start)}–${mmss(f.end)}`, time: f.start, source: "replay" },
      { label: "Heroes involved (your team vs enemy)", value: `${f.allies.length + (f.playerParticipated ? 0 : 0)} vs ${f.enemies.length}`, source: "replay" },
      { label: "Deaths (your team vs enemy)", value: `${f.allyDeaths} vs ${f.enemyDeaths}`, source: "replay" },
      { label: "Net gold swing for your team", value: signed(f.goldSwing), source: "replay" },
    ];
    if (f.zone) base.push({ label: "Approximate location", value: f.zone, source: "inferred" });
    const abilities = Object.entries(f.playerAbilities)
      .map(([a, n]) => `${abilityLabel(ctx.c, a)}${n > 1 ? ` ×${n}` : ""}`)
      .join(", ");
    if (abilities) base.push({ label: "Your abilities used in the fight (counts, no order)", value: abilities, source: "replay" });
    if (f.castOrder?.length) {
      base.push({
        label: "Cast order (first 8)",
        value: f.castOrder
          .slice(0, 8)
          .map((c) => `${mmss(c.time)} ${ctx.hero(c.slot)}: ${abilityLabel(ctx.c, c.ability)}`)
          .join(" → "),
        source: "replay_deep",
      });
    }

    if (f.playerDied && f.outcome === "lost" && f.playerDeathOrder != null && f.playerDeathOrder <= 2) {
      const early = f.playerEnteredBeforeEnemyInitiation === true;
      findings.push({
        id: `fight-${f.index}-early-death`,
        category: "teamfight",
        polarity: "mistake",
        impact: 55 + (f.numbers === "disadvantage" ? 15 : 0) + (early ? 10 : 0) + Math.min(15, -f.goldSwing / 300),
        time: f.start,
        endTime: f.end,
        title: `${f.playerDeathOrder === 1 ? "First" : "Second"} death in a lost fight at ${when}`,
        detail:
          `Your team lost this fight ${f.allyDeaths}–${f.enemyDeaths} with ${f.allies.length} heroes involved against ${f.enemies.length}. ` +
          `You were death #${f.playerDeathOrder} of ${f.deathOrder.length}.` +
          (early ? " Deep replay data shows your first spell came before the enemy's initiation ability." : ""),
        evidence: [
          ...base,
          { label: "Your death order", value: `${f.playerDeathOrder} of ${f.deathOrder.length}`, time: f.deathOrder[f.playerDeathOrder - 1]?.time, source: "replay" },
          ...(f.playerEnteredBeforeEnemyInitiation != null
            ? [{ label: "You cast before the enemy initiation", value: f.playerEnteredBeforeEnemyInitiation ? "yes" : "no", source: "replay_deep" as const }]
            : []),
        ],
        source: f.playerEnteredBeforeEnemyInitiation != null ? "replay_deep" : "replay",
        patternTags: ["early_fight_entry", ...(f.numbers === "disadvantage" ? (["unfavorable_fights"] as const) : [])],
      });
    } else if (!f.playerParticipated && f.allies.length >= 3 && !wasDeadAt(ctx, me.slot, f.start)) {
      findings.push({
        id: `fight-${f.index}-absent`,
        category: "teamfight",
        polarity: "mistake",
        impact: f.outcome === "lost" ? 45 : 20,
        time: f.start,
        endTime: f.end,
        title: `Not involved in the ${f.outcome === "lost" ? "lost " : ""}fight at ${when}`,
        detail: `${f.allies.length} teammates fought ${f.enemies.length} enemies and the fight ended ${f.allyDeaths}–${f.enemyDeaths} in deaths, but the replay shows no damage, spells or deaths from you. You do not appear to have been dead at the time (estimated from respawn times).`,
        evidence: base,
        source: "inferred",
        patternTags: ["low_fight_participation"],
      });
    } else if (f.playerParticipated && f.outcome === "won") {
      const myKills = ctx.m.teamfights?.[f.index]?.players[me.slot]?.kills ?? 0;
      const teamDamage = ctx.m.teamfights?.[f.index]?.players.filter((p) => mine(p.slot)).reduce((a, p) => a + p.damage, 0) ?? 0;
      const share = teamDamage ? f.playerDamage / teamDamage : 0;
      if (myKills >= 2 || (share >= 0.35 && !f.playerDied)) {
        findings.push({
          id: `fight-${f.index}-impact`,
          category: "teamfight",
          polarity: "strength",
          impact: 30 + myKills * 8 + share * 30,
          time: f.start,
          endTime: f.end,
          title: `High-impact fight at ${when}`,
          detail: `Your team won ${f.enemyDeaths}–${f.allyDeaths} in deaths. You got ${myKills} kill(s) and dealt ${Math.round(share * 100)}% of your team's fight damage${f.playerDied ? "" : " without dying"}.`,
          evidence: [
            ...base,
            { label: "Your kills in the fight", value: myKills, source: "replay" },
            { label: "Your share of team damage", value: `${Math.round(share * 100)}%`, source: "replay" },
          ],
          source: "replay",
          patternTags: ["good_fight_impact"],
        });
      }
    }
  }
  return { fights, findings };
}
