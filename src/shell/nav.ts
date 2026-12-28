import { ChartNoAxesColumn } from "lucide-react";
/**
 * The proposed navigation, per workspace. Built from the read-only audit of
 * app.scholarvault.in: every live page has a home here (see `from`), and
 * pages that did the same job are merged.
 */
import { AiMark } from "@/components/brand/ai-mark";
import {
  Award,
  Presentation,
  BarChart3,
  BookOpenCheck,
  ClipboardCheck,
  FileText,
  FolderLock,
  Globe,
  GraduationCap,
  HandCoins,
  HelpCircle,
  Home,
  Inbox,
  Layers,
  LayoutDashboard,
  Library,
  MailOpen,
  Mic,
  Network,
  Newspaper,
  PenLine,
  Plug,
  Quote,
  Radio,
  ScanSearch,
  Send,
  Settings,
  Settings2,
  ShieldCheck,
  Sparkles,
  Telescope,
  Trophy,
  UserRound,
  UsersRound,
  Wallet,
  Wrench,
  CalendarPlus,
} from "lucide-react";
import type { SidebarSection, SidebarItem } from "@/components/hairline/sidebar";
import type { Role } from "@/widgets/catalog";
import { SAMPLE_CONFERENCES, type Conference } from "@/app/organizer/conferences";

export type NavNote = { id: string; from: string[] };

/**
 * Each category is a collapsible group (Hairline Sidebar: an item with
 * `items` opens and closes, like the prototype's Participate / Research
 * tools / Library). The top three rows stay ungrouped: they are used daily.
 *
 * Virtual Stage is not a permanent row. `liveDay` is true from one hour
 * before a stage the person is part of until it ends; only then does the
 * row appear, with a live dot. Organizers also see it once a stage is
 * scheduled, inside the edition group, because they set it up in advance.
 */
/** What the static NAV (preview, page labels) shows for organizers: the sample conference. */
const SAMPLE_OPEN = SAMPLE_CONFERENCES[0];

/** Pages that open from somewhere other than a sidebar row, with the row they belong under. */
export const ORGANIZER_ALIAS: Record<string, { label: string; under: string }> = {
  screening: { label: "Screening", under: "abstracts" },
  letter: { label: "Acceptance letter", under: "abstracts" },
  corrections: { label: "Certificate corrections", under: "credentials" },
  connections: { label: "Connections", under: "edition-settings" },
  series: { label: "Series", under: "overview" },
  editions: { label: "Editions", under: "overview" },
  audience: { label: "Audience and comments", under: "overview" },
};

export function navFor(role: Role, { liveDay = false, conference, admin = true }: { liveDay?: boolean; stageScheduled?: boolean; conference?: Conference | null; admin?: boolean } = {}): SidebarSection[] {
  const stage: SidebarItem = { id: "stage", label: liveDay ? "Virtual Stage · live" : "Virtual Stage", icon: liveDay ? Radio : Mic, dot: liveDay };
  if (role === "researcher")
    return [
      {
        id: "main",
        items: [
          { id: "home", label: "Home", icon: Home },
          { id: "ask", label: "Ask AI", icon: AiMark },
          { id: "inbox", label: "Inbox", icon: Inbox, badge: 3 },
          ...(liveDay ? [stage] : []),
        ],
      },
      {
        id: "groups",
        items: [
          {
            id: "participate",
            label: "Participate",
            icon: Telescope,
            items: [
              { id: "conferences", label: "My conferences", icon: Telescope },
              { id: "papers", label: "Papers and submissions", icon: FileText, badge: 1 },
              { id: "certificates", label: "Certificates", icon: Award },
            ],
          },
          {
            id: "tools",
            label: "Research tools",
            icon: Wrench,
            items: [
              { id: "venue", label: "Conference check", icon: ShieldCheck },
              { id: "cite", label: "Citation audit", icon: Quote },
              { id: "integrity", label: "Integrity check", icon: ScanSearch },
              { id: "studio", label: "Manuscript Studio", icon: Layers },
              { id: "map", label: "Citation map", icon: Network },
              { id: "polish", label: "Abstract polish", icon: PenLine },
              { id: "cv", label: "Academic CV", icon: UserRound },
            ],
          },
          {
            id: "library",
            label: "Library",
            icon: Library,
            items: [
              { id: "numbers", label: "Research in numbers", icon: GraduationCap },
              { id: "showcase", label: "Showcase", icon: Trophy },
              { id: "vault", label: "Research Vault", icon: FolderLock },
              { id: "connectors", label: "Connectors", icon: Plug },
            ],
          },
        ],
      },
    ];
  if (role === "organizer") {
    // Two levels (docs/06-organizer-plan.md): Overview is every conference; below it, the open conference's own pages.
    // The first row of that section is the switcher ("ICDS 2027"), not a page. No AI chat for organizers: Ctrl+K
    // search answers their questions instead.
    const c = conference === undefined ? SAMPLE_OPEN : conference;
    const n = c?.phase === "completed" ? { ...c.needs, toScreen: 0, overdueReviews: 0 } : c?.needs;
    return [
      {
        id: "main",
        items: [
          { id: "overview", label: "Overview", icon: LayoutDashboard },
          { id: "inbox", label: "Inbox", icon: Inbox, badge: 5 },
          // Not tied to one conference: messages reach people across all of them, a stage can serve any, accounts are connected once.
          { id: "messages", label: "Messages", icon: Send },
          // The platform admin's desk (QuickPay, invoices, ledger). Other organizers never see it; the Worker refuses them too.
          ...(admin ? [{ id: "money", label: "Money", icon: Wallet }, { id: "usage", label: "Usage", icon: ChartNoAxesColumn }, { id: "stories", label: "Research Stories", icon: Newspaper }] : []),
          { id: "stage", label: liveDay ? "Virtual Stage · live" : "Virtual Stage", icon: liveDay ? Radio : Mic, dot: liveDay },
          { id: "connectors", label: "Connectors", icon: Plug },
        ],
      },
      // One collapsed "Conference" group: its pages are about whichever conference is open. The page header
      // ("ICDS 2027 ⇅") switches it, and the choice is remembered for the next visit.
      c
        ? {
            id: "groups",
            items: [
              {
                id: "conference",
                label: "Conference",
                icon: Presentation,
                dot: Boolean(n && Object.values(n).some((v) => v > 0)),
                items: [
                  { id: "home", label: "Home", icon: Home },
                  { id: "abstracts", label: "Abstracts", icon: ClipboardCheck, badge: n?.toScreen || undefined },
                  { id: "reviewers", label: "Reviewers", icon: UsersRound, badge: n?.overdueReviews || undefined },
                  { id: "people", label: "People and programme", icon: Mic },
                  { id: "requests", label: "Requests", icon: HandCoins, badge: n?.requests || undefined },
                  { id: "registrations", label: "Registrations and payments", icon: BarChart3, badge: n?.failedPayments || undefined },
                  { id: "credentials", label: "Certificates", icon: Award, badge: n?.corrections || undefined },
                  { id: "conference-page", label: "Conference page", icon: Globe },
                  { id: "edition-settings", label: "Conference settings", icon: Settings2 },
                ],
              },
            ],
          }
        : { id: "groups", items: [{ id: "new-conference", label: "New conference", icon: CalendarPlus }] },
    ];
  }
  return [
    {
      id: "main",
      items: [
        { id: "overview", label: "Overview", icon: LayoutDashboard },
        { id: "assignments", label: "Assignments", icon: ClipboardCheck, badge: 3 },
        { id: "invitations", label: "Invitations", icon: MailOpen, badge: 2 },
      ],
    },
    {
      id: "groups",
      items: [
        {
          id: "reviewing",
          label: "Reviewing",
          icon: BookOpenCheck,
          items: [
            { id: "guidelines", label: "Guidelines", icon: BookOpenCheck },
            { id: "conflicts", label: "Conflicts and expertise", icon: ShieldCheck },
          ],
        },
        {
          id: "record",
          label: "Your record",
          icon: Trophy,
          items: [
            { id: "recognition", label: "Recognition", icon: Trophy },
            { id: "connectors", label: "Connectors", icon: Plug },
          ],
        },
      ],
    },
  ];
}

export const NAV: Record<Role, SidebarSection[]> = {
  researcher: navFor("researcher"),
  organizer: navFor("organizer"),
  reviewer: navFor("reviewer"),
};

/** Who sees Virtual Stage, and when. Shown on the Navigation page. */
export const STAGE_RULE: { who: string; when: string; where: string }[] = [
  { who: "Researcher", when: "From one hour before a session they registered for until it ends", where: "A live row at the top of the menu, a banner on Home and on the phone dock's Home. Afterwards, replays live on the conference page." },
  { who: "Organizer", when: "Once a stage is scheduled for the edition; a live dot on the day", where: "Inside the edition group, next to Certificates. Ad-hoc meetings start from Ctrl K, not a permanent row." },
  { who: "Reviewer", when: "Never", where: "Reviewers join as attendees through the researcher workspace." },
];

export const FOOTER: SidebarItem[] = [
  { id: "help", label: "Help and feedback", icon: HelpCircle },
  { id: "new", label: "What's new", icon: Sparkles, dot: true },
  { id: "settings", label: "Settings", icon: Settings },
];

export const WORKSPACES = [
  { id: "researcher", name: "Research", detail: "Your papers and record" },
  { id: "reviewer", name: "Review", detail: "Papers you review" },
  { id: "organizer", name: "Organizer", detail: "Conferences you run" },
];

/** Where each live-app page goes in the new menu. */
export const MIGRATION: { now: string; path: string; goes: string; why: string }[] = [
  { now: "Home", path: "/dashboard", goes: "Home", why: "Becomes a board of widgets with states, arranged by what is due." },
  { now: "Conference Finder, History", path: "/dashboard/verify", goes: "Conferences → Find, and Conference check", why: "Finding and checking are different jobs; the check is a tool." },
  { now: "My Conferences, Registrations", path: "/dashboard/conferences", goes: "Conferences", why: "One page with tabs: Saved, Registered, Upcoming, Past." },
  { now: "Submissions, Universal tracker, Draft shelf", path: "/dashboard/submissions", goes: "Papers", why: "A paper is one thing from draft to certificate; three pages tracked it." },
  { now: "Certificates", path: "/dashboard/certificates", goes: "Certificates", why: "Kept. Adds the QR to each card." },
  { now: "Academic Impact & PBAS", path: "/dashboard/profile/academic-impact", goes: "Record → Impact and PBAS", why: "Your record, not a tool." },
  { now: "LitMaps Citation Graph", path: "/dashboard/litmaps", goes: "Tools → Citation map", why: "Named for what it does." },
  { now: "Smart Citations & BibTeX", path: "/dashboard/citations", goes: "Tools → Citation audit", why: "Now resolves and checks every reference." },
  { now: "Tone & Abstract Studio", path: "/dashboard/tone-studio", goes: "Tools → Abstract polish", why: "Edits shown as a diff." },
  { now: "AI Resume Maker", path: "/dashboard/resume-maker", goes: "Tools → Academic CV", why: "Built from the verified record." },
  { now: "Plagiarism & AI Checker", path: "/dashboard/integrity", goes: "Tools → Integrity check", why: "Reads your draft only: references, retractions, repeated phrasing." },
  { now: "Research Vault", path: "/dashboard/vault", goes: "Record → Research Vault", why: "Kept." },
  { now: "Bell (6), gift, crown", path: "top bar", goes: "Inbox, plan card in sidebar", why: "One inbox for notifications and actions; the plan sits once, in the sidebar." },
  { now: "Settings (7 tabs)", path: "/dashboard/settings", goes: "Settings, from the user menu and the sidebar foot", why: "Kept; the account overview moves to Profile." },
  { now: "Organizer: Portfolio", path: "/organizer", goes: "Overview", why: "A board of organizer widgets with states; the edition picker sits in the switcher." },
  { now: "Organizer: Conference Series, Editions", path: "/organizer/series, /editions", goes: "Conferences group", why: "Series carry from year to year; each edition opens its own group." },
  { now: "Edition tabs: Abstracts, People & programme, Requests, Registrations, Completion & certificates", path: "/organizer/editions/[slug]", goes: "Edition group rows", why: "Each tab becomes a row, so the badge counts show without opening the edition." },
  { now: "Submissions, Reviewers, Registrations (all editions)", path: "/organizer/submissions…", goes: "Edition group, with an All editions filter", why: "The same list twice (portfolio and edition) becomes one list with a scope switch." },
  { now: "Credentials", path: "/organizer/credentials", goes: "Edition → Certificates", why: "One place for the roster, issuing and the certificate menu." },
  { now: "Edition gear menu: Letterhead engine, System health & SCVS, Edition setup, Website connection kit", path: "editions/[slug] ⚙", goes: "Edition → Edition settings (four tabs)", why: "Settings were hidden behind a gear icon; now a labelled row." },
  { now: "Virtual Stages Hub", path: "/organizer/stages", goes: "Edition → Virtual Stage, once scheduled", why: "It is used on conference day; see the stage rule." },
  { now: "Reach and integrations: Messages, Connections", path: "/organizer/messages, /connections", goes: "Reach and integrations", why: "Kept as its own group, with Audience and comments added." },
  { now: "Bell (5)", path: "top bar", goes: "Inbox", why: "Notifications and things waiting on you, in one list with filters." },
  { now: "Reviewer: Overview, Assignments, Guidelines", path: "/reviewer", goes: "Review workspace", why: "Adds Invitations and Reviewer record." },
];
