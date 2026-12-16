-- Delete my account, as a request (16 Dec 2026). The app never deletes from Supabase (shared with production);
-- a person's request is recorded here and the team completes it by hand. New table only: nothing else changes.
create table if not exists public.account_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  clerk_id text not null,
  email text,
  name text,
  reason text,
  status text not null default 'open' check (status in ('open', 'done', 'withdrawn')),
  requested_at timestamptz not null default now(),
  closed_at timestamptz
);
-- One open request per account.
create unique index if not exists account_deletion_requests_one_open on public.account_deletion_requests (clerk_id) where status = 'open';
-- Only the Worker (service role) reads and writes it.
alter table public.account_deletion_requests enable row level security;
