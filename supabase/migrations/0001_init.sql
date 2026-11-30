-- Dota Coach schema. Run in the Supabase SQL editor or with `supabase db push`.
-- All access goes through the Next.js server using the service-role key; row level security
-- is enabled with no public policies so the anon key can't read anything.

create table if not exists profiles (
  id text primary key,                 -- "steam:<account_id>" or "local:<uuid>"
  account_id bigint,
  steam_verified boolean not null default false,
  persona_name text,
  avatar_url text,
  rank_tier int,
  coach_memory jsonb not null default '{"strengths":[],"weaknesses":[],"notes":[]}',
  created_at timestamptz not null default now()
);
create index if not exists profiles_account_idx on profiles(account_id);

-- Raw OpenDota match JSON cache (immutable once parsed).
create table if not exists match_cache (
  match_id bigint primary key,
  data jsonb not null,
  parsed boolean not null default false,
  fetched_at timestamptz not null default now()
);

create table if not exists parse_jobs (
  match_id bigint primary key,
  job_id bigint,
  status text not null default 'pending',
  error text,
  requested_at timestamptz not null default now()
);

create table if not exists analyses (
  id text primary key,
  owner_id text not null references profiles(id) on delete cascade,
  match_id bigint not null,
  account_id bigint,
  player_slot int not null,
  hero_id int not null,
  win boolean not null,
  score numeric(3,1) not null,
  position int,
  match_start timestamptz,
  analysis jsonb not null,             -- StructuredAnalysis (facts + findings)
  report jsonb not null,               -- CoachReport (AI interpretation)
  created_at timestamptz not null default now(),
  unique (owner_id, match_id, player_slot)
);
create index if not exists analyses_owner_idx on analyses(owner_id, match_start desc);

create table if not exists assignments (
  id text primary key,
  owner_id text not null references profiles(id) on delete cascade,
  data jsonb not null,
  status text not null,
  created_at timestamptz not null default now()
);
create index if not exists assignments_owner_idx on assignments(owner_id, created_at desc);

create table if not exists chat_messages (
  id text primary key,
  owner_id text not null references profiles(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content text not null,
  match_id bigint,
  created_at timestamptz not null default now()
);
create index if not exists chat_owner_idx on chat_messages(owner_id, created_at);

alter table profiles enable row level security;
alter table match_cache enable row level security;
alter table parse_jobs enable row level security;
alter table analyses enable row level security;
alter table assignments enable row level security;
alter table chat_messages enable row level security;
