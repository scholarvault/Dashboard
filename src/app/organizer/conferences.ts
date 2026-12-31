/**
 * The organizer's conferences, and which one is open.
 *
 * One conference here is one edition (ICDS 2027). Its series (ICDS) is made
 * behind the scenes from the short name, the way production keeps
 * conference_series → conference_editions, so nobody has to "create a series"
 * first. The sample ones line up with the sample records: ICDS 2026, NCRA and
 * WOSI certificates exist in src/app/public/records.ts, and ICDS 2027 is
 * src/app/conference/edition.ts.
 *
 * Kept in this browser only: the open conference (sv:org:conf) and drafts
 * made with New conference (sv:org:drafts). Samples show only with demo data
 * on; drafts always show, so a new account can start from nothing.
 */
import { useMemo, useSyncExternalStore } from "react";
import { useOrganizerEditions } from "@/app/api";
import { useDemo } from "@/app/demo";

export type Phase = "draft" | "call" | "review" | "live" | "completed";
export type Mode = "in-person" | "online" | "hybrid";

export type KeyDate = { id: string; label: string; at: string };

export type Conference = {
  id: string;
  /** "ICDS 2027" */
  short: string;
  name: string;
  /** "ICDS": every year of one conference shares it. */
  series: string;
  seriesName: string;
  edition: number;
  mode: Mode;
  city?: string;
  starts: string;
  ends: string;
  phase: Phase;
  /** A colour for the switcher tile, from the chart palette. */
  tone: 1 | 2 | 3 | 4 | 5;
  /** registered counts confirmed paid or waived seats; awaitingPayment is separate. Revenue is never converted. */
  numbers: { papers: number; toScreen: number; inReview: number; accepted: number; registered: number; awaitingPayment?: number; paid: number; revenue: number; revenueUsd?: number; revenueByCurrency?: Record<string, number> };
  needs: { toScreen: number; requests: number; failedPayments: number; overdueReviews: number; corrections: number };
  dates: KeyDate[];
  /** Setup checklist steps already done (drafts). */
  setup?: string[];
  sample: boolean;
  /** Read from Supabase (conference_editions and its tables), not a local draft. */
  live?: boolean;
  /** conference_editions.id, for live ones. */
  editionId?: string;
};

const NONE = { papers: 0, toScreen: 0, inReview: 0, accepted: 0, registered: 0, awaitingPayment: 0, paid: 0, revenue: 0 };
const NO_NEEDS = { toScreen: 0, requests: 0, failedPayments: 0, overdueReviews: 0, corrections: 0 };

export const SAMPLE_CONFERENCES: Conference[] = [
  {
    id: "icds-2027",
    short: "ICDS 2027",
    name: "International Conference on Data Systems 2027",
    series: "ICDS",
    seriesName: "International Conference on Data Systems",
    edition: 3,
    mode: "online",
    starts: "2027-02-20",
    ends: "2027-02-21",
    phase: "review",
    tone: 1,
    numbers: { papers: 412, toScreen: 38, inReview: 241, accepted: 121, registered: 81, awaitingPayment: 6, paid: 81, revenue: 434913 },
    needs: { toScreen: 38, requests: 2, failedPayments: 1, overdueReviews: 3, corrections: 1 },
    dates: [
      { id: "abstracts", label: "Abstracts close", at: "2026-12-09" },
      { id: "decisions", label: "Decisions sent", at: "2026-12-30" },
      { id: "early", label: "Early bird ends", at: "2027-01-10" },
      { id: "registration", label: "Registration closes", at: "2027-01-31" },
      { id: "day", label: "Conference day", at: "2027-02-20" },
    ],
    sample: true,
  },
  {
    id: "ncra-2027",
    short: "NCRA 2027",
    name: "National Conference on Research Analytics 2027",
    series: "NCRA",
    seriesName: "National Conference on Research Analytics",
    edition: 3,
    mode: "hybrid",
    city: "Pune",
    starts: "2027-03-12",
    ends: "2027-03-13",
    phase: "call",
    tone: 2,
    numbers: { papers: 64, toScreen: 9, inReview: 0, accepted: 0, registered: 10, awaitingPayment: 2, paid: 10, revenue: 29880 },
    needs: { toScreen: 9, requests: 3, failedPayments: 0, overdueReviews: 0, corrections: 0 },
    dates: [
      { id: "abstracts", label: "Abstracts close", at: "2026-12-09" },
      { id: "early", label: "Early bird ends", at: "2026-12-20" },
      { id: "decisions", label: "Decisions sent", at: "2027-01-15" },
      { id: "registration", label: "Registration closes", at: "2027-02-28" },
      { id: "day", label: "Conference day", at: "2027-03-12" },
    ],
    sample: true,
  },
  {
    id: "wosi-2027",
    short: "WOSI 2027",
    name: "Workshop on Open Science in India 2027",
    series: "WOSI",
    seriesName: "Workshop on Open Science in India",
    edition: 3,
    mode: "online",
    starts: "2027-04-09",
    ends: "2027-04-10",
    phase: "draft",
    tone: 3,
    numbers: NONE,
    needs: NO_NEEDS,
    dates: [{ id: "day", label: "Conference day", at: "2027-04-09" }],
    setup: ["basics", "tracks"],
    sample: true,
  },
  {
    id: "icds-2026",
    short: "ICDS 2026",
    name: "International Conference on Data Systems 2026",
    series: "ICDS",
    seriesName: "International Conference on Data Systems",
    edition: 2,
    mode: "online",
    starts: "2026-02-21",
    ends: "2026-02-22",
    phase: "completed",
    tone: 1,
    numbers: { papers: 356, toScreen: 0, inReview: 0, accepted: 118, registered: 139, awaitingPayment: 3, paid: 139, revenue: 512400 },
    needs: { ...NO_NEEDS, corrections: 2 },
    dates: [{ id: "day", label: "Conference day", at: "2026-02-21" }],
    sample: true,
  },
  {
    id: "ncra-2026",
    short: "NCRA 2026",
    name: "National Conference on Research Analytics 2026",
    series: "NCRA",
    seriesName: "National Conference on Research Analytics",
    edition: 2,
    mode: "hybrid",
    city: "Pune",
    starts: "2026-03-13",
    ends: "2026-03-14",
    phase: "completed",
    tone: 2,
    numbers: { papers: 88, toScreen: 0, inReview: 0, accepted: 41, registered: 63, awaitingPayment: 0, paid: 63, revenue: 151200 },
    needs: NO_NEEDS,
    dates: [{ id: "day", label: "Conference day", at: "2026-03-13" }],
    sample: true,
  },
];

export const PHASE_LABEL: Record<Phase, string> = { draft: "Draft", call: "Call open", review: "In review", live: "Live", completed: "Completed" };
export const MODE_LABEL: Record<Mode, string> = { "in-person": "In person", online: "Online", hybrid: "Hybrid" };

/** Setup, in the order the checklist offers it. Any order works. */
export const SETUP_STEPS: { id: string; title: string; description: string; page: string }[] = [
  { id: "basics", title: "Name, dates and mode", description: "Done when you created it.", page: "edition-settings" },
  { id: "tracks", title: "Tracks and topics", description: "What authors can submit to.", page: "edition-settings" },
  { id: "fees", title: "Fees and payment", description: "Registration passes, early bird, how people pay.", page: "registrations" },
  { id: "reviewers", title: "Invite reviewers", description: "Who reads the papers, and how many each.", page: "reviewers" },
  { id: "site", title: "Put the forms on your website", description: "Embed the abstract and registration forms.", page: "conference-page" },
  { id: "live", title: "Open the call", description: "Submissions start arriving.", page: "conference-page" },
];

/* ── store ───────────────────────────────────────────────── */

const OPEN = "sv:org:conf";
const DRAFTS = "sv:org:drafts";
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));

const read = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};
const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode: works until reload */
  }
};

let openId: string | null = read<string | null>(OPEN, null);
let drafts: Conference[] = read<Conference[]>(DRAFTS, []);

export function openConference(id: string) {
  openId = id;
  write(OPEN, id);
  emit();
}

/** A one-minute start: the rest is the checklist on its Home. */
export function createConference(input: { name: string; short: string; mode: Mode; starts: string; ends: string; city?: string }, existing: Conference[]): Conference {
  const series = input.short.replace(/\s*\d{4}\s*$/, "").trim() || input.short;
  const before = existing.filter((c) => c.series.toLowerCase() === series.toLowerCase());
  const id = `${input.short.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${Date.now().toString(36).slice(-4)}`;
  const conf: Conference = {
    id,
    short: input.short.trim(),
    name: input.name.trim(),
    series,
    seriesName: before[0]?.seriesName ?? input.name.replace(/\s*\d{4}\s*$/, "").trim(),
    edition: before.length ? Math.max(...before.map((c) => c.edition)) + 1 : 1,
    mode: input.mode,
    city: input.city,
    starts: input.starts,
    ends: input.ends || input.starts,
    phase: "draft",
    tone: before[0]?.tone ?? ((((existing.length % 5) + 1) as Conference["tone"])),
    numbers: NONE,
    needs: NO_NEEDS,
    dates: [{ id: "day", label: "Conference day", at: input.starts }],
    setup: ["basics"],
    sample: false,
  };
  drafts = [conf, ...drafts];
  write(DRAFTS, drafts);
  openConference(id);
  return conf;
}

/** Settings → Sample → Reset. */
export function resetConferences() {
  drafts = [];
  openId = null;
  try {
    localStorage.removeItem(DRAFTS);
    localStorage.removeItem(OPEN);
  } catch {
    /* ignore */
  }
  emit();
}

const NO_LIVE: Conference[] = [];

/** Local drafts, then the editions this account runs in Supabase; the samples only with Demo data on. */
export function useConferences(): Conference[] {
  const [demo] = useDemo();
  const own = useSyncExternalStore(subscribe, () => drafts);
  const live = useOrganizerEditions();
  const real = live.data?.editions ?? NO_LIVE;
  return useMemo(() => (demo ? [...own, ...SAMPLE_CONFERENCES] : [...own, ...real]), [demo, own, real]);
}

/** Whether the real list is still loading, so a board can wait rather than flash "no conferences". */
export function useConferencesLoading(): boolean {
  const live = useOrganizerEditions();
  return live.live && live.isLoading;
}

/** The conference that's open, or the most pressing one, or none. */
export function useCurrentConference(): Conference | null {
  const all = useConferences();
  const id = useSyncExternalStore(subscribe, () => openId);
  return all.find((c) => c.id === id) ?? all.find((c) => c.phase !== "completed" && c.phase !== "draft") ?? all[0] ?? null;
}

/* ── dates ───────────────────────────────────────────────── */

const DAY = 86_400_000;
const midnight = (iso: string) => new Date(`${iso}T00:00:00`).getTime();
const today = () => {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
};
export const daysUntil = (iso: string) => Math.round((midnight(iso) - today()) / DAY);
export const shortDate = (iso: string) => !iso ? "Date to be confirmed" : new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
export const longDate = (iso: string) => !iso ? "Date to be confirmed" : new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
export function dateRange(c: Conference) {
  if (!c.starts) return "Dates not set";
  if (!c.ends || c.ends === c.starts) return longDate(c.starts);
  const a = new Date(`${c.starts}T00:00:00`);
  const b = new Date(`${c.ends}T00:00:00`);
  return a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear() ? `${a.getDate()}–${longDate(c.ends)}` : `${shortDate(c.starts)} – ${longDate(c.ends)}`;
}
/** "75 days to go", "Tomorrow", "Today", "Ended 21 Feb 2026". */
export function countdown(c: Conference) {
  if (!c.starts) return "Date to be confirmed";
  const d = daysUntil(c.starts);
  if (c.phase === "completed" || d < 0) return `Ended ${longDate(c.ends || c.starts)}`;
  return d === 0 ? "Today" : d === 1 ? "Tomorrow" : `${d} days to go`;
}
export const needsTotal = (c: Conference) => needsRows(c).reduce((sum, r) => sum + r.count, 0);

/** What a "Needs you" row says and where it goes. */
export function needsRows(c: Conference): { id: keyof Conference["needs"]; count: number; label: string; page: string }[] {
  const n = c.needs;
  const rows: { id: keyof Conference["needs"]; count: number; label: string; page: string }[] = [
    { id: "toScreen", count: n.toScreen, label: n.toScreen === 1 ? "paper to screen" : "papers to screen", page: "screening" },
    { id: "overdueReviews", count: n.overdueReviews, label: n.overdueReviews === 1 ? "review overdue" : "reviews overdue", page: "reviewers" },
    { id: "requests", count: n.requests, label: n.requests === 1 ? "request unanswered" : "requests unanswered", page: "requests" },
    { id: "failedPayments", count: n.failedPayments, label: n.failedPayments === 1 ? "payment failed" : "payments failed", page: "registrations" },
    { id: "corrections", count: n.corrections, label: n.corrections === 1 ? "certificate correction" : "certificate corrections", page: "credentials" },
  ];
  // Payments, support and certificate corrections can still need attention after the event.
  return rows.filter((r) => r.count > 0 && !(c.phase === "completed" && (r.id === "toScreen" || r.id === "overdueReviews")));
}
