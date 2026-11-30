import "server-only";

/** Central, server-only access to configuration. Nothing here is ever sent to the browser. */
export const env = {
  anthropicKey: process.env.ANTHROPIC_API_KEY || "",
  anthropicModel: process.env.ANTHROPIC_MODEL || "claude-opus-5-5",
  opendotaKey: process.env.OPENDOTA_API_KEY || "",
  opendotaBase: process.env.OPENDOTA_BASE_URL || "https://api.opendota.com/api",
  stratzToken: process.env.STRATZ_API_TOKEN || "",
  steamApiKey: process.env.STEAM_API_KEY || "",
  replayServiceUrl: process.env.REPLAY_SERVICE_URL || "",
  replayServiceSecret: process.env.REPLAY_SERVICE_SECRET || "",
  supabaseUrl: process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "",
  supabaseServiceKey: process.env.SUPABASE_SERVICE_ROLE_KEY || "",
  sessionSecret: process.env.SESSION_SECRET || "",
  // Set automatically by the Vercel Supabase integration; used only to create the tables on first run.
  postgresUrl: process.env.POSTGRES_URL_NON_POOLING || process.env.POSTGRES_URL || "",
  appUrl:
    process.env.APP_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "") ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "") ||
    "http://localhost:3000",
  dataDir: process.env.DATA_DIR || (process.env.VERCEL ? "/tmp/dota-coach" : ".data"), // Vercel: only /tmp is writable (ephemeral)
};

export function capabilities() {
  return {
    llm: Boolean(env.anthropicKey),
    opendotaKey: Boolean(env.opendotaKey),
    stratz: Boolean(env.stratzToken),
    steamApi: Boolean(env.steamApiKey),
    replayService: Boolean(env.replayServiceUrl),
    supabase: Boolean(env.supabaseUrl && env.supabaseServiceKey),
    sessionSecret: Boolean(env.sessionSecret),
  };
}
