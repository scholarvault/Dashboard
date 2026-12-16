-- Abstracts an author started on the dashboard but hasn't submitted yet (12 Dec 2026). Applied to ldoirjupetkmldibhygk.
create table if not exists public.conference_submission_drafts (
  id uuid primary key default gen_random_uuid(),
  conference_edition_id uuid not null references public.conference_editions(id) on delete cascade,
  user_id text not null,
  attempt_id uuid,
  title text,
  abstract text,
  track_id uuid references public.conference_tracks(id) on delete set null,
  submission_type text,
  keywords text[] not null default '{}'::text[],
  coauthors jsonb not null default '[]'::jsonb,
  custom_answers jsonb not null default '{}'::jsonb,
  step text,
  submitted_submission_id uuid references public.conference_submissions(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (conference_edition_id, user_id)
);
create index if not exists conference_submission_drafts_open_idx
  on public.conference_submission_drafts (conference_edition_id, updated_at desc)
  where submitted_submission_id is null;
alter table public.conference_submission_drafts enable row level security;
