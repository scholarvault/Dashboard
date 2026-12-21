/**
 * Researcher desk widgets. Each one answers a question a researcher asks
 * on an ordinary morning: what is due, is this venue safe, are my
 * references sound, is my paper ready, what should I read next.
 * All figures here are sample data for layout review.
 */
import { useLayoutEffect, useMemo, useRef, useState, useCallback } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  CalendarClock,
  Check,
  CircleDashed,
  FileCheck2,
  FileText,
  Flame,
  GraduationCap,
  Layers,
  Quote,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  Crown,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";
import { ActivityHeatmap, type HeatmapDay } from "@/components/hairline/activity-heatmap";
import { Sparkline } from "@/components/hairline/sparkline";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Meter, Ring, SampleNote, Source, SplitBar, Tag, VerdictPill, Widget, type Verdict } from "./kit";
import { Link } from "@tanstack/react-router";
import { reportFor } from "@/app/research/venues";
import { useAccount } from "@/app/account-state";
import { useDemo } from "@/app/demo";
import { liveState } from "@/app/api";
import { heatmapDays, useComingUp, useMyChecks, useResearchActivity, useResearcherOverview, type ComingPick, type ResearcherOverview } from "@/app/real/researcher";

/* ── Deadlines ─────────────────────────────────────────────── */

const DEADLINES = [
  { name: "Full paper submission", venue: "Intl. Conf. on Data Science 2027", days: 3, verdict: "verified" as Verdict },
  { name: "Camera-ready", venue: "National Symposium on Materials", days: 9, verdict: "verified" as Verdict },
  { name: "Early registration", venue: "Global Summit on Engineering", days: 14, verdict: "caution" as Verdict },
  { name: "Abstract", venue: "Asian Congress of Bioinformatics", days: 27, verdict: "pending" as Verdict },
];

/** Your own dates: saved calls closing, revisions due, registrations to finish, conference days (Demo data off). */
function realDeadlines(ov: ResearcherOverview) {
  const now = Date.now();
  const days = (iso: string) => Math.ceil((new Date(iso).getTime() - now) / 86_400_000);
  const out: { name: string; venue: string; days: number; verdict: Verdict }[] = [];
  for (const s of ov.savedItems??[]) if(s.closes) out.push({name:"Saved deadline",venue:s.name,days:days(s.closes+"T23:59:59Z"),verdict:"pending"});
  for (const s of ov.saved) if (s.edition.closesAt) out.push({ name: "Abstract deadline", venue: s.edition.name, days: days(s.edition.closesAt), verdict: "verified" });
  for (const s of ov.submissions) if (s.revisionDue) out.push({ name: "Revision due", venue: `${s.number ?? s.title} · ${s.edition?.name ?? ""}`, days: days(s.revisionDue), verdict: "verified" });
  for (const r of ov.registrations) if (r.payment !== "paid" && r.edition?.registrationClosesAt) out.push({ name: "Registration closes", venue: r.edition.name, days: days(r.edition.registrationClosesAt), verdict: "verified" });
  const mine = new Map([...ov.submissions, ...ov.registrations].flatMap((x) => (x.edition ? [[x.edition.slug, x.edition] as const] : [])));
  for (const e of mine.values()) if (e.startsAt) out.push({ name: "Conference begins", venue: e.name, days: days(e.startsAt), verdict: "verified" });
  return out.filter((d) => d.days >= 0 && d.days <= 90).sort((a, b) => a.days - b.days).slice(0, 5);
}

export function DeadlinesWidget() {
  const [demo] = useDemo();
  const ov = useResearcherOverview();
  // 17 Dec 2026: with nothing of your own due, it still shows what's coming in your field (worker/coming-up.ts).
  const up = useComingUp();
  const mine = demo ? DEADLINES : ov.data ? realDeadlines(ov.data) : [];
  const list = demo ? mine : mine.slice(0, 3);
  const cards = demo ? [] : [...(up.data?.featured ?? []), ...(up.data?.picks ?? [])];
  const month = list.filter((d) => d.days <= 31).length;
  const field = (up.data?.areas ?? []).slice(0, 2).join(", ");
  return (
    <Widget
      title="Coming up"
      icon={<CalendarClock />}
      meta={list.length ? `${month} this month` : cards.length ? `${cards.length} for you` : undefined}
      footer={demo ? <SampleNote /> : undefined}
      source="Your calendar"
      skeleton="conference"
      state={!demo && up.isLoading && !list.length ? "loading":liveState(ov, (d) => realDeadlines(d).length === 0 && cards.length === 0)}
      empty={{ icon: <CalendarClock />, title: "Nothing due yet", body: "Deadlines appear when you save a call for papers, submit, or register.", action: "Find a conference", go: "conferences" }}
    >
      {list.length > 0 && (
        <ol className="-mx-1 flex flex-col">
          {list.map((d) => (
            <li key={d.name + d.venue} className="flex items-center gap-3 rounded-lg px-1 py-2 hover:bg-sunken/60">
              <div className={cn("grid w-11 shrink-0 place-items-center rounded-lg py-1 text-center leading-none", d.days <= 3 ? "bg-bad-wash text-bad" : d.days <= 10 ? "bg-warn-wash text-warn" : "bg-sunken text-ink-2")}>
                <span className="num text-[15px] font-semibold">{d.days}</span>
                <span className="text-[10px] font-medium">days</span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-ink">{d.name}</p>
                <p className="truncate text-xs text-ink-3">{d.venue}</p>
              </div>
              {d.verdict==="pending"?<a className="text-xs underline" href="/research/conferences?tab=saved">Saved</a>:<VerdictPill verdict={d.verdict} />}
            </li>
          ))}
        </ol>
      )}
      {cards.length > 0 && <PicksRail cards={cards} top={list.length > 0} field={field} />}
    </Widget>
  );
}

const shortDay = (iso: string | null) => (iso ? new Date(`${iso}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "");
const daysTo = (iso: string) => Math.ceil((new Date(`${iso}T23:59:59`).getTime() - Date.now()) / 86_400_000);

/**
 * Picked for you: a row you swipe (snap scrolling, soft edges), featured ScholarVault conferences first in ink with a
 * gold badge, then matches to your field. A card opens its ScholarVault page, or the Conference check on its official
 * site, so you see the verdict before you submit.
 */
function PicksRail({ cards: all, top, field }: { cards: ComingPick[]; top: boolean; field: string }) {
  const [filter,choose]=useState("All");
  const match=(c:ComingPick,k:string)=>{
    if(k==="All")return true;
    if(k==="Online")return c.online;
    if(k==="India")return /\bindia\b/i.test(c.country||c.place||"");
    if(k==="Closing soon")return !!c.deadline&&daysTo(c.deadline)>=0&&daysTo(c.deadline)<=14;
    return c.discipline===k;
  };
  const chips=[...new Set(["All","India","Online","Closing soon",...all.map(c=>c.discipline||"")])].filter(k=>k&&all.some(c=>match(c,k)));
  const active=chips.includes(filter)?filter:"All";
  const cards=all.filter(c=>match(c,active));
  // Desktop (17 Dec 2026): arrows on hover, the wheel moves the row sideways, and dots say where you are.
  const row = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ start: true, end: false, page: 0, pages: 1 });
  const measure = useCallback(() => {
    const el = row.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const pages = Math.max(1, Math.ceil(el.scrollWidth / el.clientWidth));
    setEdge({ start: el.scrollLeft <= 4, end: el.scrollLeft >= max - 4, page: Math.round((el.scrollLeft / Math.max(1, max)) * (pages - 1)), pages });
  }, []);
  useLayoutEffect(() => {
    measure();
    const el = row.current;
    if (!el) return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    // A plain mouse wheel scrolls the row (trackpads already scroll sideways).
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || el.scrollWidth <= el.clientWidth) return;
      const max = el.scrollWidth - el.clientWidth;
      if ((e.deltaY < 0 && el.scrollLeft <= 0) || (e.deltaY > 0 && el.scrollLeft >= max)) return; // let the page scroll on at the ends
      e.preventDefault();
      el.scrollBy({ left: e.deltaY, behavior: "auto" });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => (ro.disconnect(), el.removeEventListener("wheel", wheel));
  }, [measure, cards.length]);
  const go = (dir: 1 | -1) => row.current?.scrollBy({ left: dir * (row.current.clientWidth - 40), behavior: "smooth" });
  return (
    <div className={cn("sv-picks group/rail", top && "mt-2 border-t border-line pt-3")}>
      <p className="mb-2 flex items-center gap-1.5 text-[11.5px] font-medium text-ink-3">
        <Sparkles className="size-3.5 text-brand" /> Picked for you{field ? ` · ${field}` : ""}
        {edge.pages > 1 && (
          <span className="ml-auto flex items-center gap-1" aria-hidden>
            {Array.from({ length: edge.pages }, (_, i) => (
              <span key={i} className={cn("h-1.5 rounded-full transition-all duration-300", i === edge.page ? "w-4 bg-ink-2" : "w-1.5 bg-line-strong")} />
            ))}
          </span>
        )}
      </p>
      <div className="relative -mx-4">
        {chips.length>1&&<div className="mb-2 flex gap-1 overflow-x-auto px-4 [scrollbar-width:none]">{chips.map(k=><button key={k} aria-pressed={active===k} onClick={()=>{choose(k);row.current?.scrollTo(0,0)}} className="shrink-0 rounded-full border border-line px-3 py-2 text-xs aria-pressed:bg-ink aria-pressed:text-paper">{k}</button>)}</div>}
        <ul ref={row} onScroll={measure} className="flex snap-x snap-mandatory gap-2.5 overflow-x-auto scroll-smooth scroll-px-4 px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {cards.map((c) => (
            <li key={c.id} className="snap-start">
              <PickCard c={c} />
            </li>
          ))}
        </ul>
        <span aria-hidden className={cn("pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-surface to-transparent transition-opacity", edge.start && "opacity-0")} />
        <span aria-hidden className={cn("pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-surface to-transparent transition-opacity", edge.end && "opacity-0")} />
        {(["prev", "next"] as const).map((k) => {
          const hidden = k === "prev" ? edge.start : edge.end;
          return (
            <button
              key={k}
              type="button"
              aria-label={k === "prev" ? "Earlier picks" : "More picks"}
              onClick={() => go(k === "prev" ? -1 : 1)}
              className={cn(
                "absolute top-1/2 z-10 hidden size-8 -translate-y-1/2 place-items-center rounded-full border border-line bg-surface text-ink shadow-card transition-opacity duration-200 hover:bg-sunken pointer-fine:grid",
                k === "prev" ? "left-2" : "right-2",
                hidden ? "pointer-events-none opacity-0" : "opacity-0 group-hover/rail:opacity-100 focus-visible:opacity-100",
              )}
            >
              {k === "prev" ? <ChevronLeft className="size-4" /> : <ChevronRight className="size-4" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function PickCard({ c, expanded=false }: { c: ComingPick; expanded?: boolean }) {
  const featured = Boolean(c.badge);
  const left = c.deadline ? daysTo(c.deadline) : null;
  const body = (
    <span className={cn("flex h-full w-[208px] flex-col gap-2 rounded-xl border p-3 text-left transition-colors", featured ? "sv-featured border-[#2a2620] bg-[#1c1b18] text-[#f4efe4] hover:bg-[#24221e] dark:border-[#e0a145]/45 dark:bg-[#2a2317] dark:hover:bg-[#30281b]" : "border-line bg-paper hover:bg-sunken/60")}>
      <span className="relative -mx-3 -mt-3 h-16 overflow-hidden rounded-t-xl">
        <img alt="" loading="lazy" className="size-full object-cover" src={"/stories/"+(/health|medic|biolog/i.test(c.title)?"lab":/comput|machine|artificial/i.test(c.title)?"compute":c.online?"models":"campus")+".webp"}/>
        <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/90 to-transparent px-3 pb-1 pt-5 text-[11px] font-medium text-white">{c.place|| (c.online?"Online":"Conference")}</span>
      </span>
      <span className="flex items-center justify-between gap-2">
        {left !== null ? (
          <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-semibold", featured ? "sv-deadline bg-[#f1d27a] text-[#171512]" : left <= 7 ? "bg-bad-wash text-bad" : left <= 21 ? "bg-warn-wash text-warn" : "bg-ok-wash text-ok")}>
            {left <= 0 ? "Call closes today" : `Call closes in ${left} d`}
          </span>
        ) : (
          <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-medium", featured ? "bg-white/10 text-[#f4efe4]" : "bg-sunken text-ink-2")}>Starts {shortDay(c.startsOn)}</span>
        )}
        {featured && <Crown className="size-3.5 shrink-0 sv-feature-label text-[#f1d27a]" />}
      </span>
      <span className={cn(!expanded && "line-clamp-2","min-h-[2.5em] text-[12.5px] font-semibold leading-snug", featured ? "text-[#f4efe4]" : "text-ink")}>{c.title}</span>
      <span className={cn("mt-auto flex flex-col gap-0.5 text-[11px]", featured ? "text-[#f4efe4]/70" : "text-ink-3")}>
        <span className="truncate">{c.deadline ? "Starts "+shortDay(c.startsOn) : (c.discipline || "View details")}</span>
        <span className={cn("inline-flex items-center gap-1",!expanded&&"truncate", featured ? "font-medium sv-feature-label text-[#f1d27a]" : "")}>
          <ShieldCheck className={cn("size-3 shrink-0", featured ? "" : "text-ok")} />
          <span className={expanded?"":"truncate"}>{featured ? c.badge : expanded?"Check with SCVS":"Check evidence before paying"}</span>
        </span>
      </span>
    </span>
  );
  if (c.href) return <a href={c.href} className="block h-full rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring/50">{body}</a>;
  return (
    <Link to="/$space/$page" params={{ space: "research", page: "venue" }} search={{ url: c.url ?? c.title,eventName:c.title,eventDate:c.startsOn } as never} className="block h-full rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring/50" aria-label={`Check ${c.title}`}>
      {body}
    </Link>
  );
}

/* ── Venue check (SCVS) ───────────────────────────────────── */

const CHECK_TONE = { pass: "bg-ok", warn: "bg-warn", fail: "bg-bad", skip: "bg-line-strong" };
/** The venue this widget shows: the same report the Conference check page opens. */
const VENUE = "Global Summit on Engineering";

export function VenueCheckWidget() {
  const [hover, setHover] = useState<number | null>(null);
  const [demo] = useDemo();
  // Demo off: your last check, from verification_history.
  const mine = useMyChecks(1);
  const r = (demo ? undefined : mine.data?.items[0]) ?? reportFor(VENUE)!;
  const shown = hover === null ? null : r.checks[hover];
  const look = r.checks.filter((c) => c.state === "warn" || c.state === "fail").length;
  const age = r.checks.find((c) => c.id === "D1")?.found.replace(/\.$/, "").toLowerCase();
  return (
    <Widget title="Conference check" icon={<ShieldCheck />} meta={demo || !mine.data ? "your last check" : `your last of ${mine.data.total}`} footer={demo ? <SampleNote /> : <Source>Your checks · verification_history</Source>} state={!demo && !mine.live ? "empty" : liveState(mine, (d) => d.items.length === 0)} skeleton="ring" working={`Running ${r.checks.length} checks`} empty={{ title: "Check a conference", body: "", custom: <VenueEmpty /> }}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[15px] font-semibold text-ink">{r.name}</p>
          <p className="truncate text-xs text-ink-3">
            {r.domain}
            {age && ` · ${age}`}
          </p>
        </div>
        <VerdictPill verdict={r.verdict} />
      </div>
      <div className="mt-4 flex gap-1" onMouseLeave={() => setHover(null)}>
        {r.checks.map((c, i) => (
          <button
            key={c.id}
            type="button"
            onMouseEnter={() => setHover(i)}
            onFocus={() => setHover(i)}
            aria-label={`${c.id} ${c.label}: ${c.state}`}
            className={cn("h-7 flex-1 rounded-[5px] transition-transform hover:-translate-y-0.5", CHECK_TONE[c.state], c.heavy && "ring-2 ring-ink/10 ring-offset-1 ring-offset-surface")}
          />
        ))}
      </div>
      <div className="mt-2 flex min-h-5 items-center justify-between gap-2 text-xs">
        {shown ? (
          <span className="min-w-0 truncate text-ink-2">
            <span className="font-mono text-ink-3">{shown.id}</span> {shown.label}: {shown.found}
          </span>
        ) : (
          <span className="text-ink-3">
            {r.checks.length} checks · {look} need a look · ringed checks weigh most
          </span>
        )}
        <span className={cn("num shrink-0 font-medium", r.verdict === "risk" ? "text-bad" : r.verdict === "caution" ? "text-warn" : "text-ok")}>{r.score} of 100</span>
      </div>
      <div className="mt-3 flex gap-2">
        <Button size="sm" variant="outline" render={<Link to="/$space/$page" params={{ space: "research", page: "venue" }} search={{ report: r.id } as never} />}>
          Open the report
        </Button>
      </div>
    </Widget>
  );
}

/* ── Citation health ──────────────────────────────────────── */

export function CitationHealthWidget() {
  const [demo] = useDemo();
  if (!demo) return <Widget title="Citation health" icon={<Quote />} state="empty" empty={{title:"Paste your references or upload a bibliography to check citations and retractions.", body:"", action:"Check references", go:"cite"}}>{null}</Widget>;
  const rows = [
    { label: "Resolved", value: 38, cls: "bg-ok", icon: <Check className="size-3.5 text-ok" /> },
    { label: "Metadata mismatch", value: 3, cls: "bg-warn", icon: <AlertTriangle className="size-3.5 text-warn" /> },
    { label: "Retracted", value: 1, cls: "bg-bad", icon: <X className="size-3.5 text-bad" /> },
    { label: "Not found", value: 2, cls: "bg-ink-3", icon: <CircleDashed className="size-3.5 text-ink-3" /> },
  ];
  return (
    <Widget title="Citation health" icon={<Quote />} meta="Chapter 2 draft" footer={<Source>Crossref · OpenAlex · Retraction Watch · sample</Source>} skeleton="metric" source="Crossref" working="Resolving 44 references" empty={{ icon: <Quote />, title: "No references checked yet", body: "Drop a .bib, a DOCX or a PDF. Every reference is resolved and checked against Retraction Watch.", action: "Check references", secondary: "Paste a list" }}>
      <div className="flex items-baseline gap-2">
        <span className="num text-3xl font-semibold tracking-tight text-ink">44</span>
        <span className="text-sm text-ink-2">references checked</span>
      </div>
      <SplitBar className="mt-3" parts={rows.map((r) => ({ value: r.value, className: r.cls, label: r.label }))} />
      <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center gap-1.5 text-xs text-ink-2">
            {r.icon}
            <span className="flex-1 truncate">{r.label}</span>
            <span className="num font-medium text-ink">{r.value}</span>
          </li>
        ))}
      </ul>
      <div className="mt-3 rounded-lg bg-bad-wash px-3 py-2 text-xs text-bad">
        <b className="font-semibold">Retracted:</b> ref [17] was retracted in 2024. Replace it before you submit.
      </div>
    </Widget>
  );
}

/* ── Submission readiness ─────────────────────────────────── */

const READY = [
  { label: "Repeated phrasing", detail: "None inside the draft", state: "ok" },
  { label: "References", detail: "1 retracted, 2 not found", state: "bad" },
  { label: "Venue", detail: "Caution: domain is 7 months old", state: "warn" },
  { label: "Format", detail: "IEEE two-column, 6 pages", state: "ok" },
  { label: "AI-text signal", detail: "Low. A signal, not a verdict", state: "ok" },
] as const;

export function ReadinessWidget() {
  const [demo] = useDemo();
  if (!demo) return <Widget title="Submission readiness" icon={<ScanSearch />} state="empty" empty={{title:"Review references, citations and repeated passages before you submit.", body:"", action:"Check a draft", go:"integrity"}}>{null}</Widget>;
  const done = READY.filter((r) => r.state === "ok").length;
  return (
    <Widget title="Submission readiness" icon={<FileCheck2 />} meta="Edge caching paper" footer={<SampleNote />} skeleton="ring" working="Re-checking" empty={{ icon: <FileCheck2 />, title: "Pick a paper to get ready", body: "Five checks before you submit: references, repeated phrasing, venue, format and AI-text signal.", action: "Choose a draft" }}>
      <div className="flex items-center gap-4">
        <Ring value={(done / READY.length) * 100} tone="warn">
          <span className="num text-sm font-semibold text-ink">
            {done}/{READY.length}
          </span>
        </Ring>
        <div>
          <p className="text-[13px] font-medium text-ink">Two items block submission</p>
          <p className="text-xs text-ink-3">Fix the references, then re-check the venue.</p>
        </div>
      </div>
      <ul className="mt-3 flex flex-col divide-y divide-line">
        {READY.map((r) => (
          <li key={r.label} className="flex items-center gap-2.5 py-2">
            <span className={cn("grid size-5 place-items-center rounded-full", r.state === "ok" ? "bg-ok-wash text-ok" : r.state === "warn" ? "bg-warn-wash text-warn" : "bg-bad-wash text-bad")}>
              {r.state === "ok" ? <Check className="size-3" /> : r.state === "warn" ? <AlertTriangle className="size-3" /> : <X className="size-3" />}
            </span>
            <span className="w-28 shrink-0 text-[13px] font-medium text-ink">{r.label}</span>
            <span className="truncate text-xs text-ink-3">{r.detail}</span>
          </li>
        ))}
      </ul>
    </Widget>
  );
}

/* ── Manuscript Studio progress ───────────────────────────── */

const STAGES = [
  { label: "Outline", note: "6 sections, 4,000 words" },
  { label: "Literature", note: "6 papers found on OpenAlex" },
  { label: "Sections", note: "Writing Results" },
  { label: "Refinement", note: "" },
  { label: "Verification", note: "" },
];

export function ManuscriptWidget() {
  const [demo] = useDemo();
  if (!demo) return <Widget title="Manuscript Studio" icon={<BookOpen />} state="empty" empty={{title:"Start with a topic or outline, or continue your manuscript in Studio.", body:"", action:"Open Studio", go:"studio"}}>{null}</Widget>;
  const current = 2;
  return (
    <Widget title="Manuscript Studio" icon={<Layers />} meta="Conference risk white paper" footer={<SampleNote />} working="Writing Results" empty={{ icon: <Layers />, title: "No manuscript in progress", body: "Start from a topic or an outline. Studio finds the literature, drafts each section and verifies every citation.", action: "New manuscript", secondary: "See an example" }}>
      <ol className="relative mt-1 flex flex-col gap-0">
        {STAGES.map((s, i) => (
          <li key={s.label} className="relative flex gap-3 pb-3 last:pb-0">
            {i < STAGES.length - 1 && <span className={cn("absolute left-[9px] top-5 h-[calc(100%-12px)] w-px", i < current ? "bg-ok" : "bg-line-strong")} />}
            <span
              className={cn(
                "relative z-10 mt-0.5 grid size-[19px] shrink-0 place-items-center rounded-full border text-[10px]",
                i < current && "border-ok bg-ok text-white",
                i === current && "border-brand bg-brand-wash text-brand",
                i > current && "border-line-strong bg-surface text-ink-3",
              )}
            >
              {i < current ? <Check className="size-3" /> : i === current ? <span className="size-1.5 animate-pulse rounded-full bg-brand" /> : i + 1}
            </span>
            <div className="min-w-0">
              <p className={cn("text-[13px] font-medium", i > current ? "text-ink-3" : "text-ink")}>{s.label}</p>
              {s.note && <p className="text-xs text-ink-3">{s.note}</p>}
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-3 flex gap-2">
        <Button size="sm">Open draft</Button>
        <Button size="sm" variant="outline">Export LaTeX</Button>
      </div>
    </Widget>
  );
}

/* ── Reading queue ────────────────────────────────────────── */

const READING = [
  { title: "Predatory journals: no definition, no defence", source: "Nature · 2019", why: "Cited by 3 papers in your library", doi: "10.1038/d41586-019-03759-y" },
  { title: "Citation gaming induced by bibliometric evaluation", source: "PLOS ONE · 2019", why: "Matches your topic: research evaluation", doi: "10.1371/journal.pone.0221212" },
  { title: "Predatory publishers are corrupting open access", source: "Nature · 2012", why: "Contrasting view to your claim in §2", doi: "10.1038/489179a" },
];

export function ReadingQueueWidget() {
  return (
    <Widget title="Read next" icon={<BookOpen />} meta="picked for your manuscript" footer={<Source>OpenAlex · Semantic Scholar</Source>} source="OpenAlex" empty={{ icon: <BookOpen />, title: "Nothing to suggest yet", body: "Add a draft or follow a topic and we will pick papers you have not read.", action: "Follow a topic" }}>
      <ul className="-mx-1 flex flex-col">
        {READING.map((p) => (
          <li key={p.doi} className="group flex gap-3 rounded-lg px-1 py-2 hover:bg-sunken/60">
            <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-md border border-line bg-paper text-ink-3">
              <FileText className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-[13px] font-medium leading-snug text-ink">{p.title}</p>
              <p className="mt-0.5 text-xs text-ink-3">
                {p.source} · <span className="text-brand-ink">{p.why}</span>
              </p>
            </div>
            <ArrowUpRight className="mt-1 size-4 shrink-0 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100" />
          </li>
        ))}
      </ul>
    </Widget>
  );
}

/* ── PBAS / API score ─────────────────────────────────────── */

const PBAS = [
  { label: "Research papers", have: 48, need: 60 },
  { label: "Books and chapters", have: 20, need: 20 },
  { label: "Projects and consultancy", have: 10, need: 25 },
  { label: "Research guidance", have: 6, need: 15 },
];

export function PbasWidget() {
  const [demo] = useDemo();
  const acct = useAccount();
  const have = PBAS.reduce((s, p) => s + Math.min(p.have, p.need), 0);
  const need = PBAS.reduce((s, p) => s + p.need, 0);
  return (
    <Widget title="UGC CAS portfolio" icon={<GraduationCap />} meta="Assistant → Associate Professor" footer={<Source>UGC Regulations 2018, API{demo ? " · sample" : ""}</Source>} skeleton="metric" state={demo || acct.kind === "preview" ? undefined : acct.features.pbas ? "empty" : "locked"} locked={{ reason: "The UGC CAS portfolio is part of Gold", action: "See plans", go: "plan" }} empty={{ icon: <GraduationCap />, title: "No portfolio evidence yet", body: "An empty score means nothing has been assessed, not zero. Import publications to start.", action: "Import publications", secondary: "How the estimate works" }}>
      <div className="flex items-baseline gap-2">
        <span className="num text-3xl font-semibold tracking-tight text-ink">{have}</span>
        <span className="text-sm text-ink-2">of {need} points</span>
        <Tag className="ml-auto bg-brand-wash text-brand-ink">{need - have} to go</Tag>
      </div>
      <ul className="mt-3 flex flex-col gap-2.5">
        {PBAS.map((p) => (
          <li key={p.label}>
            <div className="mb-1 flex justify-between text-xs">
              <span className="text-ink-2">{p.label}</span>
              <span className="num text-ink-3">
                <b className="font-medium text-ink">{p.have}</b>/{p.need}
              </span>
            </div>
            <Meter value={p.have} max={p.need} tone={p.have >= p.need ? "ok" : "brand"} />
          </li>
        ))}
      </ul>
    </Widget>
  );
}

/* ── Integrity check ──────────────────────────────────────── */

/**
 * The last integrity check of a draft, in the terms the tool uses: references
 * resolved, retracted or not found, phrases repeated inside the draft, a cited
 * site on the risk list. It never compares your text with other people's, so
 * there is no similarity score here.
 */
export function IntegrityWidget() {
  const [demo] = useDemo();
  if (!demo) return <Widget title="Integrity check" icon={<ScanSearch />} state="empty" empty={{title:"Select a document from your Vault to review its references and wording.", body:"", action:"Choose document", go:"integrity"}}>{null}</Widget>;
  const rows = [
    { label: "References resolved", value: "2 of 4", tone: "warn" as const },
    { label: "Retracted", value: "1", tone: "bad" as const },
    { label: "Phrases repeated in your draft", value: "1", tone: "warn" as const },
    { label: "Cited site on the risk list", value: "1", tone: "bad" as const },
  ];
  return (
    <Widget title="Integrity check" icon={<ScanSearch />} meta="Retraction signals draft" footer={<SampleNote />} skeleton="ring" working="Reading the draft" empty={{ icon: <ScanSearch />, title: "No check yet", body: "Pick a draft from your Vault. We check the references, retracted work, cited sites and phrasing repeated inside the draft. We don't compare it with other people's work.", action: "Check a draft" }}>
      <div className="flex items-center gap-4">
        <Ring value={50} tone="warn" size={64}>
          <span className="num text-[15px] font-semibold text-ink">4</span>
        </Ring>
        <div className="min-w-0 text-xs text-ink-2">
          <p className="text-[13px] font-medium text-ink">4 things to fix</p>
          <p>Replace the retracted reference first; it blocks most venues.</p>
        </div>
      </div>
      <ul className="mt-3 flex flex-col gap-1.5">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center gap-2 text-xs">
            <span className={cn("size-1.5 shrink-0 rounded-full", r.tone === "bad" ? "bg-bad" : "bg-warn")} />
            <span className="min-w-0 flex-1 truncate text-ink-2">{r.label}</span>
            <span className="num font-medium text-ink">{r.value}</span>
          </li>
        ))}
      </ul>
    </Widget>
  );
}

/* ── New papers on your topics ────────────────────────────── */

export function TopicPulseWidget() {
  const topics = [
    { name: "Predatory conferences", series: [3, 4, 2, 6, 5, 7, 9, 8, 11, 10, 13, 12], fresh: 12 },
    { name: "Research evaluation in India", series: [2, 2, 3, 2, 4, 3, 3, 5, 4, 6, 5, 7], fresh: 7 },
    { name: "Edge computing, telemedicine", series: [8, 7, 9, 8, 7, 6, 7, 6, 5, 6, 5, 4], fresh: 4 },
  ];
  return (
    <Widget title="Topic pulse" icon={<Flame />} meta="new papers, last 12 weeks" footer={<Source>OpenAlex alerts · sample</Source>} source="OpenAlex" empty={{ icon: <Flame />, title: "Follow up to five topics", body: "We count new papers each week and flag the ones that cite you or contradict you.", action: "Follow a topic" }}>
      <ul className="flex flex-col divide-y divide-line">
        {topics.map((t) => (
          <li key={t.name} className="flex items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium text-ink">{t.name}</p>
              <p className="text-xs text-ink-3">
                <span className="num font-medium text-ink-2">{t.fresh}</span> new this week
              </p>
            </div>
            <Sparkline data={t.series} width={96} height={28} color="text-brand" variant="area" showLastPoint />
          </li>
        ))}
      </ul>
    </Widget>
  );
}

/* ── Research activity ────────────────────────────────────── */

function sampleDays(): HeatmapDay[] {
  const days: HeatmapDay[] = [];
  const end = new Date("2026-12-05");
  let seed = 7;
  for (let i = 181; i >= 0; i--) {
    const d = new Date(end);
    d.setDate(end.getDate() - i);
    seed = (seed * 9301 + 49297) % 233280;
    const r = seed / 233280;
    days.push({ date: d.toISOString().slice(0, 10), value: r > 0.55 ? Math.round(r * 9) : 0 });
  }
  return days;
}

export function ActivityWidget() {
  const [demo] = useDemo();
  // Every check, paper, draft, registration and save, counted on the server (17 Dec 2026: it read only the last 50 checks).
  const act = useResearchActivity();
  const ov = act;
  const real = useMemo(() => (demo || !act.data ? (demo ? null : { days: heatmapDays(undefined), total: 0 }) : { days: heatmapDays(act.data.days), total: act.data.total }), [demo, act.data]);
  const [sample] = useState(sampleDays);
  const days = real ? real.days : sample;
  const today = real ? new Date().toISOString().slice(0, 10) : "2026-12-05";
  // As many recent weeks as fit: 26 on a wide board, about 14 on a phone.
  const box = useRef<HTMLDivElement>(null);
  const [weeks, setWeeks] = useState(26);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setWeeks(Math.max(8, Math.min(26, Math.floor((el.clientWidth - 36) / 15))));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <Widget title="Research activity" icon={<Flame />} meta={real ? "checks, papers, drafts and saves" : "reads, notes and drafts"} span={2} skeleton="chart" footer={real ? <Source>Your checks, papers, drafts and saves</Source> : <SampleNote />} state={real ? liveState(ov, () => real.total === 0) : undefined} empty={{ title: "No activity yet", body: "Each read, note, check and draft adds a square. Nothing here is counted until you do something.", action: "Open the library" }}>
      <div ref={box} className="min-w-0 overflow-hidden">
      <ActivityHeatmap
        key={weeks}
        className="!rounded-none !bg-transparent !p-0 !shadow-none [&>div]:!p-0"
        title=""
        data={days}
        end={today}
        weeks={weeks}
        weekStart={1}
        color="var(--brand)"
        unit={{ one: "action", other: "actions" }}
      />
      </div>
    </Widget>
  );
}

function VenueEmpty() {
  return (
    <div className="flex min-h-36 flex-col justify-center gap-3 py-2">
      <div>
        <p className="text-[13px] font-medium text-ink">Is this conference real?</p>
        <p className="mt-0.5 text-xs text-ink-3">Paste the website or the invitation email. Eleven checks, each with its evidence.</p>
      </div>
      <div className="flex gap-2">
        <Input placeholder="https://conference-site.example" className="flex-1" />
        <Button size="sm">Check</Button>
      </div>
      <p className="text-[11px] text-ink-3">Try: an email that promises Scopus indexing in 7 days.</p>
    </div>
  );
}
