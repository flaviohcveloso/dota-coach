import { afterEach, describe, expect, it } from "vitest";
import { signSession, verifySession } from "@/lib/auth/session";

const guest = "local:3f1c2a4b-5d6e-4f70-8a9b-0c1d2e3f4a5b";
afterEach(() => {
  delete process.env.SESSION_SECRET;
});

describe("session without SESSION_SECRET (zero-config)", () => {
  it("issues and accepts guest sessions", async () => {
    const t = await signSession({ pid: guest, iat: 1 });
    expect((await verifySession(t))?.pid).toBe(guest);
  });
  it("refuses guessable ids, both issuing and forged", async () => {
    await expect(signSession({ pid: "steam:123", iat: 1 })).rejects.toThrow();
    const forged = `${btoa(JSON.stringify({ pid: "steam:123", iat: 1 })).replace(/=+$/, "")}.guest`;
    expect(await verifySession(forged)).toBeNull();
  });
});

describe("session with SESSION_SECRET", () => {
  it("signs steam sessions and rejects unsigned guest tokens", async () => {
    process.env.SESSION_SECRET = "a-very-long-test-secret-value";
    const t = await signSession({ pid: "steam:123", iat: 1 });
    expect((await verifySession(t))?.pid).toBe("steam:123");
    expect(await verifySession(t.split(".")[0] + ".guest")).toBeNull();
  });
});
