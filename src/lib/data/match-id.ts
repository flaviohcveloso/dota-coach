/**
 * Accepts a raw match ID or a URL from Dotabuff, OpenDota, STRATZ or Dota2ProTracker style
 * sites and returns the numeric match ID, or null when the input can't be understood.
 */
export function parseMatchInput(input: string): number | null {
  const s = input.trim();
  if (/^\d{6,12}$/.test(s)) return Number(s);
  try {
    const u = new URL(s.startsWith("http") ? s : `https://${s}`);
    const m = u.pathname.match(/\/matches?\/(\d{6,12})/i);
    if (m) return Number(m[1]);
  } catch {
    /* not a URL */
  }
  const any = s.match(/(\d{8,12})/);
  return any ? Number(any[1]) : null;
}
