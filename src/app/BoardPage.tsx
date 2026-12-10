/**
 * The board: the home page of every workspace. Widgets in a container-query
 * grid, auto-arranged by the scenario, with edit mode, add widget, the
 * notification bell, the assistant panel and the agents island.
 * Shared by the app and the design preview.
 */
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BellRing, Check, GripVertical, LayoutGrid, MoveDown, MoveUp, PanelRightOpen, Plus, Wand2, X } from "lucide-react";
import { AnnouncementPill } from "@/components/hairline/announcement-pill";
import { LiveActivity } from "@/components/hairline/live-activity";
import { NotificationBell } from "@/components/hairline/notification-bell";
import { FlowBell } from "./flow/FlowLayer";
import { SidebarTrigger } from "@/components/hairline/sidebar";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Sheet, SheetDescription, SheetHeader, SheetPanel, SheetPopup, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { ResearchChat } from "@/chat/ResearchChat";
import { cn } from "@/lib/utils";
import { CATALOG, type Role } from "@/widgets/catalog";
import { WidgetAiProvider, WidgetLayoutProvider, WidgetStateProvider, type Span } from "@/widgets/kit";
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
  // Organizers have no AI chat: no assistant panel, no "Ask AI" on widgets. Ctrl+K answers their questions.
  const ai = role !== "organizer";
  const [auto, setAuto] = useState(true);
  const [editing, setEditing] = useState(false);
  const [assistant, setAssistant] = useState(false);
  const [banner, setBanner] = useState(Boolean(scenario.banner));
  const [ids, setIds] = useState<string[]>(scenario.order);
  const [spans, setSpans] = useState<Record<string, Span>>({});

  const order = useMemo(() => (auto ? scenario.order.filter((id) => ids.includes(id)).concat(ids.filter((id) => !scenario.order.includes(id))) : ids), [auto, ids, scenario.order]);

  // Columns follow the board's width; heights come from each widget as it renders.
  const gridRef = useRef<HTMLDivElement>(null);
  const [cols, setCols] = useState(2);
  const [heights, setHeights] = useState<Record<string, number>>({});
  useLayoutEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    const fit = () => setCols(columnsFor(el.getBoundingClientRect().width));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const placed = useMemo(() => {
    const items = order.flatMap((id) => {
      const e = catalog.find((c) => c.id === id);
      return e ? [{ id, w: spans[id] ?? e.span, h: heights[id] ?? 60 }] : [];
    });
    return new Map(pack(items, cols, { lookahead: auto ? 6 : 0 }).map((p) => [p.id, p]));
  }, [order, catalog, spans, heights, cols, auto]);

  function move(id: string, by: number | "top") {
    setAuto(false);
    setIds((list) => {
      const base = order.slice();
      const i = base.indexOf(id);
      const j = by === "top" ? 0 : Math.max(0, Math.min(base.length - 1, i + by));
      base.splice(i, 1);
      base.splice(j, 0, id);
      return base.concat(list.filter((x) => !base.includes(x)));
    });
  }

  return (
    <div className="relative flex h-full min-w-0 flex-1 flex-col">
      <header className="relative z-30 flex h-14 shrink-0 items-center gap-1.5 border-b border-line bg-paper/90 px-3 backdrop-blur sm:gap-2 sm:px-5">
        <SidebarTrigger className="-ml-1 shrink-0" />
        <div className="min-w-0 flex-1 lg:flex-none">
          {crumb ?? <p className="truncate text-[11px] text-ink-3">{eyebrow}</p>}
          <p className="truncate text-sm font-semibold text-ink">{title}</p>
        </div>
        <div className="ml-4 hidden items-center gap-2 lg:flex">
          <label className="flex items-center gap-2 text-xs text-ink-2">
            <Switch checked={auto} onCheckedChange={setAuto} /> Auto-arrange
          </label>
          {auto && <AnnouncementPill badge="Why" card={<p className="p-4 text-sm leading-relaxed text-ink-2">{scenario.whyLong}</p>}>{scenario.why}</AnnouncementPill>}
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-1.5">
          <AddWidget entries={catalog} on={ids} onToggle={(id, on) => setIds((l) => (on ? [...l, id] : l.filter((x) => x !== id)))} />
          <Button size="sm" variant={editing ? "default" : "ghost"} onClick={() => setEditing((e) => !e)} aria-label={editing ? "Done" : "Edit layout"}>
            {editing ? <Check /> : <LayoutGrid />} <span className="hidden sm:inline">{editing ? "Done" : "Edit layout"}</span>
          </Button>
          {role === "reviewer" ? <NotificationBell count={3} size={34} /> : <FlowBell side={role === "organizer" ? "organizer" : "author"} />}
          {ai && (
            <Button size="icon-sm" variant={assistant ? "secondary" : "ghost"} aria-label="Assistant" onClick={() => setAssistant((a) => !a)}>
              <PanelRightOpen />
            </Button>
          )}
        </div>
      </header>

      <WidgetAiProvider on={ai}>
      <div className="@container min-h-0 flex-1 overflow-y-auto px-3 pb-44 pt-3 sm:px-5 sm:pt-5 md:pb-24">
        {banner && scenario.banner && (
          <Alert variant={scenario.banner.tone} className="mb-4">
            <BellRing />
            <AlertTitle>{scenario.banner.title}</AlertTitle>
            <AlertDescription>{scenario.banner.body}</AlertDescription>
            <AlertAction>
              <Button size="xs">{scenario.banner.action}</Button>
              <Button size="icon-xs" variant="ghost" aria-label="Dismiss" onClick={() => setBanner(false)}>
                <X />
              </Button>
            </AlertAction>
          </Alert>
        )}
        {/* Packed grid: rows are 4 px, each widget spans as many as its height
            needs, so short widgets sit under short ones and no gaps open up.
            Auto-arrange also backfills holes (dense); a hand-made order stays put. */}
        <div ref={gridRef} className="grid auto-rows-[4px] gap-x-4" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {order.map((id, i) => {
            const e = catalog.find((c) => c.id === id);
            const at = placed.get(id);
            if (!e || !at) return null;
            const span = spans[id] ?? e.span;
            const C = e.C;
            return (
              <Packed
                key={id}
                at={at}
                onHeight={(h) => setHeights((m) => (m[id] === h ? m : { ...m, [id]: h }))}
                innerClassName={cn(editing && "[&>section]:outline-2 [&>section]:outline-offset-2 [&>section]:outline-dashed [&>section]:outline-line-strong")}
              >
                <WidgetLayoutProvider value={{ span, setSpan: (s) => setSpans((m) => ({ ...m, [id]: s })), hide: () => setIds((l) => l.filter((x) => x !== id)), move: (to) => move(id, to), first: i === 0, last: i === order.length - 1 }}>
                  <WidgetStateProvider state={empty ? "empty" : (scenario.states?.[id] ?? "active")} strict={empty}>
                    <C />
                  </WidgetStateProvider>
                </WidgetLayoutProvider>
                {editing && (
                  <div className="absolute inset-x-0 top-0 bottom-4 z-10 flex items-start justify-between rounded-xl bg-paper/40 p-2 backdrop-blur-[1px]">
                    <span className="inline-flex h-7 items-center gap-1 rounded-md bg-ink px-2 text-xs font-medium text-primary-foreground">
                      <GripVertical className="size-3.5" /> {e.name}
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
      </div>

      </WidgetAiProvider>

      {/* Only while an agent is actually working. On phones it lives in the dock's Ask panel instead. */}
      {scenario.agent && !empty && (
        <div className="pointer-events-none absolute inset-x-0 bottom-5 hidden justify-center md:flex">
          <div className="pointer-events-auto">
            <LiveActivity activity={scenario.agent} />
          </div>
        </div>
      )}

      {ai && assistant && (
        <aside className="absolute inset-y-0 right-0 z-20 flex w-full flex-col border-l border-line bg-surface shadow-float sm:w-[420px]">
          <div className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-4">
            <Wand2 className="size-4 text-brand" />
            <p className="text-sm font-semibold text-ink">Assistant</p>
            <span className="text-xs text-ink-3">sees this board</span>
            <Button size="icon-sm" variant="ghost" className="ml-auto" aria-label="Close assistant" onClick={() => setAssistant(false)}>
              <X />
            </Button>
          </div>
          <ResearchChat className="min-h-0 flex-1" compact />
        </aside>
      )}
    </div>
  );
}

/**
 * One widget's cell, placed by the packer. It reports its natural height in
 * 4 px rows (the 16 px gap is bottom padding). When the packer stretches it
 * to close a gap, the widget grows to fill; a measurement that only shows
 * the stretch is ignored, so stretching never feeds back into the layout.
 */
function Packed({ at, onHeight, innerClassName, children }: { at: Placed; onHeight: (rows: number) => void; innerClassName?: string; children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const report = useRef(onHeight);
  report.current = onHeight;
  const minPx = at.ext ? (at.h + at.ext) * 4 : 0;
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const fit = () => {
      // offsetHeight, not getBoundingClientRect: the Display size setting zooms the page (CSS zoom),
      // and the rect comes back zoomed (90% at Compact) while the 4 px grid rows are not, so cells
      // came out short and the next widget slid over this one.
      const px = el.offsetHeight;
      if (minPx && px <= minPx + 1) return;
      report.current(Math.max(1, Math.ceil(px / 4)));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [minPx]);
  return (
    <div className="min-w-0" style={{ gridColumn: `${at.col + 1} / span ${at.w}`, gridRow: `${at.row + 1} / span ${at.h + at.ext}` }}>
      <div ref={inner} className={cn("relative flex flex-col pb-4 [&>section]:flex-1", innerClassName)} style={minPx ? { minHeight: minPx } : undefined}>
        {children}
      </div>
    </div>
  );
}

function AddWidget({ entries, on, onToggle }: { entries: typeof CATALOG[Role]; on: string[]; onToggle: (id: string, on: boolean) => void }) {
  return (
    <Sheet>
      <SheetTrigger render={<Button size="sm" variant="ghost" aria-label="Add widget" />}>
        <Plus /> <span className="hidden sm:inline">Add widget</span>
      </SheetTrigger>
      <SheetPopup side="right">
        <SheetHeader>
          <SheetTitle>Widgets</SheetTitle>
          <SheetDescription>Turn widgets on or off. Auto-arrange places new ones by what they show.</SheetDescription>
        </SheetHeader>
        <SheetPanel>
          <ul className="flex flex-col divide-y divide-line">
            {entries.map((e) => (
              <li key={e.id} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-ink">{e.name}</p>
                  <p className="truncate font-mono text-[10px] text-ink-3">{e.from.join(" · ")}</p>
                </div>
                <Switch checked={on.includes(e.id)} onCheckedChange={(v) => onToggle(e.id, Boolean(v))} />
              </li>
            ))}
          </ul>
        </SheetPanel>
      </SheetPopup>
    </Sheet>
  );
}
