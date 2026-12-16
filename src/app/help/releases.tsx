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
import { ArrowRight, BadgeCheck, FileSearch, Gift, Landmark, PenLine, ShieldCheck, Smartphone, Star, Video, type LucideIcon } from "lucide-react";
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
  art: "sources" | "credits" | "foil" | "ask" | "voice" | "rate" | "stage" | "money";
  /** Which workspace it belongs to. A highlight is only shown there. */
  space: Space;
  /** Only the platform admin has it (Money, the WhatsApp engine). */
  admin?: boolean;
};

/** The latest update. `notify` puts it in the after-update notice. */
export const RELEASE = {
  id: "2026-12-16-new-dashboard",
  date: "2026-12-16",
  name: "Welcome to the new dashboard",
  notify: true,
  highlights: [
    { id: "audit", space: "research", page: "ask", icon: ShieldCheck, title: "Is this conference real? Ask by its name", line: "Type a conference's name or paste its link. We read its website now and show a verdict in plain words, five areas and who runs it. Ask a reviewer, download the report, or report a scam from the same card.", cta: "Check a conference", art: "ask" },
    { id: "integrity", space: "research", page: "integrity", icon: FileSearch, title: "Integrity check on your own drafts", line: "Pick a draft from your Vault: every reference resolved, retracted work caught, repeated phrases and long sentences marked in place.", cta: "Check a draft", art: "sources" },
    { id: "invite", space: "research", page: "invite", icon: Gift, title: "Invite colleagues with your own link", line: "Your link shows your name. They join with their email and the code is applied for them. 50 credits each once they send their first conference paper.", cta: "Invite a colleague", art: "foil" },
    { id: "orcid", space: "research", page: "home", icon: BadgeCheck, title: "Your record, from your ORCID iD", line: "Add your ORCID iD, or let us find you in OpenAlex. Papers, citations and h-index fill in, each checked against the others.", cta: "Add your ORCID iD", art: "sources" },
    { id: "app", space: "research", page: "settings", icon: Smartphone, title: "Install ScholarVault as an app", line: "On your phone or computer, with notifications when a decision, payment or certificate arrives.", cta: "Install the app", art: "credits" },
    { id: "rate", space: "review", page: "recognition", icon: Star, title: "Rate the conferences you reviewed for", line: "Tell researchers how a conference treats its reviewers. Anonymous; only an average of five or more ratings is ever shown.", cta: "Rate a conference", art: "rate" },
    { id: "letters", space: "organize", page: "letter", icon: PenLine, title: "Acceptance letters from your conference's own details", line: "Name, dates, place and review process come from your conference. Only you upload the seal and signatures, and pick the letter's colour from your brand.", cta: "Open the letter studio", art: "sources" },
    { id: "stage-byo", space: "organize", page: "stage", icon: Video, title: "Run sessions on your own video account", line: "Connect Cloudflare RealtimeKit, LiveKit or your usual meeting link. Keys are tested first and kept encrypted.", cta: "Connect video", art: "stage" },
    { id: "bank-sync", space: "organize", page: "money", icon: Landmark, admin: true, title: "QuickPay matches Federal Bank", line: "Money checks every QuickPay payment against Federal Bank's own records, so payments made on the bank's page are counted too.", cta: "Open Money", art: "money" },
  ] satisfies Highlight[],
};

/** This update's highlights for one workspace; admin-only ones only for the platform admin. */
export function highlightsFor(space: Space, admin: boolean) {
  return RELEASE.highlights.filter((h) => h.space === space && (!("admin" in h) || !h.admin || admin));
}

export const ENTRIES: ChangelogEntry[] = [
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
  "2026-12-11-rate": ["review"],
  "2026-12-11-stage": ["organize"],
  "2026-12-11-signin": ["research", "review", "organize"],
  "2026-12-07-drawer": ["research", "review", "organize"],
  "2026-12-07-help": ["research", "review", "organize"],
  "2026-12-07-theme": ["research", "review", "organize"],
};

/** The changelog for one workspace. */
export function entriesFor(space: Space) {
  return ENTRIES.filter((e) => (ENTRY_SPACES[e.id] ?? ["research"]).includes(space));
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
