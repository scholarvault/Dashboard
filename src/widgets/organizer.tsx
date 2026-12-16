/**
 * Organizer desk widgets, matched to the live organizer portal: one edition
 * from call for papers to certificates. The edition overview, the
 * screening → review → decision queue, duplicates, registrations and
 * checkout drop-offs, requests, credentials, audience, trust score and the
 * email outbox. Anything that emails a real person needs a hold, not a click.
 * Sample data for layout review; no real names.
 */
import {
  AlertTriangle,
  Award,
  BarChart3,
  CalendarRange,
  ClipboardList,
  Copy,
  HandCoins,
  IndianRupee,
  LayoutDashboard,
  Mail,
  ScanSearch,
  ShieldCheck,
  ShoppingCart,
  UsersRound,
  Workflow,
} from "lucide-react";
import { useState } from "react";
import { useDemo } from "@/app/demo";
import { HoldToConfirm } from "@/components/hairline/hold-to-confirm";
import { KanbanBoard, type KanbanColumn } from "@/components/hairline/kanban-board";
import { Sparkline } from "@/components/hairline/sparkline";
import { StageBars } from "@/components/hairline/stage-bars";
import { StatsBand } from "@/components/hairline/stats-band";
import { Steps } from "@/components/hairline/steps";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Meter, Ring, Row, SampleNote, Seg, Source, Tag, Widget } from "./kit";
import { LiveCredentials, LiveDropoffs, LiveFunnel, LiveOutbox, LiveQueue, LiveRegistrations, LiveRequests, LiveReviewerLoad, LiveDuplicates, LiveProgramme, LiveTrust, useLiveEdition } from "./organizer-live";
import { countdown, dateRange, daysUntil, MODE_LABEL, useConferences, useCurrentConference } from "@/app/organizer/conferences";

/* ── Edition overview ─────────────────────────────────────── */

/** The open conference's numbers, with the countdown to its first day first. Money is in lakh so it never runs off a phone. */
export function EditionOverviewWidget() {
  const c = useCurrentConference();
  const days = c ? daysUntil(c.starts) : -1;
  const n = c?.numbers;
  const upcoming = Boolean(c && c.phase !== "completed" && days >= 0);
  return (
    <Widget
      title={c?.short ?? "Your conference"}
      icon={<LayoutDashboard />}
      meta={c ? `edition ${c.edition} · ${MODE_LABEL[c.mode].toLowerCase()} · ${dateRange(c)}` : undefined}
      span={3}
      skeleton="metric"
      state={!c || !n || n.papers === 0 ? "empty" : undefined}
      footer={<Source>ScholarVault submissions, registrations and payments{c?.sample ? " · sample" : ""}</Source>}
      empty={{
        icon: <LayoutDashboard />,
        title: c ? `${c.short}: ${upcoming ? countdown(c).toLowerCase() : "no papers yet"}` : "Open your call for papers",
        body: "Nothing has come in yet. Open the call and put the forms on your website; numbers appear as authors arrive.",
        action: "Open the call",
        secondary: "Preview the page",
      }}
    >
      {n && (
        <StatsBand
          stats={[
            ...(upcoming ? [{ value: days, label: days === 1 ? "Day to go" : "Days to go" }] : []),
            { value: n.papers, label: "Papers" },
            ...(c?.phase === "completed" ? [] : [{ value: n.toScreen, label: "To screen" }, { value: n.inReview, label: "In review" }]),
            { value: n.accepted, label: "Accepted" },
            { value: n.registered, label: "Registered" },
            n.revenue >= 100000
              ? { value: Math.round(n.revenue / 1000) / 100, label: "Collected", prefix: "₹", suffix: " L", format: { maximumFractionDigits: 2 } }
              : { value: n.revenue, label: n.revenueUsd ? "Collected in ₹" : "Collected", prefix: "₹", format: { maximumFractionDigits: 0 } },
            // Dollars are their own figure, never added to rupees (16 Dec 2026).
            ...(n.revenueUsd ? [{ value: n.revenueUsd, label: "Collected in $", prefix: "$", format: { maximumFractionDigits: 2 } }] : []),
          ]}
        />
      )}
    </Widget>
  );
}

/* ── Submissions funnel ───────────────────────────────────── */

export function SubmissionFunnelWidget() {
  const live = useLiveEdition();
  if (live) return <LiveFunnel {...live} />;
  return (
    <Widget
      title="Submissions"
      icon={<ClipboardList />}
      meta="ICDS 2027 · edition 3"
      span={2}
      skeleton="chart"
      footer={<SampleNote />}
      empty={{ icon: <ClipboardList />, title: "No submissions yet", body: "The funnel fills from the first abstract to the last registration." }}
    >
      <StageBars
        className="!rounded-none !bg-transparent !shadow-none [&>div]:!p-0"
        stages={[
          { id: "in", label: "Submitted" },
          { id: "desk", label: "Screened" },
          { id: "review", label: "In review" },
          { id: "decided", label: "Decided" },
          { id: "accepted", label: "Accepted" },
          { id: "registered", label: "Registered" },
        ]}
        periods={[
          { id: "all", label: "All time", values: [412, 368, 241, 198, 121, 87] },
          { id: "week", label: "This week", values: [38, 35, 29, 12, 7, 5] },
        ]}
        defaultValue="all"
      />
    </Widget>
  );
}

/* ── Screening queue: screening → review → decision ───────── */

const QUEUE = [
  { id: "SV-ICDS-261105-125A", title: "Gateway for detecting fake research calls", track: "Responsible AI", step: 0 },
  { id: "SV-ICDS-261105-B1A3", title: "Adaptive deception mesh for campus networks", track: "Security", step: 1 },
  { id: "SV-ICDS-261107-22A5", title: "Crop recommendation with disease detection", track: "Applied ML", step: 2 },
];

export function ScreeningQueueWidget() {
  const live = useLiveEdition();
  const [open, setOpen] = useState(0);
  if (live) return <LiveQueue {...live} />;
  const q = QUEUE[open];
  return (
    <Widget
      title="Decision queue"
      icon={<Workflow />}
      meta="38 screening · 12 need a decision"
      span={2}
      skeleton="table"
      footer={<span>Decisions email the author. Each one is held, and logged.</span>}
      empty={{ icon: <Check2 />, title: "Queue is clear", body: "Every submission is screened, reviewed and decided. New ones land here first." }}
    >
      <div className="grid gap-4 lg:grid-cols-[1fr_1.1fr]">
        <ul className="-mx-1 flex flex-col">
          {QUEUE.map((s, i) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => setOpen(i)}
                className={cn("flex w-full flex-col items-start rounded-lg px-2 py-2 text-left", open === i ? "bg-sunken" : "hover:bg-sunken/60")}
              >
                <span className="font-mono text-[10px] text-ink-3">{s.id}</span>
                <span className="w-full truncate text-[13px] font-medium text-ink">{s.title}</span>
                <span className="text-[11px] text-ink-3">
                  {s.track} · {["Screening", "Peer review", "Chair decision"][s.step]}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <div className="rounded-lg border border-line p-3">
          <Steps
            steps={[{ label: "Screening" }, { label: "Peer review" }, { label: "Decision" }]}
            current={q.step}
          />
          <p className="mt-3 text-xs text-ink-2">
            {q.step === 0 && "Check scope, format and the integrity report before it goes to reviewers."}
            {q.step === 1 && "No reviewers assigned. Suggested: 2 with matching topics and no shared affiliation."}
            {q.step === 2 && "2 reviews in: 4.3 and 3.8, both Minor revision."}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {q.step === 0 && (
              <>
                <Button size="sm">Pass to review</Button>
                <Button size="sm" variant="outline">
                  Ask for revision
                </Button>
                <Button size="sm" variant="destructive-outline">
                  Desk reject
                </Button>
              </>
            )}
            {q.step === 1 && <Button size="sm">Assign reviewers</Button>}
            {q.step === 2 && <HoldToConfirm onConfirm={() => new Promise((r) => setTimeout(r, 600))} labels={{ idle: "Hold to send decision", success: "Decision sent" }} />}
          </div>
        </div>
      </div>
    </Widget>
  );
}

function Check2() {
  return <ShieldCheck />;
}

/* ── Duplicates ───────────────────────────────────────────── */

export function DuplicatesWidget() {
  const live = useLiveEdition();
  if (live) return <LiveDuplicates {...live} />;
  return (
    <Widget
      title="Possible duplicates"
      icon={<Copy />}
      meta="same title or same text"
      footer={<Source>title match + winnowing · sample</Source>}
      empty={{ icon: <Copy />, title: "Duplicate check isn't on yet", body: "Once it runs on new submissions, the same work sent twice, or the same text from two authors, shows here before screening." }}
    >
      <div className="rounded-lg border border-line p-3">
        <p className="text-[13px] font-medium text-ink">Gateway for detecting fake research calls</p>
        <p className="mt-0.5 text-xs text-ink-3">Same author · 4 submissions in 3 hours · identical abstracts</p>
        <div className="mt-2 flex flex-wrap gap-1">
          {["…125A", "…C1BD", "…8ACD", "…83D5"].map((id, i) => (
            <Tag key={id} className={i === 0 ? "bg-ok-wash text-ok" : ""}>
              {id} {i === 0 && "keep"}
            </Tag>
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <Button size="sm">Merge into one</Button>
          <Button size="sm" variant="ghost">
            Not duplicates
          </Button>
        </div>
      </div>
    </Widget>
  );
}

/* ── Registrations and revenue ────────────────────────────── */

export function RegistrationsWidget() {
  const live = useLiveEdition();
  if (live) return <LiveRegistrations {...live} />;
  const series = [4, 6, 5, 9, 12, 11, 14, 18, 16, 21, 24, 23, 27, 31];
  return (
    <Widget
      title="Registrations"
      icon={<IndianRupee />}
      meta="last 14 days"
      skeleton="metric"
      source="The payment gateway"
      footer={<Source>Payments via Dodo / Omniware · sample</Source>}
      empty={{ icon: <IndianRupee />, title: "Registration is not open", body: "Open registration after decisions go out. Accepted authors get a link; fees and waivers come from your edition settings.", action: "Set up registration" }}
    >
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="num text-3xl font-semibold tracking-tight text-ink">87</p>
          <p className="text-xs text-ink-3">
            paid · <span className="num font-medium text-ok">+31</span> this week
          </p>
        </div>
        <Sparkline data={series} width={120} height={40} variant="area" color="text-brand" showLastPoint showScrubber />
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        {[
          ["Author", 61],
          ["Student", 19],
          ["Listener", 7],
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

/* ── Checkout drop-offs ───────────────────────────────────── */

export function DropoffsWidget() {
  const live = useLiveEdition();
  if (live) return <LiveDropoffs {...live} />;
  return (
    <Widget
      title="Checkout drop-offs"
      icon={<ShoppingCart />}
      meta="started, not paid"
      footer={<Source>registration attempts · sample</Source>}
      empty={{ icon: <ShoppingCart />, title: "No drop-offs", body: "Everyone who opened checkout finished it. Failed or abandoned payments would show here." }}
    >
      <div className="flex items-baseline gap-2">
        <span className="num text-3xl font-semibold tracking-tight text-ink">9</span>
        <span className="text-sm text-ink-2">of 96 checkouts</span>
      </div>
      <ul className="-mx-1 mt-2 flex flex-col">
        {[
          ["Author A.", "Payment failed · card declined", "bad"],
          ["Author B.", "Opened checkout, left after 4 min", "warn"],
          ["Author C.", "UPI pending for 2 days", "warn"],
        ].map(([n, d, t]) => (
          <Row key={n} lead={<span className={cn("size-2 shrink-0 rounded-full", t === "bad" ? "bg-bad" : "bg-warn")} />} title={n} sub={d} trail={<Button size="xs" variant="ghost">Remind</Button>} className="py-1.5" />
        ))}
      </ul>
    </Widget>
  );
}

/* ── Requests: waivers, grants, invoices ──────────────────── */

export function RequestsWidget() {
  const live = useLiveEdition();
  if (live) return <LiveRequests {...live} />;
  return (
    <Widget
      title="Requests"
      icon={<HandCoins />}
      meta="3 waiting"
      footer={<SampleNote />}
      empty={{ icon: <HandCoins />, title: "No requests", body: "Fee waivers, research grants and institutional invoices that authors ask for wait here." }}
    >
      <ul className="-mx-1 flex flex-col">
        {[
          ["Fee waiver", "Student · low-income country", "₹4,999"],
          ["Research grant", "Travel support for a keynote", "₹15,000"],
          ["Institution invoice", "3 authors, one university", "₹14,997"],
        ].map(([k, d, amt]) => (
          <Row key={k} title={k} sub={d} trail={<span className="num text-xs font-medium text-ink">{amt}</span>} />
        ))}
      </ul>
      <Button size="sm" variant="outline" className="mt-2 w-full">
        Review requests
      </Button>
    </Widget>
  );
}

/* ── Credentials ──────────────────────────────────────────── */

export function CredentialsWidget() {
  const live = useLiveEdition();
  if (live) return <LiveCredentials {...live} />;
  return (
    <Widget
      title="Credentials"
      icon={<Award />}
      meta="certificates for this edition"
      locked={{ reason: "Opens after the conference ends", action: "See the schedule" }}
      empty={{ icon: <Award />, title: "Nothing to issue yet", body: "Presenter, reviewer and participation certificates are issued after the event, each with a QR anyone can verify." }}
    >
      <div className="flex items-center gap-4">
        <Ring value={72} tone="ok" size={60}>
          <span className="num text-xs font-semibold text-ink">72%</span>
        </Ring>
        <div className="text-xs text-ink-2">
          <p className="text-[13px] font-medium text-ink">63 of 87 issued</p>
          <p>24 presenters still need attendance marked.</p>
        </div>
      </div>
      <div className="mt-3">
        <HoldToConfirm onConfirm={() => new Promise((r) => setTimeout(r, 600))} labels={{ idle: "Hold to issue 24 certificates", success: "Issued" }} />
      </div>
    </Widget>
  );
}

/* ── Audience (GA4) ───────────────────────────────────────── */

export function AudienceWidget() {
  return (
    <Widget
      title="Audience"
      icon={<BarChart3 />}
      meta="conference site · last 14 days"
      source="Google Analytics"
      footer={<Source>GA4 Data API · sample</Source>}
      empty={{ icon: <BarChart3 />, title: "Connect Google Analytics", body: "Visitors, top pages and countries for your conference site. We read only; nothing is changed in GA.", action: "Connect GA4" }}
    >
      <div className="grid grid-cols-3 gap-2">
        {[
          ["1,284", "visitors"],
          ["6", "live now"],
          ["India", "top country"],
        ].map(([v, l]) => (
          <div key={l}>
            <p className="num text-lg font-semibold text-ink">{v}</p>
            <p className="text-[11px] text-ink-3">{l}</p>
          </div>
        ))}
      </div>
      <ul className="mt-3 flex flex-col gap-2">
        {[
          ["/call-for-papers", 41],
          ["/registration", 23],
          ["/committee", 12],
        ].map(([p, pct]) => (
          <li key={p} className="flex items-center gap-2 text-xs">
            <span className="w-32 truncate font-mono text-[11px] text-ink-2">{p}</span>
            <Meter value={Number(pct)} max={41} tone="ink" className="flex-1" />
            <span className="num w-8 text-right text-ink-3">{pct}%</span>
          </li>
        ))}
      </ul>
    </Widget>
  );
}

/* ── Trust score ──────────────────────────────────────────── */

export function TrustScoreWidget() {
  const [demo] = useDemo();
  const confs = useConferences();
  if (!demo && confs.some((c) => c.live)) return <LiveTrust confs={confs} />;
  return (
    <Widget
      title="Trust score"
      icon={<ShieldCheck />}
      meta="what authors see"
      skeleton="ring"
      empty={{ icon: <ShieldCheck />, title: "Not scored yet", body: "Run the 11 public checks on your own conference, the same ones authors run, and see what to fix.", action: "Run checks" }}
    >
      <div className="flex items-center gap-4">
        <Ring value={82} tone="ok" size={64}>
          <span className="num text-base font-semibold text-ink">82</span>
        </Ring>
        <div className="text-xs text-ink-2">
          <p className="text-[13px] font-medium text-ink">Verified, with two gaps</p>
          <p>Authors see a green seal on your call.</p>
        </div>
      </div>
      <ul className="mt-3 flex flex-col gap-1.5 text-xs">
        <li className="flex items-center gap-2 text-ink-2">
          <AlertTriangle className="size-3.5 text-warn" /> Editorial board lists no ORCID iDs
        </li>
        <li className="flex items-center gap-2 text-ink-2">
          <AlertTriangle className="size-3.5 text-warn" /> Publisher for proceedings not named
        </li>
      </ul>
    </Widget>
  );
}

/* ── Outbox ───────────────────────────────────────────────── */

export function OutboxWidget() {
  const live = useLiveEdition();
  const [tab, setTab] = useState<"sent" | "failed">("sent");
  if (live) return <LiveOutbox {...live} />;
  return (
    <Widget
      title="Email outbox"
      icon={<Mail />}
      meta="this edition"
      footer={<Source>every email the platform sends, logged · sample</Source>}
      empty={{ icon: <Mail />, title: "No emails sent", body: "Confirmations, decisions and reminders are logged here, so you can see who got what and when." }}
    >
      <Seg className="mb-2" value={tab} onChange={setTab} options={[{ value: "sent", label: "Sent" }, { value: "failed", label: "Bounced" }]} />
      {tab === "sent" ? (
        <ul className="-mx-1 flex flex-col">
          {[
            ["Decision: accepted", "63 authors", "5 Dec"],
            ["Submission received", "412 authors", "rolling"],
            ["Reviewer reminder", "9 reviewers", "4 Dec"],
          ].map(([t, w, d]) => (
            <Row key={t} title={t} sub={w} trail={<span className="text-[11px] text-ink-3">{d}</span>} className="py-1.5" />
          ))}
        </ul>
      ) : (
        <ul className="-mx-1 flex flex-col">
          {[
            ["a…@college.example", "Mailbox full"],
            ["b…@univ.example", "Address does not exist"],
          ].map(([t, w]) => (
            <Row key={t} title={<span className="font-mono text-xs">{t}</span>} sub={w} trail={<Button size="xs" variant="ghost">Fix address</Button>} className="py-1.5" />
          ))}
        </ul>
      )}
    </Widget>
  );
}

/* ── Reviewer load ────────────────────────────────────────── */

const REVIEWERS = [
  { name: "Reviewer 1 · Applied ML", load: 9, cap: 10, late: 0 },
  { name: "Reviewer 2 · Security", load: 7, cap: 8, late: 2 },
  { name: "Reviewer 3 · Networks", load: 4, cap: 8, late: 0 },
  { name: "Reviewer 4 · Health", load: 10, cap: 10, late: 1 },
];

export function ReviewerLoadWidget() {
  const live = useLiveEdition();
  if (live) return <LiveReviewerLoad {...live} />;
  return (
    <Widget
      title="Reviewer load"
      icon={<UsersRound />}
      meta="38 reviewers · 4 shown"
      footer={<SampleNote />}
      actions={<Button size="xs" variant="ghost">Assign</Button>}
      empty={{ icon: <UsersRound />, title: "No reviewers yet", body: "Invite reviewers by email or from past editions. We check affiliations for conflicts before assigning.", action: "Invite reviewers" }}
    >
      <ul className="flex flex-col gap-3">
        {REVIEWERS.map((r) => (
          <li key={r.name}>
            <div className="mb-1 flex items-center justify-between gap-2 text-xs">
              <span className="truncate font-medium text-ink">{r.name}</span>
              <span className="flex items-center gap-1.5">
                {r.late > 0 && <Tag className="bg-warn-wash text-warn">{r.late} late</Tag>}
                <span className="num text-ink-3">
                  {r.load}/{r.cap}
                </span>
              </span>
            </div>
            <Meter value={r.load} max={r.cap} tone={r.load >= r.cap ? "warn" : "ink"} />
          </li>
        ))}
      </ul>
    </Widget>
  );
}

/* ── Integrity flags ──────────────────────────────────────── */

export function IntegrityFlagsWidget() {
  const flags = [
    { id: "#214", title: "Federated learning for crop yield…", issue: "Similarity 41% with a 2023 paper", tone: "bad" },
    { id: "#187", title: "A survey of LLM agents in…", issue: "2 retracted references", tone: "warn" },
    { id: "#163", title: "Blockchain voting in rural…", issue: "Same text as submission #158", tone: "bad" },
  ];
  return (
    <Widget
      title="Integrity flags"
      icon={<ScanSearch />}
      meta="3 need a decision"
      footer={<Source>Checked on submission · sample</Source>}
      empty={{ icon: <ScanSearch />, title: "Integrity check isn't on yet", body: "Once it is on, each new submission is checked for similarity, retracted references and duplicate text as it arrives." }}
    >
      <ul className="-mx-1 flex flex-col">
        {flags.map((f) => (
          <li key={f.id} className="flex items-start gap-3 rounded-lg px-1 py-2 hover:bg-sunken/60">
            <AlertTriangle className={cn("mt-0.5 size-4 shrink-0", f.tone === "bad" ? "text-bad" : "text-warn")} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium text-ink">
                <span className="font-mono text-ink-3">{f.id}</span> {f.title}
              </p>
              <p className="text-xs text-ink-3">{f.issue}</p>
            </div>
          </li>
        ))}
      </ul>
    </Widget>
  );
}

/* ── Edition timeline ─────────────────────────────────────── */

const MILESTONES = [
  { label: "Call for papers", date: "1 Sep", done: true },
  { label: "Submission closes", date: "15 Nov", done: true },
  { label: "Reviews due", date: "20 Dec", done: false, now: true },
  { label: "Decisions", date: "5 Jan", done: false },
  { label: "Camera-ready", date: "25 Jan", done: false },
  { label: "Conference", date: "20 Feb", done: false },
];

export function EditionTimelineWidget() {
  const c = useCurrentConference();
  if (c?.live) return <LiveTimeline c={c} />;
  return (
    <Widget
      title="Edition timeline"
      icon={<CalendarRange />}
      meta="15 days to reviews due"
      span={2}
      footer={<SampleNote />}
      empty={{ icon: <CalendarRange />, title: "Set your key dates", body: "Six dates drive every reminder authors and reviewers get.", action: "Set dates" }}
    >
      <ol className="relative mt-2 grid grid-cols-6 gap-1">
        <span className="absolute left-0 right-0 top-[7px] h-px bg-line-strong" />
        {MILESTONES.map((m) => (
          <li key={m.label} className="relative flex flex-col items-start gap-2">
            <span
              className={cn(
                "relative z-10 size-[15px] rounded-full border-2",
                m.done && "border-ok bg-ok",
                m.now && "border-brand bg-surface ring-4 ring-brand-wash",
                !m.done && !m.now && "border-line-strong bg-surface",
              )}
            />
            <div>
              <p className={cn("text-xs font-medium", m.now ? "text-brand-ink" : m.done ? "text-ink" : "text-ink-2")}>{m.label}</p>
              <p className="num text-[11px] text-ink-3">{m.date}</p>
            </div>
          </li>
        ))}
      </ol>
    </Widget>
  );
}

/** A real edition's dates, from conference_editions. */
function LiveTimeline({ c }: { c: NonNullable<ReturnType<typeof useCurrentConference>> }) {
  const dates = [...c.dates].sort((a, b) => a.at.localeCompare(b.at));
  const next = dates.find((d) => daysUntil(d.at) >= 0);
  return (
    <Widget
      title="Edition timeline"
      icon={<CalendarRange />}
      meta={next ? `${daysUntil(next.at)} days to ${next.label.toLowerCase()}` : "all dates passed"}
      span={2}
      state={dates.length ? "active" : "empty"}
      footer={<Source>conference_editions dates · live from ScholarVault</Source>}
      empty={{ icon: <CalendarRange />, title: "Set your key dates", body: "Submission close, registration close and the conference day drive every reminder authors and reviewers get.", action: "Set dates" }}
    >
      <ol className="relative mt-2 grid gap-1" style={{ gridTemplateColumns: `repeat(${Math.max(1, dates.length)}, minmax(0, 1fr))` }}>
        <span className="absolute left-0 right-0 top-[7px] h-px bg-line-strong" />
        {dates.map((m) => {
          const done = daysUntil(m.at) < 0;
          const now = m === next;
          return (
            <li key={m.id} className="relative flex flex-col items-start gap-2">
              <span className={cn("relative z-10 size-[15px] rounded-full border-2", done && "border-ok bg-ok", now && "border-brand bg-surface ring-4 ring-brand-wash", !done && !now && "border-line-strong bg-surface")} />
              <div>
                <p className={cn("text-xs font-medium", now ? "text-brand-ink" : done ? "text-ink" : "text-ink-2")}>{m.label}</p>
                <p className="num text-[11px] text-ink-3">{new Date(`${m.at}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </Widget>
  );
}

/* ── Programme builder ────────────────────────────────────── */

type SessionCard = { id: string; column: string; title: string; papers: number };

const SESSION_COLUMNS: KanbanColumn[] = [
  { id: "unplaced", title: "Accepted, not placed", tone: 5 },
  { id: "day1", title: "Day 1", tone: 1, limit: 4 },
  { id: "day2", title: "Day 2", tone: 2, limit: 4, done: true },
];

const SESSION_CARDS: SessionCard[] = [
  { id: "s1", column: "unplaced", title: "Applied ML", papers: 6 },
  { id: "s2", column: "unplaced", title: "Networks and edge", papers: 5 },
  { id: "s3", column: "day1", title: "Keynote and opening", papers: 1 },
  { id: "s4", column: "day1", title: "Health informatics", papers: 7 },
  { id: "s5", column: "day2", title: "Security", papers: 6 },
];

export function ProgrammeWidget() {
  const live = useLiveEdition();
  if (live) return <LiveProgramme {...live} />;
  return (
    <Widget
      title="Programme builder"
      icon={<Workflow />}
      meta="drag sessions into days"
      span={3}
      bodyClassName="overflow-x-auto"
      footer={<SampleNote />}
      locked={{ reason: "Opens once decisions are sent", action: "Go to decisions" }}
      empty={{ icon: <Workflow />, title: "Programme not built yet", body: "Once papers are accepted they arrive here grouped by track, ready to drag into sessions." }}
    >
      <KanbanBoard<SessionCard>
        columns={SESSION_COLUMNS}
        defaultCards={SESSION_CARDS}
        renderCard={(c) => (
          <div>
            <p className="text-[13px] font-medium text-ink">{c.title}</p>
            <p className="text-xs text-ink-3">{c.papers} papers</p>
          </div>
        )}
        cardLabel={(c) => c.title}
        value={(c) => c.papers}
        label="Programme"
      />
    </Widget>
  );
}
