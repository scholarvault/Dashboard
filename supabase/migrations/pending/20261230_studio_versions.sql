-- Approval required. No change to existing conference tables or public grants.
begin;
create table public.conference_site_versions (
 conference_edition_id uuid not null references public.conference_editions(id) on delete cascade,
 revision integer not null check (revision > 0),
 action text not null check(action in ('draft','publish','offline')),
 design jsonb not null check(jsonb_typeof(design)='object' and octet_length(design::text)<=3000000),
 created_at timestamptz not null default now(),
 created_by text not null,
 primary key(conference_edition_id,revision)
);
alter table public.conference_site_versions enable row level security;
revoke all on public.conference_site_versions from public,anon,authenticated,service_role;
grant select,insert on public.conference_site_versions to service_role;
commit;
