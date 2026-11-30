/**
 * Curated coaching profiles. These are general, patch-agnostic coaching notes written as game
 * knowledge (not match data). Live data (item popularity, matchups, win rates) is fetched from
 * OpenDota on the hero page and shown separately.
 */
export interface HeroProfile {
  hero: string; // npc short name
  responsibilities: string[];
  skillPriority: string;
  abilityUsage: string[];
  powerSpikes: string[];
  laning: string[];
  teamfight: string[];
  positioning: string[];
  commonMistakes: string[];
  checks: string[]; // what the analyzer looks at for this hero
}

export const HERO_PROFILES: Record<string, HeroProfile> = {
  void_spirit: {
    hero: "void_spirit",
    responsibilities: [
      "Mid tempo hero: win the rune war, rotate with Aether Remnant pick-off setups.",
      "In fights, decide between initiating on an isolated target and counter-initiating after the enemy commits.",
    ],
    skillPriority: "Resonant Pulse and Aether Remnant early for lane control; Astral Step at 6/12/18; Dissimilate value early as escape and wave-clear.",
    abilityUsage: [
      "Astral Step is both damage and your main gap-close/escape — keep a charge when diving into heroes with strong lockdown.",
      "Dissimilate makes you untargetable for its duration; use it to dodge the enemy's initiation, not as your opener.",
      "Resonant Pulse's shield scales with heroes hit — cast it inside the fight, not before you arrive.",
    ],
    powerSpikes: ["Level 6 (Astral Step) for kill threat", "Level 12 second Astral Step charge", "Aghanim's Shard / Scepter timings"],
    laning: ["Use Resonant Pulse to secure ranged creeps and harass when the opponent goes for last hits.", "Control power runes at 6:00 and 8:00 — your rotations depend on them."],
    teamfight: [
      "Against lineups with big AoE initiation (Black Hole, Ravage, Echo Slam, Chronosphere), wait for it to be used, then enter with Astral Step → Pulse → Dissimilate.",
      "Target squishy backline heroes that are out of position; avoid diving into 3+ enemies with all spells on cooldown.",
    ],
    positioning: ["Stay at the edge of the fight until the enemy's key disable is committed.", "Do not be the first visible hero in fog when your team is not grouped."],
    commonMistakes: [
      "Using Astral Step + Dissimilate + Pulse before the enemy initiation lands, leaving no escape.",
      "Initiating 1v5 when the team is not close enough to follow up.",
    ],
    checks: [
      "Death order in lost fights (were you first/second to die?)",
      "Abilities used in fights where you died (did you burn escapes?)",
      "Deep replay: whether your first cast came before the enemy's initiation",
    ],
  },
  phantom_assassin: {
    hero: "phantom_assassin",
    responsibilities: ["Hard carry: farm efficiently, hit item timings, then win fights by deleting a key target."],
    skillPriority: "Stifling Dagger for last hits and harass, Phantom Strike for mobility; Blur at 6; Coup de Grace passive.",
    abilityUsage: [
      "Phantom Strike (Blink Strike) is your entry and chase tool — avoid blinking onto heroes surrounded by enemies before BKB.",
      "Use Stifling Dagger to secure ranged creeps and siege creeps while laning.",
    ],
    powerSpikes: ["Battle Fury or Desolator timing", "Black King Bar when the enemy has heavy disables", "Level 6 Blur"],
    laning: ["Prioritise last hits over trades; Dagger the ranged creep.", "Respect enemy supports' stuns before level 6."],
    teamfight: ["Wait for enemy disables to be used or pop BKB first, then Phantom Strike onto a priority target (support or out-of-position core)."],
    positioning: ["Farm lanes near your towers until BKB if the enemy has gank potential.", "Use Blur to approach fights unseen."],
    commonMistakes: ["Late BKB against disable-heavy lineups", "Blinking into fights before the enemy uses their lockdown", "Long farming stretches without converting to objectives"],
    checks: ["BKB purchase time when the enemy has heavy disables", "Last-hit pace vs benchmarks", "Deaths in fights before BKB"],
  },
  invoker: {
    hero: "invoker",
    responsibilities: ["Mid or offlane playmaker: impose tempo with spells, then control fights with combos."],
    skillPriority: "Quas-Wex or Quas-Exort depending on build; keep orb levels balanced for the spells you rely on.",
    abilityUsage: [
      "Pre-invoke your fight combo (e.g. Tornado + EMP / Chaos Meteor + Deafening Blast) before engaging.",
      "Sun Strike for global kill-securing; Cold Snap and Ghost Walk for self-defence.",
    ],
    powerSpikes: ["Level 6–8 when the combo becomes lethal", "Aghanim's Scepter / Shard", "Octarine/Refresher for double combos late"],
    laning: ["Cold Snap/Forge Spirits for lane control depending on build", "Do not waste mana on harass that does not convert to last hits or kills."],
    teamfight: ["Open with Tornado → Chaos Meteor → Deafening Blast; keep Cold Snap or Ghost Walk for escape.", "Cast from max range; you are a high-value target."],
    positioning: ["Stay behind your frontline; Ghost Walk out when dived."],
    commonMistakes: ["Fights with only one or two spells cast", "Not invoking before a fight", "Getting caught without Ghost Walk"],
    checks: ["Number of different spells used per fight", "Total Invoke count vs spells cast", "Deaths with Ghost Walk unused (deep replay)"],
  },
};

export const ROLE_TEMPLATES: Record<string, Pick<HeroProfile, "responsibilities" | "commonMistakes">> = {
  Carry: {
    responsibilities: ["Maximise farm efficiency and convert item timings into objectives.", "Join fights where your items let you win; avoid fights before your core items."],
    commonMistakes: ["Fighting before core items", "Farming dangerous areas without vision", "Low tower damage despite farm lead"],
  },
  Mid: {
    responsibilities: ["Win the lane on last hits and XP, control power runes, rotate when your level advantage allows kills."],
    commonMistakes: ["Losing runes to the enemy mid", "Rotating without a rune or without kill potential", "Falling behind on levels after laning"],
  },
  Offlane: {
    responsibilities: ["Survive and pressure the enemy carry in lane; become the team's initiator/frontline.", "Buy aura and initiation items for the team."],
    commonMistakes: ["Dying repeatedly in lane", "Initiating without team follow-up", "No initiation item by 20 minutes"],
  },
  "Soft Support": {
    responsibilities: ["Create space with rotations and smokes, contest runes, set up kills.", "Buy utility items (Force Staff, Glimmer, Blink) that fit the game."],
    commonMistakes: ["Dying alone while warding", "Rotations that cost your offlaner the lane", "No save item against burst lineups"],
  },
  "Hard Support": {
    responsibilities: ["Secure your carry's lane, buy and place vision, stack camps, and save allies in fights."],
    commonMistakes: ["Being the first visible target in fights", "Few observer wards", "Dying with saving items unused"],
  },
};
