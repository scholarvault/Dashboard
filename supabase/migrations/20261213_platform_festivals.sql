-- Seasonal decorations calendar (13 Dec 2026). New tables only; nothing existing is altered.
-- The platform admin edits it from the dashboard; the Worker reads it with the service role and serves the festival
-- that is live today for the visitor's region. RLS is on with no policies: only the service role can read or write.

create table if not exists public.platform_festivals (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,                 -- e.g. christmas-2026
  name text not null,                       -- Christmas
  regions text[] not null default '{ALL}',  -- ISO 3166 alpha-2 codes (IN, US, GB, MY, ID) or ALL
  starts_on date not null,                  -- decorations from (inclusive)
  ends_on date not null,                    -- decorations to (inclusive)
  theme text not null,                      -- snow, confetti, kolam, tricolour, lanterns, colours, crescent, diyas, ...
  greeting text not null,                   -- English greeting
  greeting_local text,                      -- the greeting in the local language, when there is one
  sound text,                               -- bells, sparkle, none
  enabled boolean not null default true,    -- the admin can switch one festival off
  confirmed boolean not null default false, -- false: a lunar or regional date the admin should check before it goes live
  note text,
  updated_at timestamptz not null default now(),
  updated_by text
);
create index if not exists platform_festivals_dates on public.platform_festivals (starts_on, ends_on);
alter table public.platform_festivals enable row level security;

create table if not exists public.platform_festival_settings (
  id smallint primary key default 1 check (id = 1),
  enabled boolean not null default true,     -- the master switch: decorations on or off for everyone
  require_confirmed boolean not null default true, -- only festivals whose date the admin confirmed go live
  updated_at timestamptz not null default now(),
  updated_by text
);
alter table public.platform_festival_settings enable row level security;
insert into public.platform_festival_settings (id) values (1) on conflict (id) do nothing;
