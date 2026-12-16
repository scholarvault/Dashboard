-- New table (16 Dec 2026): the installed web app's push subscriptions, one row per device, so a phone and a laptop
-- both get alerts. Written and read only by the Worker with the service key (RLS on, no policies). worker/push.ts.
create table if not exists public.pwa_push_devices (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  platform text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  failures int not null default 0
);
create index if not exists pwa_push_devices_user_idx on public.pwa_push_devices (user_id);
alter table public.pwa_push_devices enable row level security;
