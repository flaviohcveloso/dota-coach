import type { MapPoint, Team } from "../types";

/**
 * Map geometry helpers for OpenDota's coordinate grid (cells 0–256, playable ≈ 64–192,
 * Radiant bottom-left, Dire top-right). One cell ≈ 128 game units.
 * Zone names are approximate and always labelled as "inferred".
 */
export const UNITS_PER_CELL = 128;

function uv(p: MapPoint) {
  return { u: (p.x - 64) / 128, v: (p.y - 64) / 128 };
}

export function zoneName(p: MapPoint | null | undefined): string | null {
  if (!p) return null;
  const { u, v } = uv(p);
  if (u < 0.2 && v < 0.2) return "Radiant base";
  if (u > 0.8 && v > 0.8) return "Dire base";
  const river = Math.abs(u + v - 1) < 0.08;
  if (Math.abs(u - v) < 0.07) return river ? "Mid lane (river)" : u + v < 1 ? "Mid lane (Radiant side)" : "Mid lane (Dire side)";
  if ((u < 0.13 && v > 0.25) || (v > 0.87 && u < 0.75)) return u + v < 1 ? "Top lane (Radiant side)" : "Top lane (Dire side)";
  if ((v < 0.13 && u > 0.25) || (u > 0.87 && v < 0.75)) return u + v < 1 ? "Bottom lane (Radiant side)" : "Bottom lane (Dire side)";
  if (river) return v > u ? "Top river" : "Bottom river";
  if (v < u) return u + v < 1 ? "Radiant jungle (bottom)" : "Dire jungle (bottom)";
  return u + v < 1 ? "Radiant jungle (top)" : "Dire jungle (top)";
}

/** True when the point is clearly on the enemy's half of the map for the given team. */
export function isEnemyHalf(p: MapPoint, team: Team): boolean {
  const { u, v } = uv(p);
  return team === "radiant" ? u + v > 1.1 : u + v < 0.9;
}

export function distanceCells(a: MapPoint, b: MapPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function centroid(points: Array<MapPoint & { n?: number }>): MapPoint | null {
  if (!points.length) return null;
  let sx = 0,
    sy = 0,
    n = 0;
  for (const p of points) {
    const w = p.n ?? 1;
    sx += p.x * w;
    sy += p.y * w;
    n += w;
  }
  return { x: sx / n, y: sy / n };
}

/** Lane name from OpenDota's `lane` field (1 bot, 2 mid, 3 top, 4/5 jungle). */
export function laneName(lane: number | null): string | null {
  return lane === 1 ? "Bottom lane" : lane === 2 ? "Mid lane" : lane === 3 ? "Top lane" : lane === 4 || lane === 5 ? "Jungle" : null;
}

/**
 * Lane pressure estimate from the laning-phase heatmap: how far up the lane the player stood,
 * from 0 (at own tier-1 tower or behind) to 1 (at enemy tier-1 tower). Inferred, approximate.
 */
export function lanePressure(points: Array<MapPoint & { n: number }>, team: Team, lane: number | null): number | null {
  if (!points.length || !lane || lane > 3) return null;
  const c = centroid(points);
  if (!c) return null;
  const { u, v } = uv(c);
  // Progress along the lane from Radiant's side (0) to Dire's side (1).
  let progress: number;
  if (lane === 2) progress = (u + v) / 2;
  else if (lane === 3) progress = u < 0.15 ? v * 0.5 : 0.5 + u * 0.5; // up the left edge then right along the top
  else progress = v < 0.15 ? u * 0.5 : 0.5 + v * 0.5; // right along the bottom then up the right edge
  // Map so that 0 = own T1, 1 = enemy T1 (T1 towers sit at roughly 0.3 and 0.7 progress).
  const own = team === "radiant" ? progress : 1 - progress;
  return Math.max(0, Math.min(1, (own - 0.3) / 0.4));
}
