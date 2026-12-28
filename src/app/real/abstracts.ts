/**
 * Abstracts on real data: production's submissions route (and this area's extras) mapped into the designed Abstracts
 * board's own shapes: Screening items, Peer review / Decision / Accepted papers, review desks and fee waivers.
 *   GET /api/conferences/organizer/:slug/submissions   submissions, authors, versions, assignments + reviews, invitations
 *   GET /api/real/organizer/:slug/abstracts            registered, letter downloads, guest or signed-in, last email
 *   GET /api/conferences/organizer/:slug/reviewers     the committee's reviewers and their load
 */
import { useMemo } from "react";
import type { ComboboxOption } from "@/components/hairline/combobox";
import type { ScreenItem, ScreenVerdict } from "@/app/conference/ScreeningQueue";
import type { AbstractPaper } from "@/app/organizer/abstracts/AbstractsBoard";
import type { Assignment, Desk, Rec } from "@/app/organizer/abstracts/ReviewDesk";
import type { Waiver } from "@/app/organizer/abstracts/grant";
import { useOrgQuery, shortDay, isoDay } from "./organizer";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type ProdSub = Record<string, any>;
type MailSummary = { template: string; to: string; delivery: ScreenItem["delivery"]; at: string; failureStage?: ScreenItem["deliveryFailureStage"] };
export type Extras = Record<string, { registered?: boolean; letter?: string; guest?: boolean; verified?: boolean; mail?: MailSummary; screeningMail?: Partial<Record<ScreenVerdict, MailSummary>>; ai?: { agents: { name: string; score: number; feedback: string }[]; score: number; verdict: string; comment: string } }>;
export type ProdReviewer = { userId: string; name: string; email: string; institution: string | null; activeAssignments: number };

const REC_OF: Record<string, Rec> = { accept: "accept", accepted: "accept", minor_revision: "minor", minor: "minor", major_revision: "major", major: "major", reject: "reject", rejected: "reject" };
const reviewOf = (a: ProdSub) => (Array.isArray(a.review) ? a.review[0] : a.review) ?? null;
const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : undefined);

export function authorOf(s: ProdSub) {
  const list: ProdSub[] = [...(s.authors ?? [])].sort((a, b) => (a.author_order ?? 0) - (b.author_order ?? 0));
  return list.find((a) => a.is_corresponding) ?? list[0] ?? null;
}

/** One assignment (and its review) as a desk reviewer. */
function toAssignment(a: ProdSub): Assignment & { opened?: string | null; submittedAt?: string | null } {
  const r = reviewOf(a);
  const submitted = r?.status === "submitted" || a.status === "completed";
  const scores = r?.scores && typeof r.scores === "object" ? Object.values(r.scores as Record<string, unknown>).map(Number).filter((n) => Number.isFinite(n)) : [];
  return {
    id: a.id,
    name: a.reviewer_name ?? a.reviewer_email ?? "Reviewer",
    email: a.reviewer_email ?? "",
    due: isoDay(a.due_at) || isoDay(new Date().toISOString()),
    state: submitted ? "reviewed" : ["assigned", "accepted", "in_progress", "reviewing"].includes(String(a.status)) ? "reviewing" : "invited",
    rec: submitted ? REC_OF[String(r?.recommendation)] : undefined,
    score: submitted ? avg(scores) : undefined,
    comments: r?.comments_to_author ?? undefined,
    note: submitted ? r?.confidential_comments ?? undefined : undefined,
    opened: a.manuscript_downloaded_at ?? null,
    submittedAt: submitted ? r?.submitted_at ?? a.completed_at ?? null : null,
  };
}

/** The paper's desk: its assigned reviewers, then anyone invited by email who hasn't an account yet. */
export function guestRevisionAiBlocked(s:ProdSub|undefined):boolean {
  const latest=[...(s?.versions??[])].sort((a:ProdSub,b:ProdSub)=>b.version_number-a.version_number)[0];
  return latest?.version_type==="revision"&&Boolean(latest.uploaded_by_guest_id);
}
export function deskOf(s: ProdSub): Desk {
  const assigned = (s.assignments ?? []).map(toAssignment);
  const invited = (s.invitations ?? [])
    .filter((i: ProdSub) => i.status !== "accepted" && i.status !== "declined")
    .map((i: ProdSub): Assignment => ({ id: `inv:${i.id}`, name: i.email, email: i.email, due: isoDay(i.due_at) || isoDay(i.created_at), state: "invited" }));
  return { reviewers: [...assigned, ...invited] };
}

export function waiverOf(s: ProdSub): Waiver {
  const w = s.custom_answers?.waiver;
  if (!w) return { status: "none" };
  const st = String(w.status);
  if (st === "full_waiver" || st === "concession_50") return { status: st, code: w.concession_code ?? undefined, redeemedBy: w.redeemed_by ?? w.redeemed_registration ?? undefined };
  if (st === "dismissed") return { status: "dismissed" };
  return { status: "none" };
}

export function toPaper(s: ProdSub, x: Extras[string] | undefined): AbstractPaper {
  const a = authorOf(s);
  const desk = deskOf(s);
  const due = (s.assignments ?? []).filter((y: ProdSub) => y.status !== "completed" && y.due_at).map((y: ProdSub) => String(y.due_at)).sort()[0];
  const reviewed = desk.reviewers.filter((r) => r.state === "reviewed");
  const w = s.custom_answers?.waiver;
  return {
    subId: s.id,
    id: s.submission_number,
    title: s.title || "Untitled",
    author: a?.name ?? "Author",
    email: a?.email ?? undefined,
    alternateContact: s.custom_answers?.contact_method && s.custom_answers?.contact_value ? [s.custom_answers.contact_method,s.custom_answers.contact_value].join(' · ') : undefined,
    inst: a?.institution ?? "Not given",
    country: a?.country ?? s.custom_answers?.country ?? undefined,
    applied: Boolean(w && (w.applied || w.requested || w.status === "requested" || w.status === "pending")),
    student: Boolean(s.custom_answers?.is_student),
    track: s.track?.name ?? "No track",
    done: reviewed.length,
    of: desk.reviewers.length,
    due: due ? shortDay(due) : undefined,
    overdue: due ? Date.parse(due) < Date.now() : false,
    recs: reviewed.map((r) => r.rec!).filter(Boolean),
    score: avg(reviewed.map((r) => r.score ?? 0).filter(Boolean)),
    downloaded: x?.letter ? shortDay(x.letter) : false,
    registered: Boolean(x?.registered),
    decision: s.decision_status,
    hasFile: (s.versions ?? []).length > 0,
  };
}

/** Screening rows: guest or signed-in, the file, and whether the email was confirmed. */
export function toScreenItem(s: ProdSub, x: Extras[string] | undefined): ScreenItem {
  const a = authorOf(s);
  const versions: ProdSub[] = [...(s.versions ?? [])].sort((p, q) => (p.version_number ?? 0) - (q.version_number ?? 0));
  const file = versions[versions.length - 1];
  const verdict = s.screening_status === "pending" ? undefined : (s.screening_status as ScreenItem["verdict"]);
  const screeningMail = verdict ? x?.screeningMail?.[verdict] : undefined;
  const reasonEv = [...(s.events ?? [])].filter((e: ProdSub) => e.event_type === "screening.updated").sort((p: ProdSub, q: ProdSub) => String(q.created_at).localeCompare(String(p.created_at)))[0];
  return {
    subId: s.id,
    reference: s.submission_number,
    title: s.title || "Untitled", abstract: s.abstract || undefined,
    author: a?.name ?? "Author",
    email: a?.email ?? "",
    institution: a?.institution ?? "Not given",
    track: s.track?.name ?? "No track",
    source: x?.guest ? "page" : "account",
    file: file?.original_filename ?? "No file yet",
    size: file ? `v${file.version_number ?? versions.length}` : "abstract only",
    emailConfirmed: x?.guest ? Boolean(x.verified) : true,
    received: Date.parse(s.submitted_at ?? s.created_at ?? new Date().toISOString()),
    verdict,
    reason: verdict ? reasonEv?.reason ?? undefined : undefined,
    delivery: verdict ? screeningMail?.delivery ?? "unknown" : undefined,
    deliveryFailureStage: screeningMail?.failureStage,
    note: versions.length > 1 && s.screening_status === "pending" ? `Revised: version ${versions.length} came back after changes were asked.` : undefined,
  };
}

/** What a reviewer set in Reviewer → Availability, plus the reviews taken on this month (for the cap). */
export type Availability = { taking: boolean; cap: number | null; away: { from: string; to: string }[]; thisMonth: number };

/** Why this reviewer may not be free on the due date, or null. "YYYY-MM-DD" dates. */
export function unavailable(av: Availability | undefined, due: string | null): string | null {
  if (!av) return null;
  if (!av.taking) return "Has paused new reviews";
  const d = due ?? new Date().toISOString().slice(0, 10);
  const away = av.away.find((w) => w.from <= d && d <= w.to);
  if (away) return `Away ${away.from} to ${away.to}`;
  if (av.cap && av.thisMonth >= av.cap) return `At their limit of ${av.cap} reviews this month`;
  return null;
}

export type RealAbstracts = {
  slug: string | null;
  loading: boolean;
  error: Error | null;
  subs: ProdSub[];
  allSubs: ProdSub[];
  extras: Extras;
  pool: (ComboboxOption & { load: number; tracks: string[]; conflict?: string; availability?: Availability })[];
  refetch: () => void;
};

export function useRealAbstracts(): RealAbstracts {
  const subs = useOrgQuery<{ submissions: ProdSub[] }>("org-submissions", (slug) => `/conferences/organizer/${slug}/submissions`);
  const extras = useOrgQuery<{ submissions: Extras }>("org-abstracts-extra", (slug) => `/real/organizer/${slug}/abstracts`);
  const reviewers = useOrgQuery<{ reviewers: ProdReviewer[] }>("org-reviewers", (slug) => `/conferences/organizer/${slug}/reviewers`);
  const avail = useOrgQuery<{ availability: Record<string, Availability> }>("org-reviewer-availability", (slug) => `/real/organizer/${slug}/reviewer-availability`);
  // Stable references: the board and the screening queue rebuild their lists when these change, so a new array on
  // every render looped ("Maximum update depth exceeded") and put a just-decided paper back in the queue.
  const list = useMemo(() => (subs.data?.submissions ?? []).filter((s) => !s.withdrawn_at), [subs.data]);
  const extra = useMemo(() => extras.data?.submissions ?? {}, [extras.data]);
  const pool = useMemo(
    () =>
      (reviewers.data?.reviewers ?? []).map((r) => ({
        value: r.userId,
        label: r.name,
        description: `${r.institution ? `${r.institution} · ` : ""}${r.activeAssignments} open`,
        initials: r.name.replace(/^Dr\.?\s*/i, "").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase(),
        load: r.activeAssignments,
        tracks: [],
        availability: avail.data?.availability?.[r.userId],
      })),
    [reviewers.data, avail.data],
  );
  return {
    slug: subs.slug,
    loading: subs.isLoading,
    error: (subs.error as Error | null) ?? null,
    subs: list,
    allSubs: subs.data?.submissions ?? [],
    extras: extra,
    pool,
    refetch: () => void (subs.refetch(), extras.refetch()),
  };
}
