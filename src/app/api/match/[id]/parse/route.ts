import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-errors";
import { parseMatchInput } from "@/lib/data/match-id";
import { parseStatus, requestParse } from "@/lib/service";

export const dynamic = "force-dynamic";

/** Ask OpenDota to parse the replay. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = parseMatchInput((await params).id);
  if (!id) return NextResponse.json({ error: "Invalid match ID" }, { status: 400 });
  try {
    return NextResponse.json(await requestParse(id));
  } catch (e) {
    return errorResponse(e);
  }
}

/** Poll parse status. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = parseMatchInput((await params).id);
  if (!id) return NextResponse.json({ error: "Invalid match ID" }, { status: 400 });
  try {
    return NextResponse.json(await parseStatus(id));
  } catch (e) {
    return errorResponse(e);
  }
}
