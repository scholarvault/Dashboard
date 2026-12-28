import { DailyBrief } from "./daily-brief";
/**
 * The researcher home board: the prototype's widget catalog (hero composer,
 * setup, impact, agents, pipeline, tools, journal matches, feed, research
 * record, who cites you, certificates, vault, virtual stage) plus the
 * widgets the live app already has (next actions, recommended calls, draft
 * shelf). Every widget declares its Empty state; the frame draws the rest.
 * All figures are sample data for layout review.
 */
import { AiMark } from "@/components/brand/ai-mark";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  Award,
  BadgeCheck,
  BookMarked,
  Bot,
  Building2,
  CalendarDays,
  ArrowUp,
  CalendarClock,
  Check,
  CircleDot,
  Clock3,
  FileClock,
  FilePen,
  FileText,
  Fingerprint,
  FolderLock,
  LockKeyhole,
  GitBranch,
  Inbox,
  Layers,
  Library,
  ListChecks,
  Mic,
  Network,
  PenLine,
  Quote,
  Radio,
  ScanSearch,
  ShieldCheck,
  ThumbsDown,
  TrendingUp,
  UserRound,
  Video,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import { NumberRoll } from "@/components/hairline/number-roll";
import { LiveQR } from "@/components/hairline/live-qr";
import { OnboardingChecklist } from "@/components/hairline/onboarding-checklist";
import { TrendChart } from "@/components/hairline/trend-chart";
import { UsageMeter } from "@/components/hairline/usage-meter";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ago, liveState, useMe, ownNumbers, useOpenAlex, useResearch, VERIFY_BASE, type Stage } from "@/app/api";
import { callEvidence, callVerdict, dateRange, modeLabel, useResearcherOverview, type ResearcherOverview } from "@/app/real/researcher";
import { useAccount } from "@/app/account-state";
import { useNavigate } from "@tanstack/react-router";
import { useDemo } from "@/app/demo";
import { CALLS } from "@/app/research/venues";
import { Meter, Ring, Row, SampleNote, Seg, Source, SplitBar, Tag, VerdictPill, Widget, type Verdict } from "./kit";

/* ── Academic Intelligence: the hero composer ─────────────── */

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/**
 * The hero as a briefing card (13 Dec 2026, direction 2): a normal-sized card, not a full-width search bar.
 * The Scholar bot and the greeting; today's one thing that matters, with its action; and a small ask box whose hint
 * cycles through suggestions (after Aceternity's placeholders-and-vanish input, built here with Motion). Enter on an
 * empty box takes the suggestion shown; sending hands over to Ask AI (/research/ask?q=…&mode=…).
 */
type Starter = { label: string; mode: string; ask: string; complete?: boolean };
const STARTERS: Starter[] = [
  { label: "Is this conference real?", mode: "venue", ask: "Is this conference real? " },
  { label: "Audit my references", mode: "cite", ask: "Audit the references in my paper", complete: true },
  { label: "Literature review on…", mode: "review", ask: "Literature review on " },
  { label: "Tighten my abstract to 250 words", mode: "ask", ask: "Tighten my abstract to 250 words: " },
  { label: "Find an AI conference in Chennai", mode: "ask", ask: "Find an AI conference in Chennai I can still submit to", complete: true },
];

type Brief = { text: string; action?: { label: string; href: string } };
/** Today's one thing, from your own records (Demo data off): a revision due, a call closing, your last check. */
function todaysBrief(ov: ResearcherOverview | undefined): Brief {
  if (!ov) return { text: "" };
  const remaining = (iso:string) => {
    const end=Date.parse(iso);
    const now=Date.now();
    return end>=now?Math.ceil((end-now)/86400000):Infinity;
  };
  const deadline=(n:number)=>n===1?"within 24 hours":"in "+n+" days";
  // Discovery belongs in Coming up. Only the reader's own deadlines earn a reminder.
  const due = ov.submissions.filter(s=>s.revisionDue && Number.isFinite(remaining(s.revisionDue)))
    .sort((a,b)=>Date.parse(a.revisionDue!)-Date.parse(b.revisionDue!))[0];
  if (due) return {text:"Revision due "+deadline(remaining(due.revisionDue!))+" · "+(due.edition?.name||due.title),
    action:{label:"Review",href:due.number?"/p/"+due.number:"/research/papers"}};
  const draftEditions=ov.drafts.flatMap(d=>d.kind==="submission"&&d.edition?[d.edition]:[]);
  const closing=[...draftEditions,...ov.saved.map(s=>s.edition)]
    .filter(e=>e.closesAt&&remaining(e.closesAt)<=7&&!ov.submissions.some(s=>s.edition?.id===e.id))
    .sort((a,b)=>Date.parse(a.closesAt!)-Date.parse(b.closesAt!))[0];
  if(closing){
    const started=draftEditions.some(d=>d.id===closing.id);
    return {
      text:(started?"Your draft":"Saved call")+" · "+closing.name+" closes "+deadline(remaining(closing.closesAt!))+".",
      action:{label:started?"Resume":"View",href:"/c/"+closing.slug+(started?"/submit":"")}
    };
  }
  const external=ov.savedItems.map(s=>({name:s.name,left:s.closes?remaining(s.closes+"T23:59:59Z"):Infinity})).filter(s=>s.left<=7).sort((a,b)=>a.left-b.left)[0];
  if(external)return {text:"Saved call · "+external.name+" closes "+deadline(external.left)+".",action:{label:"View",href:"/research/conferences?tab=saved"}};
  if(ov.checks.recent.length)return {text:""};
  return { text: "Nothing urgent today.", action: { label: "Check a conference", href: "/research/venue" } };
}

export function AiHeroWidget() {
  const [demo] = useDemo();
  const me = useMe();
  const ov = useResearcherOverview();
  const first = demo ? "Shyam" : (me.data?.name ?? "").trim().split(/\s+/)[0] || undefined;
  const brief: Brief = demo ? { text: "Two items block your Edge caching paper.", action: { label: "Open it", href: "/research/papers" } } : todaysBrief(ov.data);
  return (
    <Widget
      title="Academic Intelligence"
      meta="your briefing"
      span={1}
      // Demo off: a desk with nothing on it yet opens on the welcome line; anything of yours, on today's line.
      state={liveState(ov, (d) => !d.submissions.length && !d.checks.total && !d.saved.length && !d.savedItems.length && !d.registrations.length && !d.drafts.length)}
      skeleton="briefing"
      source="The assistant"
      working="Agent: literature review · step 3 of 5"
      locked={{ reason: "This check uses credits you have run out of", action: "Add credits" }}
      empty={{ title: "", body: "", custom: <Briefing name={first} brief={{ text: "Tell us what you work on, or connect ORCID, and your desk fills in.", action: { label: "Connect ORCID", href: "/research/connectors" } }} /> }}
    >
      <Briefing name={first} brief={brief} />
    </Widget>
  );
}

function Briefing({ name, brief }: { name?: string; brief: Brief }) {
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const [value, setValue] = useState("");
  const [mode, setMode] = useState("ask");
  const [focused, setFocused] = useState(false);
  const [hint, setHint] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  // The hint turns every 3 s while the box is empty and not being typed in.
  useEffect(() => {
    if (reduce || value || focused) return;
    const id = window.setInterval(() => setHint((h) => (h + 1) % STARTERS.length), 3000);
    return () => window.clearInterval(id);
  }, [reduce, value, focused]);
  const shown = STARTERS[hint];
  const go = (q: string, m: string) => void navigate({ to: "/$space/$page", params: { space: "research", page: "ask" }, search: { q, mode: m } as never });
  const submit = () => {
    const q = value.trim();
    if (q) return go(q, mode);
    // Empty: take the suggestion shown. A complete one is asked; an open one ("Literature review on…") is filled in.
    if (shown.complete) return go(shown.ask, shown.mode);
    setValue(shown.ask);
    setMode(shown.mode);
    input.current?.focus();
  };
  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });

  return (
    // Sized by its own width (13 Dec 2026): stacked when narrow; at Medium or Large one row, the ask box a fixed
    // width on the right. Nothing stretches into a long bar when the card is made wide.
    <div className="flex h-full flex-col gap-3 pt-0.5 @2xl:grid @2xl:grid-cols-[240px_minmax(0,1fr)] @2xl:items-center @2xl:gap-x-5 ">
      <div className="flex shrink-0 items-center gap-3 @2xl:row-span-2 @4xl:w-[220px]">
        <AiMark tile className="size-10 shrink-0" />
        <div className="min-w-0">
          <p className="truncate text-[15px] font-semibold leading-tight tracking-tight text-ink">
            {greeting()}
            {name ? `, ${name}` : ""}.
          </p>
          <p className="text-[12px] text-ink-3">{today}</p>
        </div>
      </div>

      <DailyBrief>
      {brief.text && (
        <div className="flex items-center gap-2.5 rounded-xl bg-brand-wash/60 px-3 py-2.5 @2xl:max-w-[420px] @4xl:min-w-0 @4xl:max-w-[460px] @4xl:flex-1">
          <CalendarClock className="size-4 shrink-0 text-brand-ink" />
          <p className="min-w-0 flex-1 text-[13px] leading-snug text-ink">{brief.text}</p>
          {brief.action && (
            <Link to={brief.action.href as never} className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-semibold text-brand-ink hover:bg-brand-wash">
              {brief.action.label} <ArrowRight className="size-3.5" />
            </Link>
          )}
        </div>
      )}

      </DailyBrief>
      <form onSubmit={(e) => (e.preventDefault(), submit())} className="mt-auto flex items-center gap-1 @2xl:col-start-2 @2xl:mt-0 @2xl:max-w-[420px] rounded-xl border border-line bg-paper py-1 pl-3 pr-1 transition-[border-color,box-shadow] focus-within:border-line-strong focus-within:ring-[3px] focus-within:ring-ring/15">
        <div className="relative h-8 min-w-0 flex-1">
          <input
            ref={input}
            value={value}
            onChange={(e) => (setValue(e.target.value), !e.target.value && setMode("ask"))}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onKeyDown={(e) => {
              // Tab takes the suggestion shown, like a search box's ghost text.
              if (e.key === "Tab" && !value) {
                e.preventDefault();
                setValue(shown.ask);
                setMode(shown.mode);
              }
            }}
            aria-label={`Ask, check or draft. Suggestion: ${shown.label}`}
            className="absolute inset-0 w-full bg-transparent text-[13px] text-ink outline-none"
          />
          {!value && (
            <span aria-hidden className="pointer-events-none absolute inset-0 flex items-center overflow-hidden text-[13px] text-ink-3">
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={hint}
                  initial={reduce ? false : { y: 12, opacity: 0, filter: "blur(2px)" }}
                  animate={{ y: 0, opacity: 1, filter: "blur(0px)" }}
                  exit={reduce ? undefined : { y: -12, opacity: 0, filter: "blur(2px)" }}
                  transition={{ duration: 0.28, ease: [0.2, 0, 0, 1] }}
                  className="truncate"
                >
                  {shown.label}
                </motion.span>
              </AnimatePresence>
            </span>
          )}
        </div>
        <button
          type="submit"
          aria-label={value.trim() ? "Ask" : `Ask: ${shown.label}`}
          className={cn("grid size-8 shrink-0 place-items-center rounded-lg transition-colors", value.trim() ? "bg-ink text-paper hover:bg-ink/85" : "bg-sunken text-ink-3 hover:text-ink")}
        >
          <ArrowUp className="size-4" />
        </button>
      </form>
    </div>
  );
}

/* ── Get set up ───────────────────────────────────────────── */

export function SetupWidget() {
  const [demo] = useDemo();
  const acct = useAccount();
  const navigate = useNavigate();
  if (!demo && acct.kind !== "preview") {
    const go = (page: string) => () => void navigate({ to: "/$space/$page", params: { space: "research", page } });
    const s = acct.setup;
    const tasks = [
      { id: "orcid", title: "Connect ORCID", description: "Your works and affiliations fill your desk; nothing is posted.", done: s.orcid, action: s.orcid ? undefined : { label: "Connect", onClick: go("connectors") } },
      { id: "check", title: "Run a first check", description: "A conference, a reference list or a draft: whatever is next for you.", done: s.check, action: s.check ? undefined : { label: "Check a conference", onClick: go("venue") } },
      { id: "vault", title: "Put one paper in your Vault", description: "Private to you. Checks and Ask AI can read it.", done: s.vault, action: s.vault ? undefined : { label: "Open Vault", onClick: go("vault") } },
      { id: "papers", title: "Track a submission", description: "Follow a paper from submitted to certificate.", done: s.papers, action: s.papers ? undefined : { label: "Track one", onClick: go("papers") } },
    ];
    const done = tasks.filter((t) => t.done).length;
    return (
      <Widget
        title="Get set up"
        icon={<ListChecks />}
        meta={`${done} of ${tasks.length}`}
        state={acct.kind === "loading" ? "loading" : done === tasks.length ? "empty" : "active"}
        bodyClassName="px-2 pb-2"
        footer={<Source>from your account · each step ticks itself</Source>}
        empty={{ icon: <Check />, title: "You are set up", body: "ORCID, a first check, your Vault and a tracked paper are all in place." }}
      >
        <OnboardingChecklist className="!max-w-none !rounded-none !border-0 !bg-transparent !shadow-none" title="Your research desk" tasks={tasks} />
      </Widget>
    );
  }
  return (
    <Widget
      title="Get set up"
      icon={<ListChecks />}
      meta="2 of 5"
      bodyClassName="px-2 pb-2"
      empty={{ icon: <Check />, title: "You are set up", body: "ORCID, publications, a first check, a conference and a draft are all in place. This widget hides itself in a week." }}
    >
      <OnboardingChecklist
        className="!max-w-none !rounded-none !border-0 !bg-transparent !shadow-none"
        title="Your research desk"
        tasks={[
          { id: "orcid", title: "Connect ORCID", description: "Your works, affiliations and identifiers, in one click.", done: true },
          { id: "import", title: "Import publications", description: "From ORCID, Google Scholar BibTeX, DOIs or arXiv.", done: true },
          { id: "check", title: "Run a first check", description: "References, retracted work or a venue: whatever is next for you.", action: { label: "Run a check" } },
          { id: "venue", title: "Verify a conference", description: "Paste a website or an invitation email.", action: { label: "Verify" } },
          { id: "draft", title: "Add an abstract draft", description: "Kept private in your Vault. Saving it does not submit it.", action: { label: "Add draft" } },
        ]}
      />
    </Widget>
  );
}

/* ── Next actions & editorial status (from the live app) ──── */

const ACTIONS = [
  { kind: "action", title: "Complete conference payment", sub: "SVACS 2027 · registration started 24 Nov", cta: "Pay" },
  { kind: "action", title: "Upload camera-ready PDF", sub: "Intl. Conf. on Data Science 2027 · due in 9 days", cta: "Upload" },
  { kind: "waiting", title: "Decision on your abstract", sub: "Asian Congress of Bioinformatics · sent 12 days ago", cta: "Nudge" },
];

type Action = { kind: string; title: string; sub: string; cta: string; href?: string };

/** What waits on you, from your papers, registrations and drafts (Demo data off). */
function realActions(ov: ResearcherOverview): Action[] {
  const out: Action[] = [];
  for (const s of ov.submissions) {
    const ref = s.number ?? s.title;
    if (!s.linkedReference && (s.screening === "revision_required" || /revision/.test(s.decision ?? ""))) out.push({ kind: "action", title: "Send the revised file", sub: `${s.edition?.name ?? ""} · ${ref}${s.revisionDue ? ` · due ${new Date(s.revisionDue).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : ""}`, cta: "Open", href: s.number ? `/p/${s.number}` : "/research/papers" });
  }
  const settled=new Set(ov.registrations.filter(r=>r.status==="confirmed"&&["paid","completed","waived"].includes(r.payment??"")).map(r=>r.edition?.id));
  for (const r of ov.registrations) if (r.status==="pending"&&r.edition&&!settled.has(r.edition.id)&&["not_started","awaiting_payment","failed"].includes(r.payment??"")) out.push({ kind: "action", title: "Complete conference payment", sub: `${r.edition?.name ?? ""} · registration started ${ago(r.at)}`, cta: "Pay", href: "/research/papers" });
  for (const d of ov.drafts.filter((x) => x.kind === "submission")) out.push({ kind: "action", title: "Finish your abstract", sub: `${d.edition?.name ?? ""} · saved ${ago(d.updatedAt)}`, cta: "Continue", href: d.edition ? `/c/${d.edition.slug}/submit` : undefined });
  for (const s of ov.submissions) if (!s.linkedReference && (!s.decision || s.decision === "pending")) if (!(s.screening === "revision_required")) out.push({ kind: "waiting", title: s.screening === "passed" ? "In peer review" : "Waiting for screening", sub: `${s.edition?.name ?? ""} · sent ${ago(s.updatedAt)}`, cta: "Open", href: s.number ? `/p/${s.number}` : "/research/papers" });
  return out.slice(0, 4);
}

export function NextActionsWidget() {
  const [demo] = useDemo();
  const ov = useResearcherOverview();
  const navigate = useNavigate();
  const list: Action[] = demo || !ov.data ? ACTIONS : realActions(ov.data);
  const need = list.filter((a) => a.kind === "action").length;
  const wait = list.length - need;
  return (
    <Widget
      title="Next actions"
      icon={<Inbox />}
      meta={`${need} need you${wait ? ` · ${wait} waiting on ${demo ? "an editor" : "the organizers"}` : ""}`}
      footer={demo ? <SampleNote /> : <Source>Your papers, registrations and drafts</Source>}
      state={liveState(ov, (d) => realActions(d).length === 0)}
      empty={{ icon: <Check />, title: "Nothing needs you", body: "When a payment, an upload or an editor's reply is pending, it shows here first." }}
    >
      <ul className="-mx-1 flex flex-col">
        {list.map((a) => (
          <Row
            key={a.title}
            lead={
              <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", a.kind === "action" ? "bg-brand-wash text-brand" : "bg-sunken text-ink-3")}>
                {a.kind === "action" ? <CircleDot className="size-4" /> : <Clock3 className="size-4" />}
              </span>
            }
            title={a.title}
            sub={a.sub}
            trail={
              <Button size="xs" variant={a.kind === "action" ? "default" : "ghost"} onClick={a.href ? () => navigate({ to: a.href! }) : undefined}>
                {a.cta}
              </Button>
            }
          />
        ))}
      </ul>
    </Widget>
  );
}

/* ── Impact ───────────────────────────────────────────────── */

const METRICS = {
  citations: { label: "Citations", total: 214, delta: "+18 this quarter", values: [96, 104, 112, 121, 133, 141, 152, 160, 171, 184, 196, 214] },
  papers: { label: "Papers", total: 19, delta: "+2 this year", values: [9, 10, 10, 11, 12, 13, 14, 15, 16, 17, 17, 19] },
  h: { label: "h-index", total: 7, delta: "+1 this year", values: [4, 4, 5, 5, 5, 5, 6, 6, 6, 6, 7, 7] },
  reads: { label: "Reads", total: 1840, delta: "+240 this month", values: [620, 700, 780, 850, 940, 1010, 1120, 1260, 1390, 1500, 1660, 1840] },
} as const;
type MetricId = keyof typeof METRICS;

export function ImpactWidget() {
  const [demo] = useDemo();
  const oa = useOpenAlex();
  if (!demo && oa.live) return <LiveImpact q={oa} />;
  return <SampleImpact />;
}

/** Real data: the OpenAlex author for the ORCID iD on the profile, per year (the same widget, real numbers). */
function LiveImpact({ q }: { q: ReturnType<typeof useOpenAlex> }) {
  const [metric, setMetric] = useState<"citations" | "works">("citations");
  const d = ownNumbers(q.data) ? q.data : null;
  const years = d?.years ?? [];
  const buckets = useMemo(() => years.map((y) => Date.UTC(y.year, 0, 1)), [years]);
  const values = years.map((y) => (metric === "citations" ? y.citations : y.works));
  const total = d ? (metric === "citations" ? d.citations : d.works) : 0;
  return (
    <Widget
      title="Impact"
      icon={<TrendingUp />}
      meta={years.length ? `${years[0].year}–${years[years.length - 1].year}` : "all time"}
      span={2}
      skeleton="chart"
      source="OpenAlex"
      state={liveState(q, (x) => x.status !== "ok")}
      footer={<Source>OpenAlex · ORCID {d?.orcid}</Source>}
      empty={{ icon: <TrendingUp />, title: "Connect ORCID to see your impact", body: "Citations, papers and h-index come from OpenAlex once we know which works are yours. Until then we show nothing rather than zero.", action: "Add ORCID", go: "profile" }}
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="num text-3xl font-semibold tracking-tight text-ink">{total.toLocaleString("en-IN")}</p>
          <p className="text-xs text-ink-3">
            {metric === "citations" ? "Citations" : "Papers"}
            {/* Only the numbers OpenAlex gave (17 Dec 2026): a missing one is left out, not shown as a dash. */}
            {[typeof d?.h === "number" ? `h-index ${d.h}` : null, typeof d?.i10 === "number" ? `i10 ${d.i10}` : null].filter(Boolean).length > 0 && (
              <>
                {" · "}
                <span className="font-medium text-ok">{[typeof d?.h === "number" ? `h-index ${d.h}` : null, typeof d?.i10 === "number" ? `i10 ${d.i10}` : null].filter(Boolean).join(" · ")}</span>
              </>
            )}
          </p>
        </div>
        <Seg value={metric} onChange={setMetric} options={[{ value: "citations", label: "Citations" }, { value: "works", label: "Papers" }]} />
      </div>
      {buckets.length > 1 && <TrendChart className="mt-3" label={`${metric === "citations" ? "Citations" : "Papers"} by year`} buckets={buckets} values={values} interval="year" />}
    </Widget>
  );
}

function SampleImpact() {
  const [metric, setMetric] = useState<MetricId>("citations");
  const m = METRICS[metric];
  const buckets = useMemo(() => Array.from({ length: 12 }, (_, i) => Date.UTC(2026, i, 1)), []);
  return (
    <Widget
      title="Impact"
      icon={<TrendingUp />}
      meta="last 12 months"
      span={2}
      skeleton="chart"
      source="OpenAlex"
      footer={<Source>OpenAlex · ORCID · sample</Source>}
      empty={{ icon: <TrendingUp />, title: "Connect ORCID to see your impact", body: "Citations, papers, h-index and reads come from OpenAlex once we know which works are yours. Until then we show nothing rather than zero.", action: "Connect ORCID" }}
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="num text-3xl font-semibold tracking-tight text-ink">{m.total.toLocaleString("en-IN")}</p>
          <p className="text-xs text-ink-3">
            {m.label} · <span className="font-medium text-ok">{m.delta}</span>
          </p>
        </div>
        <Seg value={metric} onChange={setMetric} options={(Object.keys(METRICS) as MetricId[]).map((k) => ({ value: k, label: METRICS[k].label }))} />
      </div>
      <TrendChart className="mt-3" label={`${m.label} by month`} buckets={buckets} values={[...m.values]} interval="month" now={Date.UTC(2026, 11, 5)} />
    </Widget>
  );
}

/* ── Agents at work ───────────────────────────────────────── */

const AGENTS = [
  { name: "Literature review", detail: "Screening 41 of 120 abstracts", state: "running", pct: 34 },
  { name: "Citation audit", detail: "Chapter 2 · queued behind the review", state: "queued", pct: 0 },
  { name: "Conference check", detail: "Global Summit on Engineering · Caution", state: "done", pct: 100 },
] as const;

export function AgentsWidget() {
  return (
    <Widget
      title="Agents at work"
      icon={<Bot />}
      meta="1 running"
      working="1 running"
      footer={<SampleNote />}
      empty={{ icon: <Bot />, title: "No agents running", body: "Ask the assistant to run something end to end, a review or an audit, and it reports here as it goes.", action: "Start an agent" }}
    >
      <ul className="flex flex-col gap-3">
        {AGENTS.map((a) => (
          <li key={a.name} className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  "size-2 shrink-0 rounded-full",
                  a.state === "running" && "animate-pulse bg-brand",
                  a.state === "queued" && "bg-line-strong",
                  a.state === "done" && "bg-ok",
                )}
              />
              <span className="flex-1 truncate text-[13px] font-medium text-ink">{a.name}</span>
              <span className="text-[11px] capitalize text-ink-3">{a.state}</span>
            </div>
            <p className="truncate pl-4 text-xs text-ink-3">{a.detail}</p>
            {a.state === "running" && <Meter value={a.pct} className="ml-4 w-auto" />}
          </li>
        ))}
      </ul>
    </Widget>
  );
}

/* ── Submission pipeline ──────────────────────────────────── */

const PIPE = [
  { label: "Draft", n: 3, cls: "bg-ink-3" },
  { label: "Checked", n: 2, cls: "bg-info" },
  { label: "Submitted", n: 2, cls: "bg-brand" },
  { label: "In review", n: 1, cls: "bg-warn" },
  { label: "Revision", n: 1, cls: "bg-bad" },
  { label: "Accepted", n: 2, cls: "bg-ok" },
  { label: "Certificate", n: 1, cls: "bg-ink" },
];

/** The stages a signed-in pipeline shows, in order (withdrawn papers are left out). */
const LIVE_PIPE: { stage: Stage; label: string; cls: string }[] = [
  { stage: "draft", label: "Draft", cls: "bg-ink-3" },
  { stage: "submitted", label: "Submitted", cls: "bg-brand" },
  { stage: "review", label: "In review", cls: "bg-warn" },
  { stage: "revision", label: "Revision", cls: "bg-bad" },
  { stage: "accepted", label: "Accepted", cls: "bg-ok" },
  { stage: "linked_coauthor", label: "Linked co-author", cls: "bg-ok" },
  { stage: "certificate", label: "Certificate", cls: "bg-ink" },
  { stage: "declined", label: "Not accepted", cls: "bg-line-strong" },
];

export function PipelineWidget() {
  const q = useResearch();
  const papers = q.data?.submissions.filter((s) => s.stage !== "withdrawn") ?? [];
  const pipe = q.live ? LIVE_PIPE.map((p) => ({ ...p, n: papers.filter((s) => s.stage === p.stage).length })) : PIPE;
  const total = pipe.reduce((s, p) => s + p.n, 0);
  const revision = q.live ? papers.find((s) => s.stage === "revision") : undefined;
  return (
    <Widget
      title="Submission pipeline"
      icon={<GitBranch />}
      meta={`${total} ${total === 1 ? "paper" : "papers"}`}
      span={2}
      skeleton="table"
      state={liveState(q, () => papers.length === 0)}
      source="ScholarVault"
      footer={q.live ? <Source>your submissions on ScholarVault</Source> : <SampleNote />}
      empty={{ icon: <GitBranch />, title: "Track any submission, anywhere", body: "Add a paper you sent to any journal or conference, on ScholarVault or not, and follow it from draft to certificate.", action: "Track a submission", secondary: "Import publications" }}
    >
      <SplitBar className="h-3" parts={pipe.filter((p) => p.n > 0).map((p) => ({ value: p.n, className: p.cls, label: p.label }))} />
      <ul className="mt-4 grid grid-cols-3 gap-x-4 gap-y-3 @md:grid-cols-4 @2xl:grid-cols-7">
        {pipe.map((p) => (
          <li key={p.label}>
            <div className="flex items-center gap-1.5">
              <span className={cn("size-2 rounded-sm", p.cls)} />
              <span className="truncate text-[11px] text-ink-3">{p.label}</span>
            </div>
            <p className="num mt-0.5 text-lg font-semibold text-ink">{p.n}</p>
          </li>
        ))}
      </ul>
      {(!q.live || revision) && (
        <div className="mt-3 flex items-center gap-2 rounded-lg bg-bad-wash px-3 py-2 text-xs text-bad">
          <FilePen className="size-3.5 shrink-0" />
          <span className="line-clamp-2 min-w-0 flex-1 @md:line-clamp-1">{revision ? `Revision requested on "${revision.title}" · ${revision.conference}` : `Revision requested on "Edge caching for telemedicine". Due 14 Dec.`}</span>
          <button type="button" className="tap relative font-medium hover:underline">
            Open
          </button>
        </div>
      )}
    </Widget>
  );
}

/* ── Research tools ───────────────────────────────────────── */

const TOOLS = [
  { icon: <ShieldCheck />, name: "Conference check", hint: "11 checks", page: "venue" },
  { icon: <Quote />, name: "Citation audit", hint: "Crossref", page: "cite" },
  { icon: <ScanSearch />, name: "Integrity check", hint: "winnowing", page: "integrity" },
  { icon: <Layers />, name: "Manuscript Studio", hint: "to LaTeX", page: "studio" },
  { icon: <Network />, name: "Citation map", hint: "OpenAlex", page: "map" },
  { icon: <PenLine />, name: "Abstract polish", hint: "IMRAD", page: "polish" },
  { icon: <UserRound />, name: "Academic CV", hint: "from ORCID", page: "cv" },
];

export function ToolsWidget() {
  return (
    <Widget title="Research tools" icon={<Library />} meta="7 tools" skeleton="tiles">
      <div className="grid grid-cols-3 gap-2">
        {TOOLS.map((t) => (
          <Link
            key={t.name}
            to="/$space/$page"
            params={{ space: "research", page: t.page }}
            className="group flex flex-col items-start gap-2 rounded-lg border border-line bg-paper p-2.5 text-left transition-colors hover:border-line-strong hover:bg-surface"
          >
            <span className="text-ink-3 transition-colors group-hover:text-brand [&_svg]:size-4">{t.icon}</span>
            <span className="text-xs font-medium leading-tight text-ink">{t.name}</span>
            <span className="font-mono text-[10px] text-ink-3">{t.hint}</span>
          </Link>
        ))}
        {["Literature evidence matrix","Research funding radar"].map(name=>
          <div key={name} className="flex min-w-0 flex-col items-start gap-2 rounded-lg border border-dashed border-line-strong p-2.5 text-ink-2">
            <LockKeyhole className="size-4" /><span className="text-xs font-medium leading-tight">{name}</span>
            <span className="text-[11px] font-medium text-brand-ink">Coming soon</span>
          </div>)}

      </div>
    </Widget>
  );
}

/* ── Journal matches ──────────────────────────────────────── */

const JOURNALS = [
  { name: "IEEE Access", fit: 86, verdict: "verified" as Verdict, weeks: "4–6 wk", apc: "APC" },
  { name: "Journal of Medical Systems", fit: 78, verdict: "verified" as Verdict, weeks: "8–12 wk", apc: "Hybrid" },
  { name: "Intl. J. of Advanced Computing Research", fit: 71, verdict: "risk" as Verdict, weeks: "7 days", apc: "Fee" },
  { name: "Future Generation Computer Systems", fit: 64, verdict: "verified" as Verdict, weeks: "10–14 wk", apc: "Hybrid" },
];

export function JournalMatchesWidget() {
  return (
    <Widget
      title="Journal matches"
      icon={<BookMarked />}
      meta="for Edge caching paper"
      span={2}
      skeleton="table"
      source="OpenAlex"
      footer={<Source>Fit from your abstract and references · OpenAlex · DOAJ · sample</Source>}
      empty={{ icon: <BookMarked />, title: "Match a journal to a draft", body: "Pick a draft and we rank journals by topic fit, check each one, and show real review times.", action: "Pick a draft" }}
    >
      <ul className="divide-y divide-line @2xl:hidden">
        {JOURNALS.map(j => (
          <li key={j.name} className="py-2.5">
            <p className="text-[13px] font-semibold leading-snug text-ink">{j.name}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
              <span className="num flex items-center gap-1.5"><Meter value={j.fit} tone={j.fit > 75 ? "ok" : "brand"} className="w-10" />Fit {j.fit}</span>
              <VerdictPill verdict={j.verdict} className="min-h-5 whitespace-nowrap px-2 text-[11px]" />
              <span className="num ml-auto text-ink-2"><span className="text-[11px] text-ink-3">Decision </span>{j.weeks}</span>
            </div>
          </li>
        ))}
      </ul>
      <table className="hidden w-full text-left text-xs @2xl:table">
        <thead className="text-ink-3">
          <tr className="border-b border-line">
            <th className="py-2 font-medium">Journal</th>
            <th className="w-36 py-2 font-medium">Fit</th>
            <th className="py-2 font-medium">Check</th>
            <th className="py-2 text-right font-medium">First decision</th>
          </tr>
        </thead>
        <tbody>
          {JOURNALS.map((j) => (
            <tr key={j.name} className="border-b border-line last:border-0 hover:bg-sunken/50">
              <td className="break-words py-2.5 pr-3 text-[13px] font-medium text-ink">{j.name}</td>
              <td className="py-2.5 pr-3">
                <div className="flex items-center gap-2">
                  <Meter value={j.fit} tone={j.fit > 75 ? "ok" : "brand"} className="w-20" />
                  <span className="num text-ink-2">{j.fit}</span>
                </div>
              </td>
              <td className="py-2.5 pr-3">
                <VerdictPill verdict={j.verdict} className="min-h-5 whitespace-nowrap px-2 text-[11px]" />
              </td>
              <td className={cn("num py-2.5 text-right", j.verdict === "risk" ? "font-medium text-bad" : "text-ink-2")}>{j.weeks}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Widget>
  );
}

/* ── Research journal (feed) ──────────────────────────────── */

const FEED = [
  { type: "Cited you", tone: "bg-ok-wash text-ok", title: "Your 2024 paper was cited by a study in Computer Networks", when: "2h" },
  { type: "Retraction", tone: "bg-bad-wash text-bad", title: "A paper in your Chapter 2 references was retracted", when: "1d" },
  { type: "Call for papers", tone: "bg-info-wash text-info", title: "ICDS 2027 extended its full-paper deadline to 8 Dec", when: "2d" },
  { type: "New on your topic", tone: "bg-sunken text-ink-2", title: "12 new papers on predatory conferences this week", when: "3d" },
];

export function FeedWidget() {
  const [hidden, setHidden] = useState<string[]>([]);
  const items = FEED.filter((f) => !hidden.includes(f.title));
  return (
    <Widget
      title="Research journal"
      icon={<Radio />}
      meta="what changed around your work"
      footer={<SampleNote />}
      empty={{ icon: <Radio />, title: "Quiet so far", body: "Citations of your work, retractions in your references and calls on your topics will land here.", action: "Follow a topic" }}
    >
      <ul className="flex flex-col divide-y divide-line">
        {items.map((f) => (
          <li key={f.title} className="group flex items-start gap-3 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <Tag className={f.tone}>{f.type}</Tag>
                <span className="text-[11px] text-ink-3">{f.when}</span>
              </div>
              <p className="mt-1 text-[13px] leading-snug text-ink">{f.title}</p>
            </div>
            <button
              type="button"
              onClick={() => setHidden((h) => [...h, f.title])}
              aria-label="Not relevant"
              title="Not relevant"
              className="tap relative mt-0.5 grid size-7 shrink-0 place-items-center rounded-md text-ink-3 opacity-0 transition-opacity hover:bg-sunken hover:text-ink focus-visible:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100"
            >
              <ThumbsDown className="size-3.5" />
            </button>
          </li>
        ))}
      </ul>
    </Widget>
  );
}

/* ── Your research record: the ID on top, what hangs off it below ── */

const RECORD = [
  { page: "papers", icon: <FileText />, name: "Papers", n: 19, detail: "ORCID, DOIs, arXiv" },
  { page: "certificates", icon: <Award />, name: "Certificates", n: 3, detail: "QR-checkable" },
  { page: "integrity", icon: <BadgeCheck />, name: "Checks", n: 11, detail: "Venue, citation, integrity" },
  { page: "vault", icon: <FolderLock />, name: "Vault files", n: 42, detail: "Stored in India" },
] as const;

/**
 * One verifiable profile: the Scholar ID it hangs on, then four tiles that
 * open their pages. Numbers roll in; tiles lift on hover. Replaces the
 * exploded stack, which read as misaligned (6 Dec 2026).
 */
export function RecordWidget() {
  const [demo] = useDemo();
  const me = useMe();
  const research = useResearch();
  const ov = useResearcherOverview();
  const orcid = demo ? "0000-…-4554" : me.data?.orcid ? `${me.data.orcid.slice(0, 5)}…-${me.data.orcid.slice(-4)}` : null;
  const record = demo
    ? RECORD
    : RECORD.map((r) => ({ ...r, n: r.page === "papers" ? research.data?.submissions.length ?? 0 : r.page === "certificates" ? research.data?.credentials.length ?? 0 : r.page === "integrity" ? ov.data?.checks.total ?? me.data?.checks ?? 0 : research.data?.vault.count ?? 0, detail: r.page === "papers" ? "Sent through ScholarVault" : r.page === "integrity" ? "Conference checks" : r.detail }));
  return (
    <Widget
      title="Your research record"
      icon={<Layers />}
      meta="one verifiable profile"
      state={demo ? undefined : me.isLoading ? "loading" : orcid || record.some((r) => r.n > 0) ? "active" : "empty"}
      empty={{ icon: <Layers />, title: "Your record starts with an ID", body: "Connect ORCID and each paper, check and certificate joins one profile you can share.", action: "Connect ORCID", go: "profile" }}
    >
      <div className="flex items-center gap-3 rounded-xl border border-line bg-paper px-3 py-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#a6ce39]/15 text-[#5d7a12] [&_svg]:size-4">
          <Fingerprint />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-medium text-ink">Scholar ID</span>
          <span className="num block truncate text-[11px] text-ink-3">{orcid ? `ORCID ${orcid}` : "No ORCID on your profile yet"}</span>
        </span>
        {orcid ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-ok-wash/70 px-2 py-0.5 text-[11px] font-medium text-ok">
            <Check className="size-3" /> {demo ? "Verified" : "On profile"}
          </span>
        ) : (
          <Link to="/$space/$page" params={{ space: "research", page: "profile" }} className="shrink-0 text-[11px] font-medium text-ink-2 hover:text-ink">
            Add it
          </Link>
        )}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {record.map((r) => (
          <Link
            key={r.page}
            to="/$space/$page"
            params={{ space: "research", page: r.page }}
            className="group flex flex-col gap-1 rounded-xl border border-line bg-surface p-3 outline-none transition-[transform,border-color,box-shadow] duration-200 ease-[cubic-bezier(.16,1,.3,1)] hover:-translate-y-0.5 hover:border-line-strong hover:shadow-card focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            <span className="flex items-center justify-between text-ink-3 [&_svg]:size-4">
              {r.icon}
              <ArrowRight className="!size-3.5 opacity-0 transition-opacity group-hover:opacity-100" />
            </span>
            <NumberRoll value={r.n} from={0} className="num text-xl font-semibold leading-none text-ink" />
            <span className="text-[12.5px] font-medium text-ink">{r.name}</span>
            <span className="truncate text-[11px] text-ink-3">{r.detail}</span>
          </Link>
        ))}
      </div>
      <Button size="sm" variant="outline" className="mt-3 w-full" render={<Link to="/$space/$page" params={{ space: "research", page: "showcase" }} />}>
        Share profile <ArrowRight />
      </Button>
    </Widget>
  );
}

/* ── Who cites you ────────────────────────────────────────── */

const CITERS = {
  journals: [
    ["Computer Networks", 21],
    ["IEEE Access", 17],
    ["Future Gen. Computer Systems", 12],
    ["J. Network & Computer Apps", 9],
    ["Sensors", 6],
  ],
  institutions: [
    ["IIT Madras", 14],
    ["Anna University", 11],
    ["NUS Singapore", 8],
    ["TU Delft", 6],
    ["IISc Bengaluru", 5],
  ],
} as const;

export function CitesYouWidget() {
  const [by, setBy] = useState<keyof typeof CITERS>("journals");
  const rows = CITERS[by];
  const max = rows[0][1];
  return (
    <Widget
      title="Who cites you"
      icon={<Building2 />}
      meta="214 citations"
      source="OpenAlex"
      footer={<Source>OpenAlex · sample</Source>}
      empty={{ icon: <Building2 />, title: "No citations found yet", body: "When OpenAlex records a citation of your work, the journal and institution show here." }}
    >
      <Seg className="mb-3" value={by} onChange={setBy} options={[{ value: "journals", label: "Journals" }, { value: "institutions", label: "Institutions" }]} />
      <ul className="flex flex-col gap-2.5">
        {rows.map(([name, n]) => (
          <li key={name} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1">
            <span className="truncate text-xs text-ink-2">{name}</span>
            <span className="num text-xs font-medium text-ink">{n}</span>
            <div className="col-span-2 h-1.5 overflow-hidden rounded-full bg-sunken">
              <div className="h-full rounded-full bg-brand transition-[width] duration-700" style={{ width: `${(n / max) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </Widget>
  );
}

/* ── Certificates ─────────────────────────────────────────── */

const SAMPLE_CERTS = [
  { id: "1", number: "SV-SVRIAS-26-0001", type: "presentation", conference: "SVRIAS 2026" },
  { id: "2", number: "SV-ICAHCR-26-0002", type: "reviewer", conference: "ICAHCR 2026" },
  { id: "3", number: "SV-ICAHCR-26-0003", type: "participation", conference: "ICAHCR 2026" },
];

export function CertificatesWidget() {
  const q = useResearch();
  const certs = q.live ? (q.data?.credentials ?? []) : SAMPLE_CERTS;
  const [pick, setPick] = useState(0);
  const shown = certs[Math.min(pick, certs.length - 1)];
  return (
    <Widget
      title="Certificates"
      icon={<Award />}
      meta={`${certs.length} issued`}
      state={liveState(q, (d) => d.credentials.length === 0)}
      source="ScholarVault"
      footer={<Source>{q.live ? "scan the QR to verify" : "verify by QR · sample"}</Source>}
      empty={{ icon: <Award />, title: "No certificates yet", body: "Present or review at a conference run on ScholarVault and the certificate lands here, verifiable by QR.", action: "Find a conference" }}
    >
      <div className="flex gap-4">
        {shown && <LiveQR value={VERIFY_BASE + encodeURIComponent(shown.number)} size={112} label={`QR to verify ${shown.number}`} />}
        <ul className="flex min-w-0 flex-1 flex-col gap-2">
          {certs.slice(0, 3).map((c, i) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => setPick(i)}
                aria-pressed={shown?.id === c.id}
                className={cn("flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors", shown?.id === c.id ? "border-brand bg-brand-wash/40" : "border-line hover:bg-sunken/60")}
              >
                <BadgeCheck className="size-4 shrink-0 text-ok" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium capitalize text-ink">{c.type}</span>
                  <span className="block truncate text-[11px] text-ink-3">{c.conference}</span>
                </span>
                <span className="font-mono text-[10px] text-ink-3">{c.number.slice(-4)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Widget>
  );
}

/* ── Research Vault ───────────────────────────────────────── */

export function VaultWidget() {
  const q = useResearch();
  const v = q.data?.vault;
  const mb = (b: number) => Math.round((b / (1024 * 1024)) * 10) / 10;
  const files: [string, string][] = q.live
    ? (v?.recent ?? []).map((d) => [d.name, ago(d.updatedAt)])
    : [
        ["ai-disclosure-rubric-v2.docx", "3h ago"],
        ["chapter2-refs.bib", "3 Dec"],
        ["survey-responses-2026.csv", "1 Dec"],
      ];
  return (
    <Widget
      title="Research Vault"
      icon={<FolderLock />}
      meta={q.live ? `${v?.count ?? 0} ${v?.count === 1 ? "file" : "files"}` : "private to you"}
      skeleton="metric"
      state={liveState(q, (d) => d.vault.count === 0)}
      source="ScholarVault"
      footer={q.live ? undefined : <SampleNote />}
      empty={{ icon: <FolderLock />, title: "Your Vault is empty", body: "Keep drafts, data and reference files privately. Saving here never submits anything.", action: "Upload", secondary: "Import from Drive" }}
    >
      {q.live && v ? (
        <UsageMeter used={mb(v.usedBytes)} limit={mb(v.limitBytes)} unit="MB" label="Storage" className="!max-w-none !border-0 !bg-transparent !p-0 !shadow-none" />
      ) : (
        <UsageMeter used={8.4} limit={500} unit="MB" label="Storage" className="!max-w-none !border-0 !bg-transparent !p-0 !shadow-none" />
      )}
      <ul className="-mx-1 mt-2 flex flex-col">
        {files.map(([f, t]) => (
          <Row key={f} lead={<FileText className="size-4 shrink-0 text-ink-3" />} title={f} trail={<span className="text-[11px] text-ink-3">{t}</span>} className="py-1.5" />
        ))}
      </ul>
    </Widget>
  );
}

/* ── Virtual Stage ────────────────────────────────────────── */

export function StageWidget() {
  return (
    <Widget
      title="Virtual Stage"
      icon={<Video />}
      meta="SVACS 2027"
      source="The stage server"
      empty={{ icon: <Mic />, title: "No talks scheduled", body: "When an organizer places your paper in a session, your slot and a rehearsal room show here." }}
    >
      <div className="rounded-lg bg-ink p-3.5 text-primary-foreground">
        <div className="flex items-center gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1 rounded-full bg-bad px-1.5 py-0.5 font-medium text-white">
            <span className="size-1.5 animate-pulse rounded-full bg-white" /> Live
          </span>
          <span className="opacity-70">Session 3 · Applied ML</span>
          <span className="num ml-auto opacity-70">142 watching</span>
        </div>
        <p className="mt-3 text-[13px] font-medium leading-snug">Risk-aware mitigation of web attacks for e-commerce</p>
        <div className="mt-3 flex items-center gap-2">
          <Avatar className="size-6">
            <AvatarFallback className="text-[10px]">PR</AvatarFallback>
          </Avatar>
          <span className="text-xs opacity-80">Speaker · 12 min left</span>
        </div>
      </div>
      <div className="mt-3 flex items-center gap-2">
        <Button size="sm">Join stage</Button>
        <span className="text-xs text-ink-3">Your talk: 6 Feb, 11:40 IST</span>
      </div>
    </Widget>
  );
}

/* ── Recommended calls ────────────────────────────────────── */

const daysTo = (iso: string) => Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000));

/** Open calls: ScholarVault-run conferences, then the public index's confirmed calls (Demo data off). */
function realCalls(ov: ResearcherOverview) {
  return [
    ...ov.open.map((e) => ({ id: e.id, name: e.name, closes: e.closesAt ?? "", mode: e.place ? `${modeLabel(e.mode)}, ${e.place}` : modeLabel(e.mode), dates: dateRange(e.startsAt, e.endsAt), fit: "Run on ScholarVault", verdict: "verified" as Verdict })),
    ...ov.calls.filter((c) => callVerdict(c.evidence) !== "pending").map((c) => ({ id: c.id, name: c.name, closes: c.closes, mode: c.place ? `${modeLabel(c.mode)}, ${c.place}` : modeLabel(c.mode), dates: dateRange(c.starts, c.ends), fit: callEvidence(c.evidence), verdict: callVerdict(c.evidence) })),
  ].slice(0, 4);
}

export function CallsWidget() {
  const [demo] = useDemo();
  const ov = useResearcherOverview();
  const list = demo || !ov.data ? [...CALLS].sort((x, y) => x.closes.localeCompare(y.closes)) : realCalls(ov.data);
  return (
    <Widget
      title="Calls for papers"
      icon={<CalendarDays />}
      meta="checked before you see them"
      footer={demo ? <SampleNote /> : <Source>ScholarVault conferences and the conference index</Source>}
      state={liveState(ov, (d) => realCalls(d).length === 0)}
      empty={{ icon: <CalendarDays />, title: "No calls match yet", body: "Tell us your field and we only show calls that passed the conference check.", action: "Choose fields", go: "profile" }}
    >
      <ul className="-mx-1 flex flex-col">
        {list.map((c) => (
          <Row
            key={c.id}
            lead={
              <div className={cn("grid w-11 shrink-0 place-items-center rounded-lg py-1 text-center leading-none", daysTo(c.closes) <= 3 ? "bg-bad-wash text-bad" : "bg-sunken text-ink-2")}>
                <span className="num text-[15px] font-semibold">{daysTo(c.closes)}</span>
                <span className="text-[10px]">{daysTo(c.closes) === 1 ? "day" : "days"}</span>
              </div>
            }
            title={c.name}
            sub={`${c.mode} · ${c.dates} · ${c.fit}`}
            trail={<VerdictPill verdict={c.verdict} />}
          />
        ))}
      </ul>
    </Widget>
  );
}

/* ── Draft shelf ──────────────────────────────────────────── */

const SAMPLE_DRAFTS = [
  { title: "Edge caching for telemedicine", words: 6214, stage: "Revision", ring: 80 },
  { title: "Predatory conference risk: a white paper", words: 4020, stage: "Writing Results", ring: 55 },
  { title: "Abstract: federated crop-yield models", words: 238, stage: "Abstract", ring: 95 },
];
const STEP_RING: Record<string, number> = { details: 25, abstract: 50, authors: 70, review: 90 };

export function DraftShelfWidget() {
  const [demo] = useDemo();
  const ov = useResearcherOverview();
  // Demo off: abstracts saved on a conference's form (conference_submission_drafts) and in Abstract polish / Manuscript Studio (scholar_abstract_drafts).
  const drafts =
    demo || !ov.data
      ? SAMPLE_DRAFTS
      : ov.data.drafts.slice(0, 4).map((d) => ({
          title: d.title || (d.edition ? `Abstract for ${d.edition.name}` : "Untitled draft"),
          words: d.words ?? 0,
          stage: d.kind === "submission" ? `${d.edition?.name ?? "Conference"} form${d.step ? ` · ${d.step}` : ""}` : d.kind === "manuscript" ? "Manuscript" : `Abstract${d.format ? ` · ${d.format}` : ""}`,
          ring: d.kind === "submission" ? STEP_RING[d.step ?? ""] ?? 40 : Math.min(100, Math.round(((d.words ?? 0) / 250) * 100)),
        }));
  return (
    <Widget
      title="Draft shelf"
      icon={<FileClock />}
      meta={`${demo || !ov.data ? 3 : ov.data.drafts.length} drafts`}
      footer={demo ? <SampleNote /> : <Source>Your saved abstracts and manuscripts</Source>}
      state={liveState(ov, (d) => d.drafts.length === 0)}
      empty={{ icon: <FileClock />, title: "No drafts on the shelf", body: "Start an abstract or upload a manuscript. Drafts stay private until you submit.", action: "New draft", secondary: "Upload" }}
    >
      <ul className="-mx-1 flex flex-col">
        {drafts.map((d) => (
          <Row
            key={d.title}
            lead={
              <Ring value={d.ring} size={34} stroke={3.5} tone={d.ring > 90 ? "ok" : "brand"}>
                <span className="num text-[9px] font-semibold text-ink">{d.ring}</span>
              </Ring>
            }
            title={d.title}
            sub={d.words ? `${d.words.toLocaleString("en-IN")} words · ${d.stage}` : d.stage}
            trail={<ArrowRight className="size-4 text-ink-3" />}
          />
        ))}
      </ul>
    </Widget>
  );
}
