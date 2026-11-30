/**
 * Signed session cookie (HMAC-SHA256 via Web Crypto, so it works in middleware and Node).
 * Payload: { pid: profileId, iat }. No secrets are ever stored in the cookie.
 */
export const SESSION_COOKIE = "dc_session";

/**
 * With SESSION_SECRET set, cookies are HMAC-signed. Without it (zero-config deploys), the app
 * runs in "guest-token" mode: the cookie carries a random guest id (122 bits of entropy) that
 * works as a bearer token and is unguessable, so no signature is needed. Ids that could be
 * guessed (e.g. "steam:<account_id>") are only ever accepted from signed cookies.
 */
export function hasSessionSecret(): boolean {
  const s = process.env.SESSION_SECRET;
  return !!s && s.length >= 16;
}
const UNSIGNED = "guest";
const GUEST_ID = /^local:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function secret(): string {
  return process.env.SESSION_SECRET as string;
}

const enc = new TextEncoder();
function b64url(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromB64url(s: string): string {
  return atob(s.replace(/-/g, "+").replace(/_/g, "/"));
}

async function hmac(data: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

export interface SessionPayload {
  pid: string;
  iat: number;
}

export async function signSession(p: SessionPayload): Promise<string> {
  const body = b64url(enc.encode(JSON.stringify(p)));
  if (!hasSessionSecret()) {
    if (!GUEST_ID.test(p.pid)) throw new Error("Only guest sessions can be issued without SESSION_SECRET.");
    return `${body}.${UNSIGNED}`;
  }
  return `${body}.${await hmac(body)}`;
}

export async function verifySession(token: string | undefined | null): Promise<SessionPayload | null> {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  if (!hasSessionSecret()) {
    if (sig !== UNSIGNED) return null;
    const p = parse(body);
    return p && GUEST_ID.test(p.pid) ? p : null;
  }
  const expected = await hmac(body);
  if (expected.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  if (diff !== 0) return null;
  return parse(body);
}

function parse(body: string): SessionPayload | null {
  try {
    const p = JSON.parse(fromB64url(body)) as SessionPayload;
    return typeof p.pid === "string" ? p : null;
  } catch {
    return null;
  }
}

export const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 60 * 60 * 24 * 365,
};
