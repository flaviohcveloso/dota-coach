import "server-only";
import { NextResponse } from "next/server";
import { DataSourceError } from "./data/http";

export function errorResponse(e: unknown) {
  if (e instanceof DataSourceError) {
    const map = {
      not_found: [404, "Match not found. Check the ID — very recent matches can take a few minutes to appear on OpenDota."],
      rate_limited: [429, `${e.service} rate limit reached. Wait a minute and try again (adding an OpenDota API key raises the limit).`],
      unavailable: [503, `${e.service} is temporarily unavailable. Try again shortly.`],
      network: [503, `Could not reach ${e.service}. Check your internet connection or firewall.`],
      unauthorized: [502, `${e.service} rejected our credentials. Check the API key in your environment.`],
      bad_request: [400, `${e.service} rejected the request.`],
    } as const;
    const [status, message] = map[e.code];
    return NextResponse.json({ error: message, code: e.code }, { status });
  }
  console.error(e);
  return NextResponse.json({ error: (e as Error).message ?? "Unexpected error", code: "internal" }, { status: 500 });
}
