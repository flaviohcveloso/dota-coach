import "server-only";
import { promises as fs } from "fs";
import path from "path";
import { env } from "../env";
import { opendota } from "./opendota";

/**
 * Game constants (heroes, items, abilities) come from OpenDota's /constants endpoints, which
 * mirror the odota/dotaconstants package that is regenerated from Valve's game files each patch.
 * They are cached on disk for a week so we don't spend rate limit on them.
 */
export interface HeroConst {
  id: number;
  name: string; // npc_dota_hero_x
  localized_name: string;
  primary_attr: string;
  attack_type: string;
  roles: string[];
  img: string;
  icon?: string;
}
export interface ItemConst {
  id: number;
  dname?: string;
  cost?: number | null;
  img?: string;
  qual?: string;
  components?: string[] | null;
  created?: boolean;
  abilities?: Array<{ type: string; title: string; description: string }>;
  hint?: string[];
}
export interface AbilityConst {
  dname?: string;
  img?: string;
  behavior?: string | string[];
  dmg_type?: string;
  bkbpierce?: string;
  desc?: string;
  cd?: string | string[];
  mc?: string | string[];
  is_innate?: boolean;
}

export interface Constants {
  heroes: Record<number, HeroConst>;
  heroesByName: Record<string, HeroConst>;
  items: Record<string, ItemConst>;
  itemIds: Record<number, string>;
  abilities: Record<string, AbilityConst>;
  abilityIds: Record<number, string>;
  heroAbilities: Record<string, { abilities: string[]; talents: Array<{ name: string; level: number }> }>;
}

const TTL = 7 * 24 * 3600 * 1000;
let memo: Promise<Constants> | null = null;

async function cached<T>(resource: string): Promise<T> {
  const dir = path.join(env.dataDir, "constants");
  const file = path.join(dir, `${resource}.json`);
  try {
    const stat = await fs.stat(file);
    if (Date.now() - stat.mtimeMs < TTL) return JSON.parse(await fs.readFile(file, "utf8")) as T;
  } catch {
    /* not cached yet */
  }
  try {
    const data = await opendota.constants<T>(resource);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(file, JSON.stringify(data));
    return data;
  } catch (e) {
    // Fall back to a stale cache if the network fails.
    try {
      return JSON.parse(await fs.readFile(file, "utf8")) as T;
    } catch {
      throw e;
    }
  }
}

export function getConstants(): Promise<Constants> {
  if (!memo) {
    memo = (async () => {
      const [heroesRaw, items, itemIdsRaw, abilities, abilityIdsRaw, heroAbilities] = await Promise.all([
        cached<Record<string, HeroConst>>("heroes"),
        cached<Record<string, ItemConst>>("items"),
        cached<Record<string, string>>("item_ids"),
        cached<Record<string, AbilityConst>>("abilities"),
        cached<Record<string, string>>("ability_ids"),
        cached<Constants["heroAbilities"]>("hero_abilities"),
      ]);
      return buildConstants(heroesRaw, items, itemIdsRaw, abilities, abilityIdsRaw, heroAbilities);
    })().catch((e) => {
      memo = null;
      throw e;
    });
  }
  return memo;
}

export function buildConstants(
  heroesRaw: Record<string, HeroConst>,
  items: Record<string, ItemConst>,
  itemIdsRaw: Record<string, string>,
  abilities: Record<string, AbilityConst>,
  abilityIdsRaw: Record<string, string>,
  heroAbilities: Constants["heroAbilities"],
): Constants {
  const heroes: Record<number, HeroConst> = {};
  const heroesByName: Record<string, HeroConst> = {};
  for (const h of Object.values(heroesRaw)) {
    heroes[h.id] = h;
    heroesByName[h.name] = h;
  }
  const itemIds: Record<number, string> = {};
  for (const [k, v] of Object.entries(itemIdsRaw)) itemIds[Number(k)] = v;
  const abilityIds: Record<number, string> = {};
  for (const [k, v] of Object.entries(abilityIdsRaw)) abilityIds[Number(k)] = v;
  return { heroes, heroesByName, items, itemIds, abilities, abilityIds, heroAbilities };
}

/** Swap in constants directly (used by tests and by scripts that load fixtures). */
export function setConstantsForTesting(c: Constants) {
  memo = Promise.resolve(c);
}
