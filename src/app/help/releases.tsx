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
import { ArrowRight, CreditCard, Gift, Library, type LucideIcon } from "lucide-react";
import type { ChangelogEntry } from "@/components/hairline/changelog-trace";

const Try = ({ page, children }: { page: string; children: ReactNode }) => (
  <Link to="/$space/$page" params={{ space: "research", page }} className="mt-2 inline-flex items-center gap-1 text-[12px] font-medium text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink">
    {children} <ArrowRight className="size-3" />
  </Link>
);

export type Highlight = { id: string; page: string; icon: LucideIcon; title: string; line: string; cta: string; art: "sources" | "credits" | "foil" };

/** The latest update. `notify` puts it in the after-update notice. */
export const RELEASE = {
  id: "2026-12-07-update",
  date: "2026-12-07",
  name: "7 December update",
  notify: true,
  highlights: [
    { id: "vault-import", page: "vault", icon: Library, title: "Bring your papers into the Vault", line: "Paste a DOI, an arXiv ID or your ORCID iD, or drop a BibTeX, RIS or CSV export from Scholar, ResearchGate or Zotero.", cta: "Import papers", art: "sources" },
    { id: "plan", page: "plan", icon: CreditCard, title: "Plan and credits, redrawn", line: "Where your credits went, day by day and by tool, your limits, and Free and Gold side by side in rupees or dollars.", cta: "See your plan", art: "credits" },
    { id: "invite", page: "invite", icon: Gift, title: "Invite a colleague", line: "Scratch for your code, share it, and follow each invite until you both get 50 credits.", cta: "Get your code", art: "foil" },
  ] satisfies Highlight[],
};

export const ENTRIES: ChangelogEntry[] = [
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
