-- Watch a conference (Gold, 16 Dec 2026): re-checked weekly; a change reaches the person's inbox. New table only.
create table if not exists public.audit_watches (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  domain text not null,
  url text not null,
  active boolean not null default true,
  last_checked_at timestamptz,
  last_verdict text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, domain)
);
create index if not exists audit_watches_active on public.audit_watches (active, last_checked_at);
alter table public.audit_watches enable row level security;
