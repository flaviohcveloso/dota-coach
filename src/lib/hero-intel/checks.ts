import { mmss } from "../format";
import type { FightAnalysis, Finding } from "../types";
import { abilityLabel, type Ctx } from "../analysis/context";
import { THREATS } from "./knowledge";

/**
 * Hero-specific, evidence-backed checks. Each returns findings tagged with the "hero" category.
 * Only data actually present in the match is used.
 */
export function heroChecks(ctx: Ctx, fights: FightAnalysis[]): Finding[] {
  const hero = ctx.me.heroName.replace(/^npc_dota_hero_/, "");
  switch (hero) {
    case "void_spirit":
      return voidSpirit(ctx, fights);
    case "phantom_assassin":
      return phantomAssassin(ctx, fights);
    case "invoker":
      return invoker(ctx, fights);
    default:
      return [];
  }
}

function voidSpirit(ctx: Ctx, fights: FightAnalysis[]): Finding[] {
  const out: Finding[] = [];
  const escapes = ["void_spirit_dissimilate", "void_spirit_astral_step"];
  const burned = fights.filter(
    (f) => f.playerDied && f.outcome !== "won" && escapes.every((a) => (f.playerAbilities[a] ?? 0) > 0) && (f.playerAbilities["void_spirit_resonant_pulse"] ?? 0) > 0,
  );
  if (burned.length) {
    out.push({
      id: "hero-vs-burned-escapes",
      category: "hero",
      polarity: "mistake",
      impact: 40 + burned.length * 10,
      time: burned[0].start,
      title: `Used Dissimilate, Astral Step and Resonant Pulse and still died (${burned.length} fight${burned.length > 1 ? "s" : ""})`,
      detail: `In fights at ${burned.map((f) => mmss(f.start)).join(", ")} you used all three of your defensive/mobility spells and died in a fight your team did not win. On Void Spirit that usually means the spells were spent to enter, not to survive the enemy's initiation.`,
      evidence: burned.map((f) => ({
        label: `Fight ${mmss(f.start)} – your spells (counts)`,
        value: Object.entries(f.playerAbilities).map(([a, n]) => `${abilityLabel(ctx.c, a)} ×${n}`).join(", "),
        time: f.start,
        source: "replay" as const,
      })),
      source: "replay",
      patternTags: ["early_fight_entry"],
    });
  }
  const early = fights.filter((f) => f.playerEnteredBeforeEnemyInitiation === true && f.outcome === "lost");
  if (early.length) {
    out.push({
      id: "hero-vs-counter-init",
      category: "hero",
      polarity: "mistake",
      impact: 50,
      time: early[0].start,
      title: `Entered before the enemy initiation in ${early.length} lost fight(s)`,
      detail: `Deep replay data shows your first spell came before the enemy's initiation ability. Void Spirit is usually stronger counter-initiating after that ability is committed.`,
      evidence: early.map((f) => ({ label: "Fight", value: mmss(f.start), time: f.start, source: "replay_deep" as const })),
      source: "replay_deep",
      patternTags: ["early_fight_entry"],
    });
  }
  return out;
}

function phantomAssassin(ctx: Ctx, fights: FightAnalysis[]): Finding[] {
  const out: Finding[] = [];
  const short = (n: string) => n.replace(/^npc_dota_hero_/, "");
  const disablers = ctx.enemies.filter((e) => THREATS.magic_burst_disable.heroes.includes(short(e.heroName)));
  const bkb = ctx.me.purchases?.find((p) => p.item === "black_king_bar");
  if (ctx.me.purchases && disablers.length >= 2) {
    const deathsBefore = ctx.m.kills.filter((k) => k.victimSlot === ctx.me.slot && (!bkb || k.time < bkb.time) && k.time > 15 * 60);
    if (!bkb || bkb.time > 26 * 60) {
      out.push({
        id: "hero-pa-bkb",
        category: "hero",
        polarity: "mistake",
        impact: 45 + deathsBefore.length * 5,
        time: bkb?.time,
        title: bkb ? `Black King Bar at ${mmss(bkb.time)} against ${disablers.length} disablers` : `No Black King Bar against ${disablers.length} disablers`,
        detail: `The enemy had ${disablers.map((d) => d.heroLocalized).join(", ")}. You died ${deathsBefore.length} time(s) after 15:00 ${bkb ? "before completing it" : "without it"}.`,
        evidence: [
          { label: "Enemy disablers", value: disablers.map((d) => d.heroLocalized).join(", "), source: "api" },
          { label: "BKB purchase", value: bkb ? mmss(bkb.time) : "never", time: bkb?.time, source: "replay" },
          { label: "Deaths after 15:00 without BKB", value: deathsBefore.length, source: "replay" },
        ],
        source: "replay",
        patternTags: ["late_core_items"],
      });
    }
  }
  const strikeDeaths = fights.filter((f) => f.playerDied && f.outcome === "lost" && (f.playerAbilities["phantom_assassin_phantom_strike"] ?? 0) > 0 && f.playerDeathOrder === 1);
  if (strikeDeaths.length) {
    out.push({
      id: "hero-pa-strike",
      category: "hero",
      polarity: "mistake",
      impact: 40,
      time: strikeDeaths[0].start,
      title: `Phantom Strike into a lost fight and died first (${strikeDeaths.length}×)`,
      detail: `You used Phantom Strike and were the first death in fights at ${strikeDeaths.map((f) => mmss(f.start)).join(", ")}.`,
      evidence: strikeDeaths.map((f) => ({ label: "Fight", value: `${mmss(f.start)} (${f.allyDeaths}–${f.enemyDeaths})`, time: f.start, source: "replay" as const })),
      source: "replay",
      patternTags: ["early_fight_entry"],
    });
  }
  return out;
}

function invoker(ctx: Ctx, fights: FightAnalysis[]): Finding[] {
  const out: Finding[] = [];
  const spells = (f: FightAnalysis) => Object.keys(f.playerAbilities).filter((a) => a.startsWith("invoker_") && !["invoker_invoke", "invoker_quas", "invoker_wex", "invoker_exort"].includes(a));
  const weak = fights.filter((f) => f.playerParticipated && spells(f).length <= 1 && f.end - f.start >= 10);
  if (weak.length) {
    out.push({
      id: "hero-invoker-combo",
      category: "hero",
      polarity: "mistake",
      impact: 30 + weak.length * 8,
      time: weak[0].start,
      title: `Only 0–1 different spells used in ${weak.length} fight(s)`,
      detail: `In fights at ${weak.map((f) => mmss(f.start)).join(", ")} you used at most one Invoker spell. Missing combos is the main way Invoker loses impact.`,
      evidence: weak.map((f) => ({ label: `Fight ${mmss(f.start)} spells`, value: spells(f).map((a) => abilityLabel(ctx.c, a)).join(", ") || "none", time: f.start, source: "replay" as const })),
      source: "replay",
      patternTags: [],
    });
  }
  const totals = ctx.me.abilityUsesTotal;
  if (totals) {
    const spellCasts = Object.entries(totals).filter(([a]) => a.startsWith("invoker_") && !["invoker_invoke", "invoker_quas", "invoker_wex", "invoker_exort"].includes(a));
    const sum = spellCasts.reduce((a, [, n]) => a + n, 0);
    const minutes = ctx.m.duration / 60;
    if (sum / minutes >= 3) {
      out.push({
        id: "hero-invoker-activity",
        category: "hero",
        polarity: "strength",
        impact: 25,
        title: `High spell activity (${(sum / minutes).toFixed(1)} spells/min)`,
        detail: `You cast ${sum} Invoker spells in ${Math.round(minutes)} minutes.`,
        evidence: spellCasts.sort((a, b) => b[1] - a[1]).slice(0, 6).map(([a, n]) => ({ label: abilityLabel(ctx.c, a), value: n, source: "replay" as const })),
        source: "replay",
        patternTags: [],
      });
    }
  }
  return out;
}
