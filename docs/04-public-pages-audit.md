# Public pages and the guest pipeline: audit and redesign plan

6 December 2026. Read-only audit of production (`Scholar Vault 2/ScholarVault Web App v2/.codex-deploy/preview`, last commit 8f7c4f9, 5 Dec 2026) against `D:\scholarvault-next`. Nothing in production was changed or called.

## 1. What production really has

### The guest pipeline (no account needed)

Production's most distinctive system. Nobody else in conference software does all of it.

| Step | What happens | Where |
| --- | --- | --- |
| 1. Submit from anywhere | An author submits from our page, the conference's own site (embed kit) or any site. No sign-in. Title, abstract, name, email, institution (ROR), country, track, co-authors as text, student grant yes/no, a PDF or DOCX up to 20 MB (checked by magic bytes). | `POST /api/conferences/[slug]/guest/submissions` (CORS), `public/conference-embed.js`, `/conference/[slug]/embed` |
| 2. Stored against the edition | Goes into `conference_submissions` with `guest_author_id`, screening `pending`, email verification `pending`. The guest author is upserted by normalised email. An optional sales-sheet webhook fires. | same route |
| 3. Confirm your email | A Resend email (outbox, retried) carries a one-time link, valid 24 h. | `guest_submission_confirmation` template, `/conference/[slug]/access?token=` |
| 4. Link opens a session | The token is consumed, email marked verified, and a cookie session is set for that one submission. | `POST .../guest/access/confirm` |
| 5. Organizer screens | Organizer sets screening `passed / revision_required / failed`, then a decision. Each change writes an author-visible event and emails the author a link to the public record. If a ScholarVault account already has that email, the paper is attached to it. | `POST /api/conferences/organizer/[slug]/submissions` |
| 6. The public record | One URL per paper, two levels. **Anyone**: title, track, decision, author names and institutions, edition. **The author** (guest cookie, the owner account, or a signed-in user whose Clerk email matches an author): the full tracker, timeline events, registration, payment and acceptance letter. | `/conference/[slug]/submission/[reference]` (1,144 lines) |
| 7. Lost the link | "Email me a new link" sends a fresh one-time `tracker_access` link without revealing whether the email exists. | `POST .../guest/submissions/[reference]` |
| 8. Sign up or sign in (optional) | When the account loads, `resolveCanonicalConferenceIdentity` claims every guest submission with the same verified email, so it shows in **Submissions**. | `canonicalIdentity.ts`, `/api/portal/researcher` |
| 9. Register without an account | Guest checkout: name, email, phone, institution, paper, category, payment method (Federal Omniware for INR, Dodo for USD, or bank transfer with UTR), Gold add-on, coupon. Full or 50% student waivers redeem by code; a 100% waiver is a one-click claim on the record page. | `POST .../guest-checkout`, `payment-status`, `public-registration-options` |

### Other public pages buried in production

| Route | What it is | State |
| --- | --- | --- |
| `/credentials/[number]` | Certificate check: issued or revoked, QR, share, print, download, correction request, feedback. Every view is logged as `public_verified`. | Live, plain card |
| `/verify/certificate/[id]` | Older certificate page ("Simulated QR or Seal icon" in the code) | Duplicate of the above |
| `/claim/conference/[token]` | Claim a conference person record into your account. Seven outcomes: claimed, already yours, wrong email, expired, revoked, needs review, invalid | Live |
| `/verify/conference/[code]` | Conference completion record (snapshot, totals, revoked) | Live, minimal |
| `/verify/conference-trust/[slug]` | SCVS trust result for an edition (score, badge, expert status) | Live, minimal |
| `/verify/[id]`, `/scvs`, `/verified` | SCVS assessment and marketing pages | Live |
| `/conferences/[slug]/apply/[role]` | Apply as speaker, committee member or reviewer (hard-coded to one conference) | Live |
| `/conference/[slug]/live`, `/replay` | Virtual stage and replay | Live |
| `/cv/[slug]` | Public CV from the dossier | Live |
| `/blacklist`, `/blacklist/[domain]` | Predatory venue list with votes and comments | Live |
| `/conferences/[slug]` | **Redirects one conference to its static site.** There is no general hosted page. | Hard-coded |

### The core underneath (not connectors)

- **Clerk.** Every sign-in. A `user.created` webhook (svix-verified) creates the `user_profiles` row and sends the welcome email. It does **not** attach guest papers; that happens later, when the portal loads.
- **Resend.** All automated mail goes through `conference_email_outbox`: idempotency keys, retries with backoff, and a stalled-send reclaim. 31 templates, from the guest confirmation through credentials and role applications. A Resend webhook stores delivery events (delivered, bounced, complained) in `conference_email_provider_events`.
- **Sentry.** Client, server and edge configs, with traces at 10%.
- **Supabase.** One project. Storage bucket `conference-submissions`.

## 2. What the new app is missing

The new app has the dashboards, plus `/c/$slug`, a signed-in submit and a signed-in register. Missing:

1. **Guest submit.** Our submit flow requires sign-in, which drops production's best feature.
2. **Email confirmation and access pages** (`/access?token=`), with their expired, used and invalid states.
3. **The public paper record** with its two levels, the author tracker and "email me a new link".
4. **Guest checkout:** three payment routes, bank transfer with UTR, coupon and waiver codes, one-click full waiver, payment status.
5. **Embed kit:** snippet, preview and allowed sites.
6. **Certificate check, claim page, completion record and trust result**, each with all its states.
7. **Role applications** (speaker, committee, reviewer) for any conference, not only one.
8. **Researcher Submissions tab** showing guest papers once they are claimed.
9. **Organizer screening that shows the author email it will send**, plus delivery status from Resend events.
10. **Hairline form components.** Of the 33 in "Inputs and forms" we use only Steps form. Our forms use plain inputs and browser selects.
11. **Error, empty, loading and not-found states** for every public page, and Sentry-backed error screens.

## 3. Problems found in production (worth fixing in either app)

| # | Problem | Why it matters |
| --- | --- | --- |
| P1 | The guest session row expires after **24 h**, but its cookie lives for **7 days**. | After a day the author silently sees the public view with no hint to request a new link. |
| P2 | Screening links an account with `user_profiles.email ilike <author email>`. In `ilike`, `_` and `%` are wildcards. | An email with `_` can match another person's profile and attach the paper to the wrong account. Use an exact, case-folded comparison. |
| P3 | Guest checkout defaults a missing city to "Bengaluru", PIN to "560001" and country to "India". | Billing records get made-up addresses. |
| P4 | Two certificate pages (`/credentials/[number]` and `/verify/certificate/[id]`). | Two truths, and the older one fakes its seal. |
| P5 | The public record API returns a sample paper with invented author names for "sample" references. | Sample data on a verification surface. |
| P6 | The guest submission route shows no rate limit or bot check. (There may be one in middleware; not checked.) | An open, CORS-enabled upload endpoint invites spam. |
| P7 | Clerk `user.created` doesn't attach guest papers; they appear only after the researcher portal loads. | New users who land elsewhere first see an empty Submissions tab. |

## 4. The redesign: one paper, one link

A fresh design, not a copy of the production screens. All of it runs on samples behind the existing Demo data switch. Nothing is wired to Supabase, Clerk, Resend or a gateway in this pass.

### Researcher and author side

| Page | Route (new app) | Idea | Hairline / coss parts |
| --- | --- | --- | --- |
| Guest submit | `/c/$slug/submit` (signed-in and guest in one flow) | Sign-in becomes optional. Signed in: prefilled, as now. Guest: email first, then a 6-digit code in place of a link they must find later, so the email is confirmed before the paper is sent. Draft autosaves locally. | steps-form, **verify-code**, **phone-input**, **combobox** (ROR institution, country), **tag-input** (keywords), **multi-select** (co-author roles), **drop-zone-membrane** (paper), **terms** (originality and ethics) |
| Paper passport | `/p/$reference` | One page per paper with a QR on every email and letter. The public layer is a verification card stamped by decision. The author layer unlocks in place by email code or sign-in, with no separate page. Timeline of events with Resend delivery ticks. | **order-status**, stage-timeline, **stamp**, live-qr, **changelog-timeline**, verify-code, empty-state |
| Keep it on your record | inside the passport | One button: "Keep this on your ScholarVault record". The Clerk sign-up has the email prefilled, the paper attaches by verified email, and the user lands in Submissions. Skippable; nothing is lost without an account. | **auth-card**, **passkey-button** |
| Register without an account | `/p/$reference/register` and `/c/$slug/register` | Category, then pay. INR shows Omniware (UPI or card) and bank transfer (UTR field, "we verify in 1–2 days" state). USD shows Dodo. Waiver code with one-tap full waiver. | **checkout**, **code-input** (coupon), **currency-input**, pay-button, **segmented-control**, order-status (payment pending, verifying, paid, failed) |
| Certificate check | `/v/$number` | The certificate "develops" in. A stamp reads Verified, Revoked or Replaced (with a link to the new one). **Drop your PDF to check it**: the file's hash is compared in the browser with the issued file, so the PDF itself is checked, not only the number. Share to LinkedIn, print, report a mistake. | **film-develop**, stamp, live-qr, **share-bar**, drop-zone, **feedback**, **not-found** |
| Claim | `/claim/$token` | The seven outcomes as one animated card with the next step for each. | auth-card, status-capsule, empty-state |
| Apply to help | `/c/$slug/apply/$role` | Speaker, committee or reviewer for any conference. Expertise as tags, availability as a week grid. | steps-form, tag-input, **weekly-hours**, **timezone-picker** |
| Submissions tab | `/research/papers` | Claimed guest papers appear with a "Came from guest submission" chip and the same passport timeline. | task-card, stage-timeline |

### Organizer side

| Page | Idea | Hairline parts |
| --- | --- | --- |
| Screening | Pass, ask for changes or decline, with **the author email shown before it's sent** and the link it carries. After sending, Resend status (sent, delivered, bounced) on the row. | approval-card, status-capsule, **delete-undo** (5-second undo before the email leaves) |
| Guest intake settings | Guest submit on or off, the embed snippet with a live preview, allowed sites, sales-sheet webhook. | settings-form, **webhooks**, **domain-connect** (custom domain for the page), **copy-button** |
| Import | Bring last year's participants or a spreadsheet of guest submissions. | **csv-import**, data-table |
| Letterhead | Chairs sign on screen. | **signature-pad** |
| Team | Replace our hand-made list. | **team-members**, **sudo-gate** (confirm before revoking access or a credential) |

### Shared across all public pages

- **States everywhere:** loading skeletons, empty, not found, expired link, already used, wrong email, closed for submissions, offline, and a server error that shows a reference code (the Sentry event id) to quote to support.
- **Consent:** a cookie banner on public pages that defaults to essential cookies only (DPDP Act).
- **Public page sections:** faq-accordion, timeline (key dates), logo-marquee (partners), scroll-story for the about block.

## 5. Suggested build order

1. **Paper passport and guest submit.** The heart of the pipeline, with every state.
2. **Certificate check and claim,** replacing both production pages with one.
3. **Guest checkout** with the three payment routes and waivers (simulated; gateway rules unchanged).
4. **Organizer screening** with the email preview and delivery status; guest intake settings with the embed kit.
5. **Swap our forms to the Hairline inputs** (phone, combobox, tag-input, drop-zone-membrane, code-input) across submit, register and settings.
6. **Role applications, the Submissions tab and the public page extras.**

Installing these Hairline parts adds files under `src/components/hairline/` only.

## 6. Build status (6 Dec 2026)

Everything below is built on sample data behind the demo toggle. Nothing sends email, charges, checks DNS or calls a webhook.

| Piece | Route or place | File |
|---|---|---|
| Paper passport (public and author layers, code unlock, timeline with delivery, next step) | `/p/$reference`, `/p/find` | `src/app/public/PaperPassport.tsx` |
| Email link landing (tap to confirm; expired, used, invalid) | `/c/$slug/access`, `/conference/$slug/access` | `src/app/public/AccessLink.tsx` |
| Guest submit with email code | `/c/$slug/submit` (`?embed=1` for other sites) | `src/app/conference/SubmitFlow.tsx` |
| Guest registration: Omniware UPI or card, Dodo card in dollars, bank transfer with UTR ending in "checking", waiver codes, GST invoice | `/c/$slug/register`, `/p/$reference/register` | `src/app/conference/RegisterFlow.tsx` |
| Certificate check (issued, revoked, replaced; QR, LinkedIn, PDF fingerprint check, correction request) | `/v/$number`, `/v/check`; old `/credentials/$number`, `/verify/certificate/$id` redirect | `src/app/public/CredentialCheck.tsx` |
| Claim link (all 7 production outcomes) | `/claim/$token`, `/claim/conference/$token` | `src/app/public/ClaimLink.tsx` |
| Speak, review, committee applications | `/c/$slug/apply/$role`, old `/conferences/$slug/apply/$role` | `src/app/conference/ApplyFlow.tsx` |
| Screening queue (email preview, 5-second undo, Resend delivery, CSV import) | Organizer → Screening | `src/app/conference/ScreeningQueue.tsx` |
| Guest intake (on/off, embed code and preview, allowed sites, own domain, webhooks) | Organizer → Conference page | `src/app/conference/GuestIntake.tsx` |
| Team with Hairline team-members; chair handover behind sudo-gate | Organizer → Conference page | `src/app/conference/PageAdmin.tsx` |
| Drawn chair signatures in the letterhead | Organizer → Edition settings | `src/preview/organizer/OrganizerPages.tsx` |
| Guest papers on the researcher's Papers page | Research → Papers | `src/app/public/MyHostedPapers.tsx` |
| FAQ and "Help run it" on the conference page | `/c/$slug` | `src/app/conference/ConferencePage.tsx` |

Production problems handled here: P1 (one link window, stated as a day), P3 (no invented billing city or PIN), P4 (one certificate page, old links redirect), P5 (fictional sample names). P2, P6 and P7 are server work for when real data is wired.
