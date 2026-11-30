import { RankBadge } from "@/components/media";
import { Card, PageHeader, Pill, SectionTitle } from "@/components/ui";
import { currentProfile } from "@/lib/auth/current";
import { capabilities } from "@/lib/env";
import { getStore } from "@/lib/store";
import { AccountForm } from "./account-form";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ login?: string }> }) {
  const profile = await currentProfile();
  const caps = capabilities();
  const { login } = await searchParams;
  const rows: Array<[string, boolean, string, string]> = [
    ["AI coach (Anthropic)", caps.llm, "ANTHROPIC_API_KEY", "Required for AI-written reports and chat. Without it you get a rule-based report."],
    ["OpenDota API key", caps.opendotaKey, "OPENDOTA_API_KEY", "Optional. Raises OpenDota rate limits."],
    ["STRATZ", caps.stratz, "STRATZ_API_TOKEN", "Optional. Exact position 1–5 for every player."],
    ["Deep replay service", caps.replayService, "REPLAY_SERVICE_URL", "Optional. Exact cast order, positions at deaths, nearby allies."],
    ["Supabase database", caps.supabase, "SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY", getStore().kind === "supabase" ? "Saving analyses and progress in Supabase." : process.env.VERCEL ? "Not set: on Vercel, saved analyses and progress are temporary and can disappear. Connect Supabase in Vercel → Storage to keep them." : "Optional. Currently using the local file store."],
    ["Session secret", caps.sessionSecret, "SESSION_SECRET", "Optional. Without it you get a private guest session; Steam sign-in links to that session."],
  ];
  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <SectionTitle title="Your Dota account" />
          {login === "failed" && <p className="mb-3 text-sm text-bad">Steam sign-in failed. Please try again.</p>}
          {profile.accountId ? (
            <div className="flex items-center gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {profile.avatarUrl && <img src={profile.avatarUrl} alt="" className="h-14 w-14 rounded-full" />}
              <div>
                <div className="font-medium">{profile.personaName ?? `Account ${profile.accountId}`}</div>
                <div className="text-xs text-muted">
                  Account ID {profile.accountId} · {profile.steamVerified ? <Pill tone="good">Verified with Steam</Pill> : <Pill tone="warn">Not verified</Pill>}
                </div>
                <div className="mt-2">
                  <RankBadge rankTier={profile.rankTier} size="sm" />
                </div>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted">Not linked yet. Sign in with Steam so the coach can pick your hero automatically and track your progress.</p>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-3">
            {!profile.steamVerified && (
              <a href="/api/auth/steam/login" className="inline-flex items-center gap-2 rounded-lg bg-[#171a21] px-4 py-2 text-sm ring-1 ring-line hover:ring-line-strong">
                Sign in through Steam
              </a>
            )}
            {profile.steamVerified && (
              <form action="/api/auth/logout" method="post">
                <button className="rounded-lg border border-line px-4 py-2 text-sm text-muted hover:text-ink">Sign out</button>
              </form>
            )}
          </div>
          {!profile.steamVerified && <AccountForm current={profile.accountId} />}
          <p className="mt-4 text-xs text-faint">
            Tip: in Dota 2, enable <em>Settings → Social → Expose Public Match Data</em> so your name and rank appear in match data.
          </p>
        </Card>

        <Card>
          <SectionTitle title="Setup status" />
          <ul className="space-y-3">
            {rows.map(([name, ok, envName, desc]) => (
              <li key={name} className="flex items-start justify-between gap-4 text-sm">
                <div>
                  <div>{name}</div>
                  <div className="text-xs text-muted">{desc}</div>
                  <code className="text-[11px] text-faint">{envName}</code>
                </div>
                <Pill tone={ok ? "good" : "neutral"}>{ok ? "configured" : "not set"}</Pill>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-faint">Keys are read on the server only and never sent to the browser. See the README for how to obtain each one.</p>
        </Card>

        <Card className="lg:col-span-2">
          <SectionTitle title="Where the analysis comes from" />
          <div className="grid gap-4 text-sm md:grid-cols-3">
            <div>
              <div className="font-medium text-sky-300">1. Match API data</div>
              <p className="mt-1 text-muted">End-of-game stats from OpenDota / Valve: KDA, GPM, items, damage. Available for every public match.</p>
            </div>
            <div>
              <div className="font-medium text-emerald-300">2. Replay data</div>
              <p className="mt-1 text-muted">
                Extracted from the replay file: per-minute gold/XP/last hits, kill timings, purchases, runes, wards, teamfights, objectives. The <span className="text-violet-300">deep replay</span> service adds exact cast
                order and positions.
              </p>
            </div>
            <div>
              <div className="font-medium text-rose-300">3. AI interpretation</div>
              <p className="mt-1 text-muted">The coach only explains findings the analyzer computed from 1 and 2. Every timestamp and hero it writes is fact-checked against the data; anything unverifiable is removed.</p>
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}
