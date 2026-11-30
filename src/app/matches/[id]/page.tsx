/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { notFound } from "next/navigation";
import clsx from "clsx";
import { AssignmentCard } from "@/components/assignment-card";
import { DiffBars } from "@/components/charts";
import { HeroPortrait, ItemIcon, RankBadge } from "@/components/media";
import { Card, EvidenceList, Pill, ScoreRing, SectionTitle, SourceBadge, Stat } from "@/components/ui";
import { currentProfile } from "@/lib/auth/current";
import { abilityImg, mmss, prettyName, signed } from "@/lib/format";
import { runAnalysis } from "@/lib/service";
import { getStore } from "@/lib/store";
import { PATTERN_LABELS, POSITION_NAMES, type CoachPoint, type Finding } from "@/lib/types";
import { ReanalyzeButton } from "./reanalyze";
import { MatchTimeline } from "./timeline";

export const maxDuration = 300;

export default async function MatchReport({ params }: { params: Promise<{ id: string }> }) {
  const profile = await currentProfile();
  const id = decodeURIComponent((await params).id);
  let stored = await getStore().getAnalysis(id);
  if (!stored) {
    // Without a shared database (e.g. a zero-config Vercel deploy) the analysis may have been saved
    // on a different server instance. The id encodes owner, match and player, so rebuild it here.
    const m = id.match(/^([a-z0-9]+)-(\d+)-(\d+)$/i);
    if (m && m[1] === profile.id.replace(/[^a-z0-9]/gi, "")) {
      stored = await runAnalysis(profile, Number(m[2]), Number(m[3])).catch(() => null);
    }
  }
  if (!stored || stored.ownerId !== profile.id) notFound();
  const { analysis: a, report: r } = stored;
  const o = a.overview;
  const allFindings = [...a.findings, ...a.heroNotes];
  const byId = new Map(allFindings.map((f) => [f.id, f]));
  const name = (slot: number) => [...o.allies, ...o.enemies].find((p) => p.slot === slot)?.hero ?? `slot ${slot}`;
  const topDeaths = [...a.deaths].sort((x, y) => y.impact - x.impact).slice(0, 3);
  const av = a.availability;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="card relative overflow-hidden p-6">
        <div className={clsx("absolute inset-x-0 top-0 h-1", o.win ? "bg-gradient-to-r from-good to-good/0" : "bg-gradient-to-r from-bad to-bad/0")} />
        <div className="flex flex-wrap items-center gap-6">
          <HeroPortrait heroName={o.heroName} className="h-20 w-36 rounded-xl" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">{o.hero}</h1>
              <Pill tone={o.win ? "good" : "bad"}>{o.win ? "Victory" : "Defeat"}</Pill>
              {o.position && (
                <Pill>
                  {POSITION_NAMES[o.position]}
                  {o.positionSource === "inferred" ? " (inferred)" : ""}
                </Pill>
              )}
            </div>
            <div className="mt-1 text-sm text-muted">
              Match <a className="underline decoration-line hover:text-ink" href={`https://www.opendota.com/matches/${a.matchId}`} target="_blank" rel="noreferrer">{a.matchId}</a> ·{" "}
              {new Date(o.startTime * 1000).toLocaleString()} · {mmss(o.duration)}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-6">
              <RankBadge rankTier={o.rankTier} size="sm" />
              <span className="tabular text-lg font-semibold">
                {o.kills} / <span className="text-bad">{o.deaths}</span> / {o.assists}
              </span>
              <span className="tabular text-sm text-muted">
                {o.gpm} GPM · {o.xpm} XPM · {o.lastHits}/{o.denies} LH/DN
              </span>
            </div>
          </div>
          <div className="flex flex-col items-center gap-2">
            <ScoreRing score={o.score} size={86} />
            <span className="text-[11px] uppercase tracking-wider text-faint">Performance</span>
          </div>
          <ReanalyzeButton matchId={a.matchId} playerSlot={a.playerSlot} />
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line pt-4 text-xs text-muted">
          <span>Data used:</span>
          <SourceBadge source="api" />
          {av.replayParsed ? <SourceBadge source="replay" /> : <span className="text-warn">replay not parsed</span>}
          {av.deepReplay ? <SourceBadge source="replay_deep" /> : <span className="text-faint">no deep replay</span>}
          {o.benchmarks && <SourceBadge source="benchmark" />}
          <SourceBadge source="inferred" />
          <SourceBadge source="ai" />
          <span className="ml-auto text-faint">{r.model ? `Coach: ${r.model}` : "Rule-based report (no AI key configured)"}</span>
        </div>
        {av.notes.length > 0 && (
          <details className="mt-2 text-xs text-muted">
            <summary className="cursor-pointer text-faint hover:text-muted">Data limitations for this match ({av.notes.length})</summary>
            <ul className="mt-2 space-y-1">{av.notes.map((n, i) => <li key={i}>• {n}</li>)}</ul>
          </details>
        )}
      </div>

      {/* Takeaway */}
      <Card className="border-accent/25">
        <SectionTitle eyebrow="AI coach" title="The Takeaway" source={["ai"]} />
        <p className="text-[15px] leading-relaxed text-ink/90">{r.takeaway.summary}</p>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Biggest strength", r.takeaway.biggestStrength, "text-good"],
            ["Biggest weakness", r.takeaway.biggestWeakness, "text-bad"],
            ["Most important mistake", r.takeaway.mostImportantMistake, "text-warn"],
            ["Skill to focus on", r.takeaway.keySkill, "text-accent-2"],
          ].map(([k, v, c]) => (
            <div key={k} className="rounded-xl bg-black/25 p-4">
              <div className={clsx("text-[11px] font-medium uppercase tracking-wider", c)}>{k}</div>
              <div className="mt-1.5 text-sm leading-snug">{v}</div>
            </div>
          ))}
        </div>
        {r.progressNote && <p className="mt-4 rounded-lg border border-line px-4 py-3 text-sm text-muted">📈 {r.progressNote}</p>}
      </Card>

      {/* Key moments */}
      <Card>
        <SectionTitle eyebrow="Interactive timeline" title="Key Moments" />
        <MatchTimeline events={a.timeline} duration={o.duration} findings={allFindings} />
      </Card>

      {/* Stats */}
      <Card>
        <SectionTitle title="Overall performance" source={["api"]} />
        <div className="grid grid-cols-2 gap-5 sm:grid-cols-4 lg:grid-cols-8">
          <Stat label="Net worth" value={o.netWorth.toLocaleString()} />
          <Stat label="Hero damage" value={o.heroDamage.toLocaleString()} sub={pct(o.benchmarks?.hero_damage_per_min?.pct)} />
          <Stat label="Tower damage" value={o.towerDamage.toLocaleString()} sub={pct(o.benchmarks?.tower_damage?.pct)} />
          <Stat label="Healing" value={o.heroHealing.toLocaleString()} />
          <Stat label="GPM" value={o.gpm} sub={pct(o.benchmarks?.gold_per_min?.pct)} />
          <Stat label="XPM" value={o.xpm} sub={pct(o.benchmarks?.xp_per_min?.pct)} />
          <Stat label="Last hits" value={o.lastHits} sub={pct(o.benchmarks?.last_hits_per_min?.pct)} />
          <Stat label="Level" value={o.level} />
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-6">
          <div>
            <div className="mb-2 text-[11px] uppercase tracking-wider text-faint">Final items</div>
            <div className="flex flex-wrap gap-1.5">
              {o.items.map((it, i) => <ItemIcon key={i} item={it} />)}
              {o.neutralItem && <ItemIcon item={o.neutralItem} className="h-7 w-7 rounded-full" />}
            </div>
          </div>
          {o.skillBuild.length > 0 && (
            <div className="min-w-0 flex-1">
              <div className="mb-2 text-[11px] uppercase tracking-wider text-faint">Skill build</div>
              <div className="flex flex-wrap gap-1">
                {o.skillBuild.slice(0, 25).map((s) => (
                  <div key={s.level} className="relative" title={`Level ${s.level}: ${prettyName(s.ability)}`}>
                    {s.ability.startsWith("special_bonus") ? (
                      <span className="grid h-7 w-7 place-items-center rounded bg-accent-2/20 text-[9px] text-accent-2">T</span>
                    ) : (
                      <img src={abilityImg(s.ability)} alt="" className="h-7 w-7 rounded" />
                    )}
                    <span className="absolute -bottom-1 -right-1 rounded bg-black/80 px-0.5 text-[8px] text-muted">{s.level}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="mt-5 text-xs text-faint">
          Score breakdown: {o.scoreBreakdown.map((b) => `${b.label} ${Math.round(b.value * 100)}% (weight ${Math.round(b.weight * 100)}%)`).join(" · ")}
        </div>
      </Card>

      {/* What went well / wrong */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <SectionTitle title="What you did well" source={["ai"]} />
          <Points points={r.didWell} byId={byId} tone="good" empty="No clear positives were found in the available data." />
        </Card>
        <Card>
          <SectionTitle title="What went wrong" source={["ai"]} />
          <Points points={r.wentWrong} byId={byId} tone="bad" empty="No major mistakes were detected in the available data." />
        </Card>
      </div>

      {r.biggestPattern && (
        <Card className="bg-gradient-to-br from-bad/[0.06] to-transparent">
          <SectionTitle eyebrow="Recurring behaviour" title={`The Biggest Pattern: ${PATTERN_LABELS[r.biggestPattern.tag]}`} source={["ai"]} />
          <p className="text-sm leading-relaxed">{r.biggestPattern.text}</p>
          <FindingLinks ids={r.biggestPattern.findingIds} byId={byId} />
        </Card>
      )}

      {/* Laning */}
      <Card id="laning">
        <SectionTitle eyebrow="0:00 – 10:00" title="Laning Analysis" source={["replay"]} />
        {a.laning.available ? (
          <>
            <div className="grid grid-cols-2 gap-5 md:grid-cols-5">
              <Stat label="Lane" value={a.laning.lane ?? "—"} sub={a.laning.opponents.map((x) => x.hero).join(", ") || "no lane opponent"} />
              <Stat label={`Last hits @${a.laning.atMinute}:00`} value={`${a.laning.lh ?? "—"} vs ${a.laning.opponentLh ?? "—"}`} />
              <Stat label="Gold diff" value={a.laning.goldDiff != null ? signed(a.laning.goldDiff) : "—"} tone={(a.laning.goldDiff ?? 0) >= 0 ? "good" : "bad"} />
              <Stat label="XP diff" value={a.laning.xpDiff != null ? signed(a.laning.xpDiff) : "—"} tone={(a.laning.xpDiff ?? 0) >= 0 ? "good" : "bad"} />
              <Stat label="Lane result" value={a.laning.laneOutcome ?? "—"} tone={a.laning.laneOutcome === "won" ? "good" : a.laning.laneOutcome === "lost" ? "bad" : "neutral"} />
            </div>
            {a.laning.primaryOpponentSlot != null && (
              <div className="mt-5 grid gap-5 md:grid-cols-2">
                <DiffBars data={a.laning.goldDiffSeries} dataKey="gold" title={`Gold vs ${name(a.laning.primaryOpponentSlot)}`} />
                <DiffBars data={a.laning.goldDiffSeries} dataKey="lh" title={`Last-hit difference vs ${name(a.laning.primaryOpponentSlot)}`} />
              </div>
            )}
            <div className="mt-5 grid gap-3 text-sm md:grid-cols-3">
              <div className="rounded-lg bg-black/20 p-3">
                <div className="text-xs text-muted">Last hits by window</div>
                {a.laning.lhEfficiencyByWindow.map((w) => (
                  <div key={w.from} className="tabular mt-1 flex justify-between text-xs">
                    <span>{w.from}–{w.to} min</span>
                    <span className={w.opponentLh != null && w.lh < w.opponentLh ? "text-bad" : ""}>{w.lh} vs {w.opponentLh ?? "—"}</span>
                  </div>
                ))}
              </div>
              <div className="rounded-lg bg-black/20 p-3">
                <div className="text-xs text-muted">Rune control before 10:00</div>
                <div className="mt-1 text-sm">{a.laning.runes.mine} runes</div>
                <div className="text-xs text-muted">more than {a.laning.runes.rankInMatch} of the other {a.laning.runes.ofPlayers} players</div>
              </div>
              <div className="rounded-lg bg-black/20 p-3">
                <div className="flex items-center gap-1.5 text-xs text-muted">Lane pressure <SourceBadge source="inferred" /></div>
                <div className="mt-1 text-sm">{a.laning.lanePressure?.label ?? "Not enough position data"}</div>
                <div className="text-xs text-muted">Laning deaths: {a.laning.deathsInLane.map((d) => mmss(d.time)).join(", ") || "none"}</div>
              </div>
            </div>
          </>
        ) : (
          <p className="text-sm text-muted">{a.laning.reason}</p>
        )}
        <CoachText text={r.sections.laning} />
      </Card>

      {/* Teamfights */}
      <Card id="teamfights">
        <SectionTitle title="Teamfight Analysis" source={a.availability.deepReplay ? ["replay", "replay_deep"] : ["replay"]} />
        {a.fights.length === 0 ? (
          <p className="text-sm text-muted">{a.availability.replayParsed ? "No teamfights (3+ deaths) were recorded." : "Teamfight reconstruction requires a parsed replay."}</p>
        ) : (
          <div className="space-y-3">
            {a.fights.map((f) => (
              <details key={f.index} className="group rounded-xl border border-line bg-black/15 p-4" open={f.playerDied && f.outcome === "lost"}>
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3">
                  <span className="tabular rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs">{mmss(f.start)}</span>
                  <Pill tone={f.outcome === "won" ? "good" : f.outcome === "lost" ? "bad" : "neutral"}>{f.outcome}</Pill>
                  <span className="text-sm">
                    {f.allies.length} v {f.enemies.length} · deaths {f.allyDeaths}–{f.enemyDeaths}
                  </span>
                  {f.zone && <span className="text-xs text-muted">{f.zone}</span>}
                  <span className="ml-auto text-xs text-muted">
                    {!f.playerParticipated ? "you weren't involved" : f.playerDied ? `you died #${f.playerDeathOrder}` : "you survived"}
                  </span>
                </summary>
                <div className="mt-4 grid gap-4 text-xs md:grid-cols-3">
                  <div>
                    <div className="mb-1 text-muted">Death order</div>
                    <ol className="space-y-0.5">
                      {f.deathOrder.map((d, i) => (
                        <li key={i} className={clsx(o.allies.some((x) => x.slot === d.slot) ? "text-bad" : "text-good")}>
                          {i + 1}. <span className="font-mono">{mmss(d.time)}</span> {name(d.slot)}
                        </li>
                      ))}
                    </ol>
                  </div>
                  <div>
                    <div className="mb-1 flex items-center gap-1.5 text-muted">Your abilities (counts) <SourceBadge source="replay" /></div>
                    {Object.keys(f.playerAbilities).length ? (
                      Object.entries(f.playerAbilities).map(([ab, n]) => (
                        <div key={ab}>
                          {prettyName(ab.replace(/^[a-z]+_[a-z]+_/, ""))} ×{n}
                        </div>
                      ))
                    ) : (
                      <div className="text-faint">none recorded</div>
                    )}
                    {Object.entries(f.playerItems).map(([it, n]) => (
                      <div key={it} className="text-muted">
                        {prettyName(it)} ×{n}
                      </div>
                    ))}
                  </div>
                  <div>
                    <div className="mb-1 flex items-center gap-1.5 text-muted">Cast order <SourceBadge source="replay_deep" /></div>
                    {f.castOrder ? (
                      <ol className="space-y-0.5">
                        {f.castOrder.slice(0, 10).map((c, i) => (
                          <li key={i}>
                            <span className="font-mono">{mmss(c.time)}</span> {name(c.slot)}: {prettyName(c.ability)}
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <div className="text-faint">Needs deep replay data — not available for this match.</div>
                    )}
                    <div className="mt-2 text-muted">Gold swing: {signed(f.goldSwing)}</div>
                  </div>
                </div>
              </details>
            ))}
          </div>
        )}
        <CoachText text={r.sections.teamfights} />
      </Card>

      {/* Deaths */}
      <Card id="deaths">
        <SectionTitle title="Death Analysis" source={["replay", "inferred"]} />
        {a.deaths.length === 0 ? (
          <p className="text-sm text-muted">{o.deaths === 0 ? "You didn't die. 👏" : "Death timings require a parsed replay."}</p>
        ) : (
          <>
            <div className="mb-2 text-xs uppercase tracking-wider text-faint">Most impactful deaths</div>
            <div className="grid gap-3 md:grid-cols-3">
              {topDeaths.map((d) => {
                const f = byId.get(d.findingId);
                return (
                  <div key={d.index} className="rounded-xl border border-bad/25 bg-bad/[0.04] p-4">
                    <div className="flex items-center justify-between">
                      <span className="tabular font-mono text-sm">{mmss(d.time)}</span>
                      <Pill tone={d.avoidable === "likely" ? "bad" : d.avoidable === "possibly" ? "warn" : "neutral"}>avoidable: {d.avoidable}</Pill>
                    </div>
                    <div className="mt-2 text-sm">{d.zone ?? "Location unknown"}</div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {d.tags.map((t) => (
                        <span key={t} className="rounded bg-white/[0.05] px-1.5 py-0.5 text-[10px] text-muted">{PATTERN_LABELS[t]}</span>
                      ))}
                    </div>
                    {f && <EvidenceList items={f.evidence} />}
                  </div>
                );
              })}
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-faint">
                  <tr className="border-b border-line">
                    <th className="py-2 pr-3 font-normal">Time</th>
                    <th className="pr-3 font-normal">Killed by</th>
                    <th className="pr-3 font-normal">Location</th>
                    <th className="pr-3 font-normal">Allies involved</th>
                    <th className="pr-3 font-normal">Vision</th>
                    <th className="pr-3 font-normal">Objective lost</th>
                    <th className="font-normal">Avoidable</th>
                  </tr>
                </thead>
                <tbody>
                  {a.deaths.map((d) => (
                    <tr key={d.index} className="border-b border-line/50">
                      <td className="py-2 pr-3 font-mono">{mmss(d.time)}</td>
                      <td className="pr-3">{d.killers.map(name).join(", ") || "—"}</td>
                      <td className="pr-3">{d.zone ?? <span className="text-faint">unknown</span>}</td>
                      <td className="pr-3">{d.alliesNearby == null ? <span className="text-faint">unknown</span> : d.alliesNearby.length ? d.alliesNearby.map(name).join(", ") : <span className="text-bad">none</span>}</td>
                      <td className="pr-3">{d.hadVision == null ? <span className="text-faint">unknown</span> : d.hadVision ? "yes" : <span className="text-bad">no</span>}</td>
                      <td className="pr-3">{d.objectiveLost.length ? d.objectiveLost.map((x) => x.key.replace(/^npc_dota_(goodguys|badguys)_/, "")).join(", ") : "—"}</td>
                      <td>{d.avoidable}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {o.deaths > a.deaths.length && (
                <p className="mt-2 text-xs text-faint">{o.deaths - a.deaths.length} death(s) were not credited to an enemy hero (tower, creeps, neutrals or deny) and have no timestamp in the data.</p>
              )}
            </div>
          </>
        )}
        <CoachText text={r.sections.deaths} />
      </Card>

      {/* Items */}
      <Card id="items">
        <SectionTitle title="Itemization" source={["replay", "inferred"]} />
        {a.items.available ? (
          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <div className="mb-2 text-xs text-muted">Core item timings</div>
              <div className="space-y-1.5">
                {a.items.timings.map((t) => (
                  <div key={t.item} className="flex items-center gap-3 text-sm">
                    <ItemIcon item={t.item} />
                    <span className="flex-1">{prettyName(t.item)}</span>
                    <span className="tabular font-mono text-xs">{mmss(t.time)}</span>
                    {t.delta != null && (
                      <span className={clsx("tabular w-16 text-right text-xs", t.delta > 120 ? "text-bad" : t.delta < -120 ? "text-good" : "text-muted")} title="Compared with the time a median-GPM player of this hero would have the same gold">
                        {t.delta > 0 ? "+" : ""}
                        {Math.round(t.delta / 60)} min
                      </span>
                    )}
                  </div>
                ))}
                {!a.items.timings.length && <p className="text-xs text-faint">No items over 2000 gold purchased.</p>}
              </div>
            </div>
            <div>
              <div className="mb-2 flex items-center gap-1.5 text-xs text-muted">Enemy threats & counters <SourceBadge source="inferred" /></div>
              <ul className="space-y-2 text-sm">
                {a.items.enemyThreats.map((t) => {
                  const bought = a.items.boughtCounters.find((b) => b.threat === t.kind);
                  return (
                    <li key={t.kind} className="rounded-lg bg-black/20 p-3">
                      <div className="flex items-center justify-between">
                        <span>{t.kind}</span>
                        {bought ? <Pill tone="good">{prettyName(bought.item)} @{mmss(bought.time)}</Pill> : <Pill tone="warn">no answer bought</Pill>}
                      </div>
                      <div className="mt-1 text-xs text-muted">{t.heroes.join(", ")} · options: {t.suggestion.join(", ")}</div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted">Item timings require a parsed replay.</p>
        )}
        <CoachText text={r.sections.itemization} />
      </Card>

      {/* Map */}
      <Card id="map">
        <SectionTitle title="Map Awareness & Decision Making" source={["replay", "inferred"]} />
        <div className="grid gap-5 md:grid-cols-3">
          <div>
            <div className="mb-2 flex items-center gap-1.5 text-xs text-muted">
              Where you spent time {a.map.zoneSource === "replay" ? "(laning phase only)" : ""} <SourceBadge source="inferred" />
            </div>
            {a.map.zoneDistribution?.slice(0, 6).map((z) => (
              <div key={z.zone} className="mb-1.5">
                <div className="flex justify-between text-xs">
                  <span>{z.zone}</span>
                  <span className="tabular text-muted">{z.pct}%</span>
                </div>
                <div className="mt-0.5 h-1.5 rounded-full bg-line">
                  <div className="h-1.5 rounded-full bg-accent-2" style={{ width: `${z.pct}%` }} />
                </div>
              </div>
            )) ?? <p className="text-xs text-faint">No position data.</p>}
          </div>
          <div className="space-y-3">
            <Stat label="Time in teamfights" value={a.map.farmVsFightPct ? `${a.map.farmVsFightPct.fight}%` : "—"} sub="of the match, fights you were part of" />
            <Stat label="Wards placed" value={a.map.wardsPlaced ? `${a.map.wardsPlaced.observer} obs · ${a.map.wardsPlaced.sentry} sen` : "—"} />
          </div>
          <div className="space-y-3">
            <Stat label="Low-income minutes" value={a.map.idleMinutes?.length ?? "—"} sub={a.map.idleMinutes?.length ? a.map.idleMinutes.slice(0, 8).map((m) => `${m}'`).join(" ") : undefined} />
            <Stat label="Roshan kills" value={a.map.roshanKills.length ? a.map.roshanKills.map((x) => `${mmss(x.time)} ${x.team === o.team ? "you" : "enemy"}`).join(", ") : "none"} />
          </div>
        </div>
        <CoachText text={r.sections.map} />
      </Card>

      {/* Hero */}
      <Card id="hero">
        <SectionTitle title={`${o.hero}-specific coaching`} right={<Link href={`/heroes/${o.heroId}`} className="text-xs text-muted hover:text-ink">Hero guide →</Link>} />
        {a.heroNotes.length > 0 && (
          <div className="mb-4 space-y-2">
            {a.heroNotes.map((f) => (
              <FindingBlock key={f.id} f={f} />
            ))}
          </div>
        )}
        <CoachText text={r.sections.hero} />
      </Card>

      {/* Assignment */}
      <AssignmentCard
        a={{ ...r.assignment, id: "report", accountId: null, createdFromMatchId: a.matchId, createdAt: stored.createdAt, results: [], status: "active" }}
      />

      {(r.grounding.removedClaims.length > 0 || r.grounding.warnings.length > 0) && (
        <details className="card p-4 text-xs text-muted">
          <summary className="cursor-pointer">
            Fact-check: {r.grounding.removedClaims.length} AI statement(s) removed because the match data couldn&apos;t confirm them
          </summary>
          <ul className="mt-2 space-y-1">
            {[...r.grounding.warnings, ...r.grounding.removedClaims].map((c, i) => (
              <li key={i}>• {c}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function pct(p: number | undefined) {
  return p == null ? undefined : `${Math.round(p * 100)}th pct`;
}

function CoachText({ text }: { text: string }) {
  if (!text) return null;
  return (
    <div className="mt-5 rounded-xl border border-rose-400/15 bg-rose-400/[0.03] p-4">
      <div className="mb-1.5 flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-rose-300/80">
        Coach&apos;s read <SourceBadge source="ai" />
      </div>
      <div className="prose-coach text-sm leading-relaxed text-ink/90">
        {text.split(/\n+/).map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </div>
    </div>
  );
}

function FindingBlock({ f }: { f: Finding }) {
  return (
    <details className="rounded-lg border border-line bg-black/15 p-3">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-sm">
        <span className={clsx("h-2 w-2 rounded-full", f.polarity === "mistake" ? "bg-bad" : f.polarity === "strength" ? "bg-good" : "bg-faint")} />
        {f.time != null && <span className="font-mono text-xs text-muted">{mmss(f.time)}</span>}
        <span>{f.title}</span>
        <span className="ml-auto">
          <SourceBadge source={f.source} />
        </span>
      </summary>
      <p className="mt-2 text-xs text-muted">{f.detail}</p>
      <EvidenceList items={f.evidence} />
    </details>
  );
}

function FindingLinks({ ids, byId }: { ids: string[]; byId: Map<string, Finding> }) {
  const fs = ids.map((id) => byId.get(id)).filter(Boolean) as Finding[];
  if (!fs.length) return null;
  return (
    <div className="mt-3 space-y-2">
      {fs.map((f) => (
        <FindingBlock key={f.id} f={f} />
      ))}
    </div>
  );
}

function Points({ points, byId, tone, empty }: { points: CoachPoint[]; byId: Map<string, Finding>; tone: "good" | "bad"; empty: string }) {
  if (!points.length) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ol className="space-y-4">
      {points.map((p, i) => (
        <li key={i} className="flex gap-3">
          <span className={clsx("mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold", tone === "good" ? "bg-good/15 text-good" : "bg-bad/15 text-bad")}>{i + 1}</span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {p.time != null && <span className="tabular rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs">{mmss(p.time)}</span>}
              <span className="text-sm font-medium">{p.title}</span>
            </div>
            <p className="mt-1 text-sm leading-relaxed text-ink/85">{p.text}</p>
            <FindingLinks ids={p.findingIds} byId={byId} />
          </div>
        </li>
      ))}
    </ol>
  );
}
