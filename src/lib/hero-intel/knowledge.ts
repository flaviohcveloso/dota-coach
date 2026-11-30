/**
 * Curated Dota 2 game knowledge used by the deterministic analyzer.
 * This is general game knowledge, not match data; anything derived from it is labelled "inferred".
 */

/** Abilities that typically start a teamfight (big AoE disables / gap-closing initiations). */
export const INITIATION_ABILITIES = new Set([
  "enigma_black_hole",
  "magnataur_reverse_polarity",
  "magnataur_skewer",
  "earthshaker_echo_slam",
  "earthshaker_fissure",
  "faceless_void_chronosphere",
  "faceless_void_time_walk",
  "tidehunter_ravage",
  "axe_berserkers_call",
  "puck_dream_coil",
  "dark_seer_vacuum",
  "mars_arena_of_blood",
  "mars_spear",
  "centaur_hoof_stomp",
  "sandking_burrowstrike",
  "sandking_epicenter",
  "slardar_slithereen_crush",
  "legion_commander_duel",
  "batrider_flaming_lasso",
  "beastmaster_primal_roar",
  "primal_beast_onslaught",
  "primal_beast_pulverize",
  "void_spirit_aether_remnant",
  "winter_wyvern_winters_curse",
  "warlock_rain_of_chaos",
  "treant_overgrowth",
  "disruptor_kinetic_field",
  "disruptor_static_storm",
  "lion_impale",
  "lion_voodoo",
  "shadow_shaman_shackles",
  "bane_fiends_grip",
  "elder_titan_earth_splitter",
  "kunkka_ghostship",
  "invoker_tornado",
  "dark_willow_terrorize",
  "pangolier_gyroshell",
  "spirit_breaker_charge_of_darkness",
  "nyx_assassin_impale",
  "rattletrap_hookshot",
  "pudge_meat_hook",
  "pudge_dismember",
  "storm_spirit_electric_vortex",
  "phoenix_icarus_dive",
  "earth_spirit_rolling_boulder",
  "tusk_snowball",
  "snapfire_gobble_up",
  "dawnbreaker_solar_guardian",
  "marci_companion_run",
  "muerta_the_calling",
]);

export type ThreatKind =
  | "evasion"
  | "magic_burst_disable"
  | "invisibility"
  | "healing_regen"
  | "illusions_summons"
  | "physical_burst"
  | "passives_needing_break"
  | "high_mobility";

export const THREATS: Record<
  ThreatKind,
  { label: string; heroes: string[]; coreItems: string[]; supportItems: string[]; why: string }
> = {
  evasion: {
    label: "Evasion",
    heroes: ["phantom_assassin", "windrunner", "brewmaster", "troll_warlord"],
    coreItems: ["monkey_king_bar", "bloodthorn"],
    supportItems: ["solar_crest"],
    why: "Evasion makes right-clicks miss; True Strike sources ignore it.",
  },
  magic_burst_disable: {
    label: "Magic burst & chain disables",
    heroes: ["lion", "lina", "zuus", "leshrac", "tinker", "skywrath_mage", "invoker", "shadow_shaman", "bane", "enigma", "magnataur", "tidehunter", "earthshaker", "puck", "queenofpain", "storm_spirit", "warlock", "faceless_void"],
    coreItems: ["black_king_bar", "sphere", "pipe", "mage_slayer"],
    supportItems: ["glimmer_cape", "pipe", "lotus_orb", "ghost"],
    why: "Lineups with layered disables punish heroes that enter fights without spell immunity or a save.",
  },
  invisibility: {
    label: "Invisibility",
    heroes: ["riki", "bounty_hunter", "clinkz", "weaver", "nyx_assassin", "mirana", "treant", "void_spirit"],
    coreItems: ["dust", "ward_sentry", "gem"],
    supportItems: ["dust", "ward_sentry", "gem"],
    why: "Invisible heroes need detection (Dust, Sentries, Gem) or they pick off isolated heroes for free.",
  },
  healing_regen: {
    label: "Heavy healing / regeneration",
    heroes: ["necrolyte", "huskar", "alchemist", "abaddon", "omniknight", "oracle", "dazzle", "undying", "life_stealer", "morphling"],
    coreItems: ["skadi", "shivas_guard", "spirit_vessel"],
    supportItems: ["spirit_vessel", "shivas_guard"],
    why: "Healing reduction (Vessel, Skadi, Shiva's) cuts the sustain these heroes rely on.",
  },
  illusions_summons: {
    label: "Illusions & summons",
    heroes: ["phantom_lancer", "naga_siren", "chaos_knight", "terrorblade", "broodmother", "lycan", "furion", "meepo", "arc_warden", "beastmaster"],
    coreItems: ["mjollnir", "bfury", "radiance", "maelstrom", "shivas_guard"],
    supportItems: ["crimson_guard", "shivas_guard"],
    why: "Area damage and armor auras are far more efficient than single-target damage against multiple units.",
  },
  physical_burst: {
    label: "Physical burst carries",
    heroes: ["phantom_assassin", "sven", "juggernaut", "troll_warlord", "ursa", "slark", "faceless_void", "monkey_king", "riki", "lifestealer", "templar_assassin"],
    coreItems: ["heavens_halberd", "blade_mail", "shivas_guard", "assault", "butterfly"],
    supportItems: ["ghost", "force_staff", "solar_crest", "glimmer_cape"],
    why: "Ghost Scepter, Halberd, armor and saves turn off right-click burst.",
  },
  passives_needing_break: {
    label: "Strong passives",
    heroes: ["bristleback", "phantom_assassin", "spectre", "huskar", "tidehunter", "medusa", "timbersaw", "slardar"],
    coreItems: ["silver_edge"],
    supportItems: [],
    why: "Break (Silver Edge) disables passives that otherwise make these heroes very hard to kill.",
  },
  high_mobility: {
    label: "High-mobility heroes",
    heroes: ["storm_spirit", "queenofpain", "antimage", "ember_spirit", "void_spirit", "puck", "slark", "weaver", "faceless_void"],
    coreItems: ["orchid", "bloodthorn", "sheepstick", "abyssal_blade", "nullifier"],
    supportItems: ["rod_of_atos", "sheepstick", "gungir"],
    why: "Instant silences/roots/hex lock down slippery heroes before they blink out.",
  },
};

/** Items that count as protection for a "magic burst" threat even if not in the list above. */
export const DEFENSIVE_ITEMS = new Set([
  "black_king_bar",
  "sphere",
  "pipe",
  "glimmer_cape",
  "lotus_orb",
  "ghost",
  "aeon_disk",
  "satanic",
  "manta",
  "cyclone",
  "wind_waker",
  "force_staff",
  "hurricane_pike",
  "blink",
  "eternal_shroud",
]);

/** Items that are consumables or components — never treated as "core" timings. */
export const NON_CORE = new Set([
  "tpscroll",
  "ward_observer",
  "ward_sentry",
  "ward_dispenser",
  "smoke_of_deceit",
  "dust",
  "tango",
  "flask",
  "clarity",
  "enchanted_mango",
  "faerie_fire",
  "tome_of_knowledge",
  "blood_grenade",
  "cheese",
  "aegis",
  "refresher_shard",
  "ultimate_scepter_roshan",
  "aghanims_shard_roshan",
]);
