/**
 * Phase 6 validation against REAL matches from OpenDota.
 *
 *   npm run validate:real -- 8012345678 8012345679      # specific matches
 *   npm run validate:real                                # picks recent parsed public matches
 *
 * For each match and each of the 10 players it runs the full deterministic pipeline and checks
 * invariants that catch fabricated or inconsistent output:
 *   - every finding/evidence/timeline timestamp lies within the match (and pre-horn ≥ -120 s)
 *   - deaths found from kill logs never exceed the scoreboard deaths
 *   - fight death orders only reference real kill events
 *   - positions 1–5 are unique per team
 *   - laning numbers equal the raw per-minute arrays
 *   - the rule-based coach report passes grounding with zero removed claims
 *   - with ANTHROPIC_API_KEY set, the AI report is generated and its removed-claims count is reported
 */
import { analyzeMatch } from "../src/lib/analysis/analyze";
import { normalizeMatch, slotFromPlayerSlot } from "../src/lib/analysis/normalize";
import { generateCoachReport } from "../src/lib/coach/report";
import { getConstants } from "../src/lib/data/constants";
import { isParsed, opendota } from "../src/lib/data/opendota";
import { groundingNames, heroBenchmarks } from "../src/lib/service";

type Check = { ok: boolean; msg: string };

/** Recent parsed matches, preferring normal-length All Pick / Captains Mode games (not Turbo). */
async function pickMatches(): Promise<number[]> {
  const res = await fetch("https://api.opendota.com/api/parsedMatches");
  const list = (await res.json()) as Array<{ match_id: number }>;
  const picked: number[] = [];
  for (const { match_id } of list.slice(0, 40)) {
    if (picked.length >= 5) break;
    const m = await opendota.match(match_id).catch(() => null);
    if (m && [1, 2, 22].includes(m.game_mode) && m.duration > 25 * 60) picked.push(match_id);
  }
  return picked;
}

async function main() {
  const ids = process.argv.slice(2).map(Number).filter(Boolean);
  const matchIds = ids.length ? ids : await pickMatches();
  const c = await getConstants();
  const [heroNames, otherNames] = groundingNames(c);
  let failures = 0;

  for (const id of matchIds) {
    const raw = await opendota.match(id);
    const parsed = isParsed(raw);
    const m = normalizeMatch(raw, c);
    console.log(`\n=== Match ${id} · ${Math.round(raw.duration / 60)} min · parsed=${parsed} · ${raw.radiant_win ? "Radiant" : "Dire"} win`);
    const checks: Check[] = [];
    for (const team of ["radiant", "dire"]) {
      const pos = m.players.filter((p) => p.team === team).map((p) => p.position);
      checks.push({ ok: new Set(pos).size === 5, msg: `${team} positions unique: ${pos.join(",")}` });
    }
    for (const p of m.players) {
      const logged = m.kills.filter((k) => k.victimSlot === p.slot).length;
      if (logged > p.deaths) checks.push({ ok: false, msg: `${p.heroLocalized}: ${logged} logged deaths > scoreboard ${p.deaths}` });
    }

    for (const op of raw.players) {
      const slot = slotFromPlayerSlot(op.player_slot);
      const bench = await heroBenchmarks(op.hero_id);
      const a = analyzeMatch(m, slot, c, bench);
      const inRange = (t: number | undefined | null) => t == null || (t >= -120 && t <= raw.duration + 5);
      for (const f of [...a.findings, ...a.heroNotes]) {
        if (!inRange(f.time)) checks.push({ ok: false, msg: `${a.overview.hero} finding ${f.id} time ${f.time} out of range` });
        for (const e of f.evidence) if (!inRange(e.time)) checks.push({ ok: false, msg: `${a.overview.hero} evidence time ${e.time} out of range` });
        if (!f.evidence.length) checks.push({ ok: false, msg: `${a.overview.hero} finding ${f.id} has no evidence` });
      }
      for (const fight of a.fights)
        for (const d of fight.deathOrder) if (!m.kills.some((k) => k.time === d.time && k.victimSlot === d.slot)) checks.push({ ok: false, msg: `fight death not in kill log` });
      if (a.laning.available && op.lh_t) {
        const exp = op.lh_t[Math.min(10, op.lh_t.length - 1)];
        if (a.laning.lh !== exp) checks.push({ ok: false, msg: `${a.overview.hero} lh@10 ${a.laning.lh} != raw ${exp}` });
      }
      const saved = process.env.ANTHROPIC_API_KEY;
      delete process.env.ANTHROPIC_API_KEY;
      const r = await generateCoachReport(a, null, heroNames, otherNames);
      if (saved) process.env.ANTHROPIC_API_KEY = saved;
      if (r.grounding.removedClaims.length)
        checks.push({ ok: false, msg: `${a.overview.hero} rule-based report had ${r.grounding.removedClaims.length} ungrounded claim(s), e.g. ${r.grounding.removedClaims[0]}` });
      console.log(
        `  ${a.overview.hero.padEnd(20)} pos ${a.overview.position ?? "?"} score ${a.overview.score.toFixed(1).padStart(4)} · findings ${a.findings.length + a.heroNotes.length} · fights ${a.fights.length} · deaths analysed ${a.deaths.length}/${a.overview.deaths} · top: ${a.patterns[0]?.tag ?? "-"}`,
      );
    }

    if (process.env.ANTHROPIC_API_KEY) {
      const slot = 0;
      const a = analyzeMatch(m, slot, c, await heroBenchmarks(raw.players[0].hero_id));
      const r = await generateCoachReport(a, null, heroNames, otherNames);
      console.log(`  AI report (${r.model}) for ${a.overview.hero}: removed ${r.grounding.removedClaims.length} claim(s); warnings: ${r.grounding.warnings.join("; ") || "none"}`);
      console.log(`  Takeaway: ${r.takeaway.summary}`);
    }
    const bad = checks.filter((x) => !x.ok);
    failures += bad.length;
    for (const b of bad) console.log(`  ✗ ${b.msg}`);
    if (!bad.length) console.log(`  ✓ all invariant checks passed`);
  }
  console.log(failures ? `\n${failures} check(s) failed` : "\nAll matches passed");
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
