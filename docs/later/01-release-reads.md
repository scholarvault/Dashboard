# Later 01: who has seen each release (Supabase)

Status: **waiting**. Deferred by the user on 7 Dec 2026 ("Not yet", then
"save in a folder, last we can do this"). Do not create the table, the
route or any write until the user says go.

Context: the What's new page and the after-update notice are built
(`src/app/help/releases.tsx`, `UpdateNotice.tsx`, `WhatsNewPage.tsx`);
see `docs/05-release-notes.md`.

Today the seen mark lives in the browser (`sv:new:seen`), so a new phone or
browser shows the notice again, and we can't count reach. The fix is one
row per person per release:

```sql
create table public.release_reads (
  user_id    text        not null,            -- Clerk user id
  release_id text        not null,            -- e.g. '2026-12-07-update'
  how        text        not null check (how in ('opened','clicked','dismissed','first-visit')),
  seen_at    timestamptz not null default now(),
  primary key (user_id, release_id)
);
alter table public.release_reads enable row level security;
-- Writes go through the Worker (service role) after it verifies the Clerk
-- session; no direct client policy is needed.

create view public.release_reach as
  select release_id,
         count(*)                                   as people,
         count(*) filter (where how in ('opened','clicked')) as read_it,
         count(*) filter (where how = 'dismissed')  as dismissed
  from public.release_reads
  group by release_id;
```

- The Worker gets `POST /api/releases/seen {release_id, how}` (insert, on
  conflict do nothing) and `GET /api/releases/seen` (this person's latest).
  `recordSeen()` in `src/app/help/releases.tsx` is where the client calls it.
- On load, the server's latest seen wins over the browser's, so one device
  clearing the notice clears it everywhere.
- The counts belong in the team console, not in front of users.
- One row per person per release stays small. Every view is not logged.

Needs before building: approval for a new table in the production project,
and real data turned on.

## Steps when it's time

1. Ask the user to approve the new table in the production project.
2. Add the migration (SQL above) and apply it.
3. Worker: `POST /api/releases/seen` and `GET /api/releases/seen`, Clerk-verified.
4. Fill in `recordSeen()` in `src/app/help/releases.tsx`; on load, take the server's latest seen over the browser's.
5. Team console: a "Release reach" card from `release_reach`.
6. Check: notice shows once across two browsers for one account; counts move.
