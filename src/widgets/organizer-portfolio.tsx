/**
 * The organizer's two levels (docs/06-organizer-plan.md, round 3).
 *
 *   Overview, every conference:
 *     conferences   a card each: phase, countdown, what needs you; grouped by
 *                   series; Active, Drafts, Completed; Run it again
 *     needs-all     what waits on you, across conferences
 *     next-dates    the next 30 days on one strip, so a crowded week shows
 *     totals        papers, registrations and money, split by conference
 *
 *   A conference's Home:
 *     needs         "Needs you today", each row one click from the work
 *     org-setup     the checklist a draft starts with (any order)
 *
 * These read the conference store, so they show real drafts even with demo
 * data off; each decides its own empty state from that data.
 * Built from: kit Widget, Row, Seg, SplitBar, Meter; Hairline NumberRoll,
 * StatsBand, OnboardingChecklist; motion for the card hover.
 */
import { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowRight, BellRing, CalendarClock, CalendarPlus, CircleCheck, Coins, LayoutGrid, ListChecks, Plus, Repeat2 } from "lucide-react";
import { NumberRoll } from "@/components/hairline/number-roll";
import { OnboardingChecklist } from "@/components/hairline/onboarding-checklist";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { conferenceRevenueByCurrency, formatConferenceMoney, formatConferenceRevenue, orderedRevenueEntries } from "@/lib/conference-registration-metrics";
import {
  countdown,
  dateRange,
  daysUntil,
  MODE_LABEL,
  needsRows,
  needsTotal,
  openConference,
  PHASE_LABEL,
  SETUP_STEPS,
  shortDate,
  useConferences,
  useCurrentConference,
  type Conference,
} from "@/app/organizer/conferences";
import { ConferenceTile, openNewConference } from "@/app/organizer/ui";
import { Meter, Seg, SplitBar, Widget } from "./kit";

const useGo = () => {
  const navigate = useNavigate();
  return (page: string, c?: Conference) => {
    if (c) openConference(c.id);
    return page === "overview" ? navigate({ to: "/$space", params: { space: "organize" } }) : navigate({ to: "/$space/$page", params: { space: "organize", page } });
  };
};

const PHASE_TONE: Record<Conference["phase"], string> = {
  draft: "bg-sunken text-ink-2",
  call: "bg-info-wash text-info",
  review: "bg-brand-wash text-brand-ink",
  live: "bg-ok-wash text-ok",
  completed: "bg-sunken text-ink-3",
};
const BAR = ["", "bg-[var(--chart-1)]", "bg-[var(--chart-2)]", "bg-[var(--chart-3)]", "bg-[var(--chart-4)]", "bg-[var(--chart-5)]"];
const collected = (c: Conference) => formatConferenceRevenue(conferenceRevenueByCurrency(c.numbers));

export function PhaseChip({ phase, className }: { phase: Conference["phase"]; className?: string }) {
  return <span className={cn("inline-flex h-5 shrink-0 items-center rounded-full px-2 text-[10.5px] font-medium", PHASE_TONE[phase], className)}>{PHASE_LABEL[phase]}</span>;
}

/* ── Your conferences ─────────────────────────────────────── */

type Filter = "active" | "drafts" | "completed";
const inFilter = (c: Conference, f: Filter) => (f === "drafts" ? c.phase === "draft" : f === "completed" ? c.phase === "completed" : c.phase !== "draft" && c.phase !== "completed");

export function ConferencesWidget() {
  const all = useConferences();
  const go = useGo();
  const counts = { active: all.filter((c) => inFilter(c, "active")).length, drafts: all.filter((c) => inFilter(c, "drafts")).length, completed: all.filter((c) => inFilter(c, "completed")).length };
  const [filter, setFilter] = useState<Filter>(counts.active ? "active" : counts.drafts ? "drafts" : "completed");
  const shown = all.filter((c) => inFilter(c, filter));
  // Grouped by series, so ICDS 2026 and ICDS 2027 sit together.
  const groups = useMemo(() => {
    const m = new Map<string, Conference[]>();
    shown.forEach((c) => m.set(c.series, [...(m.get(c.series) ?? []), c]));
    return [...m.entries()];
  }, [shown]);

  return (
    <Widget
      title="Your conferences"
      icon={<LayoutGrid />}
      meta={`${all.length} in ${new Set(all.map((c) => c.series)).size} series`}
      span={3}
      state={all.length ? "active" : "empty"}
      actions={
        <Button size="xs" variant="ghost" onClick={() => openNewConference()}>
          <Plus /> <span className="hidden @sm:inline">New conference</span>
        </Button>
      }
      empty={{
        title: "",
        body: "",
        custom: (
          <div className="flex min-h-44 flex-col items-start justify-center gap-3 py-2">
            <span className="grid size-10 place-items-center rounded-xl border border-line bg-paper text-ink-3">
              <CalendarPlus className="size-[18px]" />
            </span>
            <div>
              <p className="text-[14px] font-semibold text-ink">Start your first conference</p>
              <p className="mt-0.5 max-w-sm text-xs leading-relaxed text-ink-3">A name, a short name, how people attend and the dates. It stays a draft until you open the call.</p>
            </div>
            <Button size="sm" onClick={() => openNewConference()}>
              <CalendarPlus /> New conference
            </Button>
          </div>
        ),
      }}
    >
      <Seg<Filter>
        value={filter}
        onChange={setFilter}
        className="mb-3"
        options={[
          { value: "active", label: <>Active <span className="num ml-1 text-ink-3">{counts.active}</span></> },
          { value: "drafts", label: <>Drafts <span className="num ml-1 text-ink-3">{counts.drafts}</span></> },
          { value: "completed", label: <>Completed <span className="num ml-1 text-ink-3">{counts.completed}</span></> },
        ]}
      />
      {shown.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line-strong px-4 py-6 text-center text-xs text-ink-3">{filter === "drafts" ? "No drafts. New conference starts one." : filter === "completed" ? "Nothing has finished yet." : "Nothing running now."}</p>
      ) : (
        // One grid for all series, so two series with one conference each sit side by side
        // instead of each leaving half the widget empty. A series with more spans more columns.
        <div className={cn("grid grid-cols-1 gap-x-2.5 gap-y-4", groups.length>1 && "@xl:grid-cols-2", groups.length>2 && "@4xl:grid-cols-3")}>
          {groups.map(([series, list]) => (
            <div key={series} className={cn("min-w-0", list.length > 1 && "col-span-full")}>
              {groups.length > 1 && (
                <p className="mb-1.5 truncate text-[11px] font-medium text-ink-3">
                  {series} · {list[0].seriesName}
                </p>
              )}
              <div className={cn("grid grid-cols-1 gap-2.5", list.length === 1 && "@container/series", list.length > 1 && "@xl:grid-cols-2", list.length > 2 && "@4xl:grid-cols-3")}>
                {list.map((c) => (
                  <ConferenceCard key={c.id} c={c} onOpen={() => go("home", c)} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </Widget>
  );
}

function ConferenceCard({ c, onOpen }: { c: Conference; onOpen: () => void }) {
  const needs = needsTotal(c);
  const d = daysUntil(c.starts);
  const setup = c.setup?.length ?? 0;
  return (
    <div className="group/card relative @container/event @[52rem]/series:grid @[52rem]/series:grid-cols-[minmax(0,1fr)_auto_minmax(0,1.15fr)] @[52rem]/series:items-center flex min-w-0 flex-col gap-3 rounded-xl border border-line bg-paper p-3.5 transition-[border-color,box-shadow,translate] duration-200 hover:-translate-y-px hover:border-line-strong hover:shadow-card motion-reduce:transition-none">
      <button type="button" onClick={onOpen} className="absolute inset-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40" aria-label={`Open ${c.short}`} />
      <div className="pointer-events-none flex items-start gap-2.5">
        <ConferenceTile c={c} size="md" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-semibold leading-5 text-ink">{c.short}</p>
          <p className="truncate text-[11.5px] text-ink-3">
            {dateRange(c)} · {MODE_LABEL[c.mode]}
            {c.city ? `, ${c.city}` : ""}
          </p>
        </div>
        <PhaseChip phase={c.phase} />
      </div>

      <div className="pointer-events-none flex items-end justify-between gap-3 @[52rem]/series:mr-6 @[52rem]/series:items-center">
        {c.phase === "completed" ? (
          <p className="text-[12px] text-ink-2">
            <span className="num text-[20px] font-semibold tracking-tight text-ink">{c.numbers.papers}</span> papers · <span className="num">{c.numbers.registered}</span> confirmed
          </p>
        ) : (
          <p className="text-[12px] text-ink-3">
            <span className="num text-[22px] font-semibold tracking-tight text-ink">{d > 0 ? d : d === 0 ? "Today" : "–"}</span> {d > 1 ? "days to go" : d === 1 ? "day to go" : ""}
          </p>
        )}
        {needs > 0 && (
          <span className="inline-flex h-6 items-center gap-1 rounded-full bg-warn-wash px-2 text-[11px] font-medium text-warn">
            <BellRing className="size-3" /> {needs} need you
          </span>
        )}
      </div>

      {c.phase === "draft" ? (
        <div className="pointer-events-none">
          <div className="mb-1 flex justify-between text-[11px] text-ink-3">
            <span>Set up</span>
            <span className="num">
              {setup} of {SETUP_STEPS.length}
            </span>
          </div>
          <Meter value={setup} max={SETUP_STEPS.length} tone="ink" />
        </div>
      ) : c.phase === "completed" ? (
        <div className="relative z-10 flex items-center gap-2 border-t border-line pt-2.5">
          <span className="num text-[11px] text-ink-3">{collected(c)} collected</span>
          <Button size="xs" variant="outline" className="ml-auto" onClick={() => openNewConference(c)}>
            <Repeat2 /> Run it again
          </Button>
        </div>
      ) : (
        <dl className="pointer-events-none grid grid-cols-[auto_auto_minmax(0,1fr)] gap-x-4 border-t border-line pt-2.5 @[52rem]/series:border-l @[52rem]/series:border-t-0 @[52rem]/series:pt-0 @[52rem]/series:pl-5 @[38rem]/event:gap-x-9 @[38rem]/event:justify-end @[38rem]/event:grid-cols-[auto_auto_auto] text-[11px] text-ink-3">
          <div>
            <dd className="num text-[13px] font-semibold text-ink">{c.numbers.papers}</dd>
            <dt>papers</dt>
          </div>
          <div>
            <dd className="num text-[13px] font-semibold text-ink">{c.numbers.registered}</dd>
            <dt>confirmed</dt>
            {(c.numbers.awaitingPayment ?? 0)>0 && <p className="mt-0.5 text-warn">{c.numbers.awaitingPayment} pending</p>}
          </div>
          <div>
            <dd className="num flex flex-wrap gap-x-1 text-[13px] font-semibold text-ink [overflow-wrap:anywhere]">{collected(c)}</dd>
            <dt>collected</dt>
          </div>
        </dl>
      )}
    </div>
  );
}

/* ── Needs you, across all ────────────────────────────────── */

export function NeedsAcrossWidget() {
  const all = useConferences().filter((c) => needsTotal(c) > 0);
  const go = useGo();
  const total = all.reduce((s, c) => s + needsTotal(c), 0);
  return (
    <Widget
      title="Needs you"
      icon={<BellRing />}
      meta={total ? `${total} ${total === 1 ? "task" : "tasks"} in ${all.length} ${all.length === 1 ? "conference" : "conferences"}` : undefined}
      state={all.length ? "active" : "empty"}
      bodyClassName="px-2"
      empty={{ icon: <CircleCheck />, title: "Nothing waits on you", body: "Papers to screen, late reviews, unanswered requests and failed payments show here, from every conference." }}
    >
      <div className="flex flex-col gap-2.5">
        {all.map((c) => (
          <div key={c.id}>
            <button type="button" onClick={() => go("home", c)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left pointer-coarse:min-h-11 hover:bg-sunken/70">
              <ConferenceTile c={c} />
              <span className="text-[12px] font-semibold text-ink">{c.short}</span>
              <PhaseChip phase={c.phase} className="ml-auto" />
            </button>
            <ul>
              {needsRows(c).map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => go(r.page, c)} className="group flex w-full items-center gap-2.5 rounded-lg py-1.5 pl-9 pr-2 text-left pointer-coarse:min-h-11 hover:bg-sunken/70">
                    <span className="num w-7 shrink-0 text-right text-[13px] font-semibold text-ink">{r.count}</span>
                    <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink-2">{r.label}</span>
                    <ArrowRight className="size-3.5 shrink-0 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100 [@media(pointer:coarse)]:opacity-100" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Widget>
  );
}

/* ── Next 30 days ─────────────────────────────────────────── */

export function NextDatesWidget() {
  const all = useConferences();
  const go = useGo();
  const span = 30;
  const items = all
    .flatMap((c) => c.dates.map((d) => ({ c, d, in: daysUntil(d.at) })))
    .filter((x) => x.in >= 0 && x.in <= span)
    .sort((a, b) => a.in - b.in);
  // Two dates from different conferences within three days of each other: say so.
  const crowded = new Set(items.filter((x, i) => items.some((y, j) => j !== i && y.c.id !== x.c.id && Math.abs(y.in - x.in) <= 3)).map((x) => `${x.c.id}-${x.d.id}`));
  return (
    <Widget
      title="Next 30 days"
      icon={<CalendarClock />}
      meta={items.length ? `${items.length} dates${crowded.size ? " · a crowded week" : ""}` : undefined}
      span={2}
      state={items.length ? "active" : "empty"}
      empty={{ icon: <CalendarClock />, title: "Nothing in the next 30 days", body: "Deadlines, early-bird ends and conference days from every conference line up here." }}
    >
      {/* The strip: today on the left, a dot per date, so bunches stand out. */}
      <div className="relative mb-3 mt-1 h-9" aria-hidden>
        <div className="absolute inset-x-0 top-1/2 h-px bg-line" />
        {[0, 7, 14, 21, 28].map((w) => (
          <span key={w} className="absolute top-1/2 h-2 w-px -translate-y-1/2 bg-line-strong" style={{ left: `${(w / span) * 100}%` }}>
            <span className="absolute left-0 top-3 -translate-x-1/2 whitespace-nowrap text-[9.5px] text-ink-3">{w === 0 ? "Today" : `${w}d`}</span>
          </span>
        ))}
        {items.map((x, i) => (
          <span
            key={`${x.c.id}-${x.d.id}`}
            title={`${x.c.short}: ${x.d.label}, ${shortDate(x.d.at)}`}
            className={cn("absolute size-2.5 -translate-x-1/2 rounded-full ring-2 ring-surface", BAR[x.c.tone])}
            style={{ left: `${(x.in / span) * 100}%`, top: `calc(50% - 5px - ${(items.slice(0, i).filter((y) => Math.abs(y.in - x.in) < 1.2).length * 7)}px)` }}
          />
        ))}
      </div>
      <ul className="-mx-2 flex flex-col">
        {items.map((x) => (
          <li key={`${x.c.id}-${x.d.id}`}>
            <button type="button" onClick={() => go("home", x.c)} className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left pointer-coarse:min-h-11 hover:bg-sunken/70">
              <span className="w-12 shrink-0 text-[11.5px] font-medium text-ink-2">{x.in === 0 ? "Today" : x.in === 1 ? "Tmrw" : shortDate(x.d.at)}</span>
              <span className={cn("size-2 shrink-0 rounded-full", BAR[x.c.tone])} />
              <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink">
                {x.d.label} <span className="text-ink-3">· {x.c.short}</span>
              </span>
              {crowded.has(`${x.c.id}-${x.d.id}`) ? (
                <span className="shrink-0 rounded-full bg-warn-wash px-1.5 text-[10.5px] font-medium text-warn">Same week</span>
              ) : (
                <span className="num shrink-0 text-[11px] text-ink-3">{x.in === 0 ? "" : `${x.in}d`}</span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </Widget>
  );
}

/* ── Totals, split by conference ──────────────────────────── */

type Scope = "active" | "all";
export function TotalsWidget() {
  const everything = useConferences().filter((c) => c.phase !== "draft");
  const [scope, setScope] = useState<Scope>("active");
  const list = scope === "active" ? everything.filter((c) => c.phase !== "completed") : everything;
  const currencies = orderedRevenueEntries(Object.fromEntries(list.flatMap(c => Object.keys(conferenceRevenueByCurrency(c.numbers))).map(code => [code, 0]))).map(([code]) => code);
  const rows: { id: string; label: string; of: (c: Conference) => number; fmt: (n: number) => string; monetary?: boolean }[] = [
    { id: "papers", label: "Papers", of: (c) => c.numbers.papers, fmt: (n) => n.toLocaleString("en-IN") },
    { id: "registered", label: "Confirmed registrations", of: (c) => c.numbers.registered, fmt: (n) => n.toLocaleString("en-IN") },
    { id: "awaiting", label: "Awaiting payment", of: (c) => c.numbers.awaitingPayment ?? 0, fmt: (n) => n.toLocaleString("en-IN") },
    ...(currencies.length ? currencies : ["INR"]).map(currency => ({
      id: `revenue-${currency}`, label: `Collected · ${currency}`,
      of: (c: Conference) => conferenceRevenueByCurrency(c.numbers)[currency] ?? 0,
      fmt: (n: number) => formatConferenceMoney(n, currency), monetary: true,
    })),
  ];
  return (
    <Widget
      title="Totals"
      icon={<Coins />}
      meta={scope === "active" ? "conferences running now" : "every conference so far"}
      span={2}
      state={everything.length ? "active" : "empty"}
      actions={<Seg<Scope> value={scope} onChange={setScope} options={[{ value: "active", label: "Now" }, { value: "all", label: "All time" }]} />}
      empty={{ icon: <Coins />, title: "No numbers yet", body: "Papers, registrations and money collected, added up across your conferences and split by each one." }}
    >
      <div className="flex flex-col gap-3.5">
        {rows.map((r) => {
          const total = list.reduce((s, c) => s + r.of(c), 0);
          return (
            <div key={r.id}>
              <div className="mb-1.5 flex items-baseline justify-between gap-2">
                <span className="text-[12px] text-ink-3">{r.label}</span>
                <span className="num text-[18px] font-semibold tracking-tight text-ink">{r.monetary ? r.fmt(Math.round(total * 100) / 100) : <NumberRoll value={total} locales="en-IN" />}</span>
              </div>
              <SplitBar className="bg-sunken" parts={list.map((c) => ({ value: Math.max(r.of(c), 0), className: BAR[c.tone], label: `${c.short}: ${r.fmt(r.of(c))}` }))} />
            </div>
          );
        })}
        <ul className="flex flex-wrap gap-x-3 gap-y-1 border-t border-line pt-2.5">
          {list.map((c) => (
            <li key={c.id} className="flex items-center gap-1.5 text-[11px] text-ink-3">
              <span className={cn("size-2 rounded-full", BAR[c.tone])} /> {c.short}
            </li>
          ))}
        </ul>
      </div>
    </Widget>
  );
}

/* ── A conference's Home: needs you today ─────────────────── */

export function NeedsTodayWidget() {
  const c = useCurrentConference();
  const go = useGo();
  const rows = c ? needsRows(c) : [];
  return (
    <Widget
      title="Needs you today"
      icon={<BellRing />}
      meta={c ? `${c.short} · ${countdown(c)}` : undefined}
      span={1}
      state={rows.length ? "active" : "empty"}
      bodyClassName="px-2"
      empty={{ icon: <CircleCheck />, title: "All clear", body: c?.phase === "draft" ? "Nothing arrives until the call opens. The setup list shows what's left." : "Nothing waits on you in this conference right now." }}
    >
      <ul className="flex flex-col">
        {rows.map((r) => (
          <li key={r.id}>
            <button type="button" onClick={() => go(r.page)} className="group flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-sunken/70">
              <span className="num grid h-8 min-w-8 place-items-center rounded-lg bg-sunken px-1.5 text-[14px] font-semibold text-ink">
                <NumberRoll value={r.count} />
              </span>
              <span className="min-w-0 flex-1 truncate text-[13px] text-ink">{r.label}</span>
              <ArrowRight className="size-3.5 shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5" />
            </button>
          </li>
        ))}
      </ul>
    </Widget>
  );
}

/* ── A draft's Home: set up, in any order ─────────────────── */

export function OrganizerSetupWidget() {
  const c = useCurrentConference();
  const go = useGo();
  const done = new Set(c?.setup ?? []);
  return (
    <Widget
      title="Set up"
      icon={<ListChecks />}
      meta={c ? `${done.size} of ${SETUP_STEPS.length} · any order` : undefined}
      span={2}
      state={c && c.phase === "draft" ? "active" : "empty"}
      bodyClassName="px-2 pb-2"
      empty={{ icon: <CircleCheck />, title: "Set up", body: "A new conference lists what's left here: tracks, fees, reviewers, the forms on your website, opening the call." }}
    >
      <OnboardingChecklist
        key={c?.id}
        className="!max-w-none !rounded-none !border-0 !bg-transparent !shadow-none"
        title={c ? `Get ${c.short} ready` : "Get ready"}
        tasks={SETUP_STEPS.map((s) => ({ id: s.id, title: s.title, description: s.description, done: done.has(s.id), action: done.has(s.id) ? undefined : { label: "Open", onClick: () => void go(s.page) } }))}
      />
    </Widget>
  );
}
