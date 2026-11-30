import { NextResponse } from "next/server";
import { z } from "zod";
import { currentProfile } from "@/lib/auth/current";
import { chatStream } from "@/lib/coach/chat";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const Body = z.object({ message: z.string().min(1).max(2000), matchId: z.number().int().positive().nullable().optional() });

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Expected { message }" }, { status: 400 });
  const profile = await currentProfile();
  const stream = await chatStream(profile, parsed.data.message, parsed.data.matchId ?? null);
  return new Response(stream, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
}

export async function GET() {
  const profile = await currentProfile();
  return NextResponse.json(await getStore().listChat(profile.id, 50));
}
