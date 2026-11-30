import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api-errors";
import { currentProfile } from "@/lib/auth/current";
import { runAnalysis } from "@/lib/service";

export const dynamic = "force-dynamic";
export const maxDuration = 300; // AI report + optional deep replay can take a while

const Body = z.object({
  matchId: z.coerce.number().int().positive(),
  playerSlot: z.number().int().min(0).max(9),
  force: z.boolean().optional(),
});

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Expected { matchId, playerSlot }" }, { status: 400 });
  try {
    const profile = await currentProfile();
    const a = await runAnalysis(profile, parsed.data.matchId, parsed.data.playerSlot, { force: parsed.data.force });
    return NextResponse.json({ id: a.id });
  } catch (e) {
    return errorResponse(e);
  }
}
