import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_OPTIONS, SESSION_COOKIE, signSession, verifySession } from "./lib/auth/session";

/**
 * Ensures every visitor has a signed session. New visitors get a local guest profile id;
 * signing in with Steam later replaces it with "steam:<account_id>".
 */
export async function middleware(req: NextRequest) {
  try {
    return await withSession(req);
  } catch (e) {
    // Most likely SESSION_SECRET is missing: show a readable setup error instead of a bare 500.
    const msg = e instanceof Error ? e.message : String(e);
    return new NextResponse(
      `Dota Coach is not configured yet.\n\n${msg}\n\nAdd it under Vercel → Settings → Environment Variables, then redeploy.`,
      { status: 500, headers: { "content-type": "text/plain; charset=utf-8" } },
    );
  }
}

async function withSession(req: NextRequest) {
  const existing = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (existing) return NextResponse.next();
  const pid = `local:${crypto.randomUUID()}`;
  const token = await signSession({ pid, iat: Date.now() });
  // Make the new cookie visible to this same request's server components.
  const headers = new Headers(req.headers);
  const cookie = req.headers.get("cookie");
  headers.set("cookie", `${cookie ? cookie + "; " : ""}${SESSION_COOKIE}=${token}`);
  const res = NextResponse.next({ request: { headers } });
  res.cookies.set(SESSION_COOKIE, token, COOKIE_OPTIONS);
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|svg|jpg|ico)$).*)"],
};
