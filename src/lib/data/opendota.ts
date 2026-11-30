import "server-only";
import { env } from "../env";
import { fetchJson, RateLimiter } from "./http";

/**
 * OpenDota API client (https://docs.opendota.com/).
 *
 * Free tier: ~60 requests/minute and a daily cap; an API key raises both. We serialise calls
 * through a limiter and cache aggressively at higher layers (match JSON is immutable once parsed).
 */
const limiter = new RateLimiter(env.opendotaKey ? 120 : 1100);

function url(path: string, params: Record<string, string | number | undefined> = {}) {
  const u = new URL(env.opendotaBase.replace(/\/$/, "") + path);
  for (const [k, v] of Object.entries(params)) if (v !== undefined) u.searchParams.set(k, String(v));
  if (env.opendotaKey) u.searchParams.set("api_key", env.opendotaKey);
  return u.toString();
}

function get<T>(path: string, params?: Record<string, string | number | undefined>, timeoutMs?: number) {
  return limiter.schedule(() => fetchJson<T>(url(path, params), { service: "OpenDota", timeoutMs }));
}

// --- Raw response shapes (only the fields we use; OpenDota returns many more) -------------

export interface ODPlayer {
  account_id?: number | null;
  player_slot: number;
  team_number?: number;
  isRadiant?: boolean;
  hero_id: number;
  personaname?: string | null;
  rank_tier?: number | null;
  win?: number;
  kills: number;
  deaths: number;
  assists: number;
  gold_per_min: number;
  xp_per_min: number;
  last_hits: number;
  denies: number;
  hero_damage: number;
  tower_damage: number;
  hero_healing: number;
  net_worth?: number;
  total_gold?: number;
  level: number;
  item_0: number; item_1: number; item_2: number; item_3: number; item_4: number; item_5: number;
  backpack_0?: number; backpack_1?: number; backpack_2?: number;
  item_neutral?: number;
  ability_upgrades_arr?: number[] | null;
  ability_upgrades?: Array<{ ability: number; time: number; level: number }> | null;
  lane?: number | null;
  lane_role?: number | null;
  is_roaming?: boolean | null;
  gold_t?: number[] | null;
  xp_t?: number[] | null;
  lh_t?: number[] | null;
  dn_t?: number[] | null;
  purchase_log?: Array<{ time: number; key: string; charges?: number }> | null;
  kills_log?: Array<{ time: number; key: string }> | null;
  runes_log?: Array<{ time: number; key: number }> | null;
  obs_log?: Array<{ time: number; x: number; y: number; key?: string; ehandle?: number }> | null;
  sen_log?: Array<{ time: number; x: number; y: number; key?: string; ehandle?: number }> | null;
  obs_left_log?: Array<{ time: number; x: number; y: number; ehandle?: number }> | null;
  sen_left_log?: Array<{ time: number; x: number; y: number; ehandle?: number }> | null;
  lane_pos?: Record<string, Record<string, number>> | null;
  ability_uses?: Record<string, number> | null;
  item_uses?: Record<string, number> | null;
  damage_inflictor_received?: Record<string, number> | null;
  killed_by?: Record<string, number> | null;
  camps_stacked?: number | null;
  stuns?: number | null;
  benchmarks?: Record<string, { raw: number; pct: number }> | null;
  buyback_log?: Array<{ time: number }> | null;
  life_state_dead?: number | null;
}

export interface ODTeamfightPlayer {
  deaths_pos?: Record<string, Record<string, number>>;
  ability_uses?: Record<string, number>;
  ability_targets?: Record<string, Record<string, number>>;
  item_uses?: Record<string, number>;
  killed?: Record<string, number>;
  deaths: number;
  buybacks: number;
  damage: number;
  healing: number;
  gold_delta: number;
  xp_delta: number;
}

export interface ODMatch {
  match_id: number;
  start_time: number;
  duration: number;
  radiant_win: boolean;
  game_mode: number;
  lobby_type: number;
  patch?: number | null;
  region?: number | null;
  radiant_score: number;
  dire_score: number;
  players: ODPlayer[];
  teamfights?: Array<{
    start: number;
    end: number;
    last_death: number;
    deaths: number;
    players: ODTeamfightPlayer[];
  }> | null;
  objectives?: Array<{ time: number; type: string; key?: string | number; team?: number; slot?: number; player_slot?: number; unit?: string; value?: number }> | null;
  radiant_gold_adv?: number[] | null;
  radiant_xp_adv?: number[] | null;
  replay_url?: string | null;
  cluster?: number;
  replay_salt?: number;
  version?: number | null; // parse version: non-null when the replay has been parsed
  od_data?: { has_parsed?: boolean } | null;
}

export const opendota = {
  match: (id: number) => get<ODMatch>(`/matches/${id}`, undefined, 30_000),

  /** Ask OpenDota to download and parse the replay. Returns a job id. */
  requestParse: (id: number) =>
    limiter.schedule(() =>
      fetchJson<{ job?: { jobId: number } }>(url(`/request/${id}`), { service: "OpenDota", method: "POST" }),
    ),
  /** Returns null when the job has finished (or does not exist). */
  parseJob: (jobId: number) => get<unknown | null>(`/request/${jobId}`),

  player: (accountId: number) =>
    get<{ profile?: { account_id: number; personaname: string; avatarfull: string; name?: string | null }; rank_tier?: number | null; leaderboard_rank?: number | null }>(
      `/players/${accountId}`,
    ),
  recentMatches: (accountId: number) =>
    get<Array<{ match_id: number; hero_id: number; start_time: number; player_slot: number; radiant_win: boolean; kills: number; deaths: number; assists: number; duration: number; version: number | null }>>(
      `/players/${accountId}/recentMatches`,
    ),

  constants: <T>(resource: string) => get<T>(`/constants/${resource}`, undefined, 30_000),
  heroStats: () => get<Array<Record<string, number | string | string[]>>>(`/heroStats`),
  heroMatchups: (heroId: number) => get<Array<{ hero_id: number; games_played: number; wins: number }>>(`/heroes/${heroId}/matchups`),
  heroItemPopularity: (heroId: number) =>
    get<{ start_game_items: Record<string, number>; early_game_items: Record<string, number>; mid_game_items: Record<string, number>; late_game_items: Record<string, number> }>(
      `/heroes/${heroId}/itemPopularity`,
    ),
  benchmarks: (heroId: number) =>
    get<{ hero_id: number; result: Record<string, Array<{ percentile: number; value: number }>> }>(`/benchmarks`, { hero_id: heroId }),
};

export function isParsed(m: ODMatch): boolean {
  return Boolean(m.version) || Boolean(m.od_data?.has_parsed) || Boolean(m.players?.some((p) => p.purchase_log));
}
