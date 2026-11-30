/**
 * SYNTHETIC test fixture. This is NOT a real match — it is hand-built data in OpenDota's response
 * shape so the analyzer can be unit-tested offline with known, controlled events.
 * Real-match validation lives in scripts/validate-real-matches.ts.
 */
import { buildConstants, type Constants } from "@/lib/data/constants";
import type { ODMatch, ODPlayer } from "@/lib/data/opendota";

const HEROES = [
  [126, "npc_dota_hero_void_spirit", "Void Spirit"],
  [1, "npc_dota_hero_antimage", "Anti-Mage"],
  [129, "npc_dota_hero_mars", "Mars"],
  [26, "npc_dota_hero_lion", "Lion"],
  [5, "npc_dota_hero_crystal_maiden", "Crystal Maiden"],
  [49, "npc_dota_hero_dragon_knight", "Dragon Knight"],
  [44, "npc_dota_hero_phantom_assassin", "Phantom Assassin"],
  [33, "npc_dota_hero_enigma", "Enigma"],
  [27, "npc_dota_hero_shadow_shaman", "Shadow Shaman"],
  [87, "npc_dota_hero_disruptor", "Disruptor"],
] as const;

export function syntheticConstants(): Constants {
  const heroes: Record<string, { id: number; name: string; localized_name: string; primary_attr: string; attack_type: string; roles: string[]; img: string }> = Object.fromEntries(
    HEROES.map(([id, name, loc]) => [String(id), { id, name, localized_name: loc, primary_attr: "all", attack_type: "Melee", roles: [], img: "" }]),
  );
  // add a hero not in the match, to test hero-name grounding
  heroes["74"] = { id: 74, name: "npc_dota_hero_invoker", localized_name: "Invoker", primary_attr: "all", attack_type: "Ranged", roles: [], img: "" };
  const items = {
    black_king_bar: { id: 116, dname: "Black King Bar", cost: 4050 },
    blink: { id: 1, dname: "Blink Dagger", cost: 2250 },
    tpscroll: { id: 46, dname: "Town Portal Scroll", cost: 100 },
    kaya_and_sange: { id: 273, dname: "Kaya and Sange", cost: 4100 },
    power_treads: { id: 63, dname: "Power Treads", cost: 1400 },
    ward_observer: { id: 42, dname: "Observer Ward", cost: 0 },
  };
  const itemIds = { "116": "black_king_bar", "1": "blink", "46": "tpscroll", "273": "kaya_and_sange", "63": "power_treads" };
  const abilities = {
    void_spirit_aether_remnant: { dname: "Aether Remnant" },
    void_spirit_dissimilate: { dname: "Dissimilate" },
    void_spirit_resonant_pulse: { dname: "Resonant Pulse" },
    void_spirit_astral_step: { dname: "Astral Step" },
    enigma_black_hole: { dname: "Black Hole" },
  };
  const abilityIds = { "7000": "void_spirit_aether_remnant", "7001": "void_spirit_dissimilate", "7002": "void_spirit_resonant_pulse", "7003": "void_spirit_astral_step" };
  return buildConstants(heroes, items, itemIds, abilities, abilityIds, {});
}

function series(perMin: number, minutes: number, start = 0): number[] {
  return Array.from({ length: minutes + 1 }, (_, i) => start + Math.round(perMin * i));
}

function player(slotIdx: number, over: Partial<ODPlayer>): ODPlayer {
  const [heroId] = HEROES[slotIdx];
  return {
    account_id: 100 + slotIdx,
    player_slot: slotIdx < 5 ? slotIdx : 128 + slotIdx - 5,
    hero_id: heroId,
    personaname: `Player${slotIdx}`,
    rank_tier: 54,
    kills: 3,
    deaths: 3,
    assists: 8,
    gold_per_min: 450,
    xp_per_min: 550,
    last_hits: 150,
    denies: 5,
    hero_damage: 15000,
    tower_damage: 1000,
    hero_healing: 0,
    net_worth: 15000,
    level: 22,
    item_0: 0, item_1: 0, item_2: 0, item_3: 0, item_4: 0, item_5: 0,
    lane: 1,
    lane_role: 1,
    gold_t: series(450, 40),
    xp_t: series(550, 40),
    lh_t: series(4, 40),
    dn_t: series(0.3, 40),
    purchase_log: [],
    kills_log: [],
    runes_log: [],
    obs_log: [],
    sen_log: [],
    obs_left_log: [],
    sen_left_log: [],
    lane_pos: {},
    ...over,
  };
}

/**
 * Story of the synthetic match (Radiant: Void Spirit mid (slot 0) loses):
 *  - Mid lane vs Dragon Knight: VS is behind on last hits from 6–10 min, dies at 4:10 and 8:30 to DK.
 *  - Teamfight 24:30–24:55 near Radiant bottom jungle: 2 Radiant vs 5 Dire; VS dies 2nd, Radiant loses 3–0.
 *  - After VS's death at 31:00 (alone in Dire jungle) Dire takes Radiant's mid tier-2 tower at 31:40.
 */
export function syntheticMatch(): ODMatch {
  const vs = player(0, {
    lane: 2,
    lane_role: 2,
    kills: 4,
    deaths: 5,
    lh_t: [0, 4, 9, 14, 20, 26, 31, 34, 37, 40, 43, ...series(5, 30, 48)],
    gold_t: [0, 300, 650, 1000, 1400, 1800, 2150, 2450, 2750, 3050, 3350, ...series(480, 30, 3700)],
    xp_t: [0, 300, 700, 1100, 1500, 1900, 2300, 2650, 3000, 3350, 3700, ...series(550, 30, 4100)],
    purchase_log: [
      { time: -60, key: "tpscroll" },
      { time: 600, key: "power_treads" },
      { time: 1500, key: "kaya_and_sange" },
      { time: 2100, key: "black_king_bar" },
    ],
    runes_log: [{ time: 360, key: 1 }],
    lane_pos: { "128": { "128": 40 }, "126": { "126": 30 } },
    ability_uses: { void_spirit_astral_step: 20, void_spirit_dissimilate: 25, void_spirit_resonant_pulse: 30 },
    benchmarks: { gold_per_min: { raw: 430, pct: 0.22 }, xp_per_min: { raw: 560, pct: 0.3 }, last_hits_per_min: { raw: 4.5, pct: 0.18 }, hero_damage_per_min: { raw: 500, pct: 0.4 } },
  });
  const dk = player(5, {
    lane: 2,
    lane_role: 2,
    lh_t: [0, 5, 10, 16, 23, 30, 37, 43, 49, 55, 61, ...series(6, 30, 67)],
    gold_t: [0, 320, 700, 1100, 1550, 2000, 2450, 2850, 3250, 3650, 4050, ...series(520, 30, 4500)],
    xp_t: [0, 320, 760, 1200, 1650, 2100, 2550, 2950, 3350, 3750, 4150, ...series(600, 30, 4600)],
    kills_log: [
      { time: 250, key: "npc_dota_hero_void_spirit" },
      { time: 510, key: "npc_dota_hero_void_spirit" },
      { time: 1488, key: "npc_dota_hero_void_spirit" },
    ],
    runes_log: [{ time: 120, key: 0 }, { time: 240, key: 3 }, { time: 480, key: 1 }, { time: 0, key: 5 }],
  });
  const pa = player(6, {
    lane: 1,
    lane_role: 1,
    kills_log: [{ time: 1480, key: "npc_dota_hero_mars" }, { time: 1860, key: "npc_dota_hero_void_spirit" }],
  });
  const enigma = player(7, { lane: 3, lane_role: 3, kills_log: [{ time: 1492, key: "npc_dota_hero_lion" }] });
  const players: ODPlayer[] = [
    vs,
    player(1, { lane: 1, lane_role: 1, net_worth: 22000 }),
    player(2, { lane: 3, lane_role: 3, net_worth: 16000 }),
    player(3, { lane: 3, lane_role: 3, net_worth: 7000 }),
    player(4, { lane: 1, lane_role: 1, net_worth: 6000 }),
    dk,
    pa,
    enigma,
    player(8, { lane: 1, lane_role: 1, net_worth: 6000 }),
    player(9, { lane: 3, lane_role: 3, net_worth: 7000 }),
  ];
  const tfPlayer = (over: Partial<NonNullable<ODMatch["teamfights"]>[number]["players"][number]>) => ({
    deaths: 0, buybacks: 0, damage: 0, healing: 0, gold_delta: 0, xp_delta: 0, ability_uses: {}, item_uses: {}, killed: {}, deaths_pos: {}, ...over,
  });
  return {
    match_id: 7999999999,
    start_time: 1764500000,
    duration: 2400,
    radiant_win: false,
    game_mode: 22,
    lobby_type: 7,
    radiant_score: 20,
    dire_score: 35,
    players,
    version: 22,
    teamfights: [
      {
        start: 1470,
        end: 1495,
        last_death: 1492,
        deaths: 3,
        players: [
          tfPlayer({ deaths: 1, damage: 1200, ability_uses: { void_spirit_dissimilate: 1, void_spirit_astral_step: 1, void_spirit_resonant_pulse: 1 }, deaths_pos: { "110": { "84": 1 } }, gold_delta: -300 }),
          tfPlayer({}),
          tfPlayer({ deaths: 1, damage: 400, deaths_pos: { "108": { "82": 1 } }, gold_delta: -250 }),
          tfPlayer({ deaths: 1, damage: 100, deaths_pos: { "112": { "85": 1 } }, gold_delta: -200 }),
          tfPlayer({}),
          tfPlayer({ damage: 900, killed: { npc_dota_hero_void_spirit: 1 }, gold_delta: 300 }),
          tfPlayer({ damage: 1500, killed: { npc_dota_hero_mars: 1 }, gold_delta: 300 }),
          tfPlayer({ damage: 800, killed: { npc_dota_hero_lion: 1 }, ability_uses: { enigma_black_hole: 1 }, gold_delta: 300 }),
          tfPlayer({ damage: 300, gold_delta: 100 }),
          tfPlayer({ damage: 300, gold_delta: 100 }),
        ],
      },
    ],
    objectives: [
      { time: 1860 + 40, type: "building_kill", key: "npc_dota_goodguys_tower2_mid" },
      { time: 1200, type: "CHAT_MESSAGE_ROSHAN_KILL", team: 3 },
    ],
  };
}
