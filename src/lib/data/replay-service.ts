import "server-only";
import { env } from "../env";
import type { DeepReplay } from "../types";
import type { ODMatch } from "./opendota";

/**
 * Client for the optional replay-parser service (services/replay-parser). The service downloads
 * the .dem replay from Valve, runs the odota/parser (Clarity) combat-log extractor, and returns a
 * compact DeepReplay. Parsing takes ~30–90 s the first time; results are cached by the service.
 *
 * Returns null when the service isn't configured, the replay is not downloadable (expired, or no
 * replay salt available), or parsing is still in progress.
 */
export async function fetchDeepReplay(m: ODMatch, heroNames: Record<number, string>, opts: { waitMs?: number } = {}): Promise<DeepReplay | null> {
  if (!env.replayServiceUrl) return null;
  const replayUrl = m.replay_url ?? (m.cluster && m.replay_salt ? `http://replay${m.cluster}.valve.net/570/${m.match_id}_${m.replay_salt}.dem.bz2` : null);
  if (!replayUrl) return null;
  const heroes = m.players.map((p) => ({ slot: p.player_slot >= 128 ? p.player_slot - 123 : p.player_slot, heroId: p.hero_id, heroName: heroNames[p.hero_id] ?? null }));
  const deadline = Date.now() + (opts.waitMs ?? 100_000);
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${env.replayServiceUrl.replace(/\/$/, "")}/v1/replays`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${env.replayServiceSecret}` },
        body: JSON.stringify({ matchId: m.match_id, replayUrl, heroes }),
        cache: "no-store",
      });
      if (res.status === 200) return (await res.json()) as DeepReplay;
      if (res.status !== 202) return null; // 404 expired / 4xx / 5xx
    } catch {
      return null;
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
  return null;
}
