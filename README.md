# Dota Coach

**Live app: https://dota-ai-analytics.vercel.app**

An AI-powered Dota 2 match analyzer and personal coaching platform. Paste a match ID, pick your hero,
and get a review that explains **why** you won or lost, the decisions that mattered most, and **one
measurable assignment** for your next three games. It remembers your previous analyses and tracks
whether your recurring mistakes are getting better.

> Not a stats dashboard: the stats are the evidence; the product is the coaching.

## What it does

| Area | What you get |
| --- | --- |
| **Overview** | Rank, win rate, average performance score, recent matches, main weaknesses, current assignment |
| **Analyze Match** | Match ID / Dotabuff / OpenDota / STRATZ URL → pick your player → full report. Requests an OpenDota replay parse when needed |
| **Match report** | The Takeaway · Key Moments (interactive timeline) · Laning · Teamfights · Deaths (top 3 most impactful) · Itemization · Map awareness · Hero-specific coaching · What you did well · What went wrong · The Biggest Pattern · Your Next 3 Games |
| **Match History** | Every analysed match with score |
| **My Progress** | Score, KDA, GPM, XPM, deaths, deaths before 15:00, fight participation, early deaths in lost fights, first core item timing; per-hero and per-position performance; recurring mistakes with improving/worsening trends; assignment history |
| **Heroes** | Coaching profiles (responsibilities, skill priority, power spikes, laning, teamfight role, common mistakes), popular items, matchups, median benchmarks, and your record on the hero |
| **AI Coach** | Chat about your matches ("Why did I lose?", "Should I have joined the fight at 24:30?", "Am I improving?") grounded in your stored analyses |
| **Settings** | Steam sign-in, manual account link, setup status of every integration |

## How the analysis stays honest

Every fact carries a **source tag** shown in the UI:

| Tag | Meaning |
| --- | --- |
| `Match API` | End-of-game data from OpenDota/Valve (KDA, GPM, items, damage). Available for any public match. |
| `Replay` | Parsed from the replay by OpenDota: per-minute gold/XP/LH, kill timings, purchases, runes, wards, teamfights (with per-player ability **counts**), objectives. |
| `Deep replay` | From our own replay service: exact **cast order**, hero positions at each death, allies/enemies nearby, damage taken before death, TP usage. |
| `Benchmark` | Percentiles vs other players of the same hero (OpenDota, all ranks). |
| `Inferred` | This app's heuristics (positions 1–5 when STRATZ isn't configured, map zone names, lane pressure, "avoidable" deaths). |
| `AI coach` | Interpretation written by the LLM. Never a source of facts. |

The pipeline is split so the LLM can't invent events:

1. **Deterministic analyzer** (`src/lib/analysis`) turns match data into *findings*. Each finding has an id, timestamp, evidence list and source. If data is missing (unparsed replay, private profile, no deep replay), the field is `unknown`/`null` and the UI says so.
2. **AI coach** (`src/lib/coach/report.ts`) receives only the structured analysis and writes the report as structured output. Each point must cite finding ids.
3. **Grounding check** (`src/lib/coach/grounding.ts`) removes any sentence with a timestamp that doesn't match the evidence (±5 s), names a hero not in the match, or cites no valid finding. Removed claims are listed at the bottom of the report.
4. Without an LLM key, a **rule-based report** is built straight from the findings, so the app is fully usable for free.

## Architecture

```
Browser (Next.js App Router, Tailwind, Recharts)
   │
Next.js server (all keys server-side only)
   ├─ src/lib/data        OpenDota client (rate limited, retries) · STRATZ (positions) · constants · replay-service client
   ├─ src/lib/analysis    normalize → laning · fights · deaths · items · map · hero checks → findings, patterns, metrics, timeline, score
   ├─ src/lib/coach       Claude report (structured output) · grounding · assignments · chat (streaming)
   ├─ src/lib/store       Supabase (Postgres) or local JSON store
   └─ src/lib/auth        Steam OpenID sign-in + signed session cookie
   │
services/replay-parser   optional: Valve replay → odota/parser (Clarity) → DeepReplay JSON (Docker)
```

### Data sources researched

- **OpenDota API** — free, no key needed (≈60 req/min; key raises limits). `/matches/{id}` gives summary stats for any public match and, once the replay is parsed, replay-derived logs. `/request/{id}` asks OpenDota to parse a replay. `/benchmarks`, `/heroes/{id}/matchups`, `/heroes/{id}/itemPopularity`, `/constants/*` power benchmarks and hero pages.
- **STRATZ GraphQL API** — free token; used for exact position 1–5 per player. Optional.
- **Valve replays** — `.dem.bz2` files on `replay{cluster}.valve.net`, kept for about two weeks. URL needs the match's `replay_salt` (provided by OpenDota).
- **Replay parsing** — `odota/parser` (Java, built on Clarity) emits the full combat log and per-second unit state; our service reduces it to cast order, death context and positions.
- **Steam** — OpenID 2.0 for sign-in (no API key needed). Players must enable *Expose Public Match Data* for their name and rank to appear.

### Limits you should know

- Unparsed matches only have summary stats; the report says so and offers a parse request.
- OpenDota teamfight data gives ability **counts per fight, not order**; order/initiator require the deep replay service.
- Deaths to towers/creeps/neutrals have no hero kill-log entry and no timestamp in OpenDota data.
- Valve deletes replays after ~2 weeks; old matches can't be parsed.
- Benchmarks compare against all ranks of the same hero (OpenDota does not publish per-rank benchmarks).

## Getting started

```bash
git clone https://github.com/flaviohcveloso/dota-coach
cd dota-coach
npm install --legacy-peer-deps
cp .env.example .env.local   # fill in what you have; everything is optional for local use
npm run dev                  # http://localhost:3000
```

With no keys at all, the app runs with OpenDota's free tier, a local JSON store in `.data/` and the rule-based coach.

### Environment variables

| Variable | Required | How to get it |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | for AI reports & chat | [console.anthropic.com](https://console.anthropic.com/) → API Keys. Model defaults to `claude-opus-5-5` (`ANTHROPIC_MODEL` to override). |
| `OPENDOTA_API_KEY` | optional | [opendota.com/api-keys](https://www.opendota.com/api-keys) — higher rate limits. |
| `STRATZ_API_TOKEN` | optional | Sign in at [stratz.com/api](https://stratz.com/api) with Steam and create a token. |
| `APP_URL` | for Steam sign-in | Public URL of the app (e.g. `https://dota-ai-analytics.vercel.app`). |
| `SESSION_SECRET` | in production | Any random 32+ char string, e.g. `openssl rand -hex 32`. |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | optional | Create a project at [supabase.com](https://supabase.com), run `supabase/migrations/0001_init.sql` in the SQL editor, then copy the Project URL and `service_role` key from Project Settings → API. Without these, data is stored in `DATA_DIR`. |
| `REPLAY_SERVICE_URL`, `REPLAY_SERVICE_SECRET` | optional | Run `services/replay-parser` (see its README) and point these at it. |
| `STEAM_API_KEY` | optional | [steamcommunity.com/dev/apikey](https://steamcommunity.com/dev/apikey) (not required for sign-in). |

No key is ever sent to the browser: they're read in `src/lib/env.ts`, which is server-only.

### Deploying

- **Vercel**: import the repo, set the env vars above (use Supabase for storage — Vercel's filesystem is not persistent), set `APP_URL` to the deployment URL.
- **Replay service**: any Docker host with ~3 GB RAM (`docker compose up -d` in `services/replay-parser`).

## Testing

```bash
npm test                     # analyzer, grounding, assignments, rule-based coach (synthetic fixture)
npm run test:replay-service  # deep replay reducer
npm run validate:real -- <match ids>   # full pipeline on REAL OpenDota matches with invariant checks
```

CI (`.github/workflows/ci.yml`) runs all of the above, including `validate:real` against recent parsed public matches. Add `OPENDOTA_API_KEY` / `ANTHROPIC_API_KEY` as repository secrets to include AI reports in the validation run.

## Project layout

```
src/app/                 pages + API routes
src/components/          UI building blocks, charts
src/lib/analysis/        deterministic analyzer
src/lib/coach/           AI coach, grounding, assignments, chat
src/lib/hero-intel/      hero profiles, threat/counter knowledge, hero-specific checks
src/lib/data/            OpenDota, STRATZ, constants, replay-service clients
src/lib/store/           Supabase + local stores
supabase/migrations/     database schema
services/replay-parser/  deep replay service (Docker)
scripts/                 real-match validation
tests/                   unit tests (synthetic fixtures are clearly labelled as such)
```

## Deploying to Vercel

**Zero config works:** import the repo at [vercel.com/new](https://vercel.com/new), set the install command to `npm install --legacy-peer-deps`, and deploy. No environment variables are needed. Without any keys you get:

- rule-based coaching reports (no AI writing or chat),
- private guest sessions (a random unguessable id in a cookie); Steam sign-in links to that guest session,
- temporary storage in `/tmp`, so analyses and progress can disappear when Vercel recycles the server.

Optional upgrades, under Project → Settings → Environment Variables (redeploy afterwards):

| Add | You get |
|---|---|
| `ANTHROPIC_API_KEY` | AI-written reports and the AI Coach chat |
| Supabase: Vercel project → **Storage** → **Create Database** → **Supabase** (sets `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `POSTGRES_URL*` automatically) | Permanent storage of analyses and progress. Tables are created automatically on first request. |
| `SESSION_SECRET` (32+ random chars) | Signed sessions tied to the Steam account, so the same profile works across devices |
| `OPENDOTA_API_KEY`, `STRATZ_API_TOKEN` | Higher rate limits, exact positions |

`APP_URL` is detected automatically on Vercel.
