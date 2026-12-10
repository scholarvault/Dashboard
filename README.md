# ScholarVault Next

A new dashboard for researchers, reviewers and organizers, built fresh for Cloudflare Workers.
It is not the `D:\cloudflare-testing` app and shares none of its UI.

## Where things are

| Path | What |
|---|---|
| `CLAUDE.md`, `DESIGN.md` | Rules for building UI; brand, components and which goes where |
| `docs/` | Numbered plans and notes (`01-tech-stack.md` … `07-virtual-stage.md`); `later/` for parked work; `research/screenshots/` |
| `src/main.tsx`, `src/index.css` | Entry and design tokens: paper, ink, one accent, status colours |
| `src/app/` | The app: `router.tsx`, `AppShell.tsx`, then one folder per area (`research`, `papers`, `profile`, `settings`, `organizer`, `conference`, `review`, `stage`, …) |
| `src/app/stage/` | Virtual Stage (`/meet/$room`): see `docs/07-virtual-stage.md` for its folders |
| `src/auth/` | Sign-in card (Clerk) |
| `src/components/ui/`, `src/components/hairline/` | coss ui base controls (Base UI); Hairline AI, chart and widget components |
| `src/widgets/`, `src/chat/`, `src/shell/` | Widgets; generative chat; the three-panel desk |
| `src/preview/` | The design preview app |
| `worker/` | Hono API on the Worker (`/api/*`): `index.ts` (routes, sign-in), `stage.ts` (RealtimeKit) |
| `scripts/` | Icon generators; `deploy-secrets.mjs` |
| `tests/stage/` | Browser tests for the Virtual Stage (see its README) |

## Run it

```
pnpm install
pnpm dev        # app and Worker together (Vite picks the port; the desktop preview uses 5180)
pnpm build      # type check + production build
```

Settings come from `.env.local` (shared with the beta, git-ignored). Storage is Supabase only:
no D1, KV or R2.

## Deploy to Cloudflare (manual, run by you)

The Worker is `scholarvault-next` and serves at `https://scholarvault-next.<your-subdomain>.workers.dev`.
It reads Supabase only (no writes) and creates RealtimeKit meetings named `next:<room>`, apart
from production's rooms.

1. Sign in to Cloudflare (the saved login has expired): `npx wrangler login`
2. Build and check without uploading: `pnpm deploy:check`
3. Make the secrets file from `.env.local`: `pnpm deploy:secrets`. It takes only the 7 settings the
   Worker reads (Clerk, Supabase, RealtimeKit) and writes `.env.deploy-secrets.json`, which git ignores.
   To be host in stage rooms on the deployed copy, add your Clerk user id(s):
   `pnpm deploy:secrets user_abc123`
4. Deploy: `npx wrangler deploy --secrets-file .env.deploy-secrets.json`
5. Check: open `/api/health` on the new address. `clerk`, `supabase` and `realtimekit` should all be `true`.

Why the host list: the deployed copy signs in with Clerk's test instance (the `pk_test` key in
`.env.local`). Hosts are found in `conference_members`, whose ids are likely from production sign-in, so a
test account would otherwise join every room as audience.

Later deploys: steps 2 and 4 (secrets carry over; run step 3 again only if they change).
