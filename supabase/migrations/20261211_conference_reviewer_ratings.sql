-- Reviewers rate a conference's review process once its reviews are done (Phase A, 11 Dec 2026).
-- Additive only: a new table, nothing existing is touched. Only the Worker (service role) reads or writes it;
-- researchers see an aggregate, and only once a conference has 5 or more ratings.
create table if not exists public.conference_reviewer_ratings (
  id uuid primary key default gen_random_uuid(),
  edition_id uuid not null references public.conference_editions(id),
  reviewer_user_id text not null,
  process_quality smallint not null check (process_quality between 1 and 5),
  timeliness smallint not null check (timeliness between 1 and 5),
  communication smallint not null check (communication between 1 and 5),
  decisions_followed_reviews boolean,
  would_review_again boolean,
  comment text check (char_length(comment) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (edition_id, reviewer_user_id)
);
create index if not exists conference_reviewer_ratings_edition_idx on public.conference_reviewer_ratings (edition_id);
alter table public.conference_reviewer_ratings enable row level security;
comment on table public.conference_reviewer_ratings is 'Reviewer ratings of a conference''s review process. Service role only; shown publicly as an aggregate from 5 ratings.';
