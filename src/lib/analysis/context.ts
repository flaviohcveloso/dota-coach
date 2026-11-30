import type { Constants } from "../data/constants";
import type { NormalizedMatch, NormalizedPlayer } from "../types";

export interface HeroBenchmarks {
  /** value at given percentile, e.g. gold_per_min: {0.5: 520} */
  [metric: string]: Record<string, number>;
}

export interface Ctx {
  m: NormalizedMatch;
  me: NormalizedPlayer;
  allies: NormalizedPlayer[]; // excluding me
  enemies: NormalizedPlayer[];
  c: Constants;
  bench: HeroBenchmarks | null;
  hero: (slot: number) => string;
}

export function makeCtx(m: NormalizedMatch, slot: number, c: Constants, bench: HeroBenchmarks | null): Ctx {
  const me = m.players.find((p) => p.slot === slot);
  if (!me) throw new Error(`Player slot ${slot} not found in match ${m.matchId}`);
  const allies = m.players.filter((p) => p.team === me.team && p.slot !== slot);
  const enemies = m.players.filter((p) => p.team !== me.team);
  const hero = (s: number) => m.players.find((p) => p.slot === s)?.heroLocalized ?? `slot ${s}`;
  return { m, me, allies, enemies, c, bench, hero };
}

export function itemLabel(c: Constants, item: string): string {
  const key = item.replace(/^item_/, "");
  return c.items[key]?.dname ?? key.replace(/_/g, " ");
}

export function abilityLabel(c: Constants, ability: string): string {
  return c.abilities[ability]?.dname ?? ability.replace(/_/g, " ");
}
