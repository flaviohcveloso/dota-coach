// Deep replay service.
//
// Downloads a Dota 2 replay (.dem.bz2) from Valve's replay CDN, streams it through the
// open-source odota/parser (Clarity-based combat-log extractor, https://github.com/odota/parser),
// and reduces the event stream to a compact "DeepReplay" JSON the coaching app understands:
//   - every ability/item cast with exact time, caster and target
//   - every hero death with killer, inflictor, the victim's position, allies/enemies nearby,
//     and damage taken in the 8 seconds before death
//   - sampled hero positions (every 5 s)
//   - Teleport Scroll / Boots of Travel uses
//
// API:  POST /v1/replays  {matchId, replayUrl, heroes:[{slot, heroId, heroName}]}
//       → 200 DeepReplay | 202 {status:"processing"} | 404 replay unavailable | 4xx/5xx error
// Auth: Authorization: Bearer $REPLAY_SERVICE_SECRET
//
// No dependencies beyond Node 20+ and the `bzip2` binary.

import http from "node:http";
import { spawn } from "node:child_process";
import { promises as fs, createReadStream } from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { Readable } from "node:stream";

const PORT = Number(process.env.PORT || 5700);
const PARSER_URL = process.env.PARSER_URL || "http://localhost:5600";
const SECRET = process.env.REPLAY_SERVICE_SECRET || "";
const CACHE_DIR = process.env.CACHE_DIR || "./cache";
const SAMPLE_INTERVAL = 5;
const NEARBY_CELLS = 9.4; // ≈1200 game units
const VERSION = 1;

const jobs = new Map(); // matchId -> {status, error}

async function readJson(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

function send(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

function cacheFile(matchId) {
  return path.join(CACHE_DIR, `${matchId}.json`);
}

/** Download → bunzip2 → POST to parser → line-by-line JSON events. */
async function* parserEvents(replayUrl) {
  const dl = await fetch(replayUrl);
  if (dl.status === 404 || dl.status === 502) {
    const e = new Error("Replay not available (expired or never uploaded)");
    e.code = 404;
    throw e;
  }
  if (!dl.ok || !dl.body) throw new Error(`Replay download failed: HTTP ${dl.status}`);
  const bunzip = spawn("bzip2", ["-dc"]);
  Readable.fromWeb(dl.body).pipe(bunzip.stdin);
  const parsed = await fetch(PARSER_URL, { method: "POST", body: Readable.toWeb(bunzip.stdout), duplex: "half" });
  if (!parsed.ok || !parsed.body) throw new Error(`Parser failed: HTTP ${parsed.status}`);
  const rl = readline.createInterface({ input: Readable.fromWeb(parsed.body), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.trim()) continue;
    try {
      yield JSON.parse(line);
    } catch {
      /* ignore partial lines */
    }
  }
}

/** Reduce raw parser events into the DeepReplay shape. Exported for tests. */
export function reduceEvents(events, matchId, heroes) {
  const slotByName = new Map(heroes.filter((h) => h.heroName).map((h) => [h.heroName, h.slot]));
  const slotByHeroId = new Map(heroes.map((h) => [h.heroId, h.slot]));
  const teamOf = (slot) => (slot < 5 ? 0 : 1);
  let gameZero = null;
  const casts = [];
  const rawDeaths = [];
  const damage = []; // {time, targetSlot, attacker, attackerSlot, inflictor, amount}
  const positions = new Map(); // slot -> [{time,x,y,alive}]
  const tpUses = [];

  for (const e of events) {
    if (e.type === "DOTA_COMBATLOG_GAME_STATE" && e.value === 5 && gameZero == null) gameZero = e.time;
    if (e.type === "interval" && e.hero_id) {
      const slot = slotByHeroId.get(e.hero_id) ?? e.slot;
      if (slot == null || e.x == null) continue;
      const arr = positions.get(slot) ?? [];
      arr.push({ time: e.time, x: e.x, y: e.y, alive: e.life_state === 0 || e.life_state == null });
      positions.set(slot, arr);
      continue;
    }
    const attackerSlot = slotByName.get(e.attackername);
    const targetSlot = slotByName.get(e.targetname);
    if (e.type === "DOTA_COMBATLOG_ABILITY" && attackerSlot != null && !e.attackerillusion) {
      casts.push({ time: e.time, casterSlot: attackerSlot, ability: e.inflictor, targetSlot: targetSlot ?? null, kind: "ability" });
    } else if (e.type === "DOTA_COMBATLOG_ITEM" && attackerSlot != null && !e.attackerillusion) {
      casts.push({ time: e.time, casterSlot: attackerSlot, ability: e.inflictor, targetSlot: targetSlot ?? null, kind: "item" });
      if (e.inflictor === "item_tpscroll" || String(e.inflictor).startsWith("item_travel_boots")) tpUses.push({ time: e.time, slot: attackerSlot });
    } else if (e.type === "DOTA_COMBATLOG_DAMAGE" && targetSlot != null && !e.targetillusion) {
      damage.push({ time: e.time, targetSlot, attacker: e.attackername, attackerSlot: attackerSlot ?? null, inflictor: e.inflictor ?? null, amount: e.value ?? 0 });
    } else if (e.type === "DOTA_COMBATLOG_DEATH" && targetSlot != null && !e.targetillusion) {
      rawDeaths.push({ time: e.time, victimSlot: targetSlot, killerSlot: attackerSlot ?? null, killerName: e.attackername ?? "unknown", inflictor: e.inflictor ?? null });
    }
  }

  const z = gameZero ?? 0;
  const rel = (t) => Math.round((t - z) * 10) / 10;
  for (const arr of positions.values()) arr.sort((a, b) => a.time - b.time);

  const posAt = (slot, t) => {
    const arr = positions.get(slot);
    if (!arr?.length) return null;
    let lo = 0,
      hi = arr.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (arr[mid].time <= t) lo = mid;
      else hi = mid - 1;
    }
    return arr[lo].time <= t + 1 ? arr[lo] : null;
  };

  const deaths = rawDeaths.map((d) => {
    const at = posAt(d.victimSlot, d.time);
    const location = at ? { x: at.x, y: at.y } : null;
    const alliesNearby = [];
    const enemiesNearby = [];
    if (location) {
      for (const slot of positions.keys()) {
        if (slot === d.victimSlot) continue;
        const p = posAt(slot, d.time);
        if (!p || !p.alive) continue;
        if (Math.hypot(p.x - location.x, p.y - location.y) <= NEARBY_CELLS) (teamOf(slot) === teamOf(d.victimSlot) ? alliesNearby : enemiesNearby).push(slot);
      }
    }
    const window = damage.filter((x) => x.targetSlot === d.victimSlot && x.time <= d.time && x.time >= d.time - 8);
    const grouped = new Map();
    for (const w of window) {
      const k = `${w.attacker}|${w.inflictor}`;
      const g = grouped.get(k) ?? { attacker: w.attacker, attackerSlot: w.attackerSlot, inflictor: w.inflictor, amount: 0 };
      g.amount += w.amount;
      grouped.set(k, g);
    }
    return {
      time: rel(d.time),
      victimSlot: d.victimSlot,
      killerSlot: d.killerSlot,
      killerName: d.killerName,
      inflictor: d.inflictor,
      location,
      alliesNearby,
      enemiesNearby,
      damageTaken: [...grouped.values()].sort((a, b) => b.amount - a.amount),
    };
  });

  const samples = [];
  for (const [slot, arr] of positions) {
    let next = -Infinity;
    for (const p of arr) {
      if (p.time >= next) {
        samples.push({ time: rel(p.time), slot, x: p.x, y: p.y, alive: p.alive });
        next = p.time + SAMPLE_INTERVAL;
      }
    }
  }

  return {
    version: VERSION,
    matchId,
    casts: casts.map((c) => ({ ...c, time: rel(c.time) })),
    deaths,
    positions: { sampleInterval: SAMPLE_INTERVAL, samples },
    tpUses: tpUses.map((t) => ({ ...t, time: rel(t.time) })),
  };
}

async function runJob(matchId, replayUrl, heroes) {
  jobs.set(matchId, { status: "processing" });
  try {
    const events = [];
    for await (const e of parserEvents(replayUrl)) {
      // Keep only what we reduce, to bound memory.
      if (
        e.type === "interval" ||
        e.type === "DOTA_COMBATLOG_ABILITY" ||
        e.type === "DOTA_COMBATLOG_ITEM" ||
        e.type === "DOTA_COMBATLOG_DAMAGE" ||
        e.type === "DOTA_COMBATLOG_DEATH" ||
        e.type === "DOTA_COMBATLOG_GAME_STATE"
      )
        events.push(e);
    }
    const out = reduceEvents(events, matchId, heroes);
    await fs.mkdir(CACHE_DIR, { recursive: true });
    await fs.writeFile(cacheFile(matchId), JSON.stringify(out));
    jobs.delete(matchId);
  } catch (e) {
    console.error(`[replay ${matchId}]`, e.message);
    jobs.set(matchId, { status: "failed", code: e.code === 404 ? 404 : 500, error: e.message, at: Date.now() });
  }
}

const server = http.createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/health") return send(res, 200, { ok: true });
  if (req.method !== "POST" || req.url !== "/v1/replays") return send(res, 404, { error: "not found" });
  if (SECRET && req.headers.authorization !== `Bearer ${SECRET}`) return send(res, 401, { error: "unauthorized" });
  let body;
  try {
    body = await readJson(req);
  } catch {
    return send(res, 400, { error: "invalid json" });
  }
  const { matchId, replayUrl, heroes } = body;
  if (!Number.isInteger(matchId) || typeof replayUrl !== "string" || !/^https?:\/\/replay\d+\.(valve\.net|wmsj\.cn)\//.test(replayUrl) || !Array.isArray(heroes))
    return send(res, 400, { error: "expected {matchId, replayUrl (Valve replay CDN), heroes}" });

  const cached = await fs
    .access(cacheFile(matchId))
    .then(() => true)
    .catch(() => false);
  if (cached) {
    res.writeHead(200, { "content-type": "application/json" });
    createReadStream(cacheFile(matchId)).pipe(res);
    return;
  }
  const job = jobs.get(matchId);
  if (job?.status === "processing") return send(res, 202, { status: "processing" });
  if (job?.status === "failed" && Date.now() - job.at < 10 * 60 * 1000) return send(res, job.code, { error: job.error });
  runJob(matchId, replayUrl, heroes);
  return send(res, 202, { status: "processing" });
});

if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  server.listen(PORT, () => console.log(`replay service on :${PORT}, parser at ${PARSER_URL}`));
}
