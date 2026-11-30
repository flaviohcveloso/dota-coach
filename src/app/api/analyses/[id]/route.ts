import { NextResponse } from "next/server";
import { currentProfile } from "@/lib/auth/current";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const profile = await currentProfile();
  const a = await getStore().getAnalysis((await params).id);
  if (!a || a.ownerId !== profile.id) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(a);
}
