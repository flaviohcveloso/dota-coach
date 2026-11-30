/** Pure formatting helpers, safe for both server and client. */

export function mmss(seconds: number): string {
  const neg = seconds < 0;
  const s = Math.abs(Math.round(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${neg ? "-" : ""}${m}:${r.toString().padStart(2, "0")}`;
}

/** Parse "24:43" / "1:02:03" / "-0:30" into seconds. */
export function parseMmss(t: string): number | null {
  const m = t.trim().match(/^(-)?(?:(\d+):)?(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const sign = m[1] ? -1 : 1;
  const h = m[2] ? Number(m[2]) : 0;
  return sign * (h * 3600 + Number(m[3]) * 60 + Number(m[4]));
}

const MEDALS = ["Uncalibrated", "Herald", "Guardian", "Crusader", "Archon", "Legend", "Ancient", "Divine", "Immortal"];

export function rankName(rankTier: number | null | undefined): string {
  if (!rankTier) return "Unranked";
  const medal = Math.floor(rankTier / 10);
  const stars = rankTier % 10;
  if (medal >= 8) return "Immortal";
  return `${MEDALS[medal] ?? "Unknown"}${stars ? ` ${stars}` : ""}`;
}

export function rankMedalIndex(rankTier: number | null | undefined): number {
  return rankTier ? Math.floor(rankTier / 10) : 0;
}

export function heroShortName(npcName: string): string {
  return npcName.replace(/^npc_dota_hero_/, "");
}

export function heroImg(npcName: string): string {
  return `https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/heroes/${heroShortName(npcName)}.png`;
}

export function itemImg(item: string): string {
  return `https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/items/${item.replace(/^item_/, "")}.png`;
}

export function abilityImg(ability: string): string {
  return `https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/abilities/${ability}.png`;
}

export function prettyName(internal: string): string {
  return internal
    .replace(/^item_/, "")
    .replace(/^npc_dota_hero_/, "")
    .split("_")
    .map((w) => (w.length > 2 || ["of", "the"].indexOf(w) === -1 ? w[0]?.toUpperCase() + w.slice(1) : w))
    .join(" ");
}

export function kda(k: number, d: number, a: number): number {
  return Math.round(((k + a) / Math.max(1, d)) * 100) / 100;
}

export function signed(n: number): string {
  return `${n > 0 ? "+" : ""}${Math.round(n)}`;
}

export const SOURCE_LABELS: Record<string, { short: string; long: string }> = {
  api: { short: "Match API", long: "Match summary data from OpenDota / Valve" },
  replay: { short: "Replay", long: "Extracted from the replay file by OpenDota's parser" },
  replay_deep: { short: "Deep replay", long: "Extracted from the replay's full combat log by our replay service" },
  benchmark: { short: "Benchmark", long: "Compared against other players on the same hero (OpenDota benchmarks)" },
  inferred: { short: "Inferred", long: "Estimated by this app's heuristics from the data above" },
  ai: { short: "AI coach", long: "Interpretation written by the AI coach from the evidence above" },
};
