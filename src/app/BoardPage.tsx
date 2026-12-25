import {StageEntry} from "@/app/conferences/StageEntry";
import { Link } from "@tanstack/react-router";
import { useResearchJobs } from "./research-jobs";
/**
 * The board: the home page of every workspace. Widgets in a container-query
 * grid, auto-arranged by the scenario, with edit mode, add widget, the
 * notification bell, the assistant panel and the agents island.
 * Shared by the app and the design preview.
 */
import { ReturnGuide } from "./onboarding/ReturnGuide";
import { WorkspaceConvenience } from "./convenience/WorkspaceConvenience";
import { HomeAnnouncement } from "@/app/announce/Announcement";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type Dispatch, type ReactNode, type RefObject, type SetStateAction } from "react";
import { BellRing, Check, GripVertical, LayoutGrid, MoveDown, MoveUp, PanelRightOpen, Wand2, X } from "lucide-react";
import { AnnouncementPill } from "@/components/hairline/announcement-pill";
import { LiveActivity } from "@/components/hairline/live-activity";
import { NotificationBell } from "@/components/hairline/notification-bell";
import { FlowBell } from "./flow/FlowLayer";
import { SidebarTrigger } from "@/components/hairline/sidebar";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { WidgetLibrary } from "./WidgetLibrary";
import { useQuery, skipToken } from "@tanstack/react-query";
import type { ResearcherOverview } from "./real/researcher";
import { Switch } from "@/components/ui/switch";
import { ResearchChat } from "@/chat/ResearchChat";
import { AiMark } from "@/components/brand/ai-mark";
import { clearAskAbout, useAskAbout } from "@/chat/ask-about";
import { cn } from "@/lib/utils";
import { CATALOG, type Role } from "@/widgets/catalog";
import { FestivalGiftPill } from "@/app/gift/FestivalGift";
import { useLocalChoice } from "./use-local-choice";
import { useBoardLayout } from "@/app/board-layout";
import { useCurrentConference } from "@/app/organizer/conferences";
import { useReviewHome } from "@/app/api";
import { useDemo } from "@/app/demo";
import { WidgetLayoutProvider, WidgetStateProvider, type Span, type WidgetState } from "@/widgets/kit";
import { columnsFor, pack, type Placed } from "./pack";
import type { Scenario } from "./scenarios";

/** `empty`: every widget in its empty state, sample content hidden (demo data off). */
export function BoardPage({
  role,
  scenario,
  eyebrow,
  title,
  empty = false,
  crumb,
  level,
}: {
  role: Role;
  scenario: Scenario;
  eyebrow: string;
  title: string;
  empty?: boolean;
  /** Replaces the eyebrow line, e.g. the organizer's "ICDS 2027 ▾". */
  crumb?: ReactNode;
  /** Organizer boards: only widgets of this level (Overview "all", a conference's Home "one"). */
  level?: "all" | "one";
}) {
  const catalog = level ? CATALOG[role].filter((c) => !c.level || c.level === level) : CATALOG[role];
  // A widget on real data keeps its own state with Demo data off; an edition widget only for a real edition.
  const conf = useCurrentConference();
  // The reviewer's bell: their real open and overdue reviews (the sample count only with Demo data on).
  const [demoOn] = useDemo();
  const reviews = useReviewHome();
  const reviewBell = demoOn ? 3 : (reviews.data?.items.filter((x) => x.status !== "done").length ?? 0);
  const isLive = (l: true | "edition" | undefined) => l === true || (l === "edition" && Boolean(conf?.live));
  const ai = role === "researcher";
  // Kept per account and board (board-layout.ts): it used to reset on every reload and release.
  const { restored, sizeScope, ids, setIds, spans, setSpans, auto, setAuto } = useBoardLayout(
    role + (level ? `:${level}` : ""),
    scenario.order,
    catalog.map((c) => c.id),
  );
  const [pin, setPin] = useLocalChoice("pin:" + role + ":" + (level ?? "home"), "");
  const [showIdle, setShowIdle] = useLocalChoice("show-idle-tasks",false);
  const [phone,setPhone]=useState(()=>matchMedia("(max-width: 639px)").matches);
  useEffect(()=>{
    const query=matchMedia("(max-width: 639px)");
    const sync=()=>setPhone(query.matches);
    query.addEventListener("change",sync);
    return ()=>query.removeEventListener("change",sync);
  },[]);
  const [editing, setEditing] = useState(false);
  const [assistant, setAssistant] = useState(false);
  // "Ask AI about this" from a widget, on a wide screen: open the assistant with that widget attached.
  const about = useAskAbout();
  const panelAbout = about?.target === "panel" ? about : null;
  useEffect(() => {
    if (panelAbout) setAssistant(true);
  }, [panelAbout?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  // The profile nudge is fixed at the bottom right and would sit over the
  // assistant's composer; hide it while the panel is open.
  useEffect(() => {
    document.body.toggleAttribute("data-assistant-open", assistant);
    return () => document.body.removeAttribute("data-assistant-open");
  }, [assistant]);
  const [banner, setBanner] = useState(Boolean(scenario.banner));

  const library = <WidgetLibrary entries={catalog} defaults={scenario.order} ids={ids} spans={spans} auto={auto}
    demo={!empty} available={e => !empty || isLive(e.live)}
    apply={v => { if (role === "researcher" && ids.includes("agents") !== v.ids.includes("agents")) setShowIdle(v.ids.includes("agents")); setIds(v.ids); setSpans(v.spans); setAuto(v.auto); }} />;

  // Observe the widgets' existing result only. No requests or changes to saved layouts.
  const overview = useQuery<ResearcherOverview>({queryKey:["real-researcher","overview"],queryFn:skipToken}).data;
  const urgentReview = reviews.data?.items.some(r => r.status !== "done" && (r.overdue || r.status === "draft" || (r.dueAt && Date.parse(r.dueAt) <= Date.now()+3*86400000)));
  const jobs = useResearchJobs();
  const ordered = useMemo(() => {
    if (!auto) return ids;
    const base = [...scenario.order.filter(id=>ids.includes(id)), ...ids.filter(id=>!scenario.order.includes(id))];
    if (!empty) return base;
    let priority:string[]=[];
    if (role==="reviewer" && urgentReview) priority=["assigned","coi","rubric"];
    if (role==="organizer" && level==="one" && conf?.phase==="live") priority=["needs","stage","programme"];
    if (role==="researcher") {
      if (overview?.submissions.some(s=>s.screening==="revision_required" || /revision/.test(s.decision??"") || !s.decision || s.decision==="pending")) priority=["next","drafts"];
      else if (overview?.drafts.length) priority=["drafts","next"];
      else if (scenario.id!=="returning") priority=["setup","venue"];
    }
    return [...priority.filter(id=>base.includes(id)),...base.filter(id=>!priority.includes(id))];
  },[auto,ids,scenario.order,scenario.id,role,empty,urgentReview,level,conf?.phase,overview]);
  const order = useMemo(() => {
    // Hide unavailable prototypes without discarding an existing layout.
    const shown = ordered.filter(id => !empty || catalog.some(e => e.id === id && (e.live === true || (e.live === "edition" && conf?.live))));
    if (role === "researcher" && shown.includes("agents")) {
      if (!showIdle && !jobs.length && pin !== "agents" && !editing && auto && empty) shown.splice(shown.indexOf("agents"),1);
      else if (jobs.length && auto) { shown.splice(shown.indexOf("agents"),1); shown.unshift("agents"); }
    }
    return shown.includes(pin) ? [pin, ...shown.filter(id => id !== pin)] : shown;
  }, [ordered, empty, catalog, conf?.live, pin, role, jobs.length, editing, auto, showIdle]);


  const gridRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const cols = columnsFor(width);
  // Keep dimensions only, per tab, account, board and viewport. A resized
  // widget must never inherit its old height at a different column span.
  const sizeKey = sizeScope+":rows3:"+width;
  const cached = useMemo<Record<string, number>>(()=>{
    try { return JSON.parse(sessionStorage.getItem(sizeKey) || "{}") ?? {} } catch { return {} }
  },[sizeKey]);
  const sizes = useRef<Record<string, number>>({});
  useLayoutEffect(()=>{
    const rows = {...cached};
    sizes.current = rows;
    const flush = () => {
      try { if(width) sessionStorage.setItem(sizeKey,JSON.stringify(rows)) } catch { /* storage disabled */ }
    };
    window.addEventListener("pagehide",flush);
    return ()=>{window.removeEventListener("pagehide",flush);flush()};
  },[sizeKey,width,cached]);
  const [heights, setHeights] = useState<Record<string, number>>({});
  useLayoutEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    const fit = () => setWidth(Math.round(el.getBoundingClientRect().width));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // A compact research board fits two independent lanes. Derive defaults
  // for this viewport only, without rewriting a saved order or explicit sizes.
  const compactDefaults = auto && cols === 3 && role === "researcher" &&
    order.length === 4 && ["ai","agenda","stories","numbers"].every(id=>order.includes(id)&&!spans[id]);
  const placed = useMemo(() => {
    const sequence = compactDefaults ? [order[0], ...["ai","agenda","numbers","stories"].filter(id=>id!==order[0])] : order;
    const items = sequence.flatMap((id) => {
      const e = catalog.find((c) => c.id === id);
      if(!e) return [];
      const w = compactDefaults ? (id === "ai" || id === "numbers" ? 2 : 1) : spans[id] ?? e.span;
      const key = id+":"+Math.min(w,cols);
      return [{id,w,h:heights[sizeKey+key]??Math.ceil(cached[key]??60)}];
    });
    return new Map(pack(items, cols, { lookahead: auto ? 10 : 0, maxStretch: 6 }).map((p) => [p.id, p]));
  }, [order, catalog, spans, heights, cols, auto, compactDefaults, sizeKey, cached]);

  const moveRef = useRef(move);
  moveRef.current = move;
  function move(id: string, by: number | "top") {
    if (by === "top") { setPin(pin === id ? "" : id); return; }
    if (id === pin || (order[0] === pin && order[1] === id && by === -1)) setPin("");
    setAuto(false);
    setIds((list) => {
      const base = order.slice();
      const i = base.indexOf(id);
      const j = Math.max(0, Math.min(base.length - 1, i + by));
      base.splice(i, 1);
      base.splice(j, 0, id);
      return base.concat(list.filter((x) => !base.includes(x)));
    });
  }

  return (
    <div className="relative flex h-full min-w-0 flex-1 flex-col">
      <header className="sv-app-header relative z-30 flex h-14 shrink-0 items-center gap-1.5 border-b border-line bg-paper/90 px-3 backdrop-blur sm:gap-2 sm:px-5">
        <SidebarTrigger className="-ml-1 shrink-0" />
        <div className="min-w-0 flex-1">
          {crumb ?? <p className="truncate text-[11px] text-ink-3">{eyebrow}</p>}
          <p className="truncate text-sm font-semibold text-ink">{title}</p>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-1.5">
          {!phone&&<>
          {role === "researcher" && <FestivalGiftPill />}
          {library}
          <Button size="sm" variant={editing ? "default" : "ghost"} onClick={() => setEditing((e) => !e)} aria-label={editing ? "Done" : "Edit layout"}>
            {editing ? <Check /> : <LayoutGrid />} <span className="hidden sm:inline">{editing ? "Done" : "Edit layout"}</span>
          </Button>
          </>}
          {role === "reviewer" ? (demoOn ? <NotificationBell count={reviewBell} size={34} /> : <FlowBell side="author" reviewer />) : <FlowBell side={role === "organizer" ? "organizer" : "author"} />}
          {ai && (
            <Button className="hidden sm:inline-flex" size="icon-sm" variant={assistant ? "secondary" : "ghost"} aria-label="Assistant" onClick={() => setAssistant((a) => !a)}>
              <PanelRightOpen />
            </Button>
          )}
        </div>
      </header>

      {editing && (
        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-surface/70 px-3 py-2 backdrop-blur sm:px-5">
          <label className="flex items-center gap-2 text-xs text-ink-2">
            <Switch checked={auto} onCheckedChange={setAuto} /> Auto-arrange
          </label>
          <Button className="ml-auto sm:hidden" size="sm" onClick={()=>setEditing(false)}>Done</Button>
          {auto && <AnnouncementPill badge="Why" card={<p className="p-4 text-sm leading-relaxed text-ink-2">{scenario.whyLong}</p>}>{scenario.why}</AnnouncementPill>}
          <span className="ml-auto hidden text-[11px] text-ink-3 sm:inline">Use the arrows to move a widget or its menu to resize it.</span>
        </div>
      )}

      <div data-workspace-scroll="" tabIndex={-1} className="@container min-h-0 flex-1 overflow-y-auto px-3 pb-44 pt-3 sm:px-5 sm:pt-5 md:pb-24">
        {role==="researcher"&&empty && <StageEntry />}
        {banner && scenario.banner && (
          <Alert variant={scenario.banner.tone} className="mb-4">
            <BellRing />
            <AlertTitle>{scenario.banner.title}</AlertTitle>
            <AlertDescription>{scenario.banner.body}</AlertDescription>
            <AlertAction>
              <Link className="inline-flex min-h-7 items-center rounded-lg bg-ink px-2 text-xs font-medium text-paper" to="/$space/$page" params={role==="organizer"?{space:"organize",page:"screening"}:{space:"research",page:scenario.banner.action==="Upload slides"?"conferences":"cite"}}>{scenario.banner.action==="Upload slides"?"My conferences":scenario.banner.action}</Link>
              <Button size="icon-xs" variant="ghost" aria-label="Dismiss" onClick={() => setBanner(false)}>
                <X />
              </Button>
            </AlertAction>
          </Alert>
        )}
        {/* A conference announcement from the team, on the Research Home only (src/app/announce). */}
        {empty && role === "researcher" && <div className="space-y-3 [&:has(>section)]:mb-4"><HomeAnnouncement /><ReturnGuide /></div>}
        {empty && <WorkspaceConvenience role={role}/>}
        {/* Every widget hidden: never a blank page. Say so, and offer the way back (12 Dec 2026 fix). */}
        {!restored && <div role="status" className="py-5 text-sm text-ink-3">Restoring your layout…</div>}
        {restored && order.length === 0 && (
          <div className="mx-auto mt-6 flex max-w-md flex-col items-center gap-3 rounded-2xl border border-dashed border-line-strong bg-surface px-6 py-10 text-center">
            <span className="grid size-10 place-items-center rounded-xl bg-sunken text-ink-2">
              <LayoutGrid className="size-5" />
            </span>
            <p className="text-[15px] font-semibold">Your board is empty</p>
            <p className="text-[13px] text-ink-2">You hid every widget. Put the suggested ones back, or add only the ones you want.</p>
            <div className="flex flex-wrap justify-center gap-2">
              <Button size="sm" onClick={() => setIds(scenario.order)}>
                <Wand2 /> Restore the suggested board
              </Button>
            </div>
          </div>
        )}
        {/* Packed grid: rows are 4 px, each widget spans as many as its height
            needs, so short widgets sit under short ones and no gaps open up.
            Auto-arrange also backfills holes (dense); a hand-made order stays put. */}
        <div ref={gridRef} className="grid auto-rows-[4px] gap-x-4" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {restored && width>0 && order.map((id, i) => {
            const e = catalog.find((c) => c.id === id);
            const at = placed.get(id);
            if (!e || !at) return null;
            const span = compactDefaults ? at.w as Span : spans[id] ?? e.span;
            const C = e.C;
            const key = id+":"+at.w;
            return (
              <Packed
                key={id}
                at={at}
                reserve={cached[key]}
                onHeight={(px,loaded) => {
                  const h=Math.ceil(px/4);
                  if(loaded) sizes.current[key]=px/4;
                  setHeights(m=>m[sizeKey+key]===h?m:{...m,[sizeKey+key]:h});
                }}
                innerClassName={cn(editing && "[&>section]:outline-2 [&>section]:outline-offset-2 [&>section]:outline-dashed [&>section]:outline-line-strong")}
              >
                <WidgetCell
                  id={id}
                  C={C}
                  span={span}
                  pinned={id === pin}
                  first={i === 0}
                  last={i === order.length - 1}
                  state={empty ? (isLive(e.live) ? null : "empty") : (scenario.states?.[id] ?? "active")}
                  strict={empty && !isLive(e.live)}
                  setSpans={setSpans}
                  setIds={setIds}
                  moveRef={moveRef}
                />
                {editing && (
                  <div className="absolute inset-x-0 top-0 bottom-4 z-10 flex items-start justify-between rounded-xl bg-paper/40 p-2 backdrop-blur-[1px]">
                    <span className="inline-flex min-w-0 items-center gap-1 rounded-md bg-ink px-2 text-xs font-medium text-primary-foreground">
                      <GripVertical className="size-3.5 shrink-0" /><span className="truncate">{e.name}</span>
                    </span>
                    <span className="flex gap-1">
                      <Button size="icon-xs" variant="outline" aria-label="Move earlier" disabled={i === 0} onClick={() => move(id, -1)}>
                        <MoveUp />
                      </Button>
                      <Button size="icon-xs" variant="outline" aria-label="Move later" disabled={i === order.length - 1} onClick={() => move(id, 1)}>
                        <MoveDown />
                      </Button>
                      <Button size="icon-xs" variant="outline" aria-label="Remove" onClick={() => setIds((l) => l.filter((x) => x !== id))}>
                        <X />
                      </Button>
                    </span>
                  </div>
                )}
              </Packed>
            );
          })}
        </div>
        {phone&&<div className="flex flex-wrap items-center justify-center gap-3 py-4 sm:hidden">
          {library}<Button size="sm" variant="outline" onClick={()=>{setEditing(!editing);gridRef.current?.parentElement?.scrollTo(0,0)}}><LayoutGrid/>{editing?"Done":"Edit layout"}</Button>
          {role==="researcher"&&<FestivalGiftPill/>}
        </div>}
      </div>


      {/* Only while an agent is actually working. On phones it lives in the dock's Ask panel instead. */}
      {ai && scenario.agent && !empty && (
        <div className="pointer-events-none absolute inset-x-0 bottom-5 hidden justify-center md:flex">
          <div className="pointer-events-auto">
            <LiveActivity activity={scenario.agent} />
          </div>
        </div>
      )}

      {ai && assistant && (
        <aside className="sv-under-header sv-assistant-pad absolute inset-x-0 bottom-0 top-14 z-50 flex min-h-0 flex-col overflow-hidden border-l border-line bg-surface pb-[calc(max(env(safe-area-inset-bottom,0px),10px)+4.75rem)] shadow-float md:pb-0 lg:inset-x-auto lg:right-0 lg:w-[420px]">
          <div className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-4">
            <AiMark className="size-5 text-ink-2" active={false} />
            <p className="text-sm font-semibold text-ink">Assistant</p>
            <span className="min-w-0 truncate text-xs text-ink-3">{/* What the assistant reads: this screen's widgets, so "what needs me here?" works (17 Dec 2026 wording). */}
              {panelAbout ? `about ${panelAbout.title}` : `sees your ${title}`}</span>
            <Button size="icon-sm" variant="ghost" className="ml-auto" aria-label="Close assistant" onClick={() => (setAssistant(false), clearAskAbout())}>
              <X />
            </Button>
          </div>
          <ResearchChat className="min-h-0 flex-1" compact about={panelAbout} />
        </aside>
      )}
    </div>
  );
}

/**
 * One widget with its layout and state context, memoized (13 Dec 2026): a height report re-packs the board, and
 * that should move the cells, not re-render every widget inside them. Its props are plain values and stable
 * setters, so a re-pack passes them through untouched.
 */
const WidgetCell = memo(function WidgetCell({
  id,
  C,
  span,
  first,
  pinned,
  last,
  state,
  strict,
  setSpans,
  setIds,
  moveRef,
}: {
  id: string;
  C: ComponentType;
  span: Span;
  first: boolean;
  pinned: boolean;
  last: boolean;
  state: WidgetState | null;
  strict: boolean;
  setSpans: Dispatch<SetStateAction<Record<string, Span>>>;
  setIds: Dispatch<SetStateAction<string[]>>;
  moveRef: RefObject<(id: string, by: number | "top") => void>;
}) {
  const layout = useMemo(
    () => ({ span, setSpan: (s: Span) => setSpans((m) => ({ ...m, [id]: s })), hide: () => setIds((l) => l.filter((x) => x !== id)), move: (to: number | "top") => moveRef.current(id, to), pinned, first, last }),
    [id, span, pinned, first, last, setSpans, setIds, moveRef],
  );
  return (
    <WidgetLayoutProvider value={layout}>
      <WidgetStateProvider state={state} strict={strict}>
        <C />
      </WidgetStateProvider>
    </WidgetLayoutProvider>
  );
});

/**
 * One widget's cell, placed by the packer. It reports its natural height in
 * 4 px rows (the 16 px gap is bottom padding). When the packer stretches it
 * to close a gap, the widget grows to fill; a measurement that only shows
 * the stretch is ignored, so stretching never feeds back into the layout.
 */
function Packed({ at, reserve, onHeight, innerClassName, children }: { at: Placed; reserve?:number; onHeight: (px: number,loaded:boolean) => void; innerClassName?: string; children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const report = useRef(onHeight);
  report.current = onHeight;
  const minPx = at.ext ? (at.h + at.ext) * 4 : 0;
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    // Smoothness (13 Dec 2026): once the board has settled, a cell off screen skips style, layout and paint
    // (and its running CSS animations) via content-visibility, held at its last natural height so the packer
    // never sees a placeholder size. Turned on only after a quiet spell, so widgets that are still filling in
    // (data, fonts) are measured at their real height first; a stretched height is never kept.
    let natural = 0;
    let settle = 0;
    const skipOffscreen = () => {
      if (!natural) return;
      el.style.containIntrinsicSize = `${Math.max(0, natural - 16)}px`;
      el.style.contentVisibility = "auto";
    };
    const fit = () => {
      // offsetHeight, not getBoundingClientRect: the Display size setting zooms the page (CSS zoom),
      // and the rect comes back zoomed (90% at Compact) while the 4 px grid rows are not, so cells
      // came out short and the next widget slid over this one.
      const px = el.offsetHeight;
      if (minPx && px <= minPx + 1) return;
      natural = px;
      if (el.style.contentVisibility) el.style.containIntrinsicSize = `${Math.max(0, px - 16)}px`;
      else {
        window.clearTimeout(settle);
        settle = window.setTimeout(skipOffscreen, 1500);
      }
      report.current(Math.max(1, px), !el.querySelector('section.sv-widget[data-state="loading"]'));
    };
    // No fit() here (16 Dec 2026): measuring in each cell's layout effect forced a full layout per widget, ~30 in
    // a row on load (about 250 ms). The observer's first report arrives after one layout and before paint, for
    // every cell at once, and offsetHeight is free then.
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => (ro.disconnect(), window.clearTimeout(settle));
  }, [minPx]);
  return (
    <div className="min-w-0" style={{ gridColumn: `${at.col + 1} / span ${at.w}`, gridRow: `${at.row + 1} / span ${at.h + at.ext}` }}>
      {/* overflow-clip-margin: content-visibility clips paint at the cell's edge, so leave room for snow caps,
          shadows and small pop-outs; a hovered or focused cell rises so its pop-outs sit over its neighbours. */}
      <div ref={inner} className={cn("relative flex flex-col pb-4 [overflow-clip-margin:64px] [&>section[data-state=loading]]:min-h-[var(--sv-reserve)] [&>section[data-state=loading]]:max-h-[var(--sv-reserve)] hover:z-10 focus-within:z-10 [&>section]:flex-1", innerClassName)} style={{minHeight:minPx||undefined,"--sv-reserve":reserve?Math.max(1,reserve*4-16)+"px":undefined} as React.CSSProperties}>
        {children}
      </div>
    </div>
  );
}
