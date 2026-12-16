-- AI credits for the researcher chat, and per-owner connector connections.
--
-- Additive only. The existing SCVS allowance tables (sv_usage_allowances) are
-- left alone: chat credits are a different unit and must not move a number the
-- preview app already reads.

-- 1. Settings, one row ------------------------------------------------

create table if not exists public.ai_usage_settings (
  id smallint primary key default 1 check (id = 1),
  free_credits_per_month integer not null default 250,
  alert_total_paise integer not null default 200000,   -- Rs 2,000
  alert_user_paise  integer not null default 200000,   -- Rs 2,000 for one user
  updated_at timestamptz not null default now()
);

insert into public.ai_usage_settings (id) values (1) on conflict (id) do nothing;

-- 2. One wallet per user per month ------------------------------------

create table if not exists public.ai_credit_wallets (
  user_id      text not null,
  period_start date not null,
  granted      integer not null default 0,
  used         integer not null default 0,
  updated_at   timestamptz not null default now(),
  primary key (user_id, period_start)
);

comment on table public.ai_credit_wallets is
  'Chat credits per user per calendar month. 1 credit = 1 chat turn. granted comes from ai_usage_settings.free_credits_per_month plus any purchased pack.';

-- 3. Every turn, with its real cost --------------------------------

create table if not exists public.ai_usage_events (
  id           bigserial primary key,
  user_id      text not null,
  mode         text not null,
  model        text not null,
  effort       text,
  prompt_tokens     integer not null default 0,
  completion_tokens integer not null default 0,
  cached_tokens     integer not null default 0,
  paise        numeric(10,2) not null default 0,
  credits      integer not null default 1,
  created_at   timestamptz not null default now()
);

create index if not exists ai_usage_events_user_idx on public.ai_usage_events (user_id, created_at desc);
create index if not exists ai_usage_events_created_idx on public.ai_usage_events (created_at desc);

-- 4. Connector connections, per owner ---------------------------------

create table if not exists public.connector_connections (
  id            uuid primary key default gen_random_uuid(),
  owner_type    text not null check (owner_type in ('user', 'organization', 'edition', 'platform')),
  owner_id      text not null,
  connector_id  text not null,
  status        text not null default 'connected' check (status in ('connected', 'disconnected', 'error')),
  config        jsonb not null default '{}'::jsonb,
  /** Name of the Worker secret that holds the key. Never the key itself. */
  secret_ref    text,
  connected_at  timestamptz not null default now(),
  last_checked_at timestamptz,
  last_check_ok boolean,
  last_check_ms integer,
  last_check_note text,
  created_by    text,
  unique (owner_type, owner_id, connector_id)
);

create index if not exists connector_connections_owner_idx on public.connector_connections (owner_type, owner_id);

comment on table public.connector_connections is
  'A row means connected. Deleting the row disconnects. Green in the UI requires last_check_ok = true from a real probe, never a hardcoded status.';

-- 5. RLS: the Worker uses the service role; nobody else reads these ----

alter table public.ai_usage_settings   enable row level security;
alter table public.ai_credit_wallets   enable row level security;
alter table public.ai_usage_events     enable row level security;
alter table public.connector_connections enable row level security;

-- 6. What the organizer dashboard reads ------------------------------

create or replace view public.ai_usage_summary as
select
  count(*)                                   as turns,
  count(distinct user_id)                    as users,
  coalesce(sum(paise), 0)                    as total_paise,
  coalesce(sum(credits), 0)                  as total_credits,
  coalesce(sum(prompt_tokens), 0)            as prompt_tokens,
  coalesce(sum(completion_tokens), 0)        as completion_tokens,
  coalesce(sum(cached_tokens), 0)            as cached_tokens,
  max(created_at)                            as last_turn_at
from public.ai_usage_events;

create or replace view public.ai_usage_by_user as
select
  user_id,
  count(*)                        as turns,
  coalesce(sum(paise), 0)         as paise,
  coalesce(sum(credits), 0)       as credits,
  max(created_at)                 as last_turn_at
from public.ai_usage_events
group by user_id;

-- 7. Seed the platform connectors that are genuinely free and live -----
-- owner_type 'platform' with owner_id 'scholarvault'. A probe fills
-- last_check_ok; until then they render grey, not green.

insert into public.connector_connections (owner_type, owner_id, connector_id, status, config, secret_ref, created_by)
values
  ('platform', 'scholarvault', 'openalex',   'connected', '{"label":"OpenAlex","auth":"Free, no sign-in"}'::jsonb, null, 'system'),
  ('platform', 'scholarvault', 'crossref',   'connected', '{"label":"Crossref","auth":"Free, no sign-in"}'::jsonb, null, 'system'),
  ('platform', 'scholarvault', 'pubmed',     'connected', '{"label":"PubMed / Europe PMC","auth":"Free, no sign-in"}'::jsonb, null, 'system'),
  ('platform', 'scholarvault', 'arxiv',      'connected', '{"label":"arXiv","auth":"Free, no sign-in"}'::jsonb, null, 'system'),
  ('platform', 'scholarvault', 'semantic',   'connected', '{"label":"Semantic Scholar","auth":"Free, no sign-in"}'::jsonb, null, 'system'),
  ('platform', 'scholarvault', 'doaj',       'connected', '{"label":"DOAJ","auth":"Free, no sign-in"}'::jsonb, null, 'system'),
  ('platform', 'scholarvault', 'unpaywall',  'connected', '{"label":"Unpaywall","auth":"Free, no sign-in"}'::jsonb, null, 'system'),
  ('platform', 'scholarvault', 'firecrawl',  'connected', '{"label":"Firecrawl research index","auth":"API key"}'::jsonb, 'FIRECRAWL_API_KEY', 'system'),
  ('platform', 'scholarvault', 'sarvam',     'connected', '{"label":"Sarvam","auth":"API key"}'::jsonb, 'SARVAM_API_KEY', 'system')
on conflict (owner_type, owner_id, connector_id) do nothing;
