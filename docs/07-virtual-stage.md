# Virtual Stage: what exists, and what we can add

Read on 7 Dec 2026, from production's source (`Scholar Vault 2`, read only),
Cloudflare's RealtimeKit docs and API reference, and a read-only check of the
RealtimeKit app with the keys in `.env.local`. Nothing was created or changed
in the Cloudflare account.

## How production works today

- Engine: Cloudflare RealtimeKit only. LiveKit was removed; the
  `stage_provider` column is still there, but every value maps to RealtimeKit.
- Token route: `src/app/api/conferences/[slug]/live/rtk-token/route.ts`. It
  finds the meeting by an exact title match (the room name) or creates it, then
  adds or refreshes the participant and returns a token. Roles map to presets:
  host, mod and pres use `webinar_presenter`; att and guest use `webinar_viewer`.
- Client: `RealtimeStage.tsx` renders RealtimeKit's own `RtkMeeting` (the whole
  hosted UI). `useRealtimeKitStage.ts` joins. `RtkDeckPlugin.tsx` adds "Present
  deck" (a PDF deck) as a RealtimeKit plugin. `OrganizerStagesHub.tsx` is the
  organizer list.
- This app (`scholarvault-next`): the organizer design (`Meetings.tsx`,
  `MeetingComposer.tsx`, the stage page) and the branded room, below.

## What the account shows (read only)

| Item | Found |
|---|---|
| Credentials | `CLOUDFLARE_ACCOUNT_ID`, `REALTIMEKIT_APP_ID`, `CLOUDFLARE_API_TOKEN` all work |
| Presets | 14, including our own `sv_stage_host`, `sv_stage_speaker`, `sv_stage_attendee`, `sv_meeting_host`, `sv_meeting_guest`. Production does not use them; it uses `webinar_presenter` / `webinar_viewer` |
| Meetings | 29, all tests ("Demo", "Office", "Test") |
| Sessions | 61, each about a minute with one person |
| Recordings | 2 |
| AI (transcripts, summaries) | Off on every meeting |
| Webhooks | None |
| Livestreams | None |

## What is already good

- One engine, with the role check on the server, so a viewer cannot publish.
- Webinar presets, so the host sees stage requests and can admit viewers.
- The PDF deck plugin: slides are shared as a deck, not a screen share.

## What RealtimeKit offers that we don't use yet

From the API (`/accounts/{id}/realtime/kit/{app}/...`) and the docs:

| Feature | How | What it gives a conference |
|---|---|---|
| Transcript and AI summary | Meeting `ai_config`, `transcribe_on_end`, `summarize_on_end`; `GET sessions/{id}/transcript`, `GET/POST sessions/{id}/summary` | Every session gets a transcript and a summary, which can feed the proceedings page, certificates ("attended 45 min") and the researcher's Vault |
| Recording | `record_on_start`, `recording_config` (watermark, file prefix, our own storage), `POST /recordings` | Replays for "Concluded" sessions, with the conference watermark |
| Livestream | `live_stream_on_start`, `POST meetings/{id}/livestreams` (RTMP) | Keynotes streamed to YouTube for people without an account |
| Chat export | `persist_chat`, `GET sessions/{id}/chat` | Q&A kept after the session; questions to the speaker afterwards |
| Polls from the server | `POST active-session/poll` | The organizer runs a poll from the dashboard, not only from inside the call |
| Moderation from the dashboard | `active-session/mute-all`, `kick`, `kick-all` | A "panic" control for the host on the organizer page |
| Attendance | `GET sessions`, `sessions/{id}/participants` (join/leave times) | Real attendance per session, for certificates and the final report |
| Webhooks | `POST /webhooks` (meeting started/ended, participant joined/left, recording ready) | The Inbox learns "recording ready", "session ended" without polling |
| Analytics | `analytics/daywise`, livestream analytics | Minutes, peak viewers per day on Home |
| SIP dial-in | `enable_sip` | A panelist with bad internet joins by phone |
| Breakout rooms | UI Kit `RtkBreakoutRoomsManager`, core API | Poster sessions, workshops |
| Hand raise, reactions, virtual background | UI Kit add-ons (`@cloudflare/realtimekit-ui-addons`) | A livelier audience without our own code |

## Making the stage look like ScholarVault

Today `RtkMeeting` draws Cloudflare's whole UI. Two steps, smallest first:

1. Theme it: `provideRtkDesignSystem()` takes the brand colours (one hex for
   brand shades), background shades, the font (Inter), border radius
   ("extra-rounded") and the light theme. That alone makes it cream and ink.
2. Compose our own layout from UI Kit parts instead of `RtkMeeting`: our header
   and side rail (Hairline), with `RtkGrid` / `RtkSpotlightGrid` for video,
   `RtkControlbar` for controls, `RtkParticipantsStageQueue` for requests,
   `RtkChat` and `RtkPolls` in our own panel, and `RtkSetupScreen` replaced by
   our green room (already designed in `MeetingComposer.tsx`).

## Built in this app (8 Dec 2026)

Step 4 below, theming plus composed components, came first, because it changes
nothing in the account until someone joins.

Files in `src/app/stage/`: `StageRoom.tsx` (the route: green room, waiting, live room, phone dock), `Lobby.tsx`, `Stage.tsx`, `Devices.tsx`, `identity.ts`; then by part: `dock/` (smart dock, hands and reactions), `host/` (host controls, stopping someone's share), `present/` (screen share bar, file presenting), `backgrounds/`, `sound/` (sounds and when they play), `kit/` (theme, shadow-root patches, icons). Browser tests: `tests/stage/` (see its README).

| Part | File | What it does |
|---|---|---|
| Room page | `src/app/stage/StageRoom.tsx`, route `/meet/$room` | Sign in (if signed out), then our green room (self preview with `RtkParticipantTile`, mic, camera, background, settings), then the waiting room for attendees, then the live room: header with LIVE, timer, recording indicator, count and Copy link; `RtkGrid`; `RtkSidebar` (chat, polls, participants) in our own panel, an overlay on phones; a pill dock of UI Kit toggles and `RtkLeaveButton`. Leaving, being removed, turned away or the host ending each end on their own card |
| Sign in | `StageSignIn` in `StageRoom.tsx`, `src/auth/AuthCard.tsx` | A shared link opened signed out shows the room's card beside the app's own sign-in card (Google, ORCID, LinkedIn or an emailed code, through Clerk). `AuthCard` takes `after`, so signing in comes back to the room |
| Identity | `src/app/stage/identity.ts` | No name field, no role picker. The name and photo are the Clerk account's (only a photo the person chose; never the email). Requests to the Worker carry the Clerk session token |
| Theme | `src/app/stage/kit/theme.ts`, `shadow-patch.ts` | `provideRtkDesignSystem` on the room only: ink as the brand colour, cream backgrounds, warm near-black video tiles, Inter, extra-rounded, light theme; a few CSS patches inside the kit's shadow roots where tokens can't reach (one makes the kit's text boxes 16 px on touch screens, so iPhone Safari doesn't zoom the page when you tap chat, people search or a new poll) |
| Icons | `src/app/stage/kit/icon-pack.ts`, made by `scripts/stage-icons.mjs` | 75 RealtimeKit icons redrawn with the app's Lucide icons; the rest keep RealtimeKit's |
| Worker | `worker/stage.ts`, routes in `worker/index.ts` | `POST /api/stage/token`: finds or creates the meeting titled `next:<room>` (the prefix keeps it away from production's rooms in the same app), reads the person's name and photo from Clerk, then adds or refreshes the participant `<userId>:<role>` with the role's `sv_stage_*` preset. `POST /api/stage/role` and `/api/stage/rename`: a host changes someone's role or name (see Roles) |
| Host controls | `src/app/stage/host/HostPanel.tsx` | A crown in the dock for hosts and co-hosts, with a count of people waiting. Timer everyone sees beside the title; mute everyone (optionally letting people unmute) and cameras off; Room: lock the room, attendees can chat on or off; hands up in order, lower one or all; the waiting room (let in, turn away, let everyone in); RealtimeKit's stage request queue; people with their photo and raised hand, spotlight (also "Spotlight me"), mute, camera off, on or off stage, make speaker or back to audience, make or remove co-host, rename, remove; recording; breakout rooms (once the presets allow them); who came, with a CSV; hold to end for everyone. Row actions show they are working and say when one failed |
| Room state | `useStageStore` in `HostPanel.tsx` | One RealtimeKit store, "stage", shared by everyone in the room and kept across a refresh: `timer`, `locked`, `chat`, and `hand:<userId>` (one key per hand, so two hands going up at once can't overwrite each other). Opened once per meeting: `stores.create` makes a new object each call and only the newest hears other people's changes |
| Hands and reactions | `src/app/stage/dock/Engage.tsx` | A smile button in the dock opens a tray: Raise or lower your hand, and six reactions (applause, agree, love it, laugh, celebrate, thinking). Hands show over the top left of the video in order; reactions float up over the bottom left for three seconds (a broadcast, not kept; at most one every 700 ms). Built on the store and broadcast, not `@cloudflare/realtimekit-ui-addons`, whose hand raise plugs into the all-in-one `RtkMeeting` |
| Lock the room | `useLockedRoom` in `StageRoom.tsx` | While locked, every host's page turns away anyone arriving at the waiting room. Organizers skip the waiting room, so they still get in. RealtimeKit can't send a reason, so the card says the room may be locked |
| Chat off for attendees | `useChatOff` in `StageRoom.tsx` | Attendees still read the chat; the box to write in is replaced by a line saying the host turned chat off. RealtimeKit reads chat rights only when joining, so this is the page hiding the box, not the server refusing: a person who knows the SDK could still send |
| Spotlight | `HostPanel.tsx` | A host's pin is everyone's pin in RealtimeKit (checked: the other person's page showed it), so Spotlight is the pin, named for what it does |
| Speaker | `HostPanel.tsx`, `/api/stage/role` | Make speaker moves an attendee to `sv_stage_speaker` (mic, camera, screen share, no host powers), the same way as co-host: record changes, their page reconnects. Back to audience undoes it |
| Who came | `/api/stage/attendance` in `worker/stage.ts` | For the room's hosts: RealtimeKit's own session records, newest session first (at most 10): name, role, joined, left, minutes; "still here" while live; Download CSV. Nothing is stored by us |
| Breakout rooms | `RtkBreakoutRoomsToggle` in the host panel, `modules.connectedMeetings` | The kit's breakout manager. It shows only when the host preset allows connected meetings, which none of the presets do yet (an account change, waiting for a go-ahead). Moving into a breakout is not treated as leaving |
| Backgrounds | `src/app/stage/backgrounds/Backgrounds.tsx` | Slight blur, blur, three backgrounds of ours (painted on a canvas in the app's colours, no image files), or your own photo. Cloudflare's `@cloudflare/realtimekit-virtual-background` does the work on the device; it loads only when first used. The photo is shrunk to 1280 px and kept in this browser, never uploaded. The choice is remembered and put back on the next call. In the green room and in the dock (More on phones), for anyone who can send video |
| Phone dock | `StageRoom.tsx`, `src/app/stage/dock/SmartDock.tsx` | At rest: mic, camera, reactions, (host crown), More, leave, 36 to 40 px. Up to two smart buttons grow in when they're needed and leave when they're not: Present a file (when you may present), Chat (a new message, with a count; 12 s), Polls (a new poll; 45 s), then whatever you opened last from More. A small island above the dock previews the newest message or poll for 5 s (tap to open, × to dismiss); the kit's own pop-ups are off on phones so nothing shows twice. More (with a dot when something's new) is a bottom sheet with chat, people, present, stage, polls, settings, picture-in-picture and background. The mic and camera device carets are hidden on phones (devices are in Settings, as in Meet) |
| Present a file | `src/app/stage/present/` (`DocPresent.tsx`, `doc-present.ts`) | Where the device can't share its screen (phones, iPad), one Present button opens a sheet: choose a PDF, PowerPoint (.pptx), Word (.docx) or photos. The file is drawn page by page on a 1920×1080 canvas in the browser (pdf.js, PptxViewJS, docx-preview; each loads only when first used) and sent as an ordinary screen share, so everyone else sees a normal share. Swipe or the arrows turn pages; "Present another file" swaps it without stopping. Nothing is uploaded. Old .ppt and .doc ask to be saved as .pptx or .docx. Desktops keep Share screen |
| Coming back to the call | `useResumeCamera` in `StageRoom.tsx` | Phones take the camera away while the browser is in the background (home screen, another app, locked), and RealtimeKit answers by switching the camera off. While the page is hidden we watch the camera track; if the phone muted or ended it, the camera is switched back on when you return. A camera you or a host switched off stays off. The kit gets a new microphone by itself |
| Also | `StageRoom.tsx`, `src/lib/haptics.ts` | Picture-in-picture (button, and on its own when you leave the tab, see below), screen kept awake while on stage (Wake Lock), a warning before closing the tab, haptics on phones |

### Roles

- Organizers join as host (the Worker checks `conference_members`). Anyone
  else, for example with a shared link, signs in and joins the audience.
  Rooms are not tied to a conference yet: an organizer of any conference
  hosts any room. Tie each room to its conference before real use.
- Presets: `sv_stage_host`, `sv_stage_speaker`, `sv_stage_attendee`
  (the account's own). Production gives every speaker `webinar_presenter`,
  which also lets speakers remove and mute others; these keep them apart.
- Co-host: a host presses Make co-host. The Worker moves that person's
  participant record to the host preset (`/api/stage/role`), and a
  broadcast (`sv-role`) tells their page to reconnect, which takes a few
  seconds and needs no click from them. Rejoining later keeps the promotion
  until a host removes it. RealtimeKit's live `updatePermissions` was tried
  first and never reached the other person (no event, no error).
- Rename: the same path (`/api/stage/rename`, broadcast `sv-rename`). The
  name is set from the account when the record is made, and after that only
  a host changes it, so a rename holds when they rejoin.
- Only the room's hosts may change roles or names: the Worker checks the
  caller has a record on the host preset in that meeting. An organizer's own
  host record can't be changed by anyone else.
- Waiting room: the attendee preset was `ON_PRIVILEGED_USER_ENTRY`, which
  held attendees only until a host arrived, then let everyone in. Changed
  on 8 Dec 2026, with the user's go-ahead, to `SKIP_ON_ACCEPT`: held until a
  host lets them in; once let in, a reconnect (role change, rename) doesn't
  hold them again for that session. Tested: a new person waited with the
  host in the room, and came in on Let in.

### Screen sharing, picture-in-picture and phones

| Question | Answer |
|---|---|
| How many screens at once? | 3, in every preset (`max_screenshare_count`); at most 9 video tiles on phone and desktop |
| Who can share? | Hosts and speakers. An attendee asks to come on stage; once brought on, they can share |
| From a phone? | Not the screen: iOS Safari and Android Chrome have no screen-sharing API (`getDisplayMedia`). Meet and Zoom share a phone's screen only in their native apps; RealtimeKit's iOS, Android and React Native SDKs can do the same, which means building an app. Phones can present a file instead (PDF, PowerPoint, Word, photos: "Present a file" above). Teams, Webex and Zoom's apps can also present files from a phone; in a phone browser, this is ours |
| Picture-in-picture | RealtimeKit draws the call into one floating window. Its PiP needs Chrome's engine: Chrome and Edge on desktop, Chrome on Android. Not Safari, and nothing on iPhone (iOS gives PiP to playing videos, not to calls in a browser) |
| Swipe home, floating window | Meet's app does this natively. On the web, Chrome and Edge on desktop open PiP on their own when you leave a call's tab, if the page registers the `enterpictureinpicture` media-session action: we do (`useAutoPip`). Android Chrome: automatic PiP for web pages is behind a flag, not shipped (checked 8 Dec 2026); Pop out under More works before you leave, and our handler is what Android will look for when it ships. iPhone: no PiP for a call in any browser (RealtimeKit's PiP needs Chrome's engine; WebKit gives PiP to playing videos, and its bug for camera streams is open). In the background the phone pauses the camera, and iPhone may pause the sound too; coming back, the camera comes back on (see Coming back to the call). Not yet tried on a real phone |
| Clarity | Camera: 1080p, 30 fps, simulcast on, in all three presets (simulcast sends a smaller copy too, so weak connections get a clear small picture rather than a frozen big one). Screen share: 1080p at 15 fps since 8 Dec 2026 (was 5: sharp for slides, choppy for video or scrolling), changed in all three presets with the user's go-ahead; nothing else in the presets changed (checked against a copy taken first) |
| Phone screen sleeping | Kept awake while on stage (Wake Lock: iOS 16.4+, Android Chrome) |

### Ideas not built yet

Captions and an AI summary (need `ai_config` on the meeting: an account
change), a webhook for "recording ready", tying each room to its conference,
and breakout rooms once the presets allow connected meetings (host: alter,
switch, back to main room; others: back to main room).

In dev on localhost the Worker skips Clerk for `/api/stage/*` only (user
`local-dev`, treated as an organizer). That check needs Vite's dev flag and a
local hostname, so it can't apply in a deployed Worker. The page stands in
for the person with `?as=audience`, `?as=speaker`, `?as=guest-2` (another,
non-organizer person: a new participant who waits to be let in) or
`?as=signed-out` (dev only, see `identity.ts`).

Tested on 8 Dec 2026 with one meeting, `next:stage-branding-test`, created
with the user's go-ahead, at phone and desktop sizes: sign-in screen, green
room, waiting room (held until the host arrived), live room, chat, polls,
participants, leave, host panel, timer, stage request and accept, make and
remove co-host (reconnects on its own), rename, background picker (blur
applies; the browser pane has no camera, so the picture itself wasn't seen),
waiting room with Let in, lock (a new guest was turned away), chat off,
raise and lower hand, reactions, spotlight, make speaker and back, who came.
Not tested: breakout rooms (presets), automatic PiP on a phone.

## Proposed order

1. A Worker route in this app that mints tokens, a port of production's
   route, using the `sv_stage_*` presets (they exist; check their
   permissions first).
2. Turn on transcripts and summaries for new meetings; show them on
   Concluded sessions.
3. One webhook to the Worker (session ended, recording ready) feeding the Inbox.
4. Theme the UI Kit, then move to composed components.

Each step that writes to the Cloudflare account (creating meetings, webhooks,
changing presets) needs the user's go-ahead first.
