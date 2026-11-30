import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api-errors";
import { currentProfile } from "@/lib/auth/current";
import { opendota } from "@/lib/data/opendota";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await currentProfile());
}

const Body = z.object({ accountId: z.coerce.number().int().positive().nullable() });

/** Link a Dota account ID to a guest profile (unverified), or refresh profile data from OpenDota. */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Expected { accountId }" }, { status: 400 });
  try {
    const p = await currentProfile();
    if (p.steamVerified && parsed.data.accountId !== p.accountId)
      return NextResponse.json({ error: "This profile is linked to Steam; sign out to use another account." }, { status: 400 });
    const accountId = parsed.data.accountId;
    let personaName: string | null = null,
      avatarUrl: string | null = null,
      rankTier: number | null = null;
    if (accountId) {
      try {
        const od = await opendota.player(accountId);
        personaName = od.profile?.personaname ?? null;
        avatarUrl = od.profile?.avatarfull ?? null;
        rankTier = od.rank_tier ?? null;
      } catch {
        /* private profile or OpenDota down — keep the id anyway */
      }
    }
    const updated = { ...p, accountId, personaName, avatarUrl, rankTier };
    await getStore().upsertProfile(updated);
    return NextResponse.json(updated);
  } catch (e) {
    return errorResponse(e);
  }
}
