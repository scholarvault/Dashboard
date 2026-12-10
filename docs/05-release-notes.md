# Release notes: the page, the notice, and who has seen them

Written 7 Dec 2026. Built: the What's new page and the after-update notice
(`src/app/help/`). Not built: the server side below, which needs approval
because it writes to Supabase.

## What people see

| Where | When | Component |
|---|---|---|
| Sidebar dot on What's new | Any new entry, until seen | `useNewDot()` |
| Corner notice (above the dock on phones) | Once per update marked `notify`, after the page settles, never on a first visit, never over a dialog | `UpdateNotice` |
| What's new page | Always | Announcement pill, Card deck, Changelog trace (Hairline) |

Why a corner card and not a modal: a modal stops someone who came to do a
task, and most people close it unread. A small card that waits until the
page is free, says what's new in three lines, and goes away for good with
one click is read more and annoys less. Save a full-screen moment for a
change that alters how someone already works (a moved menu, a new sign-in).

## Seen, per person, on the server

Deferred to the end (user, 7 Dec 2026: "Not yet … save in a folder, last
we can do this"). The full task is in `docs/later/01-release-reads.md`.
