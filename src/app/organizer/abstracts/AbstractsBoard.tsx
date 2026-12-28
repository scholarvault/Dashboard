/**
 * Abstracts, redesigned (Dec 2026), on production's three steps:
 *   1 Screening → 2 Peer review → 3 Decision, then Accepted.
 * One strip across the top picks the step; each step is the tool for that job.
 *  - Screening: the Screening queue (Pass, Ask for changes, Decline; the email
 *    is shown before it goes, with five seconds to undo).
 *  - Peer review: each paper opens into a review desk (ReviewDesk.tsx):
 *    assign reviewers with a due date, or run the AI committee review, whose
 *    feedback can be carried into the decision.
 *  - Decision: each paper opens into a decision desk: verdict, the note to the
 *    author (imported from the AI or a reviewer, then edited), confirm and send.
 *    Tick several to Accept or Reject together, with Undo.
 *  - Accepted: the acceptance email already carries the letter, so this shows
 *    who has downloaded it and who has registered, with Resend acceptance.
 * Every desk opens with the paper's own toolbar (PaperBar.tsx): Copy tracker,
 * Abstract PDF, Fee waiver, Resend confirmation or decision, Email log.
 * DataTable turns each row into a card on a phone, so one build fits both.
 * Sample papers and people with Demo data on; nothing is sent or saved.
 * With it off, the same board on the open conference's own submissions
 * (src/app/real/abstracts.ts): screening, assign and invite reviewers, the
 * AI committee review (Sarvam), decisions, waivers and every resend go
 * through production's routes; letter downloads and registrations are read
 * from the submission's events and registrations.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {DuplicatePaperDesk} from "./DuplicatePaperDesk";
import {AuthorPapers} from "./AuthorPapers";
import { guestRevisionAiBlocked, toPaper, toScreenItem, deskOf as realDesk, waiverOf as realWaiver, useRealAbstracts, type ProdSub } from "@/app/real/abstracts";
import { useOpenAuthed, useOrgApi, useRealMode, useRefreshOrg } from "@/app/real/organizer";
import type { ScreeningFeed } from "@/app/conference/ScreeningQueue";
import type { AiReport, PaperOps, Verdict } from "./ReviewDesk";
import type { BarOps } from "./PaperBar";
import { ArrowRight, CircleCheck, FileSignature, Gavel, ScanSearch, UsersRound } from "lucide-react";
import { DataTable, type DataTableColumn } from "@/components/hairline/data-table";
import { choice, ABSTRACT_STAGES, cleanSort, useBrowseScope, useBrowsePreference } from "@/app/browse-preferences";
import { NumberRoll } from "@/components/hairline/number-roll";
import { toast } from "@/components/hairline/toast-stack";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ScreeningQueue } from "@/app/conference/ScreeningQueue";
import { useNavigate } from "@tanstack/react-router";
import { useCurrentConference } from "../conferences";
import { Decision, deskScore, PeerReview, REC, sampleDesk, type Desk, type Rec } from "./ReviewDesk";
import { PaperBar } from "./PaperBar";
import type { Waiver } from "./grant";

type Paper = {
  desk?: Desk;
  waiver?: Waiver;
  id: string;
  title: string;
  author: string;
  inst: string;
  track: string;
  /** The institution's country, from its ROR record. */
  country?: string;
  ror?: string;
  applied?: boolean;
  done: number;
  of: number;
  due?: string;
  overdue?: boolean;
  recs?: Rec[];
  score?: number;
  flag?: string;
  /** When the author downloaded the acceptance letter, if they have. */
  downloaded?: string | false;
  registered?: boolean;
  /** Real records: conference_submissions.id, the author's email, the decision, whether a file was sent. */
  subId?: string;
  email?: string;
  alternateContact?: string;
  student?: boolean;
  decision?: string;
  hasFile?: boolean;
};
export type AbstractPaper = Paper;

const REVIEW: Paper[] = [
  { id: "SV-ICDS-0398", title: "Federated learning for crop yield prediction in semi-arid districts", author: "R. Nair", inst: "Sample agricultural university", country: "India", ror: "Sample Agricultural University", applied: true, track: "Applied ML", done: 1, of: 2, due: "9 Dec", overdue: true },
  { id: "SV-ICDS-0405", title: "Edge caching for research data portals on rural networks", author: "M. Joseph", inst: "Sample institute of technology", country: "India", ror: "Sample Institute of Technology", track: "Data engineering", done: 0, of: 2, due: "12 Dec" },
  { id: "SV-ICDS-0407", title: "Detecting paper-mill text with stylometric drift", author: "K. Bose", inst: "Sample university", country: "United Kingdom", ror: "Sample University", track: "Integrity and provenance", done: 1, of: 3, due: "12 Dec" },
  { id: "SV-ICDS-0411", title: "A benchmark of Indic tokenisers for scholarly search", author: "F. Qureshi", inst: "Sample college of engineering", country: "Bangladesh", ror: "Sample College of Engineering", track: "Research systems", done: 0, of: 2, due: "8 Dec", overdue: true },
  { id: "SV-ICDS-0414", title: "Privacy budgets for shared survey microdata", author: "L. Thomas", inst: "Sample institute of statistics", country: "India", track: "Data engineering", done: 2, of: 3, due: "14 Dec" },
];
const DECIDE: Paper[] = [
  { id: "SV-ICDS-0412", title: "Adaptive, explainable mitigation of web attacks on e-commerce sites", author: "P. Iyer", inst: "Sample engineering college", country: "India", ror: "Sample Engineering College", applied: true, track: "Security and trustworthy AI", done: 2, of: 2, recs: ["accept", "minor"], score: 4.3 },
  { id: "SV-ICDS-0389", title: "Low-cost spectroscopy for milk adulteration screening", author: "S. Khan", inst: "Sample institute of technology", country: "India", track: "Health informatics", done: 2, of: 2, recs: ["major", "minor"], score: 3.4, flag: "Similar title to 0399" },
  { id: "SV-ICDS-0384", title: "Graph neural networks for power-grid fault localisation", author: "A. Das", inst: "Sample university", country: "Singapore", track: "Networks", done: 3, of: 3, recs: ["accept", "accept", "minor"], score: 4.6 },
  { id: "SV-ICDS-0379", title: "Blockchain voting in rural cooperatives: a field study", author: "T. Menon", inst: "Sample management school", country: "India", track: "Research systems", done: 2, of: 2, recs: ["reject", "major"], score: 2.1, flag: "Same text as submission 158" },
];
const ACCEPTED: Paper[] = [
  { id: "SV-ICDS-0361", title: "Cost models for edge caches in research data portals", author: "A. Rao", inst: "Sample university", track: "Data engineering", done: 2, of: 2, score: 4.4, country: "India", downloaded: "6 Dec", registered: true },
  { id: "SV-ICDS-0358", title: "Citation drift in preprint servers", author: "V. Sethi", inst: "Sample institute", track: "Research systems", done: 2, of: 2, score: 4.0, country: "Nepal", downloaded: "5 Dec", registered: false },
  { id: "SV-ICDS-0352", title: "Offline-first data capture for field surveys", author: "N. Kulkarni", inst: "Sample institute of technology", track: "Data engineering", done: 3, of: 3, score: 4.2, country: "India", downloaded: false, registered: false },
];

/** "9 Dec" → this or next year's ISO date, for the sample due dates. */
function iso(d?: string) {
  const t = new Date(`${d ?? "20 Dec"} ${new Date().getFullYear()}`);
  if (t.getTime() < Date.now() - 60 * 86_400_000) t.setFullYear(t.getFullYear() + 1);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
}
const firstDesks = () => Object.fromEntries([...REVIEW, ...DECIDE].map((p) => [p.id, sampleDesk(p.done, p.of, iso(p.due), p.recs)])) as Record<string, Desk>;

type Stage = "screen" | "review" | "decide" | "accepted";
const FROM_TAB: Record<string, Stage> = { screening: "screen", review: "review", decide: "decide", accepted: "accepted" };

export function AbstractsBoard({ tab }: { tab?: string }) {
  const c = useCurrentConference();
  const real = useRealMode();
  const R = useRealAbstracts();
  const api = useOrgApi();
  const openAuthed = useOpenAuthed();
  const refreshOrg = useRefreshOrg();
  const scope=useBrowseScope();
  const [preferredStage,rememberStage,clearStage]=useBrowsePreference(scope,"abstract-stage",v=>choice(v,ABSTRACT_STAGES,"screen"));
  const [manualStage,setManualStage]=useState<{scope:string;stage:Stage}|null>(null);
  const stage=manualStage?.scope===scope?manualStage.stage:FROM_TAB[tab??""]??preferredStage;
  const setStage=(next:Stage)=>{setManualStage({scope,stage:next});rememberStage(next)};
  const [reviewSort,setReviewSort,clearReviewSort]=useBrowsePreference(scope,"abstract-review-sort",v=>cleanSort(v,["reviews"],{key:"reviews",dir:"asc"}));
  const [decideSort,setDecideSort,clearDecideSort]=useBrowsePreference(scope,"abstract-decide-sort",v=>cleanSort(v,["score"],{key:"score",dir:"desc"}));
  const [review, setReview] = useState(real ? [] : REVIEW);
  const [decide, setDecide] = useState(real ? [] : DECIDE);
  const [accepted, setAccepted] = useState(real ? [] : ACCEPTED);
  const [desks, setDesks] = useState<Record<string, Desk>>(() => (real ? {} : firstDesks()));
  const [waivers, setWaivers] = useState<Record<string, Waiver>>(real ? {} : { "SV-ICDS-0361": { status: "full_waiver", code: "TGFULL-0361", redeemedBy: "REG-0412" } });

  /* Real records: the same lists, desks and waivers, rebuilt whenever the submissions change. */
  useEffect(() => {
    if (!real) return;
    const live = R.subs.filter((x) => x.screening_status === "passed" && x.decision_status === "pending");
    const papers = (xs: ProdSub[]) => xs.map((x) => toPaper(x, R.extras[x.id]));
    const ready = (x: ProdSub) => {
      const d = realDesk(x);
      return d.reviewers.length > 0 && d.reviewers.every((r) => r.state === "reviewed");
    };
    setReview(papers(live.filter((x) => !ready(x))));
    setDecide(papers(live.filter(ready)));
    setAccepted(papers(R.subs.filter((x) => x.decision_status === "accepted")));
    setDesks((prev) => Object.fromEntries(R.subs.map((x) => [x.submission_number, { ...realDesk(x), ai: guestRevisionAiBlocked(x) ? undefined : prev[x.submission_number]?.ai ?? R.extras[x.id]?.ai, draft: guestRevisionAiBlocked(x) && prev[x.submission_number]?.ai ? undefined : prev[x.submission_number]?.draft }])));
    setWaivers(Object.fromEntries(R.subs.map((x) => [x.submission_number, realWaiver(x)])));
  }, [real, R.subs, R.extras]);

  const slug = R.slug;
  const subOf = (p: Paper) => R.subs.find((x) => x.id === p.subId);
  const patch = (p: Paper, body: Record<string, unknown>) => api(`/conferences/organizer/${slug}/submissions`, { method: "PATCH", body: JSON.stringify({ submission_id: p.subId, ...body }) });
  const changed = () => (R.refetch(), refreshOrg("org-submissions", "org-abstracts-extra", "org-reviewers"));
  const toDecision = (v: Verdict, p: Paper) => (v === "accepted" ? "accepted" : v === "rejected" ? "rejected" : (deskOf(p).reviewers.some((r) => r.rec === "major" || r.rec === "reject") ? "major_revision" : "minor_revision"));

  /** Production's actions for one paper's desk. */
  const paperOps = (p: Paper): PaperOps | undefined =>
    real && slug
      ? {
          // The paper's own author is never offered as its reviewer (production enforces it too).
          aiBlockedReason: guestRevisionAiBlocked(subOf(p)) ? "Review the current revised PDF or assign a reviewer. Earlier AI feedback belongs to the original abstract; AI rerun is unavailable until the revised manuscript can be read." : undefined,
          pool: R.pool.filter((r) => r.value !== subOf(p)?.owner_user_id),
          assign: async (pick, isNew, due) => {
            const due_at = new Date(`${due}T23:59:00`).toISOString();
            if (isNew) await api(`/conferences/organizer/${slug}/reviewers/invite`, { method: "POST", body: JSON.stringify({ email: pick.value, submission_id: p.subId, due_at }) });
            else await patch(p, { action: "assign_reviewer", reviewer_user_id: pick.value, due_at });
            changed();
          },
          runAi: async (): Promise<AiReport> => {
            const r = await api<{ review: { consensus: { verdict: string; score: number; summary: string; chair_comment: string }; agents: { name: string; score: number; feedback: string }[] } }>(`/conferences/organizer/${slug}/ai-review`, { method: "POST", body: JSON.stringify({ submission_id: p.subId }) });
            return { agents: r.review.agents.map((g) => ({ name: g.name, score: Number(g.score), feedback: g.feedback })), score: Number(r.review.consensus.score), verdict: r.review.consensus.verdict, comment: r.review.consensus.chair_comment || r.review.consensus.summary };
          },
        }
      : undefined;
  const barOps = (p: Paper): BarOps | undefined =>
    real && slug
      ? {
          pdf: p.hasFile ? () => void openAuthed(`/conferences/organizer/${slug}/submissions/${p.subId}/document`) : undefined,
          resendConfirmation: () => patch(p, { action: "resend_confirmation_email" }).then(changed),
          resendDecision: () => patch(p, { action: "resend_email" }).then(changed),
          whatsapp: () => api(`/conferences/organizer/${slug}/submissions/${p.subId}/whatsapp`, { method: "POST", body: "{}" }).then(changed),
          waiver: async (status) => {
            const out = await patch(p, { action: "waiver", waiver_decision: status });
            changed();
            return (out as { waiver?: { concession_code?: string } }).waiver?.concession_code;
          },
          resendWaiver: () => patch(p, { action: "resend_waiver_email" }).then(changed),
          letter: () => void openAuthed(`/conferences/${slug}/submissions/${encodeURIComponent(p.id)}/acceptance-letter`),
        }
      : undefined;
  const screening = useMemo<ScreeningFeed | undefined>(
    () =>
      real
        ? {
            loading: R.loading,
            waiting: R.subs.filter((x) => x.screening_status === "pending").map((x) => toScreenItem(x, R.extras[x.id])),
            done: R.subs
              .filter((x) => x.screening_status !== "pending")
              .map((x) => toScreenItem(x, R.extras[x.id]))
              .sort((a, b) => b.received - a.received)
              .slice(0, 40),
            decide: async (item, verdict, reason) => {
              await api(`/conferences/organizer/${R.slug}/submissions`, { method: "PATCH", body: JSON.stringify({ submission_id: item.subId, action: "screening", status: verdict, reason }) });
              changed();
            },
            openFile: (item) => void openAuthed(`/conferences/organizer/${R.slug}/submissions/${item.subId}/document`),
          }
        : undefined,
    [real, R.subs, R.extras, R.loading, R.slug], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const waiverOf = (p: Paper): Waiver => waivers[p.id] ?? { status: "none" };
  const setWaiver = (id: string, w: Waiver) => setWaivers((all) => ({ ...all, [id]: w }));
  // The paper just sent on from Peer review opens first in Decision.
  const [moved, setMoved] = useState<string | null>(null);
  const navigate = useNavigate();
  /** DataTable draws an open row's detail with the previous render's renderDetail, so details read the desk from the row. */
  const deskOf = (p: Paper) => desks[p.id] ?? { reviewers: [] };
  const setDesk = (id: string, d: Desk) => setDesks((all) => ({ ...all, [id]: d }));

  const n = c?.numbers;
  const stages: { id: Stage; label: string; count: number; hint: string; icon: ReactNode }[] = [
    { id: "screen", label: "1 Screening", count: real ? (screening?.waiting.length ?? 0) : (c?.needs.toScreen ?? 0), hint: "your first check", icon: <ScanSearch /> },
    { id: "review", label: "2 Peer review", count: real ? review.length : (n?.inReview ?? review.length), hint: `${review.filter((p) => p.overdue).length} overdue · AI or people`, icon: <UsersRound /> },
    { id: "decide", label: "3 Decision", count: decide.length, hint: "reviews in", icon: <Gavel /> },
    { id: "accepted", label: "Accepted", count: real ? accepted.length : (n?.accepted ?? 0) + accepted.length - ACCEPTED.length, hint: ((k) => `${k} ${k === 1 ? "letter" : "letters"} not downloaded`)(accepted.filter((p) => !p.downloaded).length), icon: <CircleCheck /> },
  ];

  const decideOn = async (rows: Paper[], verdict: "accept" | "reject", note?: string) => {
    if (real) {
      // Each author gets production's decision email; the note goes with it.
      const res = await Promise.allSettled(rows.map((p) => patch(p, { action: "decision", decision: verdict === "accept" ? "accepted" : "rejected", comments: note ?? "" })));
      const bad = res.filter((x) => x.status === "rejected").length;
      changed();
      if (bad) toast.error(`${bad} not sent`, { description: (res.find((x) => x.status === "rejected") as PromiseRejectedResult | undefined)?.reason?.message });
      else toast.success(verdict === "accept" ? `${rows.length} accepted` : `${rows.length} rejected`, { description: verdict === "accept" ? "Acceptance email queued with the official letter. Check delivery status." : "Each author is told." });
      return;
    }
    const ids = new Set(rows.map((r) => r.id));
    setDecide((d) => d.filter((p) => !ids.has(p.id)));
    if (verdict === "accept") setAccepted((a) => [...rows.map((r) => ({ ...r, downloaded: false as const, registered: false })), ...a]);
    toast.success(verdict === "accept" ? `${rows.length} accepted` : `${rows.length} rejected`, { description: verdict === "accept" ? "Acceptance email queued with the official letter. Check delivery status. Sample: nothing was sent." : "Sample: no email went to the authors." });
  };

  return (
    <div className="flex flex-col gap-4">
      {real&&slug&&<AuthorPapers key={slug} slug={slug} subs={R.subs}/>}
      {real&&slug&&<DuplicatePaperDesk key={slug} slug={slug} subs={R.allSubs}/>}
      {/* The pipeline: four stages, one row. Scrolls sideways on a phone. */}
      <div className="flex items-end gap-2">
        <nav aria-label="Abstract stages" className="-mx-3 flex min-w-0 flex-1 snap-x gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:grid sm:grid-cols-4 sm:overflow-visible sm:px-0 [scrollbar-width:none]">
          {stages.map((s, i) => (
            <button
              key={s.id}
              type="button"
              aria-current={stage === s.id ? "step" : undefined}
              onClick={() => setStage(s.id)}
              className={cn(
                "group relative flex w-36 shrink-0 snap-start flex-col rounded-xl border px-3 py-2.5 text-left transition-colors sm:w-auto",
                stage === s.id ? "border-ink bg-ink text-paper" : "border-line bg-surface hover:bg-sunken/60",
              )}
            >
              <span className={cn("flex items-center gap-1.5 text-[12px] font-medium [&_svg]:size-3.5", stage === s.id ? "text-paper/80" : "text-ink-3")}>
                {s.icon} {s.label}
                {i < stages.length - 1 && <ArrowRight className="ml-auto hidden opacity-40 sm:block" />}
              </span>
              <span className="num mt-1 text-2xl font-semibold leading-none tracking-tight">
                <NumberRoll value={s.count} />
              </span>
              <span className={cn("mt-1 truncate text-[11px]", stage === s.id ? "text-paper/70" : "text-ink-3")}>{s.hint}</span>
            </button>
          ))}
        </nav>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-xs text-ink-3">{STAGE_LINE[stage]}</p>
        <button type="button" className="text-xs text-ink-3 underline" onClick={()=>{clearStage();clearReviewSort();clearDecideSort();setManualStage(null)}}>Reset queue preferences</button>
        <Button size="sm" variant="outline" onClick={() => navigate({ to: "/$space/$page", params: { space: "organize", page: "letter" } })}>
          <FileSignature /> Acceptance letter
        </Button>
      </div>

      {real && R.error && <p className="rounded-xl bg-bad-wash p-4 text-[13px] text-bad">{R.error.message}</p>}
      {real && !slug && <p className="rounded-xl border border-dashed border-line-strong p-6 text-center text-[13px] text-ink-3">Open a saved conference to see its abstracts.</p>}

      {stage === "screen" && <ScreeningQueue real={screening} />}

      {stage === "review" && (
        <DataTable<Paper>
          key={`review-${review.length > 0}`}
          label="Papers in review"
          noun={["paper", "papers"]}
          rows={review.map((p) => ({ ...p, desk: deskOf(p), waiver: waiverOf(p) }))}
          columns={[...PAPER_COLS, { key: "reviews", header: "Reviews", value: (p) => reviewedOf(deskOf(p)) / Math.max(1, deskOf(p).reviewers.length), cell: (p) => <Reviews desk={deskOf(p)} overdue={p.overdue} />, sortable: true, card: "trailing" }, { key: "due", header: "Due", value: (p) => p.due, cell: (p) => <span className={cn("text-xs", p.overdue ? "font-medium text-bad" : "text-ink-2")}>{p.due}</span>, width: "80px" }]}
          selectable
          searchable
          searchPlaceholder="Search title, author, ID"
          sort={reviewSort}
          onSortChange={setReviewSort}
          defaultOpen={firstBy(review, (p) => reviewedOf(deskOf(p)) / Math.max(1, deskOf(p).reviewers.length))}
          actions={[
            ...(real ? [] : [{ id: "remind", label: "Remind reviewers", progress: ["Reminding", "Reminded"] as [string, string], run: async () => void (await wait(700), toast.success("Reminders ready", { description: "Sample: nothing was sent." })) }]),
            {
              id: "ai",
              label: "Run AI review",
              progress: ["Reading", "Reviewed"],
              run: async (rows) => {
                if (real) {
                  let ok = 0;
                  for (const p of rows) {
                    const ops = paperOps(p);
                    if (!ops || ops.aiBlockedReason) continue;
                    try {
                      const ai = await ops.runAi();
                      setDesks((all) => ({ ...all, [p.id]: { ...(all[p.id] ?? { reviewers: [] }), ai } }));
                      ok++;
                    } catch {
                      /* counted below */
                    }
                  }
                  toast.success(`AI review done for ${ok} of ${rows.length}`, { description: "Open a paper to see its three-agent report." });
                  return;
                }
                await wait(1400);
                toast.success(`AI review queued for ${rows.length}`, { description: "Open a paper to see its three-agent report. Sample." });
              },
            },
          ]}
          renderDetail={(p) => (
            <div className="flex min-w-0 flex-col gap-3">
            <PaperBar ops={barOps(p)} paper={p} stage="review" reviews={`${reviewedOf(p.desk ?? deskOf(p))} of ${(p.desk ?? deskOf(p)).reviewers.length} in`} waiver={p.waiver ?? waiverOf(p)} onWaiver={(w) => setWaiver(p.id, w)} />
            <PeerReview
              ops={paperOps(p)}
              title={p.title}
              track={p.track}
              desk={p.desk ?? deskOf(p)}
              onChange={(d) => setDesk(p.id, d)}
              onToDecision={() => {
                const d = p.desk ?? deskOf(p);
                const done = d.reviewers.filter((r) => r.state === "reviewed");
                setReview((r) => r.filter((x) => x.id !== p.id));
                setDecide((x) => [{ ...p, done: done.length, of: d.reviewers.length, recs: done.map((r) => r.rec!).filter(Boolean), score: avg(done.map((r) => r.score ?? 0).concat(d.ai ? [d.ai.score] : [])), overdue: false }, ...x]);
                setMoved(p.id);
                setStage("decide");
                toast.success(`${p.id} moved to Decision`, { description: d.draft ? "The note you copied is waiting there." : undefined });
              }}
            />
            </div>
          )}
        />
      )}

      {stage === "decide" && (
        <DataTable<Paper>
          key={`decide-${decide.length > 0}`}
          label="Papers waiting for a decision"
          noun={["paper", "papers"]}
          rows={decide.map((p) => ({ ...p, desk: deskOf(p), waiver: waiverOf(p) }))}
          columns={[
            ...PAPER_COLS,
            { key: "score", header: "Score", value: (p) => deskScore(deskOf(p)) ?? p.score, cell: (p) => <Score v={deskScore(deskOf(p)) ?? p.score} />, align: "right", sortable: true, card: "trailing", width: "90px" },
            { key: "recs", header: "Reviewers say", value: (p) => p.recs?.join(" "), cell: (p) => <Recs recs={p.recs} flag={p.flag} />, card: "hidden", width: "150px" },
          ]}
          selectable
          searchable
          searchPlaceholder="Search title, author, ID"
          sort={decideSort}
          onSortChange={setDecideSort}
          defaultOpen={moved && decide.some((p) => p.id === moved) ? [moved] : firstBy(decide, (p) => -(deskScore(deskOf(p)) ?? p.score ?? 0))}
          actions={[
            { id: "accept", label: "Accept", progress: ["Accepting", "Accepted"], removes: true, run: (rows) => decideOn(rows, "accept") },
            { id: "reject", label: "Reject", progress: ["Rejecting", "Rejected"], removes: true, tone: "destructive", run: (rows) => decideOn(rows, "reject") },
          ]}
          renderDetail={(p) => (
            <div className="flex min-w-0 flex-col gap-3">
            <PaperBar ops={barOps(p)} paper={p} stage="decide" reviews={`${reviewedOf(p.desk ?? deskOf(p))} of ${(p.desk ?? deskOf(p)).reviewers.length} in`} waiver={p.waiver ?? waiverOf(p)} onWaiver={(w) => setWaiver(p.id, w)} />
            <Decision
              live={real}
              desk={p.desk ?? deskOf(p)}
              flag={p.flag}
              onChange={(d) => setDesk(p.id, d)}
              onSend={async (v, text) => {
                if (real) {
                  await patch(p, { action: "decision", decision: toDecision(v, p), comments: text });
                  toast.success(v === "accepted" ? `${p.id} accepted` : v === "rejected" ? `${p.id} rejected` : `Revision asked on ${p.id}`, { description: v === "accepted" ? "Acceptance email queued with the official letter. Check delivery status." : `${p.author} is emailed now.` });
                  changed();
                  return;
                }
                if (v === "revision") {
                  setDecide((d) => d.filter((x) => x.id !== p.id));
                  setReview((r) => [{ ...p, done: 0, overdue: false, due: "in 3 weeks" }, ...r]);
                  toast.success(`Revision asked on ${p.id}`, { description: "It goes back to Peer review when the author sends a new file. Sample: nothing was sent." });
                } else void decideOn([p], v === "accepted" ? "accept" : "reject");
              }}
            />
            </div>
          )}
        />
      )}

      {stage === "accepted" && (
        <DataTable<Paper>
          key={`accepted-${accepted.length > 0}`}
          label="Accepted papers"
          noun={["paper", "papers"]}
          rows={accepted.map((p) => ({ ...p, waiver: waiverOf(p) }))}
          columns={[
            ...PAPER_COLS,
            { key: "letter", header: "Letter", value: (p) => (p.downloaded ? "Downloaded" : "Not downloaded"), cell: (p) => <Pill on={!!p.downloaded} yes="Downloaded" no="Not downloaded" />, card: "trailing", width: "130px" },
            { key: "registered", header: "Registered", value: (p) => (p.registered ? "Yes" : "No"), cell: (p) => <Pill on={p.registered} yes="Registered" no="Not yet" />, width: "110px" },
          ]}
          selectable
          searchable
          searchPlaceholder="Search title, author, ID"
          actions={[
            {
              id: "resend",
              label: "Resend acceptance",
              progress: ["Resending", "Resent"],
              run: async (rows) => {
                if (real) {
                  const res = await Promise.allSettled(rows.map((p) => patch(p, { action: "resend_email" })));
                  const bad = res.filter((x) => x.status === "rejected").length;
                  toast.success(`Acceptance sent again to ${rows.length - bad}`, { description: bad ? `${bad} didn't go.` : "The same email, with the letter and the registration link." });
                  changed();
                  return;
                }
                await wait(800);
                toast.success(`Acceptance ready to resend to ${rows.length}`, { description: "The same email, with the letter and the registration link. Sample: nothing was sent." });
              },
            },
          ]}
          renderDetail={(p) => (
            <div className="flex min-w-0 flex-col gap-3">
              <PaperBar ops={barOps(p)} paper={p} stage="accepted" reviews={`${p.done} of ${p.of} in`} decided="accepted" downloaded={p.downloaded} waiver={p.waiver ?? waiverOf(p)} onWaiver={(w) => setWaiver(p.id, w)} />
              {/* The letter and the acceptance email live in the bar's letter capsule; only registration is new here. */}
              <ul className="grid gap-2">
                <Fact label="Registration" value={p.registered ? "Registered" : "Not registered yet"} tone={p.registered ? "ok" : "warn"} />
              </ul>
            </div>
          )}
        />
      )}

      {!real && <p className="text-[11px] text-ink-3">Sample papers and people. Counts above come from the sample conference; the lists show a few of them.</p>}

    </div>
  );
}

const STAGE_LINE: Record<Stage, string> = {
  screen: "New papers get a first look before reviewers see them.",
  review: "Each paper opens into its review desk: assign reviewers with a due date, and run the AI committee review. The first paper is open below; click any row to open its desk.",
  decide: "Each paper opens into its decision desk: reviewer and AI feedback, the verdict and the note to the author. The first is open below; click any row to open its desk.",
  accepted: "The acceptance email already carries the letter. Here you see who has downloaded it and who has registered, and can resend to anyone who hasn't.",
};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const PAPER_COLS: DataTableColumn<Paper>[] = [
  {
    key: "title",
    header: "Paper",
    value: (p) => `${p.title} ${p.id}`,
    cell: (p) => (
      <span className="flex min-w-0 flex-col">
        <span className="font-mono text-[10px] text-ink-3">{p.id}</span>
        <span className="line-clamp-2 text-[13px] font-medium text-ink">{p.title}</span>
      </span>
    ),
    searchable: true,
    card: "title",
  },
  { key: "author", header: "Author", value: (p) => `${p.author} · ${p.inst}`, cell: (p) => <span className="text-xs text-ink-2">{p.author}<span className="block truncate text-[11px] text-ink-3">{p.inst}</span></span>, searchable: true, card: "subtitle", width: "150px" },
  { key: "track", header: "Track", value: (p) => p.track, cell: (p) => <span className="text-xs text-ink-2">{p.track}</span>, card: "hidden", width: "120px" },
];

const reviewedOf = (d: Desk) => d.reviewers.filter((r) => r.state === "reviewed").length;
const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : undefined);

function Reviews({ desk, overdue }: { desk: Desk; overdue?: boolean }) {
  const done = reviewedOf(desk);
  const of = desk.reviewers.length;
  return (
    <span className="inline-flex items-center gap-1.5" aria-label={`${done} of ${of} reviews in`}>
      <span className="flex gap-0.5">
        {desk.reviewers.map((r) => (
          <span key={r.id} className={cn("h-1.5 w-3 rounded-full", r.state === "reviewed" ? "bg-ok" : overdue ? "bg-bad/40" : "bg-line-strong")} />
        ))}
        {desk.ai && <span className="h-1.5 w-3 rounded-full bg-brand" title="AI review done" />}
      </span>
      <span className="num text-xs text-ink-2">
        {done}/{of}
      </span>
    </span>
  );
}

function Score({ v }: { v?: number }) {
  if (v == null) return <span className="text-ink-3">–</span>;
  return (
    <span className={cn("num inline-flex h-6 items-center rounded-md px-1.5 text-[13px] font-semibold", v >= 4 ? "bg-ok-wash text-ok" : v >= 3 ? "bg-sunken text-ink" : "bg-bad-wash text-bad")}>{v.toFixed(1)}</span>
  );
}

function Recs({ recs, flag }: { recs?: Rec[]; flag?: string }) {
  return (
    <span className="flex flex-wrap gap-1">
      {recs?.map((r, i) => (
        <span key={i} className={cn("rounded px-1.5 py-px text-[11px] font-medium", REC[r].tone)}>
          {REC[r].label}
        </span>
      ))}
      {flag && <span className="rounded bg-warn-wash px-1.5 py-px text-[11px] font-medium text-warn">{flag}</span>}
    </span>
  );
}

function Fact({ label, value, tone }: { label: string; value: string; tone?: "ok" | "warn" }) {
  return (
    <li className="rounded-xl border border-line bg-surface px-3 py-2">
      <p className="text-[11px] text-ink-3">{label}</p>
      <p className={cn("text-[13px] font-medium", tone === "ok" ? "text-ok" : tone === "warn" ? "text-warn" : "text-ink")}>{value}</p>
    </li>
  );
}

function Pill({ on, yes, no }: { on?: boolean; yes: string; no: string }) {
  return <span className={cn("rounded px-1.5 py-px text-[11px] font-medium", on ? "bg-ok-wash text-ok" : "bg-sunken text-ink-3")}>{on ? yes : no}</span>;
}

/** The id of the row a table sorted by `by` (ascending) shows first, so its desk can start open. */
function firstBy<T extends { id: string }>(rows: T[], by: (r: T) => number): string[] {
  const top = rows.reduce<T | null>((best, r) => (best === null || by(r) < by(best) ? r : best), null);
  return top ? [top.id] : [];
}
