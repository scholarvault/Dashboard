# ScholarVault Next: implementation plan

The design preview was approved on 5 Dec 2026, with layout A (sidebar and board). This plan turns
the preview into the real app. The preview stays at `/preview` as the reference.

## Rules that do not change

- Storage is Supabase only. No D1, KV or R2.
- The production Supabase project (`ldoirjupetkmldibhygk`) is never written to from this project
  without your explicit approval for that change.
- Deploys are manual. Nothing here deploys on its own.
- Nothing is committed or pushed without your approval.
- Sample numbers stay marked "Sample" until a widget reads real data.

## Phase 1: the app shell (now)

| What | How |
|---|---|
| Routing | TanStack Router, code-based routes in `src/app/router.tsx` |
| Workspaces | `/research`, `/review`, `/organize`, each with `/:page` for every row in the sidebar |
| Sign-in | `/sign-in`, `/review/sign-in`, `/organize/sign-in`, `/join` (meeting guests): the four approved screens, full screen |
| Layout | Layout A: Hairline Sidebar with workspace switcher, collapsible groups, user menu |
| Pages | Home is the board. Every other row opens its designed page. A row with no page yet says so; it does not pretend |
| Preview | `/preview` keeps the whole design preview |

## Phase 2: sign-in for real (Clerk)

- `@clerk/react` in the app; the approved sign-in card drives Clerk's own sign-in object
  (email code, Google, ORCID, LinkedIn), so the design stays ours and Clerk does the work.
- The Worker checks every `/api` request with `@clerk/backend` and reads who the person is.
- Workspace access (reviewer, organizer) comes from the roles already stored in Supabase.
- Until a Clerk key is set in `.env.local`, the app runs in preview mode and says so.

## Phase 3: data (Supabase, through the Worker)

- The browser never holds the service-role key. The Worker reads Supabase and returns only what
  the signed-in person may see.
- One TanStack Query hook per widget. Each widget swaps its sample data for real data, one at a
  time, and loses its "Sample" mark when it does.
- Reads first. Writes (saving a paper, sending a decision) only after you choose where they go:
  see "Decisions needed".

## Phase 4: email (Resend) and payments

- Resend is called from the Worker only. In development, mail goes to Resend's test addresses,
  never to real people.
- Payment routes (Dodo, Omniware) keep the gateway-purity rule: no test-mode fallbacks.

## Phase 5: the AI chat

- AI SDK `streamText` on the Worker with typed tools (search papers, check a claim, verify
  citations, verify a conference, similarity scan, chart data). Each tool result renders as its
  approved component.
- Tool modes after SciSpace (deep research, systematic review, literature review) and output chips
  after Julius.

## Owed from the design phase

- Organizer setup wizard (designed fresh, not from the live seven steps).
- AI chat tool modes and a pricing comparison.
- Reviewer review form.
- Tech stack doc: Clerk, Resend, Supabase.
- Replace the AI chat empty-state sparkle icon.

## Decisions needed

1. **Which database for development.** The beta reads and writes the production Supabase
   project. Options: a separate Supabase project for development (safest), a Supabase branch of
   production, or production read-only until launch.
2. **Which Clerk instance.** The beta uses a Clerk development instance (`pk_test_…`). Reusing it
   means beta test accounts work here too.

## Quality gate, every change

1. `pnpm typecheck`
2. `pnpm build`
3. Check in the browser preview
