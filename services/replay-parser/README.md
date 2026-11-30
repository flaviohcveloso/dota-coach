# Deep replay service

Optional component that gives the coach **exact combat-log data**: cast order inside fights,
hero positions at each death, allies/enemies nearby, damage taken before dying, and Teleport
Scroll usage. Without it the app still works using OpenDota's parsed-replay summary.

```
Valve replay CDN (.dem.bz2) → bzip2 → odota/parser (Clarity, Java) → JSON events → reducer → DeepReplay JSON
```

## Run

```bash
cd services/replay-parser
REPLAY_SERVICE_SECRET=$(openssl rand -hex 24) docker compose up -d
```

Then in the app's `.env.local`:

```
REPLAY_SERVICE_URL=http://localhost:5700
REPLAY_SERVICE_SECRET=<same secret>
```

## Notes & limits

- Valve keeps replays for roughly **two weeks**; older matches return 404 and the app falls back to OpenDota data.
- The replay URL comes from OpenDota (`replay_url`, or `cluster` + `replay_salt`), which is only known once OpenDota has seen the match's replay.
- First parse of a match takes ~30–90 s; results are cached in the `replay-cache` volume.
- `reduceEvents()` is a pure function and is unit-tested with synthetic events (`node --test`).
