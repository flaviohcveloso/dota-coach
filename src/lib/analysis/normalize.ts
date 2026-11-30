import type { Constants } from "../data/constants";
import type { ODMatch, ODPlayer } from "../data/opendota";
import type {
  DataAvailability,
  DeepReplay,
  KillEvent,
  MapPoint,
  NormalizedMatch,
  NormalizedPlayer,
  ObjectiveEvent,
  Position,
  Team,
  Teamfight,
  WardEvent,
} from "../types";

export const RUNE_NAMES: Record<number, string> = {
  0: "Double Damage",
  1: "Haste",
  2: "Illusion",
  3: "Invisibility",
  4: "Regeneration",
  5: "Bounty",
  6: "Arcane",
  7: "Water",
  8: "Wisdom",
  9: "Shield",
};

export function slotFromPlayerSlot(playerSlot: number): number {
  return playerSlot >= 128 ? playerSlot - 128 + 5 : playerSlot;
}

export function teamOfSlot(slot: number): Team {
  return slot < 5 ? "radiant" : "dire";
}

/** Returns the weighted centroid of an OpenDota `{x: {y: count}}` heatmap. */
export function heatmapPoints(h: Record<string, Record<string, number>> | undefined | null): Array<MapPoint & { n: number }> {
  if (!h) return [];
  const out: Array<MapPoint & { n: number }> = [];
  for (const [x, ys] of Object.entries(h)) for (const [y, n] of Object.entries(ys)) out.push({ x: Number(x), y: Number(y), n });
  return out;
}

function itemName(c: Constants, id: number | undefined): string | null {
  if (!id) return null;
  return c.itemIds[id] ?? `item_${id}`;
}

function wardEvents(
  slot: number,
  kind: "observer" | "sentry",
  placed: ODPlayer["obs_log"],
  left: ODPlayer["obs_left_log"],
): WardEvent[] {
  if (!placed) return [];
  return placed.map((w) => {
    const gone = left?.find((l) => (w.ehandle != null && l.ehandle === w.ehandle) || (l.x === w.x && l.y === w.y && l.time >= w.time));
    return { time: w.time, slot, kind, location: { x: w.x, y: w.y }, endTime: gone?.time };
  });
}

function objectiveFrom(o: NonNullable<ODMatch["objectives"]>[number]): ObjectiveEvent {
  const key = String(o.key ?? o.unit ?? o.type);
  const teamFromKey: Team | null = key.includes("goodguys") ? "radiant" : key.includes("badguys") ? "dire" : null;
  const teamNum: Team | null = o.team === 2 ? "radiant" : o.team === 3 ? "dire" : null;
  const slot = o.player_slot != null ? slotFromPlayerSlot(o.player_slot) : o.slot ?? null;
  let kind: ObjectiveEvent["kind"] = "other";
  if (o.type === "building_kill") {
    kind = key.includes("tower") ? "tower" : key.includes("rax") ? "barracks" : key.includes("fort") ? "ancient" : "other";
    return { time: o.time, kind, team: teamFromKey, key, slot };
  }
  if (o.type === "CHAT_MESSAGE_ROSHAN_KILL") kind = "roshan";
  else if (o.type === "CHAT_MESSAGE_AEGIS" || o.type === "CHAT_MESSAGE_AEGIS_STOLEN") kind = "aegis";
  else if (o.type === "CHAT_MESSAGE_FIRSTBLOOD") kind = "first_blood";
  else if (/MINIBOSS|TORMENTOR/i.test(o.type)) kind = "tormentor";
  const team = teamNum ?? (slot != null ? teamOfSlot(slot) : teamFromKey);
  return { time: o.time, kind, team, key, slot };
}

/** Infers positions 1–5 from OpenDota lane roles and farm priority. Labelled "inferred". */
export function inferPositions(players: NormalizedPlayer[]): Map<number, Position> {
  const out = new Map<number, Position>();
  for (const team of ["radiant", "dire"] as Team[]) {
    const ps = players.filter((p) => p.team === team);
    if (ps.length !== 5) continue;
    const farm = (p: NormalizedPlayer) => p.netWorth || p.gpm * 60 || p.lastHits;
    const hasLanes = ps.every((p) => p.laneRole != null);
    const remaining = new Set(ps.map((p) => p.slot));
    const used = new Set<Position>();
    const take = (p: NormalizedPlayer | undefined, pos: Position) => {
      if (p && remaining.has(p.slot) && !used.has(pos)) {
        out.set(p.slot, pos);
        used.add(pos);
        remaining.delete(p.slot);
      }
    };
    const byFarm = (arr: NormalizedPlayer[]) => [...arr].sort((a, b) => farm(b) - farm(a));
    if (hasLanes) {
      take(byFarm(ps.filter((p) => p.laneRole === 2))[0], 2);
      take(byFarm(ps.filter((p) => p.laneRole === 1 && remaining.has(p.slot)))[0], 1);
      take(byFarm(ps.filter((p) => p.laneRole === 3 && remaining.has(p.slot)))[0], 3);
    }
    // Fill whatever is left by farm priority among the unassigned positions.
    const freePositions = ([1, 2, 3, 4, 5] as Position[]).filter((pos) => !used.has(pos));
    const left = byFarm(ps.filter((p) => remaining.has(p.slot)));
    left.forEach((p, i) => out.set(p.slot, freePositions[i]));
  }
  return out;
}

export function normalizeMatch(
  m: ODMatch,
  c: Constants,
  opts: { stratzPositions?: Map<number, Position> | null; deep?: DeepReplay | null } = {},
): NormalizedMatch {
  const notes: string[] = [];
  const sorted = [...m.players].sort((a, b) => slotFromPlayerSlot(a.player_slot) - slotFromPlayerSlot(b.player_slot));
  const parsed = sorted.some((p) => Array.isArray(p.purchase_log) || Array.isArray(p.gold_t));

  const players: NormalizedPlayer[] = sorted.map((p) => {
    const slot = slotFromPlayerSlot(p.player_slot);
    const team = teamOfSlot(slot);
    const hero = c.heroes[p.hero_id];
    const win = team === "radiant" ? m.radiant_win : !m.radiant_win;
    const upgrades = p.ability_upgrades ?? null;
    const skillBuild = (p.ability_upgrades_arr ?? []).map((id, i) => ({
      level: i + 1,
      ability: c.abilityIds[id] ?? String(id),
      time: upgrades?.[i]?.time,
    }));
    const items = [p.item_0, p.item_1, p.item_2, p.item_3, p.item_4, p.item_5].map((id) => itemName(c, id)).filter(Boolean) as string[];
    const backpack = [p.backpack_0, p.backpack_1, p.backpack_2].map((id) => itemName(c, id)).filter(Boolean) as string[];
    return {
      slot,
      playerSlotRaw: p.player_slot,
      team,
      accountId: p.account_id && p.account_id !== 4294967295 ? p.account_id : null,
      personaName: p.personaname ?? null,
      heroId: p.hero_id,
      heroName: hero?.name ?? `npc_dota_hero_${p.hero_id}`,
      heroLocalized: hero?.localized_name ?? `Hero ${p.hero_id}`,
      rankTier: p.rank_tier ?? null,
      win,
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      gpm: p.gold_per_min,
      xpm: p.xp_per_min,
      lastHits: p.last_hits,
      denies: p.denies,
      heroDamage: p.hero_damage ?? 0,
      towerDamage: p.tower_damage ?? 0,
      heroHealing: p.hero_healing ?? 0,
      netWorth: p.net_worth ?? p.total_gold ?? 0,
      level: p.level,
      items,
      backpack,
      neutralItem: itemName(c, p.item_neutral),
      skillBuild,
      lane: p.lane ?? null,
      laneRole: p.lane_role ?? null,
      isRoaming: p.is_roaming ?? null,
      position: null,
      positionSource: null,
      goldT: p.gold_t ?? null,
      xpT: p.xp_t ?? null,
      lhT: p.lh_t ?? null,
      dnT: p.dn_t ?? null,
      purchases: p.purchase_log ? p.purchase_log.map((x) => ({ time: x.time, item: x.key })) : null,
      runes: p.runes_log ? p.runes_log.map((r) => ({ time: r.time, slot, rune: RUNE_NAMES[r.key] ?? `Rune ${r.key}` })) : null,
      wards: parsed ? [...wardEvents(slot, "observer", p.obs_log, p.obs_left_log), ...wardEvents(slot, "sentry", p.sen_log, p.sen_left_log)] : null,
      lanePos: p.lane_pos ?? null,
      abilityUsesTotal: p.ability_uses ?? null,
      itemUsesTotal: p.item_uses ?? null,
      damageTakenBySource: p.damage_inflictor_received ?? null,
      killedBy: p.killed_by ?? null,
      campsStacked: p.camps_stacked ?? null,
      stuns: p.stuns ?? null,
      benchmarks: p.benchmarks ?? null,
      buybacks: p.buyback_log ? p.buyback_log.map((b) => b.time) : null,
    };
  });

  // Positions: STRATZ (exact) > inferred from lane roles.
  const inferred = inferPositions(players);
  for (const p of players) {
    const sp = opts.stratzPositions?.get(p.heroId);
    if (sp) {
      p.position = sp;
      p.positionSource = "api";
    } else if (inferred.has(p.slot)) {
      p.position = inferred.get(p.slot)!;
      p.positionSource = "inferred";
    }
  }

  // Kill events from replay kill logs.
  const kills: KillEvent[] = [];
  const slotByHeroName = new Map(players.map((p) => [p.heroName, p.slot]));
  sorted.forEach((op) => {
    const killerSlot = slotFromPlayerSlot(op.player_slot);
    for (const k of op.kills_log ?? []) {
      const victimSlot = slotByHeroName.get(k.key);
      if (victimSlot == null || teamOfSlot(victimSlot) === teamOfSlot(killerSlot)) continue;
      kills.push({ time: k.time, killerSlot, victimSlot, source: "replay" });
    }
  });
  kills.sort((a, b) => a.time - b.time);

  // Teamfights.
  let teamfights: Teamfight[] | null = null;
  if (m.teamfights) {
    teamfights = m.teamfights.map((tf) => ({
      start: tf.start,
      end: tf.end,
      lastDeath: tf.last_death,
      deaths: tf.deaths,
      source: "replay",
      players: tf.players.map((tp, i) => {
        const kills = Object.values(tp.killed ?? {}).reduce((a, b) => a + b, 0);
        const abilityUses = tp.ability_uses ?? {};
        const itemUses = tp.item_uses ?? {};
        return {
          slot: i,
          participated: tp.damage > 0 || tp.deaths > 0 || kills > 0 || tp.healing > 0 || Object.keys(abilityUses).length > 0,
          deaths: tp.deaths,
          kills,
          damage: tp.damage,
          healing: tp.healing,
          goldDelta: tp.gold_delta,
          xpDelta: tp.xp_delta,
          abilityUses,
          itemUses,
          deathLocations: heatmapPoints(tp.deaths_pos).flatMap((pt) => Array.from({ length: pt.n }, () => ({ x: pt.x, y: pt.y }))),
        };
      }),
    }));
  }

  // Attach death locations from teamfights (replay) or deep replay.
  for (const k of kills) {
    const deepDeath = opts.deep?.deaths.find((d) => d.victimSlot === k.victimSlot && Math.abs(d.time - k.time) <= 2);
    if (deepDeath?.location) {
      k.location = deepDeath.location;
      k.locationSource = "replay_deep";
      continue;
    }
    const tf = teamfights?.find((f) => k.time >= f.start - 1 && k.time <= f.end + 1);
    const tp = tf?.players[k.victimSlot];
    if (tp && tp.deathLocations.length) {
      // Several deaths in one fight: assign in chronological order.
      const victimDeathsInFight = kills.filter((x) => x.victimSlot === k.victimSlot && tf && x.time >= tf.start - 1 && x.time <= tf.end + 1);
      const idx = victimDeathsInFight.indexOf(k);
      k.location = tp.deathLocations[Math.min(idx, tp.deathLocations.length - 1)];
      k.locationSource = "replay";
    }
  }

  // Data availability notes.
  if (!parsed) {
    notes.push(
      "This match has not been parsed from its replay yet, so only summary statistics are available. Request a replay parse to unlock laning, teamfight, death and item-timing analysis.",
    );
  }
  const anonymous = players.filter((p) => p.accountId == null).length;
  if (anonymous) notes.push(`${anonymous} player(s) have private profiles ("Expose Public Match Data" is off); their names and ranks are hidden, but their in-game stats are still analysed.`);
  if (parsed) {
    const loggedDeaths = new Map<number, number>();
    for (const k of kills) loggedDeaths.set(k.victimSlot, (loggedDeaths.get(k.victimSlot) ?? 0) + 1);
    const unattributed = players.reduce((a, p) => a + Math.max(0, p.deaths - (loggedDeaths.get(p.slot) ?? 0)), 0);
    if (unattributed) notes.push(`${unattributed} death(s) were not credited to an enemy hero (towers, creeps, neutrals, or self-denies) and have no exact timestamp in the replay summary.`);
  }
  if (!opts.deep) notes.push("Deep replay data (exact ability cast order, positions of every hero at each death) is not available for this match; statements needing it are marked as unknown.");

  const availability: DataAvailability = {
    summary: true,
    replayParsed: parsed,
    deepReplay: Boolean(opts.deep),
    stratz: Boolean(opts.stratzPositions?.size),
    notes,
  };

  const ranks = players.map((p) => p.rankTier).filter((r): r is number => !!r);
  return {
    matchId: m.match_id,
    startTime: m.start_time,
    duration: m.duration,
    radiantWin: m.radiant_win,
    gameMode: m.game_mode,
    lobbyType: m.lobby_type,
    patch: m.patch ?? null,
    region: m.region ?? null,
    avgRankTier: ranks.length ? Math.round(ranks.reduce((a, b) => a + b, 0) / ranks.length) : null,
    radiantScore: m.radiant_score,
    direScore: m.dire_score,
    players,
    kills,
    teamfights,
    objectives: m.objectives ? m.objectives.map(objectiveFrom) : null,
    radiantGoldAdv: m.radiant_gold_adv ?? null,
    radiantXpAdv: m.radiant_xp_adv ?? null,
    deep: opts.deep ?? null,
    availability,
    replayUrl: m.replay_url ?? (m.cluster && m.replay_salt ? `http://replay${m.cluster}.valve.net/570/${m.match_id}_${m.replay_salt}.dem.bz2` : null),
  };
}
