/**
 * Reviewer desk widgets, matched to the live reviewer portal: assignments
 * with due dates, a conflict-of-interest step before reading, the four
 * rubric criteria (originality, methodology, relevance, clarity), a
 * recommendation, comments to the author and confidential comments to the
 * chair.
 *
 * Each widget keeps its designed sample (Demo data on) and, with Demo data off, renders the same design on the
 * reviewer's real data from ./reviewer-live.tsx (src/app/real/reviewer.ts). Widgets with no real source yet
 * (Before you read) show their own empty state.
 */
import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Award, BookOpenCheck, CalendarClock, ClipboardCheck, FileText, Gauge, MailOpen, ShieldAlert, ShieldQuestion } from "lucide-react";
import { HoldToConfirm } from "@/components/hairline/hold-to-confirm";
import { StatsBand } from "@/components/hairline/stats-band";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { Meter, Ring, Row, SampleNote, Seg, Source, Tag, Widget } from "./kit";
import { liveState, useReviewHome } from "@/app/api";
import { useReviewerLive } from "@/app/real/reviewer";
import * as L from "./reviewer-live";
import * as S from "./showcase";
import { choice, REVIEW_VIEWS, useBrowsePreference, useBrowseScope } from "@/app/browse-preferences";

/** The designed sample with Demo data on; the same design on real data with it off. */
function pick(Sample: () => ReactNode, Live: () => ReactNode) {
  return function Picked() {
    return useReviewerLive() ? <Live /> : <Sample />;
  };
}

export const ASSIGNED = [
  { id: "#214", title: "Federated learning for crop yield prediction in semi-arid districts", track: "Applied ML", due: 2, progress: 60, coi: "clear" },
  { id: "#231", title: "Low-cost spectroscopy for milk adulteration screening", track: "Health informatics", due: 6, progress: 0, coi: "clear" },
  { id: "#240", title: "Graph neural networks for power-grid fault localisation", track: "Networks", due: 11, progress: 0, coi: "check" },
];

export function ReviewStatsWidget() {
  const q = useReviewHome();
  if (q.live) {
    const st = q.data?.stats;
    return (
      <Widget title="Your reviewing" icon={<Gauge />} meta="all editions" span={3} skeleton="metric" state={liveState(q, (d) => d.stats.assigned === 0)} footer={<Source>conference_review_assignments · live from ScholarVault</Source>} empty={{ icon: <ClipboardCheck />, title: "No reviews yet", body: "When an organizer invites you to review, the paper and its due date appear here. Your identity stays hidden from authors.", action: "See invitations" }}>
        {st && <StatsBand stats={[{ value: st.assigned, label: "Assigned" }, { value: st.inProgress, label: "In progress" }, { value: st.completed, label: "Completed" }, { value: st.overdue, label: "Overdue" }]} />}
      </Widget>
    );
  }
  return (
    <Widget title="Your reviewing" icon={<Gauge />} meta="all editions" span={3} skeleton="metric" footer={<SampleNote />} empty={{ icon: <ClipboardCheck />, title: "No reviews yet", body: "When an organizer invites you to review, the paper and its due date appear here. Your identity stays hidden from authors.", action: "Read the guidelines" }}>
      <StatsBand
        stats={[
          { value: 3, label: "Assigned" },
          { value: 1, label: "In progress" },
          { value: 11, label: "Completed" },
          { value: 0, label: "Overdue" },
          { value: 4.1, label: "Average score given", format: { maximumFractionDigits: 1 } },
        ]}
      />
    </Widget>
  );
}

function AssignmentsSample() {
  const scope=useBrowseScope();
  const [tab,setTab,clearTab]=useBrowsePreference(scope,"review-view",v=>choice(v,REVIEW_VIEWS,"open"));
  return (
    <Widget
      title="Assigned to you"
      icon={<ClipboardCheck />}
      meta="3 papers · ICDS 2027"
      span={2}
      skeleton="table"
      footer={<SampleNote />}
      actions={<Seg className="hidden @md:inline-flex" value={tab} onChange={setTab} options={[{ value: "open", label: "Open" }, { value: "done", label: "Completed" }]} />}
      empty={{ icon: <ClipboardCheck />, title: "Nothing assigned", body: "You will get an email and a card here when a chair assigns you a paper.", action: "Set my availability" }}
    >
      <Seg className="mb-1 @md:hidden" value={tab} onChange={setTab} options={[{ value: "open", label: "Open" }, { value: "done", label: "Completed" }]} />
      {tab!=="open"&&<button type="button" className="mb-2 self-end text-xs text-ink-3 underline" onClick={clearTab}>Reset review view</button>}
      {tab==="done"&&<p className="py-4 text-[13px] text-ink-3">No completed reviews in this sample queue.</p>}
      <ul className="flex flex-col divide-y divide-line">
        {(tab==="open"?ASSIGNED:[]).map((a) => (
          <li key={a.id}>
            <Link to="/$space/$page/$item" params={{ space: "review", page: "assignments", item: a.id.slice(1) }} className="-mx-2 flex items-center gap-4 rounded-lg px-2 py-3 transition-colors hover:bg-sunken/60">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-line bg-paper text-ink-3">
              <FileText className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium text-ink">
                <span className="font-mono text-ink-3">{a.id}</span> {a.title}
              </p>
              <div className="mt-1 flex items-center gap-2">
                <Tag>{a.track}</Tag>
                {a.coi === "check" ? <Tag className="bg-warn-wash text-warn">Declare conflicts first</Tag> : <Tag className="bg-ok-wash text-ok">No conflict</Tag>}
              </div>
            </div>
            <div className="hidden w-28 sm:block">
              <div className="mb-1 flex justify-between text-[11px] text-ink-3">
                <span>Review</span>
                <span className="num">{a.progress}%</span>
              </div>
              <Meter value={a.progress} tone="ink" />
            </div>
            <span className={cn("num w-16 shrink-0 text-right text-xs font-medium", a.due <= 3 ? "text-bad" : "text-ink-2")}>{a.due} days</span>
            </Link>
          </li>
        ))}
      </ul>
    </Widget>
  );
}

const RUBRIC = [
  { key: "originality", label: "Originality" },
  { key: "methodology", label: "Methodology" },
  { key: "relevance", label: "Relevance" },
  { key: "clarity", label: "Clarity" },
];

const RECS = ["Accept", "Minor revision", "Major revision", "Reject"] as const;

function RubricSample() {
  const [scores, setScores] = useState<Record<string, number>>({ originality: 4, methodology: 3, relevance: 0, clarity: 0 });
  const [rec, setRec] = useState<string | null>(null);
  const filled = Object.values(scores).filter(Boolean).length;
  const ready = filled === RUBRIC.length && rec !== null;
  return (
    <Widget
      title="Review"
      icon={<Gauge />}
      meta="#214 · draft saved 2 min ago"
      span={2}
      footer={<span>{filled} of 4 scored · {rec ?? "no recommendation yet"} · drafts save on change</span>}
      locked={{ reason: "Declare conflicts of interest first", action: "Declare" }}
      empty={{ icon: <Gauge />, title: "Open a paper to review", body: "The rubric is the edition's own: score each criterion 1 to 5, then recommend.", action: "Open assignments" }}
    >
      <div className="grid gap-5 lg:grid-cols-2">
        <div>
          <ul className="flex flex-col gap-2.5">
            {RUBRIC.map((r) => (
              <li key={r.key} className="flex items-center gap-3 pointer-coarse:flex-col pointer-coarse:items-stretch pointer-coarse:gap-1.5">
                <span className="w-24 shrink-0 text-xs text-ink-2">{r.label}</span>
                <div className="flex flex-1 gap-1" role="radiogroup" aria-label={r.label}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={scores[r.key] === n}
                      onClick={() => setScores((s) => ({ ...s, [r.key]: n }))}
                      className={cn(
                        "num h-7 flex-1 rounded-md border text-xs font-medium transition-colors pointer-coarse:h-11",
                        scores[r.key] >= n ? "border-ink bg-ink text-primary-foreground" : "border-line bg-surface text-ink-3 hover:border-line-strong",
                      )}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          <p className="mb-1.5 mt-4 text-xs text-ink-2">Recommendation</p>
          <div className="grid grid-cols-2 gap-1.5">
            {RECS.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={rec === r}
                onClick={() => setRec(r)}
                className={cn(
                  "h-8 rounded-md border text-xs font-medium transition-colors pointer-coarse:h-11",
                  rec === r ? (r === "Reject" ? "border-bad bg-bad-wash text-bad" : r === "Accept" ? "border-ok bg-ok-wash text-ok" : "border-ink bg-sunken text-ink") : "border-line text-ink-2 hover:border-line-strong",
                )}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <label className="text-xs text-ink-2">
            Comments to the author
            <Textarea rows={3} className="mt-1" placeholder="What would make this paper stronger?" />
          </label>
          <label className="text-xs text-ink-2">
            Confidential comments to the chair
            <Textarea rows={2} className="mt-1" placeholder="Only the chair sees this." />
          </label>
          <div className="mt-1 flex items-center gap-2">
            <HoldToConfirm onConfirm={() => new Promise((r) => setTimeout(r, 700))} labels={{ idle: "Hold to submit review", success: "Review submitted" }} disabled={!ready} />
            <Button size="sm" variant="ghost">
              Save draft
            </Button>
          </div>
        </div>
      </div>
    </Widget>
  );
}

function ConflictSample() {
  const [answer, setAnswer] = useState<"none" | "yes" | null>(null);
  return (
    <Widget title="Conflict of interest" icon={<ShieldQuestion />} meta="#240 · before you read" empty={{ icon: <ShieldQuestion />, title: "No declarations pending", body: "Each new paper asks once, before the PDF opens." }}>
      <p className="text-[13px] text-ink">Do you have a personal, institutional, financial or recent collaborative tie to the authors of #240?</p>
      <p className="mt-1 text-xs text-ink-3">We flagged a shared affiliation: both list a campus of the same university (ROR match).</p>
      <div className="mt-3 flex gap-2">
        <Button size="sm" variant={answer === "none" ? "default" : "outline"} onClick={() => setAnswer("none")}>
          No conflict
        </Button>
        <Button size="sm" variant={answer === "yes" ? "destructive-outline" : "outline"} onClick={() => setAnswer("yes")}>
          I have a conflict
        </Button>
      </div>
      {answer === "yes" && <p className="mt-2 rounded-lg bg-sunken px-3 py-2 text-xs text-ink-2">The chair will reassign #240. You will not see the paper again.</p>}
    </Widget>
  );
}

export function PaperIntegrityWidget() {
  return (
    <Widget
      title="Before you read"
      icon={<ShieldAlert />}
      meta="#214 · checked on submission"
      skeleton="ring"
      footer={<Source>ScholarVault checks · sample</Source>}
      empty={{ icon: <ShieldAlert />, title: "Checks run when a paper is assigned", body: "Similarity, reference resolution and an AI-text signal, so you know what to look for before scoring." }}
    >
      <div className="grid grid-cols-3 gap-3">
        {[
          { v: 41, label: "Similarity", tone: "bad" as const },
          { v: 92, label: "Refs resolved", tone: "ok" as const },
          { v: 18, label: "AI-text signal", tone: "ok" as const },
        ].map((m) => (
          <div key={m.label} className="flex flex-col items-center gap-1.5">
            <Ring value={m.v} tone={m.tone} size={52}>
              <span className="num text-xs font-semibold text-ink">{m.v}%</span>
            </Ring>
            <span className="text-[11px] text-ink-3">{m.label}</span>
          </div>
        ))}
      </div>
      <p className="mt-3 rounded-lg bg-bad-wash px-3 py-2 text-xs text-bad">41% overlap with one 2023 paper. Check whether it is the authors' own earlier work before you score Originality.</p>
    </Widget>
  );
}

function ReviewerDueSample() {
  return (
    <Widget title="This month" icon={<CalendarClock />} skeleton="metric" footer={<SampleNote />} empty={{ icon: <CalendarClock />, title: "Nothing due this month", body: "Completed reviews still count toward your reviewer certificate." }}>
      <div className="flex items-baseline gap-2">
        <span className="num text-3xl font-semibold tracking-tight text-ink">3</span>
        <span className="text-sm text-ink-2">reviews due</span>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        {[
          ["Done", 11],
          ["On time", "100%"],
          ["Avg days", 6.4],
        ].map(([k, v]) => (
          <div key={k} className="rounded-lg bg-sunken px-2 py-1.5">
            <p className="num text-sm font-semibold text-ink">{v}</p>
            <p className="text-[11px] text-ink-3">{k}</p>
          </div>
        ))}
      </div>
    </Widget>
  );
}

function InvitationsSample() {
  return (
    <Widget title="Invitations" icon={<MailOpen />} meta="2 waiting" footer={<SampleNote />} empty={{ icon: <MailOpen />, title: "No invitations", body: "Chairs can invite you from any edition. Accepting adds the paper to your list." }}>
      <ul className="-mx-1 flex flex-col">
        {[
          ["SVACS 2027 · Applied AI", "1 paper · due 20 Jan"],
          ["ICDS 2027 · Networks", "2 papers · due 28 Dec"],
        ].map(([t, s]) => (
          <Row
            key={t}
            title={t}
            sub={s}
            trail={
              <span className="flex gap-1">
                <Button size="xs">Accept</Button>
                <Button size="xs" variant="ghost">
                  Decline
                </Button>
              </span>
            }
          />
        ))}
      </ul>
    </Widget>
  );
}

function ReviewerRecordSample() {
  return (
    <Widget title="Reviewer record" icon={<Award />} meta="verifiable" empty={{ icon: <Award />, title: "Your first review earns a certificate", body: "Each completed review adds to a reviewer record you can share or add to your CV." }}>
      <div className="flex items-center gap-3">
        <Ring value={100} tone="ok" size={52}>
          <span className="num text-sm font-semibold text-ink">11</span>
        </Ring>
        <div className="text-xs text-ink-2">
          <p className="text-[13px] font-medium text-ink">11 reviews, 3 editions</p>
          <p>All on time · 2 certificates issued</p>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <Button size="sm" variant="outline">
          Download certificate
        </Button>
        <Button size="sm" variant="ghost">
          Add to CV
        </Button>
      </div>
    </Widget>
  );
}

function GuidelinesSample() {
  return (
    <Widget title="Rubric anchors" icon={<BookOpenCheck />} meta="what a 1, 3 and 5 mean">
      <dl className="flex flex-col gap-2 text-xs">
        {[
          ["5", "Clear new contribution, sound method, would cite it"],
          ["3", "Useful but incremental, or method has gaps the authors can fix"],
          ["1", "No contribution, or the method cannot support the claims"],
        ].map(([n, d]) => (
          <div key={n} className="flex gap-3">
            <dt className="num grid size-6 shrink-0 place-items-center rounded-md bg-sunken font-semibold text-ink">{n}</dt>
            <dd className="pt-0.5 text-ink-2">{d}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-[11px] text-ink-3">Review ethically and constructively. Your identity is kept from authors.</p>
    </Widget>
  );
}

export const AssignmentsWidget = pick(AssignmentsSample, L.AssignmentsLive);
export const RubricWidget = pick(RubricSample, L.RubricLive);
export const ConflictWidget = pick(ConflictSample, L.ConflictLive);
export const ReviewerDueWidget = pick(ReviewerDueSample, L.ReviewerDueLive);
export const InvitationsWidget = pick(InvitationsSample, L.InvitationsLive);
export const ReviewerRecordWidget = pick(ReviewerRecordSample, L.ReviewerRecordLive);
export const GuidelinesWidget = pick(GuidelinesSample, L.GuidelinesLive);
export const ReviewerRecognition = pick(S.ReviewerRecognitionWidget, L.RecognitionLive);
export const ReviewerAvailability = pick(S.AvailabilityWidget, L.AvailabilityLive);
export const ReviewerExpertise = pick(S.ExpertiseWidget, L.ExpertiseLive);
