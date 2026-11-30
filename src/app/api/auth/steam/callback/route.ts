import { NextResponse } from "next/server";
import { emptyProfile } from "@/lib/auth/current";
import { COOKIE_OPTIONS, SESSION_COOKIE, hasSessionSecret, signSession, verifySession } from "@/lib/auth/session";
import { verifySteamCallback } from "@/lib/auth/steam";
import { opendota } from "@/lib/data/opendota";
import { env } from "@/lib/env";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const accountId = await verifySteamCallback(url.searchParams, env.appUrl).catch(() => null);
  if (!accountId) return NextResponse.redirect(`${env.appUrl}/settings?login=failed`);

  const store = getStore();
  // Without SESSION_SECRET we cannot issue unforgeable "steam:<id>" sessions, so the verified
  // Steam account is attached to the visitor's own (unguessable) guest profile instead.
  let id = `steam:${accountId}`;
  if (!hasSessionSecret()) {
    const cookie = req.headers.get("cookie")?.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`))?.[1];
    const guest = await verifySession(cookie);
    if (!guest) return NextResponse.redirect(`${env.appUrl}/settings?login=failed`);
    id = guest.pid;
  }
  const profile = (await store.getProfile(id)) ?? emptyProfile(id);
  profile.accountId = accountId;
  profile.steamVerified = true;
  try {
    const od = await opendota.player(accountId);
    profile.personaName = od.profile?.personaname ?? profile.personaName;
    profile.avatarUrl = od.profile?.avatarfull ?? profile.avatarUrl;
    profile.rankTier = od.rank_tier ?? profile.rankTier;
  } catch {
    /* OpenDota unreachable — profile details can be refreshed later */
  }
  await store.upsertProfile(profile);

  const res = NextResponse.redirect(`${env.appUrl}/`);
  res.cookies.set(SESSION_COOKIE, await signSession({ pid: id, iat: Date.now() }), COOKIE_OPTIONS);
  return res;
}
