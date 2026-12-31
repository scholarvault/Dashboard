/**
 * What shipped, for the What's new page and the after-update notice.
 *
 *   ENTRIES   every change, newest first, for the changelog
 *   RELEASE   the latest update's highlights: the card deck on the page and
 *             the notice that appears once after an update
 *
 * Seen state: `sv:new:seen` holds the latest entry id the person has seen.
 * The sidebar dot and the notice both read it. Seeing it in one place (the
 * page, the notice's buttons) clears both. A first-ever visit marks the
 * latest as seen without a notice: new people don't need "what's new".
 *
 * With real data on, the seen mark also belongs on the server, one row per
 * person per release (see docs/05-release-notes.md); recordSeen() is where
 * that call goes. It is not wired yet: real data is off.
 *
 * Only what is built is listed. Dates are when it landed in this preview.
 */
import { useSyncExternalStore, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, CalendarClock, Eye, Globe, ShoppingCart, Video, FileText, type LucideIcon } from "lucide-react";
import { AiMark } from "@/components/brand/ai-mark";
import type { ChangelogEntry } from "@/components/hairline/changelog-trace";

const Try = ({ page, space = "research", children }: { page: string; space?: Space; children: ReactNode }) => (
  <Link to="/$space/$page" params={{ space, page }} className="mt-2 inline-flex items-center gap-1 text-[12px] font-medium text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink">
    {children} <ArrowRight className="size-3" />
  </Link>
);

export type Space = "research" | "review" | "organize";
export type Highlight = {
  id: string;
  page: string;
  icon: LucideIcon | typeof AiMark;
  title: string;
  line: string;
  cta: string;
  art: "abstract" | "cv" | "display" | "explorer" | "stories" | "guide" | "checks" | "individuals" | "desk" | "sources" | "credits" | "foil" | "ask" | "voice" | "rate" | "stage" | "money";
  /** Which workspace it belongs to. A highlight is only shown there. */
  space: Space;
  /** Only the platform admin has it (Money, the WhatsApp engine). */
  admin?: boolean;
};

/** Curated features from recent releases, not a mirror of the chronological changelog.
 * Small fixes update the changelog/seen dot without reopening the after-update notice.
 */
export const RELEASE = {
  id: "2026-12-28-contact",
  date: "2026-12-28",
  name: "December product updates",
  notify: false,
  highlights: [
    {id:"abstract-contact",space:"research",page:"conferences",icon:FileText,title:"Submit an abstract with email alone",line:"Paste your abstract or upload a PDF or DOCX. Add a phone number or messaging ID only if you want another way to be reached.",cta:"Open My conferences",art:"abstract"},
    {id:"library",space:"research",page:"help",icon:FileText,title:"Find answers in ScholarVault Docs",line:"Search the library, try example questions for Ask AI and explore the full release history.",cta:"Open help",art:"guide"},
    {id:"cv-guided",space:"research",page:"cv",icon:FileText,title:"Build your academic CV, step by step",line:"Enter your own details, arrange pages with Auto flow or manual breaks, refine spacing and sections, then export PDF or Word.",cta:"Build your CV",art:"cv"},
    {id:"stage-layout-research",space:"research",page:"conferences",icon:Video,title:"See more of your Virtual Stage",line:"Cameras fit the frame, your own preview stays visible beside a presentation, and phone galleries show six participants per page.",cta:"Open My conferences",art:"stage"},
    {id:"stage-layout-organize",space:"organize",page:"stage",icon:Video,title:"A clearer Virtual Stage",line:"Fit-to-frame cameras, adaptive galleries and clearer presentation controls keep names and the dock out of each other's way.",cta:"Open Virtual Stage",art:"stage"},
    {id:"cv",space:"research",page:"cv",icon:Eye,title:"Bring your CV with you",line:"Scan a photo or PDF from Ask AI or Academic CV. Review the credit price, then choose the entries to keep.",cta:"Open Academic CV",art:"cv"},
    {id:"explorer",space:"research",page:"conferences",icon:CalendarClock,title:"Explore conferences",line:"Filter upcoming events by field, month or country. Save a shortlist from Explore or Ask AI and check the evidence before paying.",cta:"Open My conferences",art:"explorer"},
    {id:"stories",space:"research",page:"home",icon:Globe,title:"Research Stories for your field",line:"Choose interests and an edition, then explore a mix of local, regional and global research from Home.",cta:"Open Home",art:"stories"},
    {id:"checkout-attempts",space:"organize",page:"money",icon:ShoppingCart,title:"Track checkout attempts",line:"Review Gold and AI credit-pack checkouts, their payment status and the separate historical attempt records.",cta:"Open Money",art:"money",admin:true},
    {id:"individuals",space:"organize",page:"messages",icon:CalendarClock,title:"Notify selected people",line:"In Broadcast, choose Individuals to preview an in-app message for specific people in your conference.",cta:"Open Messages",art:"individuals"},
  ] satisfies Highlight[],
};

/** Only explicitly curated features in the current workspace; never fall back to another workspace's features. */
export function highlightsFor(space: Space, admin: boolean): Highlight[] {
  return RELEASE.highlights.filter((h) => h.space === space && (!("admin" in h) || !h.admin || admin)).slice(0,5);
}

export const ENTRIES: ChangelogEntry[] = [
  {id:"2026-12-30-vault-pdf",date:"2026-12-30",title:"Mark up a PDF in Research Vault",tags:["improved"],body:<p>Open one of your uploaded PDFs and choose Edit PDF. Highlight passages, write notes and fill supported form fields. Keep the original and download or save a separate copy.</p>},
  {id:"2026-12-30-speaker-tools",date:"2026-12-30",title:"Prepare a talk and run a workshop",tags:["improved"],body:<p>Organizers can copy a link to the local recorder from Virtual Stage. Recording Studio and Virtual Stage process blur in the background on supported browsers. Tap the presentation to reveal the slide controls. More opens zoom and camera layout options. Virtual Stage adds blur on compatible iPhones, floating controls and an in-room confirmation when hosts end a workshop board. On supported browsers, float the call while you switch apps and reopen the window from the meeting controls. Desktop mini windows also include microphone, camera, return and leave controls. The corner camera now follows your video shape and the divider fades while you present. Speakers can combine a presentation file or shared screen with their camera and a virtual background, then review and save the video locally. In a live room, hosts can enable slide creation, collect ideas and lock a vote.</p>},
  {id:"2026-12-30-story-review",date:"2026-12-30",title:"Review the daily selection",tags:["improved"],body:<p>Platform editors can check six recent stories together, approve them for later or schedule three per day. Integrity notices keep their individual review.</p>},
  {id:"2026-12-30-stage-stories",date:"2026-12-30",title:"Follow the talk while you chat",tags:["improved"],body:<p>On phones, keep the presentation or live camera visible above chat, polls and participants. Tap the video heading to make more room. Research Stories also reduces repeated headlines in your daily selection.</p>},
  {id:"2026-12-29-website-studio",date:"2026-12-29",title:"Plan a conference website offline",tags:["improved"],body:<p>On phones, switch between Edit and Preview. Choose from five phone headers independently of desktop navigation. The conference globe adapts to light and dark themes. Open More for version history and publishing. Use Go to for pages, sections, images and backgrounds. Undated drafts can open settings and add deadlines. When domain publishing is enabled, platform admins can choose an address in Website Studio. The same address works after a restored version is published. Organizers can download an editable copy from Conference settings → Website Studio. Download a conference brief in Markdown or JSON, fill it with your team or an AI assistant and review individual changes before applying them. Choose a design preset and save visual references per section. Try nine hero layouts and twenty interactive backgrounds. Expand a cover photo on scroll, highlight deadlines, and preview track galleries, speaker profiles, pass lanyards and form lighting. Choose a separate phone menu, preview your accent across the site, layer a photograph, adjust motion across the full cover and follow the illustrated submission journey. Reorder sections, add images and save up to five design checkpoints on this device. Import a design for another conference to reuse its layout with the new edition’s details. The ICAHCR 2027 test site lets you try the forms without sending an application or starting a payment.</p>},
  {id:"2026-12-28-access",date:"2026-12-28",title:"More time to verify your abstract",tags:["improved"],body:<p>New guest verification links last seven days. Verify your email before opening your private submission and letters.</p>},
  {id:"2026-12-28-desk",date:"2026-12-28",title:"Confirm screening and link matching papers",tags:["improved"],body:<p>Confirmed decisions save immediately. Check both authors and their roles before linking matching submissions. You can resend the private link separately.</p>},
  {id:"2026-12-28-papers",date:"2026-12-28",title:"Review papers by author",tags:["improved"],body:<p>In Abstracts, group papers by corresponding email, compare possible duplicates and open earlier files without changing the current manuscript.</p>},
  {id:"2026-12-28-season",date:"2026-12-28",title:"Seasonal greetings in local time",tags:["improved"],body:<p>New Year opens silently. With seasonal decorations enabled, look for your greeting in the bell from January 1 to 3.</p>},
  {id:"2026-12-28-studio",date:"2026-12-28",title:"One contact form across editions",tags:["improved"],body:<p>Find the reusable website snippet under Conference settings → Website Studio. When an author adds an alternate contact, it appears in the organizer’s paper details.</p>},
  {id:"2026-12-28-contact",date:"2026-12-28",title:"Submit with email alone",tags:["improved"],body:<p>Paste your abstract or upload a PDF or Word document. Add a phone number or messaging ID if you want another way for the organizer to reach you. Official decisions still arrive by email.</p>},
  {id:"2026-12-28-mail",date:"2026-12-28",title:"Style your conference emails",tags:["improved"],body:<p>Choose a logo, accent and sign-off under Conference settings → Email design. Preview the layout on mobile and desktop. Set submission and registration opening times under Dates.</p>},
  {id:"2026-12-28-usage",date:"2026-12-28",title:"Usage has its own page",tags:["improved"],body:<p>Platform admins can open Usage in Organizer to compare activity by day, tool and account, check credit differences and see the Firecrawl balance.</p>},
  {id:"2026-12-28-library",date:"2026-12-28",title:"Explore ScholarVault Docs",tags:["improved"],body:<p>Search the <a href="/docs">documentation library</a>, try <a href="/docs/ask-ai">Ask AI examples</a> and browse the release archive back to February. Direct Pay has a new payment summary.</p>},
  {id:"2026-12-27-usd-checkout",date:"2026-12-27",title:"Pay in your selected currency",tags:["fixed"],body:<p>Public conference registration now passes your USD selection to checkout. Check the currency, taxes and total before paying.</p>},
  {id:"2026-12-27-quickpay-minimum",date:"2026-12-27",title:"Payment links and AI activity",tags:["improved"],body:<p>QuickPay shows its ₹10 minimum. Create and email sends directly to the payer. Open an existing active link to retry. Under Connectors, platform admins can check today’s AI usage by mode without opening anyone’s conversations.</p>},
  {id:"2026-12-27-ai-balance",date:"2026-12-27",title:"Your balance after Ask AI",tags:["fixed"],body:<p>After a reply, your sidebar refreshes the monthly credit balance without a page reload.</p>},
  {id:"2026-12-27-event-summary",date:"2026-12-27",title:"A clearer conference overview",tags:["improved"],body:<p>Expand Your conferences for a single event summary. Collected amounts have more room, and pending counts appear only when someone still needs to pay.</p>},
  {id:"2026-12-27-review-history",date:"2026-12-27",title:"Review deadlines and presenter registration",tags:["improved"],body:<p>Reviewers can find past deadlines in Assignments and expired invitations in Invitations. Authors of accepted papers can verify their email and register from their Paper Passport when registration is open.</p>},
  {id:"2026-12-27-registrations",date:"2026-12-27",title:"Check your seat before paying",tags:["improved"],body:<p>Open My conferences to check your confirmed registration. If your paper has no registration attached, ask the organizer before paying again.</p>},
  {id:"2026-12-27-passport",date:"2026-12-27",title:"Paper Passport and conference archives",tags:["improved"],body:<p>The welcome guide links to your conferences, profile, connections and Home layout. My papers distinguishes a paid seat from a registration linked to the paper. Verify a guest submission, check the Virtual Stage countdown and open published replays and check conference records using your original links. Older public submission links open Paper Passport with the editorial status and full author names. Find step-by-step instructions in the <a className="underline" href="/docs/abstract-submission">abstract submission guide</a> and search the <a className="underline" href="/docs">guide library</a> without signing in.</p>},
  {id:"2026-12-26-public-links",date:"2026-12-26",title:"Conference links and guest submissions",tags:["improved"],body:<p>Use the conference website or the ScholarVault conference page to submit an abstract. Existing certificate links remain available for verification.</p>},
  {id:"2026-12-26-sign-in",date:"2026-12-26",title:"Keep your ScholarVault account",tags:["improved"],body:<p>Use your existing sign-in method at app.scholarvault.in. You can sign in with Google, ORCID, LinkedIn or an email code. Older login links take you to the updated sign-in page.</p>},
  {id:"2026-12-26-workspace-preferences",date:"2026-12-26",title:"Your preferred workspace",tags:["new"],body:<p>If you have multiple workspaces, choose a starting workspace, use the last used workspace, and optionally resume supported pages. Preferences are saved for your account in this browser.</p>},
  {id:"2026-12-26-workspace-convenience",date:"2026-12-26",title:"Shortcuts, saved filters and draft work",tags:["new"],body:<p>Pin useful pages and return to available unfinished work from Home. Supported conference filters and review queue preferences are remembered without saving your search text.</p>},
  {id:"2026-12-26-stage-presentation-rail",date:"2026-12-26",title:"An unobstructed presentation and clearer connection status",tags:["improved"],body:<p>The host pin is a compact icon and Stop sits by the dock, outside your presentation. The temporary file shortcut returns to More after two minutes. Connection information is easier to read, with detailed measurements available under Advanced details.</p>},
  {id:"2026-12-25-stories-relevance",date:"2026-12-25",title:"More relevant Research Stories",tags:["improved"],body:<p>Explore local, regional and global stories, ranked first by your research profile and interests. Customize reading preferences and suggest a trusted source from Settings. With account synchronization available, your saved stories and reading preferences follow you; the curated library remains available offline.</p>},
  {id:"2026-12-25-stories-editorial",date:"2026-12-25",title:"Research Stories editorial desk",tags:["new"],body:<p>Platform admins can review source discoveries and suggested links, pause verified feeds, edit drafts and approve a story before scheduling or publishing. <Try page="stories" space="organize">Open Research Stories</Try></p>},
  {id:RELEASE.id,date:"2026-12-25",title:"Academic CV: guided creation",tags:["new"],body:<><p>Build your academic CV step by step with your own details, education, experience, research, publications and skills. Choose entries to include, review the A4 preview and export a PDF or Word document.</p><Try page="cv">Build your CV</Try></>},
  {id:"2026-12-25-cv-design",date:"2026-12-25",title:"Academic CV: more control over your design",tags:["improved"],body:<><p>Advanced Design shows how sections flow across pages. Reorder sections, start one on a new page or choose Auto flow. Six spacing controls adjust line height, letter spacing, word spacing, paragraph spacing, section spacing and margins. Add custom sections, adjust section styling and include links.</p><Try page="cv">Open Academic CV</Try></>},
  {id:"2026-12-25-stage-layout",date:"2026-12-25",title:"Virtual Stage: clearer presentations and galleries",tags:["improved"],body:<p>Camera video fits its frame instead of cropping. Your camera is first beside a presentation, with names below the video. The mobile gallery shows up to six participants per page; desktop adjusts to the available space. The call controls reserve room for the live activity strip and phone safe areas.</p>},
  {id:"2026-12-25-stage-backgrounds",date:"2026-12-25",title:"Camera backgrounds and blur",tags:["fixed"],body:<p>On supported browsers, background effects apply when your camera is on. Your saved selection can return after a reload, and removing a personal photo removes it from this browser. In-app effects are not supported on iPhone or iPad by the current video SDK. If your device offers Portrait in Control Centre for the call, check the live preview before relying on it.</p>},
  {id:"2026-12-25-stage-prejoin",date:"2026-12-25",title:"A real device check before a meeting",tags:["improved"],body:<p>Create a room, then check your microphone and camera on the Before you join screen. Both are off until you choose otherwise. The meeting composer opens on phones without forcing the keyboard.</p>},
  {id:"2026-12-25-stage-oled",date:"2026-12-25",title:"Virtual Stage appearance and controls",tags:["improved"],body:<p>OLED black and your selected highlight now carry through the stage, setup, menus and leave confirmation. The dock can hide without moving the stage. Use Immersive view for more room.</p>},
  {id:"2026-12-25-stage-file-fit",date:"2026-12-25",title:"Present portrait or landscape files",tags:["improved"],body:<p>Present files from your device without uploading the original. Fit, zoom, pan or expand your own view independently of other participants.</p>},
  {id:"2026-12-25-stage-audio-playback",date:"2026-12-25",title:"Clearer meeting audio and speaker controls",tags:["fixed"],body:<p>Microphone and shared presentation audio play independently. Select your output, run a speaker test, and reconnect meeting audio if playback stops. Browser-supported shared audio can play alongside your microphone.</p>},
  {id:"2026-12-25-stage-presentation-controls",date:"2026-12-25",title:"Presentation audio and camera effects",tags:["improved"],body:<p>See whether a screen share includes audio, open files using a clearer desktop button and tooltip, use compact theme-aware viewing controls, and benefit from optical-flow background matting on supported WebGPU desktops. The new engine retains native camera resolution and stabilizes moving face and hair edges. Choose None, either blur level, or upload your own photo with a mirrored selfie and readable photo text on supported WebGPU desktops. The camera menu shows its actual local resolution. Compatible browsers retain the existing adaptive effects engine.</p>},
  {id:"2026-12-25-stage-dashboard-filter",date:"2026-12-25",title:"Cleaner Virtual Stage filters",tags:["improved"],body:<p>Switch between All, Live, Upcoming and Concluded with a sliding accent underline, responsive layout and keyboard navigation. The new meeting dialog also fits its content when no schedule is needed. Live-room Auto, Side by side, Speaker and Gallery views adapt differently with multiple on-stage participants.</p>},
  {id:"2026-12-25-stage-slide-navigation",date:"2026-12-25",title:"Jump directly to a slide or page",tags:["new"],body:<p>The presenter can open a thumbnail navigator and jump straight to a slide or page. Previews are generated on this device only when needed.</p>},
  {id:"2026-12-25-stage-moderation",date:"2026-12-25",title:"Clearer mobile moderation and connection health",tags:["improved"],body:<p>Manage participants with grouped actions and confirmations, and see real available microphone, video, packet loss and shared-audio diagnostics. Host room-policy messages validate the sending participant.</p>},
  {id:"2026-12-25-stage-audio-accessibility",date:"2026-12-25",title:"Noise cancellation",tags:["new"],body:<p>Find noise cancellation in Settings before or during a meeting. On supported browsers, it reduces background noise while you speak and never unmutes your microphone.</p>},
  {id:"2026-12-25-stage-breakouts",date:"2026-12-25",title:"Host-managed breakout rooms",tags:["new"],body:<p>Create rooms, assign participants, move people back to the main meeting and close the breakout. Assigned people enter the room automatically; initial main-room admission and their original role are preserved.</p>},
  {id:"2026-12-25-stage-recording-archive",date:"2026-12-25",title:"Private meeting recordings",tags:["new"],body:<p>Hosts and co-hosts can explicitly start a recording, participants see a notice and authorized hosts can access available recordings from their meeting archive. Recording availability and retention are shown.</p>},
  {id:"2026-12-25-stage-mic-reminder",date:"2026-12-25",title:"Muted mic alert",tags:["improved"],body:<p>Turn on Muted mic alert in Settings to be warned if you may be speaking while muted. No audio is shared or saved.</p>},
  {id:"2026-12-25-stage-return",date:"2026-12-25",title:"Return to the right workspace",tags:["fixed"],body:<p>After a meeting, return to the workspace where you entered. Shared links return to Research.</p>},
  {id:"2026-12-25-stage-people",date:"2026-12-25",title:"Manage people and waiting-room requests",tags:["improved"],body:<p>Open Participants to admit guests, rename yourself, and see role-aware actions. Hosts and co-hosts can manage people; an admitted co-host keeps meeting controls if the original host leaves.</p>},
  {id:"2026-12-25-stage-video",date:"2026-12-25",title:"Sharper video and a steadier mobile stage",tags:["improved"],body:<p>Camera quality adapts to the device; supported desktops receive refined background blur. Mobile controls fade without moving the video, Chat uses the full phone width, and floating video uses the browser's supported mode.</p>},
  {id:"2026-12-25-stage-meeting-end",date:"2026-12-25",title:"Meeting end and room availability",tags:["fixed"],body:<p>Ending a personal meeting closes its room and updates the organizer record. Leaving alone does not end the meeting for everyone.</p>},
  {id:"2026-12-25-money-tabs",date:"2026-12-25",title:"Swipe between Money tabs",tags:["fixed"],body:<p>Platform admins can swipe across Money tabs on a phone while the page scrolls vertically as expected.</p>},
  {id:"2026-12-25-stage-consent",date:"2026-12-25",title:"Live controls stay within reach",tags:["fixed"],body:<p>The optional cookie prompt waits until you leave the live room. Your existing cookie preferences stay unchanged.</p>},
  {id:"2026-12-25-workspace-access",date:"2026-12-25",title:"Workspace access follows your permissions",tags:["fixed"],body:<p>Research, Review and Organizer now appear according to your approved access. Restricted workspace pages and conference creation also check permissions on the server.</p>},
  {id:"2026-12-25-checkout-attempts",date:"2026-12-25",title:"Money: checkout attempts",tags:["new"],body:<p>Platform admins can track Gold and AI credit-pack payment attempts, distinguish open, failed, abandoned and recovered checkouts, and inspect older records separately. Recovery reminders are disabled in the preview environment. <Try page="money" space="organize">Open Money</Try></p>},
  {id:"2026-12-25-access-applications",date:"2026-12-25",title:"Review workspace access requests",tags:["new"],body:<p>Platform admins can review the latest access applications in Organizer Inbox and approve or withdraw access with a recorded decision. <Try page="inbox" space="organize">Open Inbox</Try></p>},
  {id:"2026-12-21-registrations",date:"2026-12-21",title:"Already registered as a guest?",tags:["improved"],body:<p>Verify your registration email on your account to see guest registrations and payment status in My conferences. Shared conference rooms check access before you enter. <Try page="conferences">Find my registration</Try></p>},
  {id:"2026-12-21-stage-entry",date:"2026-12-21",title:"Join your conference from Home",tags:["improved"],body:<p>Confirmed online and hybrid attendees can join Virtual Stage from Research Home, My conferences or the event page on conference days. Sign in from the public page to return to the same event. Choose whether to enable alerts when you start the app.</p>},
  {id:"2026-12-21-documents",date:"2026-12-21",title:"Read a scanned document or import a CV",tags:["improved"],body:<p>In Ask AI, choose Scan document to read text for 2 credits per page or build a CV for 4 per page. Check the price before sending. Readable text imports stay free. Share from CV preview opens Word and PDF options. <Try page="ask">Open Ask AI</Try></p>},
  {id:"2026-12-21-event-details",date:"2026-12-21",title:"Clearer conference details",tags:["improved"],body:<p>Public conference pages show the host and organizers instead of a setup score. Open the details to review the checklist.</p>},
  {id:"2026-12-21-studio",date:"2026-12-21",title:"Academic CV templates and import",tags:["new"],body:<><p>Review entries from a text PDF, DOCX or TXT before saving. Reuse selected lines and preview ten templates. Crop a portrait for the PDF. Imported entries and photos stay in this browser and are excluded from shared links and backup files.</p><Try page="cv">Build your CV</Try></>},
  {id:"2026-12-21-display",date:"2026-12-21",title:"OLED black and accent colors",tags:["new"],body:<p>Under Settings, open Appearance to choose Gold, Cyan, Mint, Blue, Violet or Rose. OLED black applies in dark mode.</p>},
  {id:"2026-12-21-mobile",date:"2026-12-21",title:"More room on your phone",tags:["improved"],body:<p>The installed app keeps the header compact. If it looks blurry, turn on Extra header space in Settings under App. Supported phones can vibrate for selections and results. Virtual Stage requests screen wake again when you return.</p>},
  {id:"2026-12-21-research",date:"2026-12-21",title:"Easier reading and editing",tags:["fixed"],body:<p>Opening a saved conference check brings the report into view. Ask AI keeps the credit ring and exports references as RIS, BibTeX, Word or a printable PDF list. Academic CV fields use larger text on touch screens. Open Master CV to save and reuse summaries.</p>},
  {id:"2026-12-21-connectors",date:"2026-12-21",title:"Scroll through connector settings",tags:["fixed"],body:<p>Swipe through the WhatsApp setup form while Done stays within reach.</p>},
  {id:"2026-12-21-share",date:"2026-12-21",title:"Review shared links before checking",tags:["improved"],body:<p>Share a conference link to ScholarVault on supported phones to review it in Conference Check. Shared text opens as a draft in Ask AI.</p>},
  {id:"2026-12-20-discovery",date:"2026-12-20",title:"Explore, save and check conferences",tags:["new"],body:<><p>Choose Explore in My conferences to search upcoming events by topic, organizer or location. Save results from Ask AI or Explore. Open Check with SCVS to confirm the website before starting an audit, or revisit a report under Checks.</p><Try page="conferences">Open My conferences</Try></>},
  {id:"2026-12-20-authors",date:"2026-12-20",title:"Request a revision",tags:["new"],body:<><p>Open My events to read your submitted abstract and ask the organizers to reopen the paper. Once they request changes, you can update the abstract with your revised PDF.</p><Try page="conferences">View your events</Try></>},
  {id:"2026-12-20-home",date:"2026-12-20",title:"Your daily briefing",tags:["new"],body:<><p>Find today’s stories, approaching deadlines and your monthly activity on Home. Resized widgets remember their dimensions when you reload in the same tab.</p><Try page="home">Open Home</Try></>},
  {id:"2026-12-20-scvs",date:"2026-12-20",title:"Before you pay",tags:["new"],body:<><p>Review fee and publication evidence, estimate the total cost and prepare questions for organizers. Conference checks now distinguish event pages and editions on shared websites.</p><Try page="venue">Open Conference Check</Try></>},
  {id:"2026-12-19-workspace",date:"2026-12-19",title:"Welcome back to Research",tags:["new"],body:<><p>Find papers, certificates and recent conference checks from Search. Open your guide again from Settings → Help. Add Research Stories and Running for you from the widget library. Refresh stories in Story preferences. Watch a 15-second demo from each tool. In Ask AI, filter citation results and review individual sources.</p><Try page="help">Explore the guides</Try></>},
  {id:"2026-12-19-broadcast",date:"2026-12-19",title:"In-app notices for selected accounts",tags:["new"],body:<><p>Go to Messages → Broadcast → Individuals. Search by name, choose the accounts and check the preview. This option sends only in the app.</p><Try page="messages" space="organize">Open Messages</Try></>},
  {id:"2026-12-19-review",date:"2026-12-19",title:"A clearer review desk",tags:["improved"],body:<><p>Check the paper title and conflict status on a small screen. Retry a failed paper load from the same page.</p><Try page="assignments" space="review">Open assignments</Try></>},
  {
    id: "2026-12-17-public-profile",
    date: "2026-12-17",
    title: "Your public page at your own address",
    tags: ["new"],
    body: (
      <>
        <p>Pick your address in Profile and switch your page on. It shows your cover and photo, your research areas, earned badges (ORCID iD, conference checker, scam spotter), your numbers, your research activity, and every certificate and accepted paper with its own check page. Only fields set to Everyone appear.</p>
        <Try page="profile">Set up your page</Try>
      </>
    ),
  },
  {
    id: "2026-12-17-coming-up",
    date: "2026-12-17",
    title: "Coming up: conferences picked for your field",
    tags: ["new"],
    body: <p>Matched to your research areas, open calls first, only conferences whose official page is confirmed. ScholarVault's own conferences come first. Swipe on phones; arrows and the mouse wheel on a computer.</p>,
  },
  {
    id: "2026-12-17-gold",
    date: "2026-12-17",
    title: "Gold in one tap, and a gold ring for members",
    tags: ["new"],
    body: <p>Every Gold-only button opens the same sheet with the price and one button to checkout. Gold members no longer see Gold badges on buttons, and wear a gold ring on their photo and a Gold member mark on their profile.</p>,
  },
  {
    id: "2026-12-17-profile",
    date: "2026-12-17",
    title: "Profile: visibility you choose, covers, autosave, real numbers",
    tags: ["improved"],
    body: <p>Each field's chip is now a menu (Everyone, organizers you submit to, only you), and your Showcase and CV follow it. Choose a cover pattern, colour or photo. Changes save as you type. Your profile's numbers and activity come from your real records.</p>,
  },
  {
    id: "2026-12-17-activity",
    date: "2026-12-17",
    title: "Research activity counts everything",
    tags: ["fixed"],
    body: <p>Home's Research activity read only your last 50 checks and the profile card read nothing. Both, and your public page, now count every check, paper, draft, registration and save.</p>,
  },
  {
    id: "2026-12-17-phones",
    date: "2026-12-17",
    title: "Smoother on phones",
    tags: ["improved"],
    body: <p>The dock follows your finger as you glide and each icon moves its own way. The sparkle is back for AI. Widget menus show only what works. Notices take turns instead of piling up when the app opens. Opening or coming back shows a loading screen, never a blank one. The header in the installed iPhone app sits below the top blur.</p>,
  },
  {
    id: "2026-12-17-checks",
    date: "2026-12-17",
    title: "Conference check: fairer indexing verdicts",
    tags: ["fixed"],
    body: <p>The indexing check no longer counts the word "Sciences", logo links or "we never promise Scopus" as indexing claims, and a fix to the checker makes the next check fresh instead of reusing last week's report.</p>,
  },
  {
    id: "2026-12-17-help",
    date: "2026-12-17",
    title: "Help and feedback reaches the team",
    tags: ["fixed"],
    body: <p>Questions, bug reports and ideas now go to the team for real, and the answer comes by email. If a screen ever fails to open, you can tell us what happened right there.</p>,
  },
  {
    id: "2026-12-17-phone-layout",
    date: "2026-12-17",
    title: "Tidier on phones: menus stay put, buttons sit in rows",
    tags: ["fixed"],
    body: <p>On an iPhone, the Ask mode menu (and other menus) no longer float loose when the keyboard closes. Screening's Pass, Ask for changes and Decline sit in two neat rows, as do the Stage and Conference page buttons; the Connections filters are one row you swipe; and a widget's two buttons stack full width instead of leaving one alone on a second line.</p>,
  },
  {
    id: "2026-12-17-sounds-phone",
    date: "2026-12-17",
    title: "Sounds play on phones, and Play turns into Stop",
    tags: ["fixed"],
    body: <p>On phones the festival chime and other sounds tried to start before your finger lifted, which phones don't allow, so they stayed silent. They now start on the tap itself. In Settings, a sound's Play button shows Stop while it plays. On an iPhone, the silent switch still mutes them.</p>,
  },
  {
    id: "2026-12-17-scene-phone",
    date: "2026-12-17",
    title: "The winter scene in the sidebar shows on phones too",
    tags: ["fixed"],
    body: <p>The little scene above Credits (the reindeer, the cabin and the presents) was hidden on screens shorter than a computer's. Phones now show a shorter version of it.</p>,
  },
  {
    id: "2026-12-17-kept",
    date: "2026-12-17",
    title: "Home keeps your layout, and half-typed text is kept",
    tags: ["fixed"],
    body: <p>Widgets you hide, move or resize on Home now stay that way after a reload or an update, and follow your account to your other devices. New widgets still appear once when we add them. What you were typing in Ask AI, Abstract polish, Citation audit, Manuscript Studio's reference paste and organizer messages is kept on your device until you send it.</p>,
  },
  {
    id: "2026-12-17-festival-gift",
    date: "2026-12-17",
    title: "Festival gift and light-mode decorations",
    tags: ["new"],
    body: <p>A gift on Home during Christmas: open it on any 7 days of the festival and the 7th unwraps 20% off Gold. In light mode, a few widgets get small presents (or diyas, a kolam, lanterns, marigolds and confetti at other festivals), and the sidebar scene has presents under the tree.</p>,
  },
  {
    id: "2026-12-17-sounds-on",
    date: "2026-12-17",
    title: "Sounds are on by default",
    tags: ["improved"],
    body: <p>The small sounds (a payment, a certificate, a new notification, the festival chime) now play unless you turn them off in Settings. Before, you had to switch them on to hear them.</p>,
  },
  {
    id: "2026-12-17-voice-iphone",
    date: "2026-12-17",
    title: "Voice questions work from iPhones",
    tags: ["fixed"],
    body: <p>The microphone in Ask AI sent iPhone recordings in a form the speech service refused, and showed its long technical error. Recordings from any phone go through now, and if one ever fails you get a short, plain message.</p>,
  },
  {
    id: "2026-12-17-voice",
    date: "2026-12-17",
    title: "Asking by voice: Send and Stop do what they say",
    tags: ["fixed"],
    body: <p>While you speak to Ask AI from the dock, the right button now sends what you said, and the square button stops listening and leaves your words in the box to edit. Before, the × threw your words away and the microphone button did nothing.</p>,
  },
  {
    id: "2026-12-17-icons-light",
    date: "2026-12-17",
    title: "Search icons show in light mode",
    tags: ["fixed"],
    body: <p>The globe in Conference check and the search icons in Certificates, Inbox, Papers and the organizer's lists were hidden behind their boxes in light mode. They show in both themes now.</p>,
  },
  {
    id: "2026-12-17-install-menu",
    date: "2026-12-17",
    title: "Install app from your account menu works",
    tags: ["fixed"],
    body: <p>Choosing Install app in the account menu now opens the install window straight away, instead of doing nothing. In the installed app the item isn't shown.</p>,
  },
  {
    id: "2026-12-17-sound",
    date: "2026-12-17",
    title: "A seasonal notification sound",
    tags: ["improved"],
    body: <p>At Christmas the notification chime is sleigh bells, at New Year a sparkle; the rest of the year the usual two notes. Decorations off in Settings brings back the usual one.</p>,
  },
  {
    id: "2026-12-16-audit",
    date: "2026-12-16",
    title: "Conference audit: by name or link, as a card you can act on",
    tags: ["new"],
    body: (
      <>
        <p>Ask "Is ICCIT 2026 genuine?" in Ask AI, or use Conference check. We find the official website, read it, and answer with Looks genuine, Be careful or Don't pay or submit, a trust bar, five areas in plain words, the site's real age and who runs it. Sites on our watch list always say Don't pay. Free includes 3 audits a month; a site checked in the last week is shown again free. Gold: unlimited audits, a human reviewer, the evidence PDF and weekly watch alerts. Anyone can report a scam.</p>
        <Try page="venue">Check a conference</Try>
      </>
    ),
  },
  {
    id: "2026-12-16-integrity",
    date: "2026-12-16",
    title: "Integrity check reads your own drafts",
    tags: ["new"],
    body: (
      <>
        <p>Pick a PDF or Word file from your Research Vault. References are resolved against Crossref and OpenAlex and checked against Retraction Watch, cited sites against your conference checks, and repeated phrases and 40-word sentences are marked in the text. Free reads the first part of a paper; Gold reads all of it.</p>
        <Try page="integrity">Check a draft</Try>
      </>
    ),
  },
  {
    id: "2026-12-16-invite",
    date: "2026-12-16",
    title: "Invite links, and invites that can't be gamed",
    tags: ["new"],
    body: (
      <>
        <p>Share your invite link or QR code. It opens a page with your name, and "Continue with email" signs your colleague in or creates their account, then applies your code for them. Codes work within 14 days of joining, once, and never your own. You both get 50 credits when they've verified their email and sent their first conference paper.</p>
        <Try page="invite">Invite a colleague</Try>
      </>
    ),
  },
  {
    id: "2026-12-16-orcid",
    date: "2026-12-16",
    title: "Add your ORCID iD to fill in your numbers",
    tags: ["new"],
    body: (
      <>
        <p>On Home, add your ORCID iD (checked against ORCID's public record as you type), or find yourself in OpenAlex by name. A name that isn't yours is flagged before anything is saved.</p>
        <Try page="home">Open Home</Try>
      </>
    ),
  },
  {
    id: "2026-12-16-plans",
    date: "2026-12-16",
    title: "Plans: Free and Gold, clearly",
    tags: ["improved"],
    body: (
      <>
        <p>Free: 100 Ask AI credits and 3 conference audits a month, Integrity check on the first part of a paper, a 200 MB Vault. Gold: 1,000 credits, unlimited audits, the evidence PDF, watch alerts and a human reviewer, the full-paper Integrity check, a 500 MB Vault.</p>
        <Try page="plan">See plans</Try>
      </>
    ),
  },
  {
    id: "2026-12-16-account",
    date: "2026-12-16",
    title: "Delete your account, as a request you can withdraw",
    tags: ["improved"],
    body: <p>Settings → Delete account now files a real request. The team completes it within 30 days and emails you; until then everything works and you can withdraw it.</p>,
  },
  {
    id: "2026-12-16-app",
    date: "2026-12-16",
    title: "Install as an app, with notifications",
    tags: ["new"],
    body: (
      <>
        <p>Install ScholarVault on your phone or computer from Settings → App. Turn on notifications to hear about decisions, payments and certificates as they happen.</p>
        <Try page="settings">Open Settings</Try>
      </>
    ),
  },
  {
    id: "2026-12-16-records",
    date: "2026-12-16",
    title: "Public records anyone can check",
    tags: ["improved"],
    body: <p>Acceptance and certificate check pages now show the conference's international facts (countries, proceedings, ISBN) and a clearer layout, so a university can confirm a record in seconds.</p>,
  },
  {
    id: "2026-12-16-letters",
    date: "2026-12-16",
    title: "Acceptance letters from your conference's own details",
    tags: ["improved"],
    body: (
      <>
        <p>Letters take the conference's name, dates, place and review process from its settings. Seals and signatures print only when an organizer uploads them. The letter's colour can follow the conference's brand colour; the preview opens full size on phones.</p>
        <Try page="letter" space="organize">Open the letter studio</Try>
      </>
    ),
  },
  {
    id: "2026-12-16-money",
    date: "2026-12-16",
    title: "Money: QuickPay matched with Federal Bank",
    tags: ["fixed"],
    body: <p>QuickPay payments made on Federal Bank's own page were missing. Money now checks each payment with the bank when it opens, or with "Sync with Federal Bank", and counts USD and INR separately.</p>,
  },
  {
    id: "2026-12-11-ask",
    date: "2026-12-11",
    title: "Ask AI shows its answers as cards",
    tags: ["new"],
    body: (
      <>
        <p>Conferences come with their deadline countdown, venues with a verdict from ScholarVault's audit engine (watch list, verified conferences, past audits), and papers and DOIs as cards. Ask it to check references, read a conference's website, or carry your text into Abstract polish, Manuscript Studio or your CV. Each answer shows the credit it used.</p>
        <Try page="ask">Open Ask AI</Try>
      </>
    ),
  },
  {
    id: "2026-12-11-voice",
    date: "2026-12-11",
    title: "Ask in Indian languages, by voice, with files",
    tags: ["new"],
    body: (
      <>
        <p>Speak or type in Hindi, Tamil, Telugu, Bengali, Marathi and more, and the answer comes back in that language. Attach up to three files (PDF, Word, BibTeX); they're read on your device and only their text is sent.</p>
        <Try page="ask">Try voice</Try>
      </>
    ),
  },
  {
    id: "2026-12-11-rate",
    date: "2026-12-11",
    title: "Rate the conferences you reviewed for",
    tags: ["new"],
    body: (
      <>
        <p>After a review, tell researchers how the conference treats its reviewers: whether reviews were taken seriously, deadlines were fair and the chair answered. Anonymous; only an average of five or more ratings is shown, in the conference's verdict.</p>
        <Try page="recognition" space="review">Rate a conference</Try>
      </>
    ),
  },
  {
    id: "2026-12-11-stage",
    date: "2026-12-11",
    title: "Your own video account for the Virtual Stage",
    tags: ["new"],
    body: (
      <>
        <p>Connect Cloudflare RealtimeKit, LiveKit or a meeting link you already use. Keys are tested against the provider before they're saved, and kept encrypted.</p>
        <Try page="stage" space="organize">Connect video</Try>
      </>
    ),
  },
  {
    id: "2026-12-11-signin",
    date: "2026-12-11",
    title: "New sign-in screens",
    tags: ["improved"],
    body: <p>Each sign-in now shows what that workspace gives you: live numbers for researchers, what a review becomes for reviewers, and why to run a conference here for organizers.</p>,
  },
  {
    id: "2026-12-07-vault-import",
    date: "2026-12-07",
    title: "Import your papers into the Research Vault",
    tags: ["new"],
    body: (
      <>
        <p>One box takes a DOI, an arXiv ID, an ORCID iD, or pasted BibTeX or RIS, and says what it found as you type. Drop an export from Google Scholar, ResearchGate or Zotero instead, pick the papers, and they're kept as records beside your files.</p>
        <Try page="vault">Import papers</Try>
      </>
    ),
  },
  {
    id: "2026-12-07-plan",
    date: "2026-12-07",
    title: "Plan and credits",
    tags: ["new"],
    body: (
      <>
        <p>Your Gold card, renewal and receipts; what used your credits, by tool and by day, against last month; today's and this month's limits; and the plans side by side. Nothing here takes a payment.</p>
        <Try page="plan">See your plan</Try>
      </>
    ),
  },
  {
    id: "2026-12-07-invite",
    date: "2026-12-07",
    title: "Invite a colleague",
    tags: ["new"],
    body: (
      <>
        <p>Your invite code under a scratch card, share links for WhatsApp, email and LinkedIn, and each invite's four steps to 50 credits for both of you.</p>
        <Try page="invite">Get your code</Try>
      </>
    ),
  },
  {
    id: "2026-12-07-drawer",
    date: "2026-12-07",
    title: "The phone side panel closes when you pick a page",
    tags: ["fixed"],
    body: <p>Choosing a page from the side panel or the account menu now closes the panel and shows the page. The theme switch keeps it open, since you may want to look first.</p>,
  },
  {
    id: "2026-12-07-vault",
    date: "2026-12-07",
    title: "Research Vault: every file and where it's been",
    tags: ["new"],
    body: (
      <>
        <p>Drafts, the copies you sent, references, data and saved conference checks, each with its history. When a conference asks for changes, send the revised file straight from the vault; the organizers hear at once.</p>
        <Try page="vault">Open the vault</Try>
      </>
    ),
  },
  {
    id: "2026-12-07-help",
    date: "2026-12-07",
    title: "Help and feedback, with answers in one place",
    tags: ["new"],
    body: (
      <>
        <p>Ask the ScholarVault team for help, report something broken, or share an idea. Expert reviews and evidence checks you asked for elsewhere show here too, with the team's answer.</p>
        <Try page="help">Ask us something</Try>
      </>
    ),
  },
  {
    id: "2026-12-07-showcase",
    date: "2026-12-07",
    title: "Showcase: what you'd want someone to see first",
    tags: ["new"],
    body: (
      <>
        <p>A shelf of three, and everything else marked with how it's known to be true: issued here, checked by us, evidence attached, or your word.</p>
        <Try page="showcase">Arrange your shelf</Try>
      </>
    ),
  },
  {
    id: "2026-12-07-numbers",
    date: "2026-12-07",
    title: "Research in numbers, with the h-index drawn",
    tags: ["new"],
    body: (
      <>
        <p>Papers, citations, h-index and i10 counted from the works you say are yours, beside what each other source counts. Plus a UGC CAS research-score estimate that shows its working.</p>
        <Try page="numbers">See your numbers</Try>
      </>
    ),
  },
  {
    id: "2026-12-07-theme",
    date: "2026-12-07",
    title: "Dark theme",
    tags: ["new", "fixed"],
    body: <p>Switch from the account menu, or pick Light, Dark or Same as device in Settings. On phones, the page header no longer covers the top of the side panel.</p>,
  },
  {
    id: "2026-12-06-tools",
    date: "2026-12-06",
    title: "Four writing tools: Manuscript Studio, Abstract polish, Citation map, Academic CV",
    tags: ["new"],
    body: (
      <>
        <p>Lay out a paper in a journal's section order, tighten an abstract change by change, see a paper's neighbours over time, and print a CV where every conference line can be checked.</p>
        <Try page="studio">Start in Manuscript Studio</Try>
      </>
    ),
  },
  {
    id: "2026-12-06-checks",
    date: "2026-12-06",
    title: "Checks before you submit: Conference check, Citation audit, Integrity check",
    tags: ["new"],
    body: (
      <>
        <p>Check a conference's public evidence, find retracted or mismatched references, and catch problems in a draft. Each says what it looked at and what it can't tell you.</p>
        <Try page="venue">Check a conference</Try>
      </>
    ),
  },
  {
    id: "2026-12-05-papers",
    date: "2026-12-05",
    title: "Papers and My conferences, redesigned",
    tags: ["improved"],
    body: (
      <>
        <p>Papers are grouped by who needs to act next, and you can write to the organizers from a paper. My conferences puts deadlines, saved calls and each edition's journey on one page.</p>
        <Try page="papers">Open your papers</Try>
      </>
    ),
  },
  {
    id: "2026-12-05-certs",
    date: "2026-12-05",
    title: "Certificates and Inbox, redesigned",
    tags: ["improved"],
    body: (
      <>
        <p>Certificates as a compact shelf that holds ten as easily as two, with sharing and corrections. The inbox sorts what needs you from what's just news.</p>
        <Try page="certificates">See your certificates</Try>
      </>
    ),
  },
];

/** Which workspaces an entry is about. Not listed: the researcher workspace only. */
const ENTRY_SPACES: Record<string, Space[]> = {
  "2026-12-27-quickpay-minimum":["organize"],
  "2026-12-27-event-summary":["organize"],
  "2026-12-26-workspace-preferences":["research","review","organize"],
  "2026-12-26-sign-in":["research","review","organize"],
  "2026-12-26-public-links":["research","organize"],
  "2026-12-26-workspace-convenience":["research","review","organize"],
  "2026-12-26-stage-presentation-rail":["research","organize"],
  "2026-12-25-stories-relevance":["research"],
  "2026-12-25-stories-editorial":["organize"],
  "2026-12-25-workspace-access": ["research", "review", "organize"],
  "2026-12-25-stage-layout": ["research", "organize"],
  "2026-12-25-stage-backgrounds": ["research", "organize"],
  "2026-12-25-stage-consent": ["research", "organize"],
  "2026-12-25-stage-prejoin": ["organize"],
  "2026-12-25-stage-oled": ["research", "organize"],
  "2026-12-25-stage-file-fit": ["research", "organize"],
  "2026-12-25-stage-people": ["research", "organize"],
  "2026-12-25-stage-video": ["research", "organize"],
  "2026-12-25-stage-meeting-end": ["organize"],
  "2026-12-25-money-tabs": ["organize"],
  "2026-12-28-desk": ["organize"],
  "2026-12-28-access": ["research"],
  "2026-12-28-papers": ["organize"],
  "2026-12-28-studio": ["organize"],
  "2026-12-28-contact": ["research"],
  "2026-12-28-mail": ["organize"],
  "2026-12-28-usage": ["organize"],
  "2026-12-25-checkout-attempts": ["organize"],
  "2026-12-25-access-applications": ["organize"],
  "2026-12-16-money": ["organize"],
  "2026-12-16-letters": ["organize"],
  "2026-12-21-event-details": ["research","organize"],
  "2026-12-21-display": ["research", "review", "organize"],
  "2026-12-21-mobile": ["research", "review", "organize"],
  "2026-12-21-connectors": ["organize"],
  "2026-12-19-broadcast":["organize"],"2026-12-19-review":["review"],
  "2026-12-11-rate": ["review"],
  "2026-12-11-stage": ["organize"],
  "2026-12-11-signin": ["research", "review", "organize"],
  "2026-12-07-drawer": ["research", "review", "organize"],
  "2026-12-07-help": ["research", "review", "organize"],
  "2026-12-07-theme": ["research", "review", "organize"],
};

/** The changelog for one workspace. */
const ADMIN_ENTRIES = new Set(["2026-12-27-quickpay-minimum","2026-12-25-stories-editorial","2026-12-25-money-tabs","2026-12-25-checkout-attempts", "2026-12-25-access-applications", "2026-12-16-money"]);
export function entriesFor(space: Space, admin = false) {
  return ENTRIES.filter((e) => (ENTRY_SPACES[e.id] ?? ["research"]).includes(space) && (!ADMIN_ENTRIES.has(e.id) || admin));
}

/* ── Seen ─────────────────────────────────────────────── */

const KEY = "sv:new:seen";
export const LATEST = ENTRIES[0].id;
const listeners = new Set<() => void>();
const read = () => {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
};
const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));
export const useSeen = () => useSyncExternalStore(subscribe, read, () => LATEST);
/** On until the person has seen the latest entry. */
export const useNewDot = () => useSeen() !== LATEST;

export type SeenHow = "opened" | "dismissed" | "clicked" | "first-visit";
export function markSeen(how: SeenHow) {
  if (read() === LATEST) return;
  try {
    localStorage.setItem(KEY, LATEST);
  } catch {
    /* private mode */
  }
  recordSeen(RELEASE.id, how);
  listeners.forEach((l) => l());
}

/** Where the server write goes once real data is on (release_reads). Not wired yet. */
function recordSeen(_release: string, _how: SeenHow) {
  /* intentionally empty: real data is off, and the table needs approval first */
}
