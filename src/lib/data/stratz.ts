import "server-only";
import { env } from "../env";
import { fetchJson, RateLimiter } from "./http";
import type { Position } from "../types";

/**
 * Optional STRATZ GraphQL enrichment (https://stratz.com/api).
 * STRATZ assigns each player an exact position (POSITION_1..POSITION_5), which is more reliable
 * than our own lane-role inference. Requires a free API token.
 */
const limiter = new RateLimiter(250);

interface StratzMatch {
  data?: {
    match?: {
      id: number;
      players?: Array<{ playerSlot: number; steamAccountId?: number | null; heroId: number; position?: string | null; isRadiant: boolean }>;
    } | null;
  };
  errors?: Array<{ message: string }>;
}

export async function stratzPositions(matchId: number): Promise<Map<number, Position> | null> {
  if (!env.stratzToken) return null;
  const query = `query($id: Long!) { match(id: $id) { id players { playerSlot steamAccountId heroId position isRadiant } } }`;
  try {
    const res = await limiter.schedule(() =>
      fetchJson<StratzMatch>("https://api.stratz.com/graphql", {
        service: "STRATZ",
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${env.stratzToken}`,
          "user-agent": "STRATZ_API",
        },
        body: JSON.stringify({ query, variables: { id: matchId } }),
        retries: 1,
      }),
    );
    const players = res.data?.match?.players;
    if (!players?.length) return null;
    const out = new Map<number, Position>(); // key: hero id
    for (const p of players) {
      const m = p.position?.match(/POSITION_(\d)/);
      if (m) out.set(p.heroId, Number(m[1]) as Position);
    }
    return out.size ? out : null;
  } catch {
    // STRATZ is optional — never fail an analysis because enrichment failed.
    return null;
  }
}
