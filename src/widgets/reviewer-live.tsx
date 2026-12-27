/**
 * The reviewer widgets on real data (Demo data off, 12 Dec 2026). Each one is the designed widget from
 * ./reviewer.tsx or ./showcase.tsx, same frame, same parts, fed from GET /api/real/reviewer/overview
 * (src/app/real/reviewer.ts) and production's review routes. No invented numbers: a figure without a source shows
 * "–", and a widget with nothing to show uses its own empty state. Author names never appear.
 */
import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Award, BookOpenCheck, CalendarClock, CalendarOff, Clock3, ClipboardCheck, FileText, Gauge, Loader2, MailOpen, Medal, Plus, ShieldQuestion, Star, Tags, Trophy, X } from "lucide-react";
import { HoldToConfirm } from "@/components/hairline/hold-to-confirm";
import { toast } from "@/components/hairline/toast-stack";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { liveState, useGetBytes } from "@/app/api";
import { daysTo, nextItem, reviewOf, shortDate, useApi, useLiveDesk, useReviewerOverview, useReviewerRefresh, type ReviewerAvailability, type ReviewerOverview } from "@/app/real/reviewer";
import { Meter, Ring, Row, Seg, Source, Tag, Widget } from "./kit";
import { SourceTile } from "./sources";
import { choice, REVIEW_VIEWS, useBrowsePreference, useBrowseScope } from "@/app/browse-preferences";

const SRC = <Source>ScholarVault · your review assignments</Source>;
const err = (e: unknown, fallback: string) => toast.error(e instanceof Error ? e.message : fallback);

/* ── Assigned to you ─────────────────────────────────────── */

export function AssignmentsLive() {
  const scope=useBrowseScope();
  const [tab,setTab,clearTab]=useBrowsePreference(scope,"review-view",v=>choice(v,REVIEW_VIEWS,"open"));
  const q = useReviewerOverview();
  const all = (q.data?.items ?? []).filter((a) => a.status !== "cancelled");
  const late=all.filter(a=>a.review!=="done" && a.status!=="declined" && (a.overdue||a.status==="expired"));
  const list = all.filter((a) => (tab === "done" ? a.review === "done" : a.review !== "done"));
  const confs = [...new Set(all.map((a) => a.conference))];
  return (
    <Widget
      onRetry={q.retry}
      title="Assigned to you"
      icon={<ClipboardCheck />}
      meta={`${all.length} ${all.length === 1 ? "paper" : "papers"}${confs.length === 1 ? ` · ${confs[0]}` : ""}`}
      span={2}
      skeleton="table"
      state={liveState(q, (d) => d.items.length === 0)}
      footer={SRC}
      actions={<Seg className="hidden @md:inline-flex" value={tab} onChange={setTab} options={[{ value: "open", label: "Open" }, { value: "done", label: "Completed" }]} />}
      empty={{ icon: <ClipboardCheck />, title: "Nothing assigned", body: "You will get an email and a card here when a chair assigns you a paper.", action: "Set my availability" }}
    >
      <Seg className="mb-1 @md:hidden" value={tab} onChange={setTab} options={[{ value: "open", label: "Open" }, { value: "done", label: "Completed" }]} />
      {tab!=="open"&&<button type="button" className="mb-2 self-end text-xs text-ink-3 underline" onClick={clearTab}>Reset review view</button>}
      {late.length>0 && <div className="mb-2 rounded-xl bg-warn-wash px-3 py-2 text-xs text-warn">{late.length} {late.length===1?"deadline has":"deadlines have"} passed · {tab==="done"?<button type="button" className="underline" onClick={()=>setTab("open")}>View assignments</button>:"Contact the chair if you need more time."}</div>}
      {list.length === 0 ? (
        <p className="py-4 text-[13px] text-ink-3">{tab === "done" ? "No completed reviews yet." : "Nothing open. Everything assigned is done."}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {list.map((a) => {
            const d = daysTo(a.dueAt);
            const progress = a.review === "done" ? 100 : Math.min(100, a.scored * 20 + (a.recommendation ? 20 : 0));
            return (
              <li key={a.id}>
                <Link to="/$space/$page/$item" params={{ space: "review", page: "assignments", item: a.id }} className="-mx-2 flex items-center gap-4 rounded-lg px-2 py-3 transition-colors hover:bg-sunken/60">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-line bg-paper text-ink-3">
                    <FileText className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-[13px] font-medium text-ink">
                      {a.number && <span className="font-mono text-ink-3">{a.number}</span>} {a.title}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <Tag>{a.track ?? a.conference}</Tag>
                      {late.includes(a)&&<Tag className="bg-warn-wash text-warn">Deadline expired</Tag>}
                      {a.status === "declined" || a.conflict === "declared" ? (
                        <Tag className="bg-sunken text-ink-2">Conflict declared</Tag>
                      ) : a.status === "assigned" && a.conflict === "none" ? (
                        <Tag className="bg-warn-wash text-warn">Declare conflicts first</Tag>
                      ) : (
                        <Tag className="bg-ok-wash text-ok">No conflict</Tag>
                      )}
                    </div>
                  </div>
                  <div className="hidden w-28 sm:block">
                    <div className="mb-1 flex justify-between text-[11px] text-ink-3">
                      <span>Review</span>
                      <span className="num">{progress}%</span>
                    </div>
                    <Meter value={progress} tone="ink" />
                  </div>
                  <span className={cn("num w-16 shrink-0 text-right text-xs font-medium", a.review!=="done" && (late.includes(a) || (d !== null && d <= 3)) ? "text-bad" : "text-ink-2")}>
                    {a.review === "done" ? shortDate(a.completedAt) : a.status==="declined" ? "Declined" : late.includes(a) ? shortDate(a.dueAt) : d === null ? "–" : d===0?"Today":`${d} days`}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Widget>
  );
}

/* ── Review (the next paper's rubric) ────────────────────── */

const RUBRIC = [
  { key: "originality", label: "Originality" },
  { key: "methodology", label: "Methodology" },
  { key: "relevance", label: "Relevance" },
  { key: "clarity", label: "Clarity" },
];
const RECS = [
  { id: "accept", label: "Accept" },
  { id: "minor_revision", label: "Minor revision" },
  { id: "major_revision", label: "Major revision" },
  { id: "reject", label: "Reject" },
] as const;

export function RubricLive() {
  const q = useReviewerOverview();
  const item = q.data ? nextItem(q.data.items, "review") : null;
  const desk = useLiveDesk(item?.id ?? "none", Boolean(item));
  const a = desk.asg.data?.assignment;
  const r = reviewOf(a);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [rec, setRec] = useState<string | null>(null);
  const [toAuthor, setToAuthor] = useState("");
  const [toChair, setToChair] = useState("");
  const [saving, setSaving] = useState(false);
  const loadedFor = a ? `${a.id}:${r?.updated_at ?? ""}` : "";
  useEffect(() => {
    if (!a) return;
    setScores(Object.fromEntries(Object.entries(r?.scores ?? {}).filter(([, v]) => typeof v === "number")));
    setRec(r?.recommendation ?? null);
    setToAuthor(r?.comments_to_author ?? "");
    setToChair(r?.confidential_comments ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedFor]);

  const filled = RUBRIC.filter((x) => scores[x.key]).length;
  const opened = a?.manuscript_downloaded_at ?? null;
  const ready = filled === RUBRIC.length && rec !== null && Boolean(opened);
  const state = liveState(q, () => !item) ?? "loading";
  const st = state === "active" && item?.status === "assigned" && item.conflict === "none" ? "locked" : state === "active" && desk.asg.isLoading ? "loading" : state;
  const body = { scores, recommendation: rec ?? "", comments_to_author: toAuthor, confidential_comments: toChair };
  const saveDraft = async () => {
    if (!rec) return void toast.error("Choose a recommendation first");
    setSaving(true);
    try {
      await desk.save({ ...body, submit: false });
      toast.success("Draft saved");
    } catch (e) {
      err(e, "The draft wasn't saved");
    } finally {
      setSaving(false);
    }
  };
  return (
    <Widget
      onRetry={q.retry}
      title="Review"
      icon={<Gauge />}
      meta={item ? `${item.number ?? "Paper"} · ${r?.updated_at ? `draft saved ${shortDate(r.updated_at)}` : "no draft yet"}` : undefined}
      span={2}
      state={st}
      footer={
        <span>
          {filled} of 4 scored · {rec ? RECS.find((x) => x.id === rec)?.label : "no recommendation yet"} · {opened ? "paper opened" : "open the paper in the desk before you submit"}
        </span>
      }
      locked={{ reason: "Declare conflicts of interest first", action: "Declare", go: "conflicts" }}
      empty={{ icon: <Gauge />, title: "Open a paper to review", body: "The rubric is the edition's own: score each criterion 1 to 5, then recommend." }}
    >
      <div className="grid gap-5 lg:grid-cols-2">
        <div>
          {item && (
            <Link to="/$space/$page/$item" params={{ space: "review", page: "assignments", item: item.id }} className="mb-3 block truncate text-[13px] font-medium text-ink hover:underline">
              {item.title}
            </Link>
          )}
          <ul className="flex flex-col gap-2.5">
            {RUBRIC.map((x) => (
              <li key={x.key} className="flex items-center gap-3 pointer-coarse:flex-col pointer-coarse:items-stretch pointer-coarse:gap-1.5">
                <span className="w-24 shrink-0 text-xs text-ink-2">{x.label}</span>
                <div className="flex flex-1 gap-1" role="radiogroup" aria-label={x.label}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={scores[x.key] === n}
                      onClick={() => setScores((s) => ({ ...s, [x.key]: n }))}
                      className={cn("num h-7 flex-1 rounded-md border text-xs font-medium transition-colors pointer-coarse:h-11", (scores[x.key] ?? 0) >= n ? "border-ink bg-ink text-primary-foreground" : "border-line bg-surface text-ink-3 hover:border-line-strong")}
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
            {RECS.map((x) => (
              <button
                key={x.id}
                type="button"
                aria-pressed={rec === x.id}
                onClick={() => setRec(x.id)}
                className={cn("h-8 rounded-md border text-xs font-medium transition-colors pointer-coarse:h-11", rec === x.id ? (x.id === "reject" ? "border-bad bg-bad-wash text-bad" : x.id === "accept" ? "border-ok bg-ok-wash text-ok" : "border-ink bg-sunken text-ink") : "border-line text-ink-2 hover:border-line-strong")}
              >
                {x.label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <label className="text-xs text-ink-2">
            Comments to the author
            <Textarea rows={3} className="mt-1" value={toAuthor} onChange={(e) => setToAuthor(e.target.value)} placeholder="What would make this paper stronger?" />
          </label>
          <label className="text-xs text-ink-2">
            Confidential comments to the chair
            <Textarea rows={2} className="mt-1" value={toChair} onChange={(e) => setToChair(e.target.value)} placeholder="Only the chair sees this." />
          </label>
          <div className="mt-1 flex items-center gap-2">
            <HoldToConfirm
              onConfirm={() =>
                desk.save({ ...body, submit: true }).then(
                  () => void toast.success("Review sent to the chair"),
                  (e: unknown) => {
                    err(e, "The review wasn't sent");
                    throw e;
                  },
                )
              }
              labels={{ idle: "Hold to submit review", success: "Review submitted" }}
              disabled={!ready}
            />
            <Button size="sm" variant="ghost" disabled={saving} onClick={() => void saveDraft()}>
              {saving && <Loader2 className="animate-spin" />} Save draft
            </Button>
          </div>
          {!opened && item && <p className="text-[11px] text-ink-3">Submitting opens once you have opened the paper in the desk. The chair sees when it was opened.</p>}
        </div>
      </div>
    </Widget>
  );
}

/* ── Conflict of interest ────────────────────────────────── */

export function ConflictLive() {
  const q = useReviewerOverview();
  const item = q.data ? nextItem(q.data.items, "conflict") : null;
  const desk = useLiveDesk(item?.id ?? "none", Boolean(item));
  const [busy, setBusy] = useState(false);
  const answer = async (conflict: boolean) => {
    setBusy(true);
    try {
      await desk.declare(conflict);
      toast.success(conflict ? `The chair will reassign ${item?.number ?? "the paper"}` : "No conflict declared. The paper is open to you.");
    } catch (e) {
      err(e, "That didn't go through");
    } finally {
      setBusy(false);
    }
  };
  const flagged = desk.checks.data?.overlap;
  return (
    <Widget onRetry={q.retry} title="Conflict of interest" icon={<ShieldQuestion />} meta={item ? `${item.number ?? "Paper"} · before you read` : undefined} state={liveState(q, () => !item)} empty={{ icon: <ShieldQuestion />, title: "No declarations pending", body: "Each new paper asks once, before the PDF opens." }}>
      <p className="text-[13px] text-ink">Do you have a personal, institutional, financial or recent collaborative tie to the authors of {item?.number ?? "this paper"}?</p>
      <p className="mt-0.5 truncate text-xs text-ink-2">{item?.title}</p>
      <p className={cn("mt-1 text-xs", flagged ? "text-warn" : "text-ink-3")}>{desk.checks.isLoading ? "Checking authors and affiliations…" : flagged ? `We flagged something: ${flagged.charAt(0).toLowerCase()}${flagged.slice(1)}` : desk.checks.error ? "The automatic check didn't answer. Judge from what you know." : "Our check found no shared paper or affiliation."}</p>
      <div className="mt-3 flex gap-2">
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void answer(false)}>
          No conflict
        </Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void answer(true)}>
          I have a conflict
        </Button>
      </div>
    </Widget>
  );
}

/* ── This month ──────────────────────────────────────────── */

export function ReviewerDueLive() {
  const q = useReviewerOverview();
  const r = q.data?.record;
  return (
    <Widget onRetry={q.retry} title="This month" icon={<CalendarClock />} skeleton="metric" state={liveState(q, (d) => d.record.assigned === 0)} footer={SRC} empty={{ icon: <CalendarClock />, title: "Nothing due this month", body: "Completed reviews still count toward your reviewer certificate." }}>
      <div className="flex items-baseline gap-2">
        <span className="num text-3xl font-semibold tracking-tight text-ink">{r?.dueThisMonth ?? 0}</span>
        <span className="text-sm text-ink-2">{r?.dueThisMonth === 1 ? "review due" : "reviews due"}</span>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        {(
          [
            ["Done", r?.completed ?? 0],
            ["On time", r?.onTime === null || r?.onTime === undefined ? "–" : `${r.onTime}%`],
            ["Avg days", r?.avgDays ?? "–"],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="rounded-lg bg-sunken px-2 py-1.5">
            <p className="num text-sm font-semibold text-ink">{v}</p>
            <p className="text-[11px] text-ink-3">{k}</p>
          </div>
        ))}
      </div>
    </Widget>
  );
}

/* ── Invitations ─────────────────────────────────────────── */

export function InvitationsLive() {
  const q = useReviewerOverview();
  const api = useApi();
  const refresh = useReviewerRefresh();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<string | null>(null);
  const waiting = (q.data?.invitations ?? []).filter((x) => x.status === "invited");
  const expired=(q.data?.invitations??[]).filter(x=>x.status==="expired");
  const respond = async (id: string, action: "accept" | "decline") => {
    setBusy(id);
    try {
      const r = await api<{ outcome: string; assignmentId?: string | null }>(`/real/reviewer/invitations/${encodeURIComponent(id)}`, { method: "POST", body: JSON.stringify({ action }) });
      refresh();
      if (action === "accept") {
        toast.success("Accepted. The paper is in Assigned to you.");
        if (r.assignmentId) void navigate({ to: "/$space/$page/$item", params: { space: "review", page: "assignments", item: r.assignmentId } });
      } else toast.success("Declined. The chair has been told.");
    } catch (e) {
      err(e, "That didn't go through");
    } finally {
      setBusy(null);
    }
  };
  return (
    <Widget onRetry={q.retry} title="Invitations" icon={<MailOpen />} meta={`${waiting.length} waiting`} state={liveState(q, () => waiting.length+expired.length === 0)} footer={<Source>ScholarVault · invitations to your email</Source>} empty={{ icon: <MailOpen />, title: "No invitations", body: "Chairs can invite you from any edition. Accepting adds the paper to your list." }}>
      <ul className="-mx-1 flex flex-col">
        {expired.map(x=><li className="rounded-xl bg-sunken p-3 text-sm" key={x.id}><strong>{x.conference}</strong><p className="text-xs text-ink-2">Invitation expired {shortDate(x.expiresAt)} · Ask the chair for a new invitation.</p></li>)}
        {waiting.map((x) => (
          <Row
            key={x.id}
            title={`${x.conference}${x.track ? ` · ${x.track}` : ""}`}
            sub={[x.paper ? `${x.paper.number ?? "1 paper"}` : "Reviewer pool", x.dueAt ? `due ${shortDate(x.dueAt)}` : null, x.expiresAt ? `answer by ${shortDate(x.expiresAt)}` : null].filter(Boolean).join(" · ")}
            trail={
              <span className="flex gap-1">
                <Button size="xs" disabled={busy !== null} onClick={() => void respond(x.id, "accept")}>
                  {busy === x.id && <Loader2 className="animate-spin" />} Accept
                </Button>
                <Button size="xs" variant="ghost" disabled={busy !== null} onClick={() => void respond(x.id, "decline")}>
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

/* ── Reviewer record ─────────────────────────────────────── */

/** Opens their latest issued reviewer certificate (the owner-only PDF route). */
function useCertificatePdf(d: ReviewerOverview | undefined) {
  const getBytes = useGetBytes();
  const [busy, setBusy] = useState(false);
  const cert = d?.certificates.find((c) => c.status === "issued" && c.hasPdf) ?? null;
  const open = async () => {
    if (!cert) return;
    setBusy(true);
    const win = window.open("", "_blank");
    try {
      const bytes = await getBytes(`/research/certificates/${encodeURIComponent(cert.number)}/pdf`);
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      if (win) win.location.href = url;
      else window.location.href = url;
    } catch (e) {
      win?.close();
      err(e, "The certificate couldn't be opened");
    } finally {
      setBusy(false);
    }
  };
  return { cert, busy, open };
}

export function ReviewerRecordLive() {
  const q = useReviewerOverview();
  const r = q.data?.record;
  const pdf = useCertificatePdf(q.data);
  const issued = q.data?.certificates.filter((c) => c.status === "issued").length ?? 0;
  return (
    <Widget onRetry={q.retry} title="Reviewer record" icon={<Award />} meta="verifiable" state={liveState(q, (d) => d.record.completed === 0)} empty={{ icon: <Award />, title: "Your first review earns a certificate", body: "Each completed review adds to a reviewer record you can share or add to your CV." }}>
      <div className="flex items-center gap-3">
        <Ring value={r?.onTime ?? 0} tone="ok" size={52}>
          <span className="num text-sm font-semibold text-ink">{r?.completed ?? 0}</span>
        </Ring>
        <div className="text-xs text-ink-2">
          <p className="text-[13px] font-medium text-ink">
            {r?.completed} {r?.completed === 1 ? "review" : "reviews"}, {r?.editions} {r?.editions === 1 ? "edition" : "editions"}
          </p>
          <p>
            {r?.onTime === null || r?.onTime === undefined ? "No due dates to measure" : r.onTime === 100 ? "All on time" : `${r.onTime}% on time`} · {issued} {issued === 1 ? "certificate" : "certificates"} issued
          </p>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <Button size="sm" variant="outline" disabled={!pdf.cert || pdf.busy} onClick={() => void pdf.open()}>
          {pdf.busy && <Loader2 className="animate-spin" />} {pdf.cert ? "Download certificate" : "No certificate yet"}
        </Button>
        <Button size="sm" variant="ghost" render={<Link to="/$space/$page" params={{ space: "research", page: "cv" }} />}>
          Add to CV
        </Button>
      </div>
    </Widget>
  );
}

/* ── Rubric anchors ──────────────────────────────────────── */

export function GuidelinesLive() {
  const q = useReviewerOverview();
  const own = q.data?.rubrics.filter((x) => x.criteria.length) ?? [];
  return (
    <Widget onRetry={q.retry} title="Rubric anchors" icon={<BookOpenCheck />} meta="what a 1, 3 and 5 mean" state={liveState(q, () => false)}>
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
      {own.map((x) => (
        <div key={x.conference} className="mt-3 rounded-lg border border-line bg-paper p-2.5 text-xs">
          <p className="font-medium text-ink">{x.conference} asks you to weigh</p>
          <ul className="mt-1 flex flex-wrap gap-1">
            {x.criteria.map((c) => (
              <Tag key={c.id}>{c.label}</Tag>
            ))}
          </ul>
          <p className="mt-1.5 text-[11px] text-ink-3">The desk scores the four standard criteria; say how the paper meets these in your notes.</p>
        </div>
      ))}
      <p className="mt-3 text-[11px] text-ink-3">Review ethically and constructively. Your identity is kept from authors.</p>
    </Widget>
  );
}

/* ── Recognition ─────────────────────────────────────────── */

function csv(d: ReviewerOverview) {
  const rows = [["Conference", "Submission", "Completed"], ...d.items.filter((i) => i.review === "done").map((i) => [i.conference, i.number ?? "", i.completedAt ? i.completedAt.slice(0, 10) : ""])];
  const text = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "scholarvault-reviews.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function RecognitionLive() {
  const q = useReviewerOverview();
  const r = q.data?.record;
  const n = r?.completed ?? 0;
  const issued = q.data?.certificates.filter((c) => c.status === "issued").length ?? 0;
  const badges = [
    { id: "first", label: "First review", got: n >= 1, icon: Star, need: 1 },
    { id: "ten", label: "10 reviews", got: n >= 10, icon: Medal, need: 10 },
    { id: "ontime", label: "Always on time", got: n >= 3 && r?.onTime === 100, icon: Clock3, need: 0 },
    { id: "25", label: "25 reviews", got: n >= 25, icon: Trophy, need: 25 },
  ];
  return (
    <Widget
      onRetry={q.retry}
      title="Recognition"
      icon={<Award />}
      meta="verifiable · identities of authors never shown"
      span={2}
      skeleton="tiles"
      source="ScholarVault"
      state={liveState(q, (d) => d.record.completed === 0)}
      footer={SRC}
      empty={{ icon: <Award />, title: "Your first review earns your first badge", body: "Each completed review counts toward badges and your reviewer record; chairs can issue a reviewer certificate for it." }}
    >
      <div className="flex flex-wrap items-center gap-4">
        <Ring value={r?.onTime ?? 0} tone="ok" size={64}>
          <span className="num text-base font-semibold text-ink">{n}</span>
        </Ring>
        <dl className="grid flex-1 grid-cols-3 gap-2 text-xs">
          {[
            [String(r?.editions ?? 0), r?.editions === 1 ? "edition" : "editions"],
            [r?.onTime === null || r?.onTime === undefined ? "–" : `${r.onTime}%`, "on time"],
            [String(issued), issued === 1 ? "certificate" : "certificates"],
          ].map(([v, l]) => (
            <div key={l}>
              <dt className="num text-lg font-semibold text-ink">{v}</dt>
              <dd className="text-ink-3">{l}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {badges.map((b) => (
          <span key={b.id} className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs", b.got ? "border-brand/30 bg-brand-wash/50 font-medium text-brand-ink" : "border-dashed border-line-strong text-ink-3")}>
            <b.icon className="size-3.5" /> {b.label}
            {!b.got && b.need > n && <span className="text-[10px]">· {b.need - n} to go</span>}
          </span>
        ))}
      </div>
      <div className="mt-3 flex flex-col gap-2 rounded-xl border border-line bg-paper p-3 text-[13px]">
        <p className="flex items-center gap-2.5">
          <SourceTile id="orcid" size="sm" />
          <span className="flex-1">{q.data?.orcid ? <>ORCID iD <span className="font-mono text-xs">{q.data.orcid}</span> is on your profile</> : "Add your ORCID iD to your profile"}</span>
          {!q.data?.orcid && (
            <Button size="xs" variant="outline" render={<Link to="/$space/$page" params={{ space: "review", page: "profile" }} />}>
              Profile
            </Button>
          )}
        </p>
        <p className="flex items-center gap-2.5 text-ink-2">
          <SourceTile id="wos" size="sm" />
          <span className="flex-1">Your completed reviews, for Web of Science or your records</span>
          <Button size="xs" variant="outline" disabled={!q.data} onClick={() => q.data && csv(q.data)}>
            Export CSV
          </Button>
        </p>
      </div>
    </Widget>
  );
}

/* ── Availability ────────────────────────────────────────── */

const DEFAULT_AV: ReviewerAvailability = { taking: true, cap: 2, away: [] };

export function AvailabilityLive() {
  const q = useReviewerOverview();
  const api = useApi();
  const refresh = useReviewerRefresh();
  const [av, setAv] = useState<ReviewerAvailability>(DEFAULT_AV);
  const [adding, setAdding] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const server = q.data?.availability;
  useEffect(() => {
    if (server) setAv(server);
  }, [server]);
  const put = async (next: ReviewerAvailability) => {
    const prev = av;
    setAv(next);
    try {
      await api("/real/reviewer/availability", { method: "POST", body: JSON.stringify(next) });
      refresh();
    } catch (e) {
      setAv(prev);
      err(e, "Your availability wasn't saved");
    }
  };
  const base = liveState(q, () => false);
  const state = base === "active" && q.data && q.data.record.accepted === 0 && q.data.record.assigned === 0 ? "locked" : base;
  return (
    <Widget onRetry={q.retry} title="Availability" icon={<CalendarOff />} meta="kept on your profile" state={state} locked={{ reason: "Set after your first accepted invitation", action: "See invitations", go: "invitations" }}>
      <label className="flex items-center justify-between gap-2 text-[13px] font-medium text-ink">
        Taking new reviews
        <Switch checked={av.taking} onCheckedChange={(taking) => void put({ ...av, taking })} />
      </label>
      <div className={cn("mt-3 flex flex-col gap-3 transition-opacity", !av.taking && "pointer-events-none opacity-40")}>
        <div>
          <p className="mb-1.5 text-xs text-ink-3">At most, per month</p>
          <Seg
            value={String(av.cap) as "1" | "2" | "3" | "5"}
            onChange={(v) => void put({ ...av, cap: Number(v) })}
            options={[
              { value: "1", label: "1" },
              { value: "2", label: "2" },
              { value: "3", label: "3" },
              { value: "5", label: "5" },
            ]}
          />
        </div>
        <div>
          <p className="mb-1.5 text-xs text-ink-3">Away</p>
          <div className="flex flex-wrap gap-1.5">
            {av.away.map((r) => (
              <Tag key={`${r.from}-${r.to}`} className="bg-sunken text-ink-2">
                {shortDate(r.from)} – {shortDate(r.to)}
                <button type="button" aria-label="Remove these dates" onClick={() => void put({ ...av, away: av.away.filter((x) => x !== r) })}>
                  <X className="size-3" />
                </button>
              </Tag>
            ))}
            {!adding && (
              <Button size="xs" variant="ghost" onClick={() => setAdding(true)}>
                <Plus /> Add dates
              </Button>
            )}
          </div>
          {adding && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <Input size="sm" type="date" className="w-36" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Away from" />
              <Input size="sm" type="date" className="w-36" value={to} min={from} onChange={(e) => setTo(e.target.value)} aria-label="Away until" />
              <Button
                size="xs"
                disabled={!from || !to || to < from}
                onClick={() => {
                  void put({ ...av, away: [...av.away, { from, to }] });
                  setAdding(false);
                  setFrom("");
                  setTo("");
                }}
              >
                Add
              </Button>
              <Button size="xs" variant="ghost" onClick={() => setAdding(false)}>
                Cancel
              </Button>
            </div>
          )}
        </div>
      </div>
      {!av.taking && <p className="mt-2 text-xs text-ink-3">Paused. Open reviews stay with you.</p>}
    </Widget>
  );
}

/* ── Expertise ───────────────────────────────────────────── */

export function ExpertiseLive() {
  const q = useReviewerOverview();
  const api = useApi();
  const refresh = useReviewerRefresh();
  const [topic, setTopic] = useState("");
  const [busy, setBusy] = useState(false);
  const mine = q.data?.expertise.profile ?? [];
  const reviewed = (q.data?.expertise.reviewed ?? []).filter((r) => !mine.some((m) => m.toLowerCase() === r.k.toLowerCase()));
  const add = async () => {
    setBusy(true);
    try {
      await api("/real/reviewer/expertise", { method: "POST", body: JSON.stringify({ topic }) });
      setTopic("");
      refresh();
    } catch (e) {
      err(e, "The topic wasn't added");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Widget onRetry={q.retry} title="Expertise" icon={<Tags />} meta="how papers are matched to you" source="Your profile" state={liveState(q, () => false)}>
      <div className="flex flex-wrap gap-1.5">
        {mine.map((k) => (
          <span key={k} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-xs text-ink">
            <Plus className="size-3.5 text-ink-3" />
            {k}
          </span>
        ))}
        {reviewed.map((e) => (
          <span key={e.k} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-xs text-ink">
            <BookOpenCheck className="size-3.5 text-ink-3" />
            {e.k}
            <span className="num text-ink-3">{e.n}</span>
          </span>
        ))}
        {!mine.length && !reviewed.length && <p className="text-xs text-ink-3">No topics yet. Add what you review.</p>}
      </div>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (topic.trim()) void add();
        }}
      >
        <Input size="sm" placeholder="Add a topic" value={topic} onChange={(e) => setTopic(e.target.value)} />
        <Button size="sm" variant="outline" type="submit" disabled={busy || !topic.trim()}>
          {busy && <Loader2 className="animate-spin" />} Add
        </Button>
      </form>
      <p className="mt-2 text-[11px] text-ink-3">Plus marks the topics on your profile; the book marks keywords of papers you were assigned.</p>
    </Widget>
  );
}


