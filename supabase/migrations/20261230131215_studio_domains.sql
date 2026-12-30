-- Apply after 20261230131209_studio_versions.sql. Never recycle an offline address.
create table public.conference_site_domains (
 label text primary key check (label ~ '^[a-z][a-z0-9-]{1,61}[a-z0-9]$' and position('--' in label)=0),
 conference_edition_id uuid not null unique references public.conference_editions(id) on delete restrict,
 connected boolean not null default false,
 created_by text not null,
 created_at timestamptz not null default now()
);
alter table public.conference_site_domains enable row level security;
revoke all on public.conference_site_domains from public,anon,authenticated,service_role;
grant select,insert,update(connected) on public.conference_site_domains to service_role;
