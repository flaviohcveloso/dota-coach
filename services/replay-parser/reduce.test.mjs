// Synthetic parser events (not a real replay) to unit-test the reducer.
import test from "node:test";
import assert from "node:assert/strict";
import { reduceEvents } from "./server.mjs";

test("reduces casts, deaths, nearby heroes and tp usage relative to the horn", () => {
  const heroes = [
    { slot: 0, heroId: 126, heroName: "npc_dota_hero_void_spirit" },
    { slot: 1, heroId: 1, heroName: "npc_dota_hero_antimage" },
    { slot: 5, heroId: 33, heroName: "npc_dota_hero_enigma" },
  ];
  const ev = [
    { type: "DOTA_COMBATLOG_GAME_STATE", value: 5, time: 100 },
    { type: "interval", time: 1580, hero_id: 126, slot: 0, x: 120, y: 120, life_state: 0 },
    { type: "interval", time: 1580, hero_id: 1, slot: 1, x: 125, y: 122, life_state: 0 },
    { type: "interval", time: 1580, hero_id: 33, slot: 5, x: 121, y: 119, life_state: 0 },
    { type: "DOTA_COMBATLOG_ABILITY", time: 1581, attackername: "npc_dota_hero_void_spirit", inflictor: "void_spirit_astral_step" },
    { type: "DOTA_COMBATLOG_ABILITY", time: 1582, attackername: "npc_dota_hero_enigma", inflictor: "enigma_black_hole" },
    { type: "DOTA_COMBATLOG_DAMAGE", time: 1583, attackername: "npc_dota_hero_enigma", targetname: "npc_dota_hero_void_spirit", inflictor: "enigma_black_hole", value: 900 },
    { type: "DOTA_COMBATLOG_DEATH", time: 1584, attackername: "npc_dota_hero_enigma", targetname: "npc_dota_hero_void_spirit" },
    { type: "DOTA_COMBATLOG_ITEM", time: 1700, attackername: "npc_dota_hero_antimage", inflictor: "item_tpscroll" },
  ];
  const out = reduceEvents(ev, 1, heroes);
  assert.equal(out.casts[0].time, 1481);
  assert.equal(out.casts[1].ability, "enigma_black_hole");
  assert.equal(out.deaths.length, 1);
  assert.equal(out.deaths[0].time, 1484);
  assert.deepEqual(out.deaths[0].alliesNearby, [1]);
  assert.deepEqual(out.deaths[0].enemiesNearby, [5]);
  assert.equal(out.deaths[0].damageTaken[0].amount, 900);
  assert.deepEqual(out.tpUses, [{ time: 1600, slot: 1 }]);
});
