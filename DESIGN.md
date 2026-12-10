# DESIGN.md: read this before building any UI

This is the first stop for every screen, block or button in ScholarVault Next.
Before writing UI, go through the steps below in order. Name the library and
component you chose in the report.

1. **Brand rules** (section 1). They are not negotiable.
2. **Hairline first** (section 2). It is already in `src/components/hairline`
   and matches the brand.
3. **Browse the sources** (section 3). Open the relevant site in the browser
   and look for something newer or better. Port it to the brand. Never paste
   it in as is.
4. **Skills** (section 4). Use them for diagrams, data, taste checks and demo
   motion.
5. **Where things go** (section 5). This is the map of which component serves
   which ScholarVault screen. Update it when you add one.

Last surveyed: 6 Dec 2026.

---

## 1. Brand rules

- Cream and ink, Inter (Geist Mono for numbers and references). Use amber
  sparingly. No serif, no italics.
- Motion has a purpose: arrive, confirm, hand off. Everything honours
  `prefers-reduced-motion`. Never block an action on an animation: the
  preview pane pauses rAF and CSS animation, so race the animation against a
  timer.
- Sound is **off by default**, opt-in in Settings, and never the only signal.
- Never invent numbers. Mark sample data "Sample". Never claim unbuilt
  features. No "Scopus/Turnitin alternative" wording.
- Never copy a live page or dialog structure. Design fresh.
- Ask before replacing logos or brand assets.
- No heavy 3D (three.js, WebGL) on core flows. Allow it only on celebration
  moments, lazy-loaded, with a static fallback.
- Licence check before porting: MIT or free tiers only. Paid or "Pro" items
  are references for ideas, not code to copy.

## 2. Hairline: the house library (installed)

Path: `src/components/hairline/*`. The most useful pieces for product flows:

| Need | Component |
|---|---|
| Async button with idle, pending, success and error states | `status-button` |
| Danger actions | `hold-to-confirm`, `confirm-action`, `delete-undo` (`foldAway` / `unfold`) |
| Step-up verification | `sudo-gate` |
| Toasts | `toast-stack` (`toast()`, actions, promise) |
| Notifications | `notification-bell`, `notification-inbox` |
| "Done" on a record | `stamp` (Verified, Revoked, Replaced) |
| Image arriving | `film-develop`, `image-arrival` |
| Signing | `signature-pad` |
| Tracking a thing through stages | `order-status`, `stage-timeline`, `timeline`, `steps` |
| Version history | `changelog-timeline` |
| Comments anchored to text | `doc-comments` |
| Approve or deny a request | `approval-card` |
| Files | `drop-zone`, `drop-zone-membrane`, `attachment-chip` |
| QR codes and copying | `live-qr`, `copy-button` |
| Numbers | `number-roll`, `metric-bento`, `stats-band`, `sparkline`, `trend-chart` |
| Forms | `steps-form`, `field`, `tag-input`, `combobox`, `verify-code`, `phone-input`, `currency-input`, `timezone-picker`, `weekly-hours` |
| Choices and inputs (Dec 2026) | `radio-group` (cards with an aside), `checkbox` (label + description), `slider` (formatted value), `color-picker` + `color-picker-color` (swatches), `inline-edit`, `date-picker`, `stepper-input`, `expanding-button-group`, `input`, `textarea` (auto-grow), `select` |
| First run (8 Dec 2026) | `tour-line` (product tour: one hairline frame glides from target to target, the page stays usable), `onboarding-checklist` (ring + tasks; folded, it works as a nudge), `steps-form` (the welcome), `avatar-cropper` (the photo field grows into the crop), `shortcut-sheet` (keyboard shortcuts, inline or as a dialog) |
| Team and admin | `team-members`, `domain-connect`, `webhooks`, `csv-import` |
| Rating and help | `feedback`, `faq-accordion`, `empty-state`, `not-found` |
| Sounds | `ui-sounds` (`playSound`: fold, unfold, drop, tick, pop, success, error) |
| Plans and usage (Dec 2026) | `subscription` (no card; pause and cancel throw "Payments are off"), `pricing-plans`, `pricing-toggle`, `usage-meter`, `usage-limits`, `spending-ring`, `compare-bars` |

**Rich text.** `src/components/doc/rich-text.tsx` (`RichText`): Tiptap 3 (`@tiptap/react`, `starter-kit`, `extensions`). Bold, italic, underline, link popover, bullet and numbered lists, undo, a word count against a target. Only marks a document can print. The value is HTML; `src/lib/rich.ts` (`parseRich`) is the only way it is read, so preview, Word, LaTeX and plain text all see the same blocks and nothing else in the HTML renders. Use it for any writing a document will print; use `textarea` for plain notes.

Base primitives are coss ui (`src/components/ui`) on Base UI. Motion is
installed (`motion` 15, `import { motion } from "motion/react"`).

**Other sources, copied in and adapted (all MIT or free tiers):**

- `src/components/bencho/`: bencho.dev Stacked bars, Context meter, Slide to confirm. framer-motion imports became `motion/react`; `bencho-tokens.css` maps `--bencho-*` to our tokens (light and dark). Use `colour="Mono"`.
- `src/components/boardui/`: BoardUI Stat cards (sparkline and footer looks) and Progress, ported to our tokens. BoardUI's own install needs its `globals.css`, React Aria and Remix icons, which would overwrite our tokens, so do not run `npx boardui add` here; port the file instead. Keyframes `bui-progress-sweep` and `.bui-number-fade` are at the end of `index.css`.
- `src/components/magicui/border-beam.tsx` (Magic UI) and `src/components/reactbits/count-up.tsx` (React Bits Count Up), unchanged.
- `src/components/fx/`: our own Scratch card, Cipher text and Member card (React Bits Pro has these behind a paywall; we built ours).
- `src/lib/drag-scroll.ts`: a mouse drag scrolls any horizontal strip (installed in `main.tsx`); `[data-no-drag]` opts out.

**Traps.** `stamp`'s `size` is a scale factor (1 = full size), not pixels: `size={58}` builds canvases thousands of pixels wide and freezes the tab. `data-table` renders row details ahead of time, so anything heavy in `renderDetail` runs for every row. Its rows are memoised and an open detail is drawn with the previous render's `renderDetail` closure, so detail content must read its data from the row object (put it on the row, as Abstracts does with `desk`), not from outer state, or it shows the last state. `stepper-input`'s `label` is screen-reader only: add a visible label above it in forms. `steps-form` inside a coss `DialogPopup`: don't add your own close button, the popup already has one.

**Local patches to Hairline.** Keep these if a component is re-added with `--overwrite`.
- `announcement-pill.tsx` slides its card to stay 16px inside the screen when the pill isn't centred (upstream centres it on the pill).
- `data-table.tsx` indents an open row's detail by 52px (to line up past the checkbox) only from `sm` up; on a phone the card has no checkbox column, and the indent cost the detail a seventh of the screen.
- `data-table.tsx` takes `defaultOpen` (row ids whose detail starts open); Abstracts uses it so the first paper's desk shows without hunting for the chevron.
- `task-progress.tsx` adds `min-w-0` to each phase label so long names truncate instead of widening the card past a phone screen.
- `number-roll.tsx` adds `overflow-clip` to each digit (upstream uses only `clip-path`). The hidden 0–9 strip otherwise counts as content, so any scrolling box holding a rolling number, such as the notification inbox's "2 hours ago", grows a scrollbar for empty space.
- `tour-line.tsx` takes `side: "right"` on a step: the card sits beside the target when there's room, so on sidebar rows it doesn't cover the next row the tour is about to show (upstream only places it below or above).

**Menus.** A menu row closes the phone drawer after it's picked unless it has `keepOpen: true` (`menu-list.tsx`); only rows with a next step there (the theme toggle) keep it open.

## 3. Sources to browse (open in the browser and look for new items)

### React component libraries

| Source | What it's good for | Install | Licence |
|---|---|---|---|
| Hairline UI (hairlineui.com/ui) | Micro-interactions, the house style | already in repo | MIT |
| coss ui (coss.com/ui) | Base primitives for the dashboard | already in repo | MIT |
| **bencho.dev/blocks** | 43 interactive React blocks: Toast stack (hover fan-out; peek, gap and corner props), Signature pad (velocity ink, stroke-by-stroke rewind), Slide to confirm, One-time code, Rolling counter, Like, Emoji reactions, Image compare, Time scrubber, Checklist, Step player, Folding bill, Card swap, Tilt card, Pull to refresh, Magnifying dock, Liquid toggle | copy source from the block page | MIT ("Free under MIT") |
| **bencho.dev/sounds** | 182 UI sounds in 8 groups: Selection (Tick, Latch, Check…), Feedback (Paid, Copied, Locked, Landed…), Notifications (Chime, Bell, Pip, Marimba…), System, Movement (Card flip, Card place…), Navigation, Actions (Shutter, Print, Trash, Stamp-like Thump…), Progress (Fill, Rise, Odometer…) | from the site; check /licence before shipping files | check /licence |
| **React Bits** (reactbits.dev) | Text animations (Count Up, Blur Text, Decrypted Text, Shiny Text, Split Text), animations (Animated Content, Fade Content, Gradual Blur, Star Border, Glare Hover, Magnet, Click Spark, Noise), components (Lanyard 3D badge, Holo Card, Profile Card, Tilted Card, Spotlight Card, Border Glow, Folder, Stack, Stepper, Counter, Animated List, Dock), micro-interactions (Tear Ticket, Flip Card, Hold Button, Slide Commit, Spring Check, Swipe Toast, Bell Toggle, Status Mark, Peek Rating, Shredder, Paper Crumple), plus 46 backgrounds | `npx shadcn@latest add @react-bits/<Name>-TS-TW` | Source you own; check Pro items |
| **Animate UI** (animate-ui.com) | Motion on top of shadcn primitives: Switch, Tabs, Accordion, Checkbox, Radio, Sliding Number, Toast, Progress, Save button, Bell icon, animated icons | `npx @animate-ui/cli@latest animate all` rewrites shadcn imports; agent skill: `npx skills add imskyleen/animate-ui` | check GitHub (imskyleen/animate-ui) |
| **affectUI** (affectui.com) | 288 items for AI and SaaS: Approval Card, Decision Inbox, Review Center, Comment Thread, Change Summary, Diff Timeline, Notification Stack, Progress Tracker, Setup Guide, Cited Answer, Agent Recap | shadcn CLI or MCP; one `.tsx` per item, no deps | 75 free (MIT), the rest Pro ($249+) |
| **BoardUI** (boardui.com/components) | 105 dashboard pieces in React and Tailwind: Notification Center, Settings Modal, Stat Cards, Data Grid, Toast, Token Input, Tree View, Drawer, plus charts and templates | `npx boardui add` | Many Pro; free ones vary |
| **Motion** (motion.dev) | The animation engine: `layout`, `layoutId` shared transitions, `AnimatePresence`, `whileHover` and `whileTap`, `drag`, `useSpring`, `useScroll`, SVG `pathLength` | installed | Free core; Motion+ is paid (examples, Studio) |
| Magic UI (magicui.design) | 150+ animated components; Progressive Blur is a favourite | shadcn registry | MIT |
| Cult UI (cult-ui.com) | Expressive components | shadcn registry | MIT |
| Origin UI (originui.com) | Large, calm, consistent set | copy | MIT |
| Kokonut UI (kokonutui.com) | Components | copy | MIT |
| Motion Primitives (motion-primitives.com) | Transitions, reveals, gestures | copy | MIT |
| Aceternity UI (ui.aceternity.com) | Hero and background effects | copy | Free + paid |
| 21st.dev | Aggregator across registries (has an MCP) | registry | varies |
| Tremor (tremor.so) | Charts, dashboard blocks | npm | Apache-2.0 |
| beUI, Wensity, Avara UI | Newer MIT sets | copy | MIT |

### Static HTML (no React)

DaisyUI, Flowbite, HyperUI, Preline. Port React-only behaviour to vanilla
CSS and JS.

## 4. Skills and design tools

| Tool | Use it for | How |
|---|---|---|
| **Taste Skill** (tasteskill.dev) | Taste rules for HTML and new pages, then browser self-checks at 1440, 768 and 390 px | `npx skills add Leonxlnx/taste-skill` (MIT, Node 22+). Not installed yet; ask first |
| **Stageshow** (benji.org/stageshow) | Animated "faux UI" product demos for landing and feature pages: windows, phones, cursors, number roll | `npx skills add benjitaylor/skills --skill stageshow`. Not installed yet; ask first |
| **Collective Brain skills** (collectivebrain.de/en/skills) | A catalogue of 127 skills. Relevant ones: Emil Design Eng, Review Animations, Apple Design, Animation Vocabulary, Animate, Accessibility Review, Design Critique, Pick UI Library, Web Perf | per skill |
| **Anatomy** (skills.wheresryan.sh/anatomy) | Explorable, labelled isometric figures for explainers and product pages | skill |
| **OpenNapkinAI** (github.com/genaiwithshubham/opennapkinai) | One hand-drawn SmartArt visual per text block | skill |
| **diagram-design** (installed) | Branded diagrams: state machines, flows, journeys | `~/.claude/skills/diagram-design` |
| **dataviz** (installed) | Charts, stat tiles, KPI rows | skill |
| **frontend-design** / **hallmark** (installed) | New pages that look designed, not generated | skill |
| Motion AI kit | The `/motion` agent skill | `npx motion-ai` (MIT). Not installed yet; ask first |

## 5. Where things go in ScholarVault

| Screen or moment | Use | Source |
|---|---|---|
| Any async button (Submit, Resubmit, Send, Save, Issue) | `status-button` | Hairline |
| Pay, withdraw a paper, revoke a certificate | `hold-to-confirm` + `sudo-gate`; Slide to confirm on phones | Hairline, bencho |
| Every in-app notification | **Built:** `FlowBell` (`notification-inbox`) in the page header and `FlowToasts` (`toast-stack`, above the phone dock) in `src/app/flow/FlowLayer.tsx` | Hairline |
| Optional sounds | **Built:** `src/app/flow/sound.ts` (`ui-sounds` plus a WebAudio chime). Off by default; Settings → Sounds turns them on and plays each one | Hairline |
| Paper page: where it stands | `order-status`-style tracker (sent, first check, review, decision, camera-ready, registered) | Hairline |
| Paper versions (v1, v2 revised) | **Built:** `YourPaper` in `src/app/flow/PaperWork.tsx`: the current file up top, earlier versions below; organizers switch v1/v2 in Screening | Hairline, Motion |
| Organizer's correction notes | **Built:** `RevisionTask`: one note per line from the organizer, the author ticks each and can reply, then drops the new file (`drop-zone-membrane`) and sends (`status-button`). Next: `doc-comments` anchored to the PDF | Hairline |
| Certificate card on the dashboard | **Built:** `MiniCertificate` + `CertificateCard` in `src/app/flow/MyCertificates.tsx`: Download, Share (LinkedIn, X, WhatsApp, Facebook, Email, copy, `live-qr`), Verify, Request a correction | Hairline |
| Certificate "just issued" moment | **Built:** Holo Card (`src/components/reactbits/holo-card.tsx`) with the drawn certificate on the front and its QR on the back (`src/app/flow/certificate-art.ts`). Shown once per certificate. Lanyard not used: it needs three.js and a 3D model, too heavy for one moment | React Bits |
| Signing certificates (chairs) | Organizer side, in the certificate letterhead editor where chairs sign. `signature-pad` already has velocity ink and stroke rewind | Hairline |
| Verify page | `stamp`, `live-qr`, `copy-button`, `film-develop` (`.sv-develop`) | Hairline |
| Correction request (author → organizer) | **Built:** `CorrectionForm` (field chips, now vs should read, live preview with the changes marked, proof file) and `CorrectionsQueue` (`src/app/flow/CorrectionsQueue.tsx`: Now and After side by side, re-issue from the template or an uploaded file behind `sudo-gate`, or decline with an answer) | Hairline |
| Numbers on Home | `number-roll`, Count Up | Hairline, React Bits |
| Organizer shell | **Built (7 Dec 2026):** Overview (every conference) and each conference's Home (board arranged by phase). Switcher and Ctrl+K search-with-answers are `command-palette` (`src/app/organizer/OrganizerLayer.tsx`); New conference is a coss Dialog with Hairline `input`, `radio-group` cards and `date-picker`. Messages, Virtual Stage and Connectors sit above the conference, not inside it. No AI chat for organizers | Hairline, coss |
| Virtual Stage room | **Built and tried in a test meeting (8 Dec 2026):** `/meet/$room` (`src/app/stage/StageRoom.tsx`). Sign in with the app's `AuthCard` (signed out), then our green room (with backgrounds, `Backgrounds.tsx`), waiting room and live room composed from RealtimeKit UI Kit parts (`RtkGrid`, `RtkSidebar`, toggles in a pill dock), not `RtkMeeting`. Tokens in `src/app/stage/kit/theme.ts`: ink is the UI Kit's brand colour, cream backgrounds, Inter, extra-rounded; amber is not used. Icons are Lucide, generated into `src/app/stage/kit/icon-pack.ts` by `node scripts/stage-icons.mjs`. Host controls (`HostPanel.tsx`) are our panel (lock, chat, hands, waiting room, spotlight, speaker, co-host, rename, who came); hands and reactions are ours too (`Engage.tsx`), in one dock button. Phones get a 7-button dock (device carets hidden, devices in Settings) and a More sheet. No name field or role picker: name and photo come from Clerk | RealtimeKit UI Kit, Hairline, coss |
| Haptics | **Built (8 Dec 2026):** `src/lib/haptics.ts`. Every button, link, tab and switch taps on phones (Android vibration; iPhone through a hidden native switch, Safari 18+). Success, warning and error feel different (toasts, Hold to confirm, ConfirmAction); swipes, the dock lens and lifting a board card tick. `data-haptic` changes or turns it off per element. Settings › Display › No vibration | own |
| Organizer Abstracts | **Built:** `src/app/organizer/abstracts/AbstractsBoard.tsx` + `ReviewDesk.tsx`: production's three steps. **1 Screening** (Pass, Ask for changes, Decline, organizer's own check). **2 Peer review**: a reviewer desk per paper: `combobox` picks a reviewer (load, tracks, conflicts) or invites by email, `date-picker` sets the review due date, assigned list with Remind/Remove; an AI committee lane (three agents and a consensus via `task-progress`) whose feedback can be copied to the decision. **3 Decision**: two panels (side by side from `lg`, evidence first on phones). Reviews: every reviewer and the AI with recommendation, score and comment, all scores on one 1–5 line, Add to note per source. Your decision: `segmented-control` verdict (Accept / Ask for revision / Reject, "Revise" on phones), a suggestion that names its source ("2 reviewers and the AI review lean towards…", with Use that), the note to the author labelled by source, and Confirm and send (off until the note has text). Adding feedback never changes the verdict. The list's Score is the same average the desk shows (`deskScore`). Every desk opens with the paper's panel (`PaperBar.tsx`), built from Hairline parts, not production's button row: `steps` shows where the paper is (Screening, Peer review, Decision, Accepted; "Step 2 of 4" on phones); an `expanding-button-group` holds the tools (Copy tracker, the public `/p/<reference>` page, Abstract PDF, Emails (opens Messages → Email log filtered to the paper), Resend confirmation with an ask-first confirm, and Resend acceptance or revision after a decision), resting on Copy tracker so the labels are discoverable; no email capsule (removed 7 Dec: emails live in Messages → Email log, bounces and letter downloads reach the Inbox); the fee-waiver tile shows the evidence as check chips (applied on the form, student, ROR institution and country, World Bank income class; dashed when missing), the reason, then 50% concession, `hold-to-confirm` "Hold to waive 100%" and Dismiss; once granted the code with `copy-button`, redeemed or not, and a `confirm-action` Resend (rules in `grant.ts`); on accepted papers a second `status-capsule` is the acceptance letter (Downloaded date or Not downloaded, PDF or Resend). The capsules use a brand light (`PAPER_LIGHT`: cream core, faint amber rim), not Hairline's default azure, and sit beside the waiver tile from `lg` (the waiver alone takes half the width). Keep capsule titles and action labels short: the capsule stacks its hidden action in the same cell as View, so a long label steals the title's width on phones. **Accepted** shows who has downloaded the letter and who has registered; the acceptance email already carries the letter, so its bulk action is Resend acceptance, not Send letters. Rows are Hairline `data-table` (cards on phones, bulk Run AI review and Remind); Acceptance letter opens in a coss Sheet. Never reuse `EditionWorkspace`: it is the old production layout | Hairline, coss |
| Organizer Registrations | **Built:** `src/app/organizer/registrations/RegistrationsBoard.tsx`: money card (`number-roll`, `sparkline`), `donut-chart` by category, wires as `approval-card`s, roster `data-table` with a tap-through On the day control (Check in → Attended → Presented) | Hairline, Motion |
| Organizer People and programme | **Built:** `src/app/organizer/people/PeopleBoard.tsx` + `PersonForm.tsx`: Add a speaker / Add a member opens a 3-step `steps-form` in a coss Dialog (Who: photo, ORCID iD with check digit and Fill from ORCID, name, email, phone; Role: designation, institution, then topic and talk type, or expertise, years and country; Site: biography, LinkedIn and status) with a live site card beside it. Site status per person: Invited (on the site as a proposed session), Confirmed (on the site as confirmed), Hidden (kept off), set from a `pill-select` on each row and filterable. `sortable-list` beside a live site preview (motion layout); programme as `kanban-board` by conference day | Hairline, Motion, coss |
| Organizer Requests | **Built:** `src/app/organizer/requests/RequestsBoard.tsx`: one `data-table`; applications open an `approval-card`, nominations an `expanding-button-group`, enquiries a reply box | Hairline |
| Acceptance letter | **Built:** `src/app/organizer/letter/` (route `letter`, under Abstracts): Base UI Accordion of settings beside live A4 pages; Online gets 1 page, in person and hybrid add the visa page; chairs sign by Draw (`signature-pad`), Upload or Type; SVG seal presets or an uploaded seal; static QR from `live-qr-encode` | Hairline, Base UI |
| Certificates, Issued | **Built:** `src/app/organizer/certificates/IssuedBoard.tsx`: production's two steps (confirm the evidence, then upload and publish). `donut-chart` gauge and counts; roster `data-table` mixing registrations (Paid, Here, Talk) and invited roles (role status and eligibility `pill-select`s, one-time claim link); Add a recipient who did not register. Each certificate is a card with `stamp` and Verify, PDF, Resend, Revoke (reason) and Reissue (reason, title, new PDF; the old one is superseded). Publisher sheet: type, role, title, `drop-zone` PDF of 10 MB at most, preview, confirm | Hairline, coss |
| Conference settings | **Built:** `src/app/organizer/settings/ConferenceSettings.tsx`: a control panel (group list with summaries and warning dots; a drill-in list on phones), a draft with a floating save bar. `date-picker` and a proportional date rail with Today, `currency-input` fees with a live early bird price, `tag-input` tracks with an "authors see" preview, `team-members`, `hold-to-confirm` for close, offline and archive. The delegate check reuses `Health`. Embed script stays in the Connections tab | Hairline |
| Connectors, two levels | **Built:** accounts are connected once (organizer Connectors page); each conference picks what it uses in Conference settings → Connections (sender, gateways, its site's forms and analytics) | coss |
| Toggles, tabs, accordions | Animate UI motion on the coss primitives | Animate UI |
| Landing and feature demos | Stageshow faux UI; Anatomy figures | skills |
| Diagrams in docs | diagram-design | skill |

### The sample flow (how the pieces connect)

All of it runs on the sample toggle and never touches Supabase. One shared store, `src/app/flow/store.ts`, kept in localStorage (`sv:flow:v3`), so an author tab and an organizer tab see each other's steps live. `records.ts` lays those steps over the sample papers and certificates, so the public pages (`/p/…`, `/v/…`) show them too. Settings → Sample → Reset puts it back to the start (flow, profile, Showcase, CV and manuscript together).

Every notice has a `side` (author, organizer or platform), so one action lands in more than one place. The store calls a page should use, not hand-built notices:

| Call | What it does | Who hears |
|---|---|---|
| `writeToOrganizers(ref, topic, text, edition)` | A question about one paper (Papers → Write to the organizers) | organizer inbox; author gets a receipt |
| `sendRevision(ref, file)` | The revised file, with its SHA-256 and a note. Paper goes to revised, the author's "changes needed" notice is archived | organizer inbox; Papers and Vault history |
| `askTeam({topic, subject, body, ref?})` | A request to the ScholarVault team. Topics: `help`, `bug`, `idea`, `expert_review` (Conference check), `evidence` (Showcase). `ref: "numbers"` marks a wrong-match report from Research in numbers | platform side; author receipt; thread on Help and feedback |
| `teamRequests(state)` | Every request with its status and answer (sample answers seeded) | read by Help and feedback |
| `checkFinished(title, body, href, ref?)` | A long check is done (Conference check, Citation audit, Integrity) | author inbox and bell |
| `systemNote(kind, title, body, href?)` | Anything else the app tells the author (profile saved, a number changed) | author inbox |
| `saveCall(id, name, closes)` / `unsaveCall(id)` | Saved calls for papers (My conferences) | My conferences, home widget |

| `answerTeam(id, answer)` | The team answers (Team console). The request closes, the team's notice loses its action | author inbox ("The ScholarVault team answered: …") |

**Team console (sample):** `/team`, `src/app/team/TeamConsole.tsx`. Open requests first, an answer box per request. No sign-in yet; with real data on it needs the team's own sign-in, a `team_requests` table and the answer emailed through the Worker.

## 6. Researcher workspace (built, Dec 2026)

Every page: sample data behind the demo toggle (`useDemo()`), an empty state when it's off, phone and desktop, light and dark. Wired in `src/app/pages.tsx`; `help`, `new`, `profile` and `settings` are wired for all three roles.

| Page (id) | File | What makes it work |
|---|---|---|
| Inbox (`inbox`) | `src/app/inbox/ResearcherInbox.tsx` | Needs you / news / archived, filtered by source; every notice links to where you act |
| My conferences (`conferences`) | `src/app/conferences/MyConferences.tsx` | Deadlines, saved calls, each edition's journey |
| Papers (`papers`) | `src/app/papers/MyPapers.tsx` | Grouped by who acts next; revision task; write to the organizers |
| Certificates (`certificates`) | `src/app/flow/MyCertificates.tsx` | Compact shelf, share, verify, request a correction |
| Conference check (`venue`) | `src/app/tools/ConferenceCheck.tsx` | Public evidence with sources; `?report=` opens a saved report; expert review via `askTeam` |
| Citation audit (`cite`) | `src/app/tools/CitationAudit.tsx` | Retracted, unresolved and mismatched references |
| Integrity check (`integrity`) | `src/app/tools/IntegrityCheck.tsx` | References, risky sources, repeats inside your own draft. Not a similarity score |
| Manuscript Studio (`studio`) | `src/app/tools/ManuscriptStudio.tsx`, `src/app/ms/ms.ts` | Formats and article kinds set the section order; sections you wrote are kept when a shape drops them; checks; export to Word, LaTeX, PDF; `sv:ms:v1` |
| Citation map (`map`) | `src/app/tools/CitationMap.tsx` | A paper's neighbours over time |
| Abstract polish (`polish`) | `src/app/tools/AbstractPolish.tsx` | Change by change, accept or leave |
| Academic CV (`cv`) | `src/app/tools/AcademicCV.tsx`, `src/app/cv/*` | Master profile, versions by purpose, templates, rich-text summary and per-line details, checks against a target, Word (`lib/docx.ts`), LaTeX, PDF (`components/doc/paged.tsx`), share link with expiry (`/cv/$slug`); `sv:cv:v1` |
| Research in numbers (`numbers`) | `src/app/tools/ResearchNumbers.tsx` | Papers, citations, h, i10 from works you confirm (switch each); h-index staircase; other sources' counts and why they differ; UGC CAS estimate with the working (production's `calculateUgcTable2Score` rules) |
| Showcase (`showcase`) | `src/app/research/ShowcasePage.tsx` | Shelf of three; each item marked issued / checked / evidence / your word; `sv:showcase:v1`. Public page (sample) at `/s/$slug` (`src/app/public/PublicShowcase.tsx`, `publicShowcase()`), linked from Share it |
| Research Vault (`vault`) | `src/app/research/VaultPage.tsx` | Drafts, sent copies, references, data, saved checks; real SHA-256 on upload (session only); send a revision straight to the organizers. 500 MB, 50 MB a file (production's `research-vault` bucket) |
| Help and feedback (`help`) | `src/app/help/HelpPage.tsx` | Ask the team; every request and its answer; notices from the team; quick answers |
| What's new (`new`) | `src/app/help/WhatsNewPage.tsx` | Only what's built. Bump an entry and the sidebar dot comes back (`sv:new:seen`) |
| Profile (`profile`) | `src/app/profile/ProfilePage.tsx`, `ProfileCard.tsx`, `profile.ts` | Profile only; app preferences are in Settings. Card on top laid out like BoardUI's AI Profile template (BoardUI Pro, so our own build): contour cover drawn from the name, photo, Share (`copy-button`), stat tiles, Hairline `activity-heatmap` in ink. Right column: Profile strength (`onboarding-checklist`, tasks from `onboarding.ts`) and Where it lands. Each field says who sees it; ORCID checksum; photo via `avatar-cropper` (`sv:profile-photo:v1`). `#profile-<field>` deep-links to a field. Demo data off: the account's own profile once the welcome saved one (zeros, empty year), else Set up your profile. Real data: `user_profiles` |
| First run | `src/app/onboarding/` (`FirstRun.tsx`, `Welcome.tsx`, `onboarding.ts`) | A new researcher's first visit opens the welcome: `steps-form` in a coss Dialog (You, Work, Research; skippable). Done offers the tour: `tour-line` over the sidebar (desktop), dock (phone) or menu button (tablet); steps whose target is off screen are left out, and the tour ends if its target goes. Skipped or incomplete: "Finish your profile" on Home (`onboarding-checklist` folded, Later = 3 days), waits like UpdateNotice and never sits on it. Settings → Help: Take the tour, Set up your profile, Start as a new account. `sv:onboarding:v1` |
| Settings (`settings`) | `src/app/settings/SettingsPage.tsx`, `privacy.ts`, `DeleteAccount.tsx` | Eight sections, each opens from its `#hash`; phones get a tap-in list. Account: sign-in and security rows (email, password, two-step, devices) all open Clerk; sign out. Appearance, Sounds, Notifications, Plan, Connected apps. Privacy and data: Public Showcase and search-engine switches (`sv:privacy:v1`; a private Showcase answers like a missing one, `noindex` unless allowed), download my data, cookies line (true: no trackers), ask about your data, reset the sample, Delete account (what goes, what stays and why, download first, type the email; not connected: says nothing was deleted). Help: getting started, help, what's new, `shortcut-sheet` |
| Plan and credits (`plan`) | `src/app/billing/BillingPage.tsx` | Member card under a border beam beside Hairline Subscription; stat cards; spending ring and context meter; stacked bars and compare bars; usage limits and meter; pricing plans in ₹ or $ (production's prices); slide to switch to yearly (off). One sample month (800 used of 2,000) feeds every figure. Takes no payment: Gold is paid on Dodo's checkout, never here |
| Invite a colleague (`invite`) | `src/app/refer/ReferPage.tsx`, `refer.ts` | Scratch card hides your code, then cipher text decodes it; share links; each invite's four steps; apply a code (format, used, own); `sv:refer:v1` |

**Shared data.** Venue reports and calls for papers live in `src/app/research/venues.ts` (`REPORTS`, `CALLS`, `reportFor`), read by Conference check, My conferences and the home widgets, so the names match.

**Lazy pages.** Every page in `src/app/pages.tsx` loads through `page(load, name)` (`React.lazy` + a skeleton). Add new pages the same way.

**Theme.** `src/app/theme.ts`: Light (default), Dark, or Same as device, kept in `sv:theme`. An inline script in `index.html` sets `.dark` before the first paint; the account menu toggles it and Settings picks it. Dark tokens are the `.dark` block in the CSS (paper `#151412`). Check every new page in both.

**Hints.** Rules live at the top of `src/components/hint.tsx`: words on the button first; `<Hint>` only for icon-only buttons and effects you can't see; `<HintGroup>` for a row; `<InfoTip>` for the "what is this?" a phone can reach.

**Phone drawer.** The sidebar's page column is `isolate` (`src/components/hairline/sidebar.tsx`), so a page's sticky header (z-30) can't paint over the drawer. Keep it when touching the sidebar.

**Tap targets (Hairline `/fix-mobile`).** On touch screens every control is at least 44 x 44 px; desktop (a fine pointer) keeps its size. Three tools, in this order:
- `tap` (`src/index.css`): a centred ::after hit area of max(100%, 44px), touch only, no visual change. The control must be `relative`/`absolute`/`fixed`/`sticky` and must not use ::after itself. Use it when nothing tappable sits within 22 px.
- Tight groups (toolbars, icon pairs, chip rows): grow the control a little and space it so the 44 px areas meet without overlapping, e.g. `tap relative size-7 pointer-coarse:size-9` with `pointer-coarse:gap-2` on the row (36 + 8 = 44), or `pointer-coarse:min-h-9` chips with `pointer-coarse:gap-2`.
- Stacked rows and pills inside an `overflow-x-auto` strip (which clips ::after): real height, `pointer-coarse:min-h-11` / `pointer-coarse:h-11`.
Shared pieces already done: InfoTip, `ui/button` / `select` / `toggle` / `tabs` / `segmented-control`, and Hairline `sortable-list`, `combobox`, `tag-input`, `copy-button`, `status-button`, `expanding-button-group`, `mode-switcher`, `segmented-control`, `pill-select`, `settings-form`, `approval-card`, `data-table`, `filter-bar`, `date-picker`, `confirm-action`, `webhooks`, `team-role-menu`, `onboarding-checklist`, `donut-chart`, `page-outline`, `stage-bars`, plus `RichText`'s toolbar and `ToolTabs`. Hover-only controls must also show on touch (`pointer-coarse:opacity-100`).

**Saved for later.** Work the user chose to do last (server writes, connections) is in `docs/later/`, one numbered file per task. Add new deferred work there.

**Sample honesty.** Never invent a number that reads as real; mark samples "Sample". Names and venues must match across pages (certificates, Numbers, CV, Vault, home widgets). Never claim a feature that isn't built.

