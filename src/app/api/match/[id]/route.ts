import { NextResponse } from "next/server";
import { normalizeMatch } from "@/lib/analysis/normalize";
import { errorResponse } from "@/lib/api-errors";
import { getConstants } from "@/lib/data/constants";
import { parseMatchInput } from "@/lib/data/match-id";
import { isParsed } from "@/lib/data/opendota";
import { loadMatch } from "@/lib/service";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Match summary for the player-selection step. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = parseMatchInput((await params).id);
  if (!id) return NextResponse.json({ error: "That doesn't look like a match ID or match URL." }, { status: 400 });
  try {
    const [raw, c] = await Promise.all([loadMatch(id), getConstants()]);
    const m = normalizeMatch(raw, c);
    const job = await getStore().getParseJob(id);
    return NextResponse.json({
      matchId: m.matchId,
      parsed: isParsed(raw),
      parseJob: job,
      duration: m.duration,
      startTime: m.startTime,
      radiantWin: m.radiantWin,
      radiantScore: m.radiantScore,
      direScore: m.direScore,
      avgRankTier: m.avgRankTier,
      notes: m.availability.notes,
      replayAvailable: Boolean(m.replayUrl),
      players: m.players.map((p) => ({
        slot: p.slot,
        team: p.team,
        heroId: p.heroId,
        heroName: p.heroName,
        hero: p.heroLocalized,
        accountId: p.accountId,
        personaName: p.personaName,
        rankTier: p.rankTier,
        kills: p.kills,
        deaths: p.deaths,
        assists: p.assists,
        netWorth: p.netWorth,
        position: p.position,
        positionSource: p.positionSource,
      })),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
