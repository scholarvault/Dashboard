-- Learning from the research chat (13 Dec 2026).
--
-- Additive only: three new tables, nothing existing is altered. RLS is on with
-- no policies, so only the Worker's service role reads or writes them.
--
--   ai_chat_turns        one row per answered turn (/api/chat, /api/chat/about),
--                        skipped when the user turned off
--                        user_profiles.notification_preferences.ai_training
--   ai_feedback          thumbs up / down under an answer, with an optional reason
--   ai_missing_requests  "Can't find it? Tell us": what the chat could not find

create table if not exists public.ai_chat_turns (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null,
  thread_id   text,
  mode        text not null,
  prompt      text not null,
  answer      text,
  tools       jsonb not null default '[]'::jsonb,   -- [{ name, result }] short results only
  cards       jsonb not null default '[]'::jsonb,   -- [kind, ...]
  model       text,
  credits     integer not null default 0,
  latency_ms  integer,
  created_at  timestamptz not null default now()
);

create index if not exists ai_chat_turns_user_idx on public.ai_chat_turns (user_id, created_at desc);
create index if not exists ai_chat_turns_created_idx on public.ai_chat_turns (created_at desc);

comment on table public.ai_chat_turns is
  'Research chat turns saved to improve answers. Written by the Worker only, and not at all when notification_preferences.ai_training is false.';

create table if not exists public.ai_feedback (
  id          uuid primary key default gen_random_uuid(),
  turn_id     uuid references public.ai_chat_turns (id) on delete set null,
  user_id     text not null,
  rating      text not null check (rating in ('up', 'down')),
  reason      text check (reason is null or char_length(reason) <= 300),
  created_at  timestamptz not null default now()
);

create index if not exists ai_feedback_turn_idx on public.ai_feedback (turn_id);
create index if not exists ai_feedback_created_idx on public.ai_feedback (created_at desc);

create table if not exists public.ai_missing_requests (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null,
  turn_id     uuid references public.ai_chat_turns (id) on delete set null,
  query       text not null check (char_length(query) <= 1000),
  kind        text not null default 'other' check (kind in ('conference', 'paper', 'venue', 'other')),
  note        text check (note is null or char_length(note) <= 1000),
  status      text not null default 'new',
  created_at  timestamptz not null default now()
);

create index if not exists ai_missing_requests_status_idx on public.ai_missing_requests (status, created_at desc);
create index if not exists ai_missing_requests_turn_idx on public.ai_missing_requests (turn_id);

alter table public.ai_chat_turns enable row level security;
alter table public.ai_feedback enable row level security;
alter table public.ai_missing_requests enable row level security;

revoke all on public.ai_chat_turns from anon, authenticated;
revoke all on public.ai_feedback from anon, authenticated;
revoke all on public.ai_missing_requests from anon, authenticated;

-- History (13 Dec 2026, second pass): conversations, and what a turn needs to be drawn again.
-- Still additive: a new table, and two columns on ai_chat_turns (created above, in this same migration).

create table if not exists public.ai_chat_threads (
  id          text primary key check (char_length(id) <= 80),
  user_id     text not null,
  title       text not null default '',
  mode        text not null default 'ask',
  hidden      boolean not null default false,   -- the user deleted it from History; the row is kept
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists ai_chat_threads_user_idx on public.ai_chat_threads (user_id, hidden, updated_at desc);
comment on table public.ai_chat_threads is
  'Research chat conversations for History. hidden = the user deleted it from their list (rows are kept). Worker only.';
alter table public.ai_chat_threads enable row level security;
revoke all on public.ai_chat_threads from anon, authenticated;

alter table public.ai_chat_turns add column if not exists card_data jsonb not null default '[]'::jsonb;  -- the cards as drawn
alter table public.ai_chat_turns add column if not exists missing_kind text;                             -- what came back empty
create index if not exists ai_chat_turns_thread_idx on public.ai_chat_turns (thread_id, created_at);
