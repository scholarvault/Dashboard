<p align="center">
  <img src="public/og-image.jpg" alt="ScholarVault: your research, connected" width="100%">
</p>

<h1 align="center">ScholarVault Dashboard</h1>

<p align="center">
  <b>Trust, check, attend.</b><br>
  One workspace for researchers, reviewers and conference organizers: find a conference, check it's real,<br>
  send your paper, follow it to its certificate, and run the whole conference end to end.
</p>

<p align="center">
  <img alt="Runs on Cloudflare Workers" src="https://img.shields.io/badge/runs%20on-Cloudflare%20Workers-F38020?logo=cloudflare&logoColor=white">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white">
  <img alt="Supabase" src="https://img.shields.io/badge/data-Supabase-3FCF8E?logo=supabase&logoColor=white">
  <img alt="AI by Sarvam" src="https://img.shields.io/badge/AI-Sarvam-1b1a17">
  <img alt="Installable PWA" src="https://img.shields.io/badge/PWA-installable-5A0FC8">
</p>

---

## What it does

<table>
<tr>
<td width="33%" valign="top">

### 🎓 Research
- **Conference audit**: ask *"Is ICCIT 2026 genuine?"* by name or link. A verdict in plain words, five areas, who runs it, the site's real age.
- **Ask AI** that answers with cards and cites its sources, in Indian languages and by voice.
- **My papers → certificate**: every submission, revision and certificate in one place.
- **Integrity check** and **Citation audit** on your own drafts.
- **Research Vault**, **CV**, **Showcase**, **ORCID** numbers.

</td>
<td width="33%" valign="top">

### 🧐 Review
- Assignments, due dates and conflicts of interest.
- A review desk that saves as you write.
- Rate how conferences treat reviewers. Anonymous; only averages of five or more are shown.

</td>
<td width="33%" valign="top">

### 🏛️ Organize
- Calls, abstracts, screening and reviewers.
- Acceptance letters from the conference's own details.
- Registrations, QuickPay links, invoices, and a ledger matched with Federal Bank.
- The Virtual Stage, WhatsApp, and certificates that anyone can verify.

</td>
</tr>
</table>

### The conference audit

```
 "Is ICCIT 2026 genuine?"
        │
        ▼
 finds the official site ─► reads it now (21 private checks) ─► five areas in plain words
        │                                                        │
        ▼                                                        ▼
 real domain age · who runs it · scam reports        Looks genuine · Be careful · Don't pay or submit
        │
        ▼
 Ask a reviewer · Download the evidence PDF · Report a scam · Watch it weekly
```

The detailed rules stay private, so a predatory site can't learn which one it broke. A site on the watch list always says **Don't pay**, and the score always sits inside its verdict.

### Plans

| | Free | Gold |
|---|---|---|
| Ask AI credits | 100 a month | 1,000 a month |
| Conference audits | 3 a month | Unlimited |
| Evidence PDF, watch alerts, human reviewer | — | ✓ |
| Integrity check | First part of a paper | Full paper |
| Research Vault | 200 MB | 500 MB |

---

## Built with

| Layer | What |
|---|---|
| App | React 19, TanStack Router and Query, Tailwind CSS 4, Motion |
| UI | coss ui (Base UI) and our own Hairline components, in a cream-and-ink brand with Inter and Geist Mono |
| API | [Hono](https://hono.dev) on a Cloudflare Worker (`/api/*`), with a weekly cron for watched conferences |
| Data | Supabase (Postgres and Storage), shared with the ScholarVault production app |
| Sign-in | Clerk |
| AI | Sarvam models only; Firecrawl for reading websites; OpenAlex, Crossref and Retraction Watch for papers |
| Payments | Dodo Payments (Gold), Federal Bank Omniware (conference fees and QuickPay) |
| Video | Cloudflare RealtimeKit |
| App shell | Installable PWA with web push |

## Project layout

```
src/
  app/            pages: router, shell, research, organizer, review, conference, public records …
  chat/           Ask AI: live answers, cards (audit-card.tsx), attachments, voice
  components/     ui/ (coss), hairline/ (our components), fx/ (seasonal looks)
  widgets/        Home board widgets
worker/
  index.ts        API routes, sign-in, the scheduled job
  audit/          conference audit: engine, upgraded layer, routes, weekly watch
  prod/           routes ported from the production app (conferences, letters, payments)
  ai.ts           Ask AI: models, tools, cards
supabase/migrations/   additive SQL (new tables only)
public/           icons, manifest, service worker, install story
```

## Run it locally

```bash
pnpm install
pnpm dev          # app and Worker together on http://localhost:5000
pnpm build        # type-check and production build
pnpm lint
```

Settings live in `.env.local`, which is never committed. Locally, `VITE_SIGN_IN=off` with `LOCAL_USER_ID` lets you try the app as one account without signing in. That only works on `localhost`.

## Settings

The Worker reads these as **Cloudflare secrets** (names only; values are never committed):

| Needed | Names |
|---|---|
| **Essential** | `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `CLERK_SECRET_KEY`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` |
| Ask AI and the audit | `SARVAM_API_KEY`, `FIRECRAWL_API_KEY` |
| Platform admin | `PLATFORM_ADMIN_EMAILS` |
| Payments | `DODO_*`, `FEDERAL_OMNIWARE_*` |
| Email, push, video, WhatsApp | `RESEND_API_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `REALTIMEKIT_APP_ID`, `CLOUDFLARE_API_TOKEN`, `EVOLUTION_*` |

The build also needs `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` as a **build variable**, because the sign-in screen is built into the app.

## Release

GitHub Actions builds; Cloudflare only receives the finished Worker (`.github/workflows/`).

```
work on preview ──► GitHub: typecheck + lint ║ build + publish preview
                       └─► https://preview.app.scholarvault.in   (test here)
merge preview → main ──► GitHub: typecheck + lint ──► deploy
                       └─► https://dashboard.thescholarvault.workers.dev           (live)
```

| | What happens |
|---|---|
| Push to `preview` | Typecheck and lint run beside the build; the preview link updates in about a minute |
| Pull request | Its own preview link (`pr-<n>-dashboard…`), posted on the pull request |
| Merge to `main` | Deploys to the live site only if typecheck and lint passed |
| **Rollout or rollback** (Actions tab) | Send 10%, 50% or 100% of visitors to a new version, or go back to the previous version at once |
| `.md` changes alone | No build |

GitHub needs one secret, `CLOUDFLARE_API_TOKEN` (Cloudflare → My Profile → API Tokens → *Edit Cloudflare Workers*), and two variables, `CLOUDFLARE_ACCOUNT_ID` and `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`. The Worker's own settings (Supabase, Clerk, AI keys) are Cloudflare secrets: `pnpm deploy:secrets`, then `npx wrangler secret bulk .env.deploy-secrets.json --name dashboard`.

## Workspace grants and checkout recovery

- `/api/me` resolves account-specific workspace grants from active memberships, verified invitations and the latest reviewed access application. Research is available by default. The Worker enforces the same permission for conference creation; Clerk's platform admin allowlist remains separate. Completed review history stays available as records but is not alone a live Review grant.
- Organizer Inbox includes an admin-only access application review panel. Existing conference memberships are not rewritten when an application is approved or withdrawn.
- Organizer Money → Checkout attempts separates Dodo-verified Gold/AI-credit sessions from old `payment_attempts` click-only history. A checkout must be recorded before its provider URL is returned. Paid status is telemetry; the existing payment fulfillment handlers remain responsible for Gold and credit grants.
- **Before deploying the recovery feature:** review and apply `supabase/migrations/pending/20261225_billing_checkout_recovery.sql` to the intended database. It creates an additive, service-role-only ledger, notification claims and preferences. Until that migration exists, new checkout sessions fail closed. Do not apply against the shared production project during local/preview testing.
- A 15-minute status reconciliation checks Dodo sessions after at least one hour. The weekly conference audit still runs on its own cron. `DODO_CHECKOUT_RECOVERY_ENABLED=true` enables notices; `DODO_CHECKOUT_RECOVERY_EMAIL_ENABLED=true` separately enables a single optional Resend email. Both default off, and notices/emails are forbidden for test-mode or non-production-origin sessions even if enabled. Do not turn on Dodo's own recovery email sequence in parallel.
- Run `node scripts/test-workspace-access.mjs`, `node scripts/test-workspace-applications.mjs`, `node scripts/test-checkout-recovery.mjs` and the guarded `scripts/test-checkout-recovery-schema.sql` fixture on a fresh isolated PostgreSQL test database. The original Dodo live Gold receiver and existing credit settlement stay untouched; test entitlement fulfillment separately before any paid launch.

## Data and privacy

- The database is shared with the production app. Migrations here only **add** tables; nothing is deleted.
- Deleting an account files a request that the team completes within 30 days.
- Personal details, participant documents and `.env*` files are never committed.

---

<p align="center"><sub>© 2026 ScholarVault. All rights reserved. What changed, release by release: <a href="CHANGELOG.md">CHANGELOG.md</a></sub></p>


### Preview routing

The Cloudflare Worker `scholarvault-preview-router` (source in `scripts/preview-router.mjs`) handles only `preview.app.scholarvault.in/*`. It forwards to the GitHub preview alias `preview-dashboard.thescholarvault.workers.dev`. Keep the underlying dashboard custom domain for DNS and TLS. Each preview push updates the alias automatically. Pull requests have separate aliases. The router is deployed independently and has no secrets or schedules.

To check a release, compare the index script URL on both preview hosts. Removing the preview router route restores the underlying dashboard deployment, which serves the live build. Preview versions share Worker resources, so avoid real customer transactions during tests.
