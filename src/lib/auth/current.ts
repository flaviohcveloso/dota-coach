import "server-only";
import { cookies } from "next/headers";
import { getStore } from "../store";
import type { Profile } from "../types";
import { SESSION_COOKIE, verifySession } from "./session";

export function emptyProfile(id: string): Profile {
  return {
    id,
    accountId: null,
    steamVerified: false,
    personaName: null,
    avatarUrl: null,
    rankTier: null,
    createdAt: new Date().toISOString(),
    coachMemory: { strengths: [], weaknesses: [], notes: [] },
  };
}

/** Returns the current visitor's profile, creating a guest profile on first use. */
export async function currentProfile(): Promise<Profile> {
  const jar = await cookies();
  const s = await verifySession(jar.get(SESSION_COOKIE)?.value);
  if (!s) throw new Error("No session");
  const store = getStore();
  const p = await store.getProfile(s.pid);
  if (p) return p;
  const fresh = emptyProfile(s.pid);
  await store.upsertProfile(fresh);
  return fresh;
}
