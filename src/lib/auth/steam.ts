import "server-only";

/**
 * Steam OpenID 2.0 sign-in. Steam proves ownership of the account; we never see a password.
 * The SteamID64 is converted to the 32-bit account ID used by OpenDota and match data.
 */
const STEAM_OPENID = "https://steamcommunity.com/openid/login";
const STEAM_ID_OFFSET = BigInt("76561197960265728");

export function steamLoginUrl(appUrl: string): string {
  const returnTo = `${appUrl.replace(/\/$/, "")}/api/auth/steam/callback`;
  const p = new URLSearchParams({
    "openid.ns": "http://specs.openid.net/auth/2.0",
    "openid.mode": "checkid_setup",
    "openid.return_to": returnTo,
    "openid.realm": appUrl.replace(/\/$/, ""),
    "openid.identity": "http://specs.openid.net/auth/2.0/identifier_select",
    "openid.claimed_id": "http://specs.openid.net/auth/2.0/identifier_select",
  });
  return `${STEAM_OPENID}?${p}`;
}

/** Verifies the OpenID response with Steam. Returns the 32-bit account id or null. */
export async function verifySteamCallback(params: URLSearchParams, appUrl: string): Promise<number | null> {
  const returnTo = params.get("openid.return_to") ?? "";
  if (!returnTo.startsWith(`${appUrl.replace(/\/$/, "")}/api/auth/steam/callback`)) return null;
  const claimed = params.get("openid.claimed_id") ?? "";
  const m = claimed.match(/^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/);
  if (!m) return null;
  const body = new URLSearchParams();
  for (const [k, v] of params) if (k.startsWith("openid.")) body.set(k, v);
  body.set("openid.mode", "check_authentication");
  const res = await fetch(STEAM_OPENID, { method: "POST", body, headers: { "content-type": "application/x-www-form-urlencoded" } });
  const text = await res.text();
  if (!/is_valid\s*:\s*true/.test(text)) return null;
  return Number(BigInt(m[1]) - STEAM_ID_OFFSET);
}
