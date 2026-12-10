# Organizer workspace: the plan

Started 7 Dec 2026, designed with the user one round at a time. Nothing in
this file is built yet. The live portal (app.scholarvault.in/organizer) was
read from its source only; it stays read-only.

## What production has (read from its code)

- Data: organization → `conference_series` → `conference_editions` (every
  edition needs a series). Tracks, forms, registration categories (Dodo
  product IDs) and allowed embed sites hang off the edition.
- Setup asks, in order: organization, series, edition (name, year, dates,
  mode, website), tracks, registration categories and fees, allowed sites.
- Every paper is one row in `conference_submissions`, signed-in
  (`owner_user_id`) or guest (`guest_author_id`). Each has
  `screening_status` (pending, passed, revision_required, failed), then review
  and decision statuses. Screening results email the author.
- Sidebar: Portfolio, Conference Series, Conference Editions, Requests,
  Submissions, Reviewers, Registrations, Credentials, Virtual Stages, Article
  comments. No AI for organizers.

## Decided (round 1)

| Question | Decision |
|---|---|
| AI for organizers | No AI chat. One search box (Ctrl+K) that finds a paper, person or payment, and answers data questions from the organizer's own data: "how many papers wait?", "last request?" |
| Series and editions | A conference switcher at the top of the sidebar ("ICDS 2027 ▾", plus "New conference"). The series is made behind the scenes; "Run it again" copies last year. One "All conferences" page groups by series. |
| Your own website | Embed our form: a snippet for the abstract page and one for registration. Papers land in Abstracts tagged "From your website". |
| Screening | The first step inside Abstracts ("New, to screen"), not its own sidebar item. Every paper shows where it came from: Guest, Your website, Account. |

## Decided (round 2)

Production's Requests page (read from its code) holds three kinds: people
applications, award nominations and public enquiries. Certificate correction
requests are a separate table.

| Question | Decision |
|---|---|
| Home | "Needs you today" first (papers to screen, unanswered requests, failed payments, overdue reviews, each one click away), then 4 numbers (papers, registrations, paid, days left) and the conference's countdown. |
| New conference | Short start, about a minute: name, short name and year, dates, mode. It's made as a draft; a checklist on Home covers the rest in any order (tracks, fees and payment, reviewers, embed on your site, go live). |
| Requests | One list of the same three kinds, filtered Applications, Nominations, Enquiries. Each opens with Reply, Accept or Decline and shows whether it's answered. Corrections stay in Certificates. |
| Messages, Connections, Article comments | Messages sits inside the conference. Connections is a tab in the conference's Settings. Article comments sits under All conferences (it belongs to the organizer, not one conference). |

## Sidebar (after rounds 1 and 2)

```
[ICDS 2027 ▾]            conference switcher, with "New conference"
  Home                    needs you today, 4 numbers, setup checklist
  Abstracts               New, to screen · Under review · Decided
  Reviewers
  People and programme
  Requests                Applications · Nominations · Enquiries
  Registrations and payments
  Certificates            Issued · Corrections
  Messages
  Conference page         + connect your website (embed snippets)
  Virtual Stage           only once a session is scheduled
  Settings                incl. Connections
───
  All conferences         grouped by series; Article comments
  Inbox
  Search (Ctrl+K)
```

## Proposed (round 3): control your public site from here

User, 7 Dec 2026: the conference's own HTML site (SVACS 2027,
appliedaisummit2027.scholarvault.in, source in
`Scholar Vault 2\Conference-Sites\svacs-2027`) should be steered from the
dashboard: countdown to the conference day, deadline extend, close early
bird, the announcement banner.

What the site does today (read from its source):
- Live from ScholarVault: speakers and committee (`js/people-loader.js`
  reads public rows from Supabase); registration options, coupons and
  checkout (`/api/conferences/{slug}/public-registration-options`,
  `guest-checkout`); leads and applications are posted to the app.
- Hard-coded in `main.js` and the HTML: the summit and abstract countdown
  targets, the announcement pill (a list of entries with date windows), the
  early-bird window, and "8 January 2027" written into page text in several
  places. Changing any of these means editing files and uploading the site,
  and the site can disagree with the app's own `submission_closes_at`.
- Production's `conference_banners` are strips inside the app for signed-in
  people (everyone, registrants, paid), not the public site's pill.

Proposal: one source of truth for dates and announcements, read by both the
app and the site.

| Control | What the organizer does | What the site shows |
|---|---|---|
| Key dates | One list: abstracts close, decisions, early bird ends, registration closes, conference day | Every countdown, the timeline and date text, from data |
| Extend a deadline | Pick the new date, see the email and banner it suggests, confirm | "Extended to 15 Jan" badge; countdown moves |
| Close early / pause intake | One switch, with a reason | Submit button turns "Submissions closed" |
| Close early bird now | One click | Early-bird price and badge go away |
| Announcement banner | Text, badge, link, start and end, preview, scheduled queue; suggested ones after a date change | The hero pill and an optional top strip |
| Grants and seats | Number offered | "7 of 10 grants left" (real counts only) |
| Calendar | Nothing | "Add to calendar" files follow date changes |

How the site reads it: one public, cached endpoint per conference
(`/api/conferences/{slug}/site`: dates, announcements, early-bird state,
counts), and a small script that fills elements marked `data-sv-*`, the same
way people-loader works. The SVACS site itself is in `Scholar Vault 2`,
which isn't ours to edit; the change there is the site owner's, from a spec
we write.

Also proposed:
- Home shows the countdown to the conference day and date nudges ("Abstracts
  close in 3 days: extend, or let it close").
- A site check on the Website page: which pages carry the forms, the last
  form that reached us, and an alert when a form stops sending.
- Changing a date never emails anyone on its own; it suggests a message the
  organizer reads and sends.

User liked (7 Dec 2026), added to round 3:
- Day-of switch: on the conference day the site's hero turns from the
  countdown to "Live now, join the virtual stage".
- After the event: the site turns to "Proceedings and certificates", with a
  link to check a certificate.
- Enquiries: the site's contact form lands in Requests → Enquiries.
- Programme on the site: the agenda page fills itself from People and
  programme, the way speakers do.

## Decided (round 3): two levels, Overview and a conference's Home

User, 7 Dec 2026 ("Yes, go with it"): Overview stays, and shows every conference an organizer
runs (ten at once is normal); from Overview or the sidebar they step into
one; completed conferences are part of it.

Today's Overview board is one conference's board (ICDS 2027 hard-wired),
already arranged by phase (Call open, Review season, Conference week). That
board becomes the conference's Home; Overview becomes a new board above it.

```
Overview                  every conference
[ICDS 2027 ▾]             switcher: Active · Drafts · Completed (folded), search
  Home                    this conference's board, arranged by its phase
  Abstracts … Settings
───
  Inbox · Search (Ctrl+K)
```

| Overview widgets (all conferences) | Home widgets (one conference) |
|---|---|
| Your conferences: a card each with its phase, days to go and what needs you; grouped by series; Active, Drafts, Completed | Today's numbers, decision queue, funnel, duplicates, integrity flags, reviewer load |
| Needs you, across all, grouped by conference | Registrations, drop-offs, requests, grants, wires, letters |
| Next 30 days: every deadline and conference day on one line | Speakers, invites, programme, stage, messages and outbox |
| Totals with a split by conference: papers, registrations, revenue | Timeline and setup checklist; certificates |
| Audience, trust score, connections, article comments | |

Rules:
- One conference only: open straight to its Home; Overview stays a click
  away. Two or more: open on Overview.
- "All conferences" is no longer a separate page; Overview's conference list
  is it.
- A completed conference gets a fourth phase layout on Home: final report
  (papers, attendance, revenue), certificates and corrections up top (they
  keep coming after the event), payouts and refunds, "Run it again". Reviews
  and decisions become read-only; certificates, corrections, payments and
  the website stay open.
- In the switcher, completed conferences fold under "Completed (8)".

## Open (round 4): the pages themselves

Abstracts (screening, assigning, deciding), Reviewers, Registrations and
payments, Certificates. One page per round.


## Built: the shell (7 Dec 2026)

- Sidebar top: Overview, Inbox, Messages, Virtual Stage, Connectors (organizer-wide; changed on 7 Dec: Messages and Stage are not one conference's).
- Conference: one collapsed group named "Conference" (no conference name in the sidebar): Home, Abstracts, Reviewers, People and programme, Requests, Registrations and payments, Certificates, Conference page, Conference settings. It opens by itself when you are on one of its pages.
- Switching: the conference name in the page header ("ICDS 2027 ⇅") on Home and every conference page, plus Ctrl+K. The open conference is remembered for the next visit (this browser, `sv:org:conf`; with real data it should be saved on the organizer's account so it follows them across devices).
- Connectors are two levels: connect an account once; each conference chooses what it uses (Conference settings → Connections).
- Acceptance letter moved from Conference settings into Abstracts.
- Widget menus: Pin to top, Move earlier and Move later now reorder the board.
- Redesigned (7 Dec 2026): Abstracts, Registrations and payments, People and programme, Requests, Certificates (Issued), and the Acceptance letter studio (its own page under Abstracts).
- Conference settings redesigned (7 Dec 2026): groups Basics, Key dates, Tracks, Fees, Team, Delegate check, Close or archive. Edits are a draft with a save bar; dates out of order block saving. The early bird ends on the "Early bird ends" key date, so there is one date, not two. Nothing is saved anywhere yet; with real data the draft should write to the conference row and the site API.
- The team list now exists in two places: Conference settings → Team and the Conference page admin. Move it out of the Conference page when that page is redesigned.
- Production parity restored (7 Dec 2026), from a read of the production organizer code:
  - Abstracts has production's three steps: 1 Screening (the organizer's own check), 2 Peer review (assign reviewers or invite by email with a review due date; an AI committee review whose feedback can be copied forward), 3 Decision (import reviewer and AI feedback into the note to the author, then confirm and send).
  - Certificates has production's publish flow back: upload a PDF for each certificate (10 MB at most) with a preview and a confirm step; Verify, PDF, Resend, Revoke and Reissue on each issued certificate; role status and eligibility for invited roles; one-time claim links; recipients who did not register.
  - People: Add a speaker / Add a member (3-step form with ORCID), and the site statuses Invited (on the site as proposed), Confirmed and Hidden (off the site).
  - Abstracts keeps production's per-paper actions on every desk: Copy tracker, Abstract PDF, Fee waiver (production's travel-grant rules: student plus a low or lower-middle income country from ROR, or applied on the form; 50% or 100% with a code), Resend confirmation, Resend decision, Email log, Acceptance PDF with download status. With real data the ROR lookup runs in the Worker and the waiver writes to the submission (`custom_answers.waiver` in production).
  - The per-paper panel was redesigned the same day (user: not production's button row): Hairline Steps for progress, an expanding button group for the tools, status capsules for the email log and the acceptance letter, and a waiver tile with evidence chips and hold to waive 100%.
  - Accepted no longer offers "Send letters": the acceptance email carries the letter, so the list tracks downloads and registration and offers Resend acceptance.
  - Payments in Connections and Connectors use the official Federal Bank and Dodo Payments marks (`public/brands/`).
  - The seal presets in the Acceptance letter centre on the open conference's short name; there were "ICDS 2027" hard-coded labels, now gone.
- Still sample only: none of the above writes anywhere. With real data: reviewer assignments and due dates to the review tables, the AI review to the AI review run, certificate PDFs to Supabase Storage, people and statuses to the conference site API, and letter settings (now `sv:org:letter:<conf>` in this browser) to the conference row.
- Email log (7 Dec 2026, user: "track what emails send from Resend for the particular conference"): Messages has two tabs, New message and Email log. The log has a conference picker (All conferences or one), four numbers (sent, delivered, opened, didn't arrive), Hairline `filter-bar` (kind, status, paper, recipient, date; plain words like "bounced payment last 7 days" become filters) and a `data-table` whose rows open into the delivery timeline, template key and Resend ID with Resend. `?log=<reference>` opens it filtered to one paper; the paper panel's Emails tool links there. Production already has the data: `conference_email_outbox` (one row per email, per edition) and `conference_email_provider_events` (Resend webhook events). Sample rows only for now.
- The per-paper email capsule is gone; letter downloads and bounces are Inbox items that link to the log.
- Virtual Stage composer: the dialog scrolls on phones (the green room was cut off), the quick times are "now", "in 15 min" and a calendar for any other day (10:00 by default, drag it on the day plan). The stage page no longer overflows on phones. Findings and proposals for the stage itself: `docs/07-virtual-stage.md`.
- The stage room itself is branded (8 Dec): `/meet/<room>` is our own layout built from RealtimeKit UI Kit parts, in cream and ink with Inter and Lucide icons, and a Worker route that mints tokens (`POST /api/stage/token`). See "Built in this app" in `docs/07-virtual-stage.md`. Tested in one test meeting. Host controls (timer, mute all, stage queue, pin, co-host, remove, record, end), organizers as host and link visitors as audience, a phone dock with a More sheet, picture-in-picture, screen kept awake.
- Haptics across the app on phones (`src/lib/haptics.ts`), with "No vibration" in Settings.
- Still the old layout: Messages' New message tab, Virtual Stage, Conference page, Corrections.
