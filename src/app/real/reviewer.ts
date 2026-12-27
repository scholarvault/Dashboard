/**
 * Real-data hooks and mappers for the reviewer area: they turn API answers into the designed components' own data
 * shapes. Owned by the reviewer rework. Read docs/13-real-data-rework-brief.md first.
 *
 * - useReviewerOverview: GET /api/real/reviewer/overview (worker/prod/real/reviewer.ts), for the reviewer widgets.
 * - useLiveDesk: one real assignment in the designed review desk (src/app/review/ReviewDesk.tsx): production's
 *   GET/PATCH /api/conferences/reviewer/assignments/:id, the paper opened only through .../document (which records
 *   manuscript_downloaded_at; the server refuses to take a review before that), and the fairness checks.
 * - notesToText / textToNotes: the desk's pinned notes as the plain text production stores in conference_reviews.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMe, useTokenGetter,useAccountScope, type Live } from "@/app/api";

/* ── fetch helpers ───────────────────────────────────────── */

export function useApi() {
  const token = useTokenGetter();
  return useCallback(
    async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
      const t = await token();
      const res = await fetch(`/api${path}`, { ...init, headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}), ...init.headers } });
      const json = (await res.json().catch(() => ({}))) as T & { error?: string };
      if (!res.ok) throw new Error(json.error ?? `The server answered ${res.status}`);
      return json;
    },
    [token],
  );
}

/** True when real data is read (Demo data off, an account to read for). Same rule as every other live widget. */
export function useReviewerLive(): boolean {
  return useMe().live;
}

/* ── the widgets' overview ───────────────────────────────── */

export type ReviewerItem = {
  id: string;
  number: string | null;
  title: string;
  conference: string;
  track: string | null;
  /** The assignment's own status: assigned (conflict not answered yet), accepted, in_progress, completed, declined, cancelled. */
  status: string;
  review: "open" | "draft" | "done";
  conflict: string;
  scored: number;
  recommendation: string | null;
  opened: string | null;
  dueAt: string | null;
  completedAt: string | null;
  overdue: boolean;
};
export type ReviewerInvitation = { id: string; status: string; conference: string; track: string | null; paper: { number: string | null; title: string } | null; dueAt: string | null; expiresAt: string | null; at: string; message: string | null };
export type ReviewerCertificate = { number: string; title: string | null; status: string; issuedAt: string | null; conference: string; hasPdf: boolean };
export type ReviewerAvailability = { taking: boolean; cap: number; away: { from: string; to: string }[] };
export type ReviewerOverview = {
  items: ReviewerItem[];
  invitations: ReviewerInvitation[];
  record: { assigned: number; completed: number; editions: number; onTime: number | null; avgDays: number | null; dueThisMonth: number; accepted: number };
  certificates: ReviewerCertificate[];
  rubrics: { conference: string; criteria: { id: string; label: string; scale: number }[] }[];
  expertise: { profile: string[]; reviewed: { k: string; n: number }[] };
  availability: ReviewerAvailability | null;
  orcid: string | null;
};

const OFF = { live: false, data: undefined, isLoading: false, error: null } as const;

export function useReviewerOverview(): Live<ReviewerOverview> & { retry?: () => void } {
  const account=useAccountScope();
  const live = useReviewerLive();
  const api = useApi();
  const q = useQuery({ queryKey: ["reviewer-overview",account], enabled: live, refetchInterval:60000, queryFn: () => api<ReviewerOverview>("/real/reviewer/overview") });
  if (!live) return OFF;
  return { live: true, data: q.data, isLoading: q.isLoading, error: q.error, retry: () => void q.refetch() };
}

/** After a write: the widgets, the assigned list and the open desk read again. */
export function useReviewerRefresh() {
  const qc = useQueryClient();
  return useCallback(() => {
    void qc.invalidateQueries({ queryKey: ["me"] });
    void qc.invalidateQueries({ queryKey: ["reviewer-overview"] });
    void qc.invalidateQueries({ queryKey: ["review-home"] });
    void qc.invalidateQueries({ queryKey: ["review-assignment"] });
    void qc.invalidateQueries({ queryKey: ["review-ratings"] });
  }, [qc]);
}

/** The open item the single-paper widgets (conflict, review) work on: conflicts first, then the earliest due. */
export function nextItem(items: ReviewerItem[], want: "conflict" | "review"): ReviewerItem | null {
  const active = items.filter((i) => i.status !== "declined" && i.status !== "expired" && i.status !== "cancelled" && i.review !== "done");
  const pool = want === "conflict" ? active.filter((i) => i.status === "assigned" && i.conflict === "none") : active;
  return [...pool].sort((a, b) => (a.dueAt ? Date.parse(a.dueAt) : Infinity) - (b.dueAt ? Date.parse(b.dueAt) : Infinity))[0] ?? null;
}

import {reviewDays} from "../review/deadline";
export const daysTo = (iso: string | null) => (iso ? reviewDays(iso) : null);
export const shortDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "");

/* ── notes ⇄ text ────────────────────────────────────────── */

export type NoteKind = "strength" | "fix" | "question";
export type DeskNote = { id: string; section: string; kind: NoteKind; text: string; chairOnly: boolean };
const HEAD: Record<NoteKind, string> = { strength: "What works", fix: "What to change", question: "Questions for you" };

/** The notes as the text production keeps: grouped by kind, each line "- [Section] note". */
export function notesToText(notes: DeskNote[], titleOf: (section: string) => string): string {
  return (["strength", "fix", "question"] as NoteKind[])
    .map((k) => {
      const list = notes.filter((n) => n.kind === k);
      if (!list.length) return "";
      return `${HEAD[k]}\n${list.map((n) => `- [${titleOf(n.section)}] ${n.text.replace(/\s*\n\s*/g, " ")}`).join("\n")}`;
    })
    .filter(Boolean)
    .join("\n\n");
}

/** Back from that text. Text written elsewhere (production's plain form) becomes one note on the whole paper. */
export function textToNotes(text: string | null, chairOnly: boolean, sectionOf: (title: string) => string, fallbackSection: string): DeskNote[] {
  if (!text?.trim()) return [];
  const out: DeskNote[] = [];
  let kind: NoteKind | null = null;
  let loose: string[] = [];
  const flush = () => {
    if (loose.length) out.push({ id: crypto.randomUUID(), section: fallbackSection, kind: kind ?? "fix", text: loose.join(" ").trim(), chairOnly });
    loose = [];
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const head = (Object.keys(HEAD) as NoteKind[]).find((k) => HEAD[k].toLowerCase() === line.toLowerCase());
    if (head) {
      flush();
      kind = head;
      continue;
    }
    const m = /^-\s*\[([^\]]+)\]\s*(.+)$/.exec(line);
    if (m) {
      flush();
      out.push({ id: crypto.randomUUID(), section: sectionOf(m[1]), kind: kind ?? "fix", text: m[2], chairOnly });
    } else loose.push(line);
  }
  flush();
  return out;
}

/* ── one assignment in the designed desk ─────────────────── */

type ReviewRow = { scores: Record<string, number> | null; recommendation: string | null; comments_to_author: string | null; confidential_comments: string | null; status: string; submitted_at: string | null; updated_at: string | null };
export type AssignmentRow = {
  id: string;
  status: string;
  conflict_status: string;
  due_at: string | null;
  manuscript_downloaded_at: string | null;
  submission: { id: string; submission_number: string; submission_type?: string | null; title: string; abstract: string | null; keywords: string[] | null; track?: { name: string } | null; versions?: { version_number: number; created_at: string }[] | null };
  review?: ReviewRow | ReviewRow[] | null;
};
export type DeskChecks = { checks: { label: string; ok: boolean }[]; overlap: string | null };

export function reviewOf(a: AssignmentRow | undefined): ReviewRow | null {
  if (!a?.review) return null;
  return Array.isArray(a.review) ? (a.review[0] ?? null) : a.review;
}

/** The assignment, its edition's name, and the fairness checks. Off with Demo data on. */
export function useLiveDesk(id: string, enabled: boolean) {
  const account=useAccountScope();
  const api = useApi();
  const refresh = useReviewerRefresh();
  const asg = useQuery({ queryKey: ["review-assignment", id,account], enabled, queryFn: () => api<{ assignment: AssignmentRow }>(`/conferences/reviewer/assignments/${encodeURIComponent(id)}`) });
  const checks = useQuery({ queryKey: ["review-checks", id,account], enabled, queryFn: () => api<DeskChecks>(`/real/reviewer/assignments/${encodeURIComponent(id)}/checks`) });
  // The edition's short name comes from the overview (the assignment route returns the paper only).
  const overview = useQuery({ queryKey: ["reviewer-overview",account], enabled, queryFn: () => api<ReviewerOverview>("/real/reviewer/overview") });
  const conference = overview.data?.items.find((i) => i.id === id)?.conference ?? "";

  const declare = useCallback(
    async (conflict: boolean) => {
      await api(`/conferences/reviewer/assignments/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ action: "conflict", has_conflict: conflict }) });
      await asg.refetch();
      refresh();
    },
    [api, id, asg, refresh],
  );

  /** Opens the paper through the tracked route (the chair sees when), as a download, like production. */
  const openPaper = useCallback(async () => {
    const j = await api<{ url: string; filename?: string }>(`/conferences/reviewer/assignments/${encodeURIComponent(id)}/document`);
    const link = document.createElement("a");
    link.href = j.url;
    link.download = j.filename || "paper.pdf";
    link.target = "_blank";
    link.rel = "noreferrer";
    document.body.appendChild(link);
    link.click();
    link.remove();
    await asg.refetch();
    refresh();
  }, [api, id, asg, refresh]);

  const save = useCallback(
    async (body: { scores: Record<string, number>; recommendation: string; comments_to_author: string; confidential_comments: string; submit: boolean }) => {
      await api(`/conferences/reviewer/assignments/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) });
      await asg.refetch();
      refresh();
    },
    [api, id, asg, refresh],
  );

  return { asg, checks, conference, declare, openPaper, save };
}

/**
 * Saves a draft a moment after the last change, once there is a verdict (production refuses a draft without one).
 * `key` is the draft as text: nothing is sent until it differs from what was loaded or last saved, so opening the
 * desk (or React's double effects in development) never writes. Returns what the dock shows.
 */
export function useAutosave(key: string, ready: boolean, run: () => Promise<void>) {
  const [state, setState] = useState<{ kind: "idle" | "saving" | "saved" | "error"; at?: string; error?: string }>({ kind: "idle" });
  const last = useRef(key);
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  });
  useEffect(() => {
    if (!ready || key === last.current) return;
    const t = window.setTimeout(() => {
      setState({ kind: "saving" });
      runRef
        .current()
        .then(() => {
          last.current = key;
          setState({ kind: "saved", at: new Date().toISOString() });
        })
        .catch((e: unknown) => setState({ kind: "error", error: e instanceof Error ? e.message : "The draft wasn't saved" }));
    }, 1800);
    return () => clearTimeout(t);
  }, [key, ready]);
  return state;
}

/** Split an abstract into the paragraphs the desk shows. */
export function paragraphs(text: string | null): string[] {
  const list = (text ?? "")
    .split(/\n\s*\n|\r\n\s*\r\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  return list;
}
