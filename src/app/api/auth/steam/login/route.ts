import { NextResponse } from "next/server";
import { steamLoginUrl } from "@/lib/auth/steam";
import { env } from "@/lib/env";

export async function GET() {
  return NextResponse.redirect(steamLoginUrl(env.appUrl));
}
