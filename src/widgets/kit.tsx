import { ToolExample } from "@/app/help/ToolExamples";
/**
 * Shared parts every widget is built from: the frame, its states and its
 * menu, plus the verdict pill, meter, ring and source line. Widgets compose
 * these so the desk reads as one system.
 *
 * Every widget has the same seven states. The frame draws all of them except
 * Active, so a widget only supplies its content and what its Empty state says.
 */
import { openGold } from "@/app/billing/gold";
import { AiMark } from "@/components/brand/ai-mark";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { openNewConference } from "@/app/organizer/ui";
import { askAbout } from "@/chat/ask-about";
import {
  ArrowDown,
  ArrowUp,
  CloudOff,
  ExternalLink,
  EyeOff,
  Lock,
  MoreHorizontal,
  Pin,
  PinOff,
  RefreshCw,
  WifiOff,
} from "lucide-react";
import { Skeleton } from "@/components/hairline/skeleton";
import { useNavigate, useParams } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { cn } from "@/lib/utils";

/* ── States ───────────────────────────────────────────────── */

export type WidgetState = "empty" | "loading" | "active" | "working" | "stale" | "error" | "locked";

export const WIDGET_STATES: { id: WidgetState; label: string; when: string }[] = [
  { id: "empty", label: "Empty", when: "No data yet. Say so, and offer the one next step." },
  { id: "loading", label: "Loading", when: "First load. Skeleton in the shape of the content, no spinner." },
  { id: "active", label: "Active", when: "Real data. The figure that matters is the loudest thing." },
  { id: "working", label: "Working", when: "An agent or refresh is running. Content stays; a capsule says what is happening." },
  { id: "stale", label: "Stale", when: "Offline or a source is late. Show what we had, and when." },
  { id: "error", label: "Error", when: "A source failed. Name it, say nothing was lost, offer Retry." },
  { id: "locked", label: "Locked", when: "Plan or permission. Say why and how to get it; never a blurred fake." },
];

const StateContext = createContext<WidgetState | null>(null);

const AlwaysEmpty = createContext(false);

/**
 * Sets the state of every widget inside it (the preview uses this). With
 * `strict`, an "empty" state also empties widgets that have no empty state
 * of their own, so no sample content shows (the workspace's demo switch).
 */
export function WidgetStateProvider({ state, strict = false, children }: { state: WidgetState | null; strict?: boolean; children: ReactNode }) {
  return (
    <StateContext.Provider value={state}>
      <AlwaysEmpty.Provider value={strict}>{children}</AlwaysEmpty.Provider>
    </StateContext.Provider>
  );
}

const NOTHING_YET: EmptySpec = { title: "Nothing here yet", body: "This fills in as you use ScholarVault." };

/** Only Research opts in, including on standalone pages. */
const AiContext = createContext(false);
export function WidgetAiProvider({ on, children }: { on: boolean; children: ReactNode }) {
  return <AiContext.Provider value={on}>{children}</AiContext.Provider>;
}

/** When a board owns the layout, it passes size and hide through this. */
export type LayoutHandle = { span: Span; setSpan: (s: Span) => void; hide: () => void; move?: (to: "top" | -1 | 1) => void; first?: boolean; last?: boolean; pinned?: boolean };
const LayoutContext = createContext<LayoutHandle | null>(null);
export function WidgetLayoutProvider({ value, children }: { value: LayoutHandle; children: ReactNode }) {
  return <LayoutContext.Provider value={value}>{children}</LayoutContext.Provider>;
}

export type EmptySpec = {
  icon?: ReactNode;
  title: string;
  body: string;
  action?: string;
  secondary?: string;
  /** Page the action opens, in this workspace (e.g. "plan"). Without it, a known label still finds its page. */
  go?: string;
  /** Replaces the default empty body, for widgets whose empty state is a form (paste a URL, etc). */
  custom?: ReactNode;
};

export type SkeletonShape = "briefing" | "conference" | "stories" | "list" | "metric" | "chart" | "ring" | "table" | "hero" | "tiles";

export type Span = 1 | 2 | 3;

export function Widget({
  title,
  icon,
  meta,
  actions,
  footer,
  className,
  bodyClassName,
  children,
  span = 1,
  state: stateProp,
  empty,
  skeleton = "list",
  source = "The data source",
  onRetry,
  locked = { reason: "Part of the Gold plan", action: "See plans" },
  working = "Refreshing",
  staleAt = "09:40",
}: {
  title: string;
  icon?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
  span?: Span;
  state?: WidgetState;
  empty?: EmptySpec;
  skeleton?: SkeletonShape;
  /** Named in the error state: "OpenAlex did not answer". */
  source?: string;
  onRetry?: () => void;
  locked?: { reason: string; action: string; go?: string };
  /** What the working capsule says. */
  working?: string;
  staleAt?: string;
}) {
  const ctx = useContext(StateContext);
  const layout = useContext(LayoutContext);
  const ai = useContext(AiContext);
  const [ownSize, setOwnSize] = useState<Span>(span);
  const [ownHidden, setHidden] = useState(false);
  const size = layout?.span ?? ownSize;
  const setSize = layout?.setSpan ?? setOwnSize;
  const hidden = layout ? false : ownHidden;
  useEffect(() => setOwnSize(span), [span]);

  // The page this widget belongs to: its empty state's page (or the page its action label names).
  const openPage = useActionGo(empty?.action, empty?.go);
  let state: WidgetState = stateProp ?? ctx ?? "active";
  const strictEmpty = useContext(AlwaysEmpty);
  if (state === "empty" && !empty && !strictEmpty) state = "active";
  const emptySpec = empty ?? (strictEmpty ? NOTHING_YET : undefined);


  if (hidden) {
    return (
      <div className={cn("flex h-11 items-center gap-2 rounded-xl border border-dashed border-line-strong px-4 text-xs text-ink-3", spanClass(size))}>
        <EyeOff className="size-3.5" /> {title} is hidden
        <button type="button" onClick={() => setHidden(false)} className="ml-auto font-medium text-ink-2 hover:text-ink">
          Undo
        </button>
      </div>
    );
  }

  const showFooter = footer && (state === "active" || state === "working" || state === "stale");
  // "Ask AI about this": the widget's title and what it shows right now go to the assistant (src/chat/ask-about.ts).
  const self = useRef<HTMLElement>(null);
  const ask = () => {
    const body = self.current?.querySelector<HTMLElement>("[data-widget-body]") ?? self.current;
    askAbout(title, body?.innerText ?? "");
  };

  return (
    <section
      ref={self}
      data-state={state}
      aria-busy={state === "loading" || state === "working"}
      className={cn("sv-widget group/widget @container relative flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-card", !layout && spanClass(size), className)}
    >
      {state === "working" && <span className="absolute inset-x-0 top-0 h-px animate-pulse bg-brand" />}
      {/* Narrow widgets stack the title over its meta line, so neither is cut short. */}
      {/* 17 Dec 2026: icon and title share one line on phones too (the icon used to sit above the centred title). */}
      <header className="flex min-h-11 items-start gap-2 px-4 py-3 @sm:items-center @sm:py-1.5">
        {layout?.pinned ? (
          <span role="img" aria-label="Pinned to top" title="Pinned to top" className="grid size-5 shrink-0 place-items-center rounded-md bg-brand-wash text-brand-ink">
            <Pin aria-hidden className="size-3.5 rotate-45 fill-current" />
          </span>
        ) : icon && <span className="grid size-5 shrink-0 place-items-center text-ink-3 [&_svg]:size-4">{icon}</span>}
        <div className="flex min-w-0 flex-1 flex-col @sm:flex-row @sm:items-center @sm:gap-2">
          <h3 className="min-w-0 truncate text-[13px] font-semibold leading-5 tracking-[-0.005em] text-ink @sm:shrink-0">{title}</h3>
          {state === "working" ? (
            <span className="inline-flex h-5 w-fit max-w-full shrink-0 items-center gap-1.5 truncate rounded-full bg-brand-wash px-2 text-[11px] font-medium text-brand-ink">
              <RefreshCw className="size-3 shrink-0 animate-spin" /> {working}
            </span>
          ) : state === "locked" ? (
            <Lock className="size-3.5 text-ink-3" />
          ) : (
            meta && state === "active" && <span className="min-w-0 truncate text-[11px] leading-4 text-ink-3 @sm:text-xs">{meta}</span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-0.5 self-start opacity-70 transition-opacity group-hover/widget:opacity-100 pointer-coarse:gap-2 pointer-coarse:opacity-100 @sm:self-center">
          {state === "active" && actions}
          {/* Ask AI about this lives in the menu (13 Dec 2026): a bot on every header was too much. */}
          <WidgetMenu ai={ai} onAsk={ask} onOpen={openPage} title={title} size={size} onSize={setSize} onHide={() => (layout ? layout.hide() : setHidden(true))} move={layout?.move} pinned={layout?.pinned} first={layout?.first} last={layout?.last} />
        </div>
      </header>

      {state === "stale" && (
        <div className="mx-4 mb-3 flex items-center gap-2 rounded-lg bg-warn-wash px-2.5 py-1.5 text-xs text-warn">
          <WifiOff className="size-3.5 shrink-0" />
          <span className="flex-1">Offline. Showing what we had at {staleAt}.</span>
        </div>
      )}

      <div data-widget-body className={cn("min-h-0 flex-1 px-4 pb-4", state!=="loading" && "motion-safe:animate-[sv-fade-in_160ms_ease-out]", state === "active" || state === "working" || state === "stale" ? bodyClassName : "", state === "stale" && "opacity-75")}>
        {state === "loading" && <WidgetSkeleton shape={skeleton} />}
        {state === "empty" && emptySpec && <EmptyBody spec={emptySpec} />}
        {state === "error" && <ErrorBody title={title} source={source} onRetry={onRetry} />}
        {state === "locked" && <LockedBody {...locked} />}
        {(state === "active" || state === "working" || state === "stale") && children}
      </div>
      {showFooter && <footer className="border-t border-line px-4 py-2.5 text-xs text-ink-3">{footer}</footer>}
    </section>
  );
}

/** Span by the board's own width (container queries), so a narrow board never squeezes. */
export function containerSpan(s: Span) {
  return s === 2 ? "@2xl:col-span-2" : s === 3 ? "@2xl:col-span-2 @5xl:col-span-3" : "";
}

export function spanClass(s: Span) {
  return s === 2 ? "md:col-span-2" : s === 3 ? "md:col-span-2 xl:col-span-3" : "";
}

const SIZES: { value: Span; label: string; short: string }[] = [
  { value: 1, label: "Small, one column", short: "S" },
  { value: 2, label: "Medium, two columns", short: "M" },
  { value: 3, label: "Full width", short: "L" },
];

/** Compact: size and order as one row of small controls, then three actions. */
function WidgetMenu({ ai = true, onAsk, onOpen, title, size, onSize, onHide, move, first, last, pinned }: { ai?: boolean; onAsk?: () => void; onOpen?: () => void; title: string; size: Span; onSize: (s: Span) => void; onHide: () => void; move?: (to: "top" | -1 | 1) => void; first?: boolean; last?: boolean; pinned?: boolean }) {
  const tool = "grid size-8 min-h-0 place-items-center rounded-md p-0 text-ink-2 [&_svg]:!size-4";
  const row = "!min-h-8 gap-2 py-1 !text-[13px]";
  return (
    <Menu>
      <MenuTrigger aria-label={`${title} options`} className="tap relative grid size-7 place-items-center rounded-md pointer-coarse:size-9 text-ink-3 outline-none hover:bg-sunken hover:text-ink data-[popup-open]:bg-sunken data-[popup-open]:text-ink">
        <MoreHorizontal className="size-4" />
      </MenuTrigger>
      <MenuPopup align="end" className="w-52">
        {/* Sizes only matter where widgets sit side by side; on phones every widget is full width (17 Dec 2026). */}
        <div className="flex items-center gap-1 px-1.5 pb-1 pt-0.5 max-md:hidden">
          <span className="mr-auto text-[11px] font-medium text-ink-3">Size</span>
          {SIZES.map((o) => (
            <MenuItem
              key={o.value}
              aria-label={o.label}
              title={o.label}
              onClick={() => onSize(o.value)}
              className={cn(tool, "w-8 text-xs font-semibold", size === o.value && "bg-ink text-paper data-highlighted:bg-ink data-highlighted:text-paper")}
            >
              {o.short}
            </MenuItem>
          ))}
        </div>
        {move && (
          <MenuItem data-haptic="select" onClick={() => move("top")} className={row}>
            {pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
            {pinned ? "Unpin from top" : "Pin to top"}
          </MenuItem>
        )}
        <div className="flex flex-col">
          {move && !first && <MenuItem onClick={() => move(-1)} className={row}><ArrowUp className="size-4" />Move earlier</MenuItem>}
          {move && !last && <MenuItem onClick={() => move(1)} className={row}><ArrowDown className="size-4" />Move later</MenuItem>}
          {onOpen && <MenuItem onClick={onOpen} className={row}><ExternalLink className="size-4" />Open full page</MenuItem>}
        </div>
        <MenuSeparator />
        {ai && (
          <MenuItem className={row} onClick={onAsk}>
            <AiMark className="size-4" /> Ask AI about this
          </MenuItem>
        )}
        <MenuItem variant="destructive" onClick={onHide} className={row}>
          <EyeOff /> Hide widget
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}

function EmptyBody({ spec }: { spec: EmptySpec }) {
  const onAction = useActionGo(spec.action, spec.go);
  const onSecondary = useActionGo(spec.secondary, undefined);
  if (spec.custom) return <>{spec.custom}</>;
  return (
    <div className={cn("flex flex-col items-start justify-center gap-3", spec.icon && "py-1")}>
      {spec.icon && <span className="grid size-9 place-items-center rounded-lg border border-line bg-paper text-ink-3 [&_svg]:size-[18px]">{spec.icon}</span>}
      <div>
        <p className="text-[13px] font-medium text-ink">{spec.title}</p>
        {spec.body && <p className="mt-0.5 max-w-sm text-xs leading-relaxed text-ink-2">{spec.body}</p>}
      </div>
      {(onAction || onSecondary) && (
        // 17 Dec 2026: on a narrow widget (a phone) the two buttons stack full width, main one on top, so no widget
        // shows one button left alone on a second line; a wider widget keeps them in a row.
        <div className="flex w-full flex-col gap-2 @sm:w-auto @sm:flex-row @sm:flex-wrap">
          {spec.action && onAction && (
            <Button size="sm" onClick={onAction}>
              {spec.action}
            </Button>
          )}
          {spec.secondary === "See an example" ? <ToolExample page="studio" /> : spec.secondary && onSecondary && (
            <Button size="sm" variant="ghost" onClick={onSecondary}>
              {spec.secondary}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function ErrorBody({ title, source, onRetry }: { title: string; source: string; onRetry?: () => void }) {
  return (
    <div className="flex h-full min-h-36 flex-col items-start justify-center gap-3 py-2">
      <span className="grid size-9 place-items-center rounded-lg bg-bad-wash text-bad">
        <CloudOff className="size-[18px]" />
      </span>
      <div>
        <p className="text-[13px] font-medium text-ink">Couldn’t load {title === "Assigned to you" ? "your assignments" : title.toLowerCase()}</p>
        <p className="mt-0.5 max-w-sm text-xs leading-relaxed text-ink-3">{source} did not answer. Check your connection.</p>
      </div>
      {onRetry && <Button size="sm" variant="outline" onClick={onRetry}><RefreshCw />Try again</Button>}
    </div>
  );
}

/**
 * Where a widget's button goes when it names no page (12 Dec 2026): every action opens the page that does it, per
 * workspace, instead of a button that does nothing.
 */
const ACTION_PAGES: Record<string, Record<string, string>> = {
  research: {
    "check references": "cite", "paste a list": "cite", "check a draft": "integrity", "choose a draft": "vault", "new draft": "polish", "new manuscript": "studio",
    "open the library": "vault", upload: "vault", "find a conference": "conferences", "add orcid": "profile", "choose fields": "profile",
    "see plans": "plan", "add credits": "plan", upgrade: "plan", "connect orcid": "connectors", "sign in with orcid": "connectors", "import publications": "vault",
    "upload one paper": "vault", "track a submission": "papers", verify: "venue", "check a conference first": "venue", "run a check": "venue", "add draft": "polish", "open vault": "vault",
  },
  organize: {
    "open letterhead": "letter", "review waivers": "abstracts", "preview the page": "conference-page", "open the conference page": "conference-page", "open requests": "requests",
    "see plans": "plan", "connect email": "connectors", "connect ga4": "connectors", "run checks": "connectors", "invite reviewers": "reviewers", "open the call": "edition-settings",
    "set dates": "edition-settings", "set up registration": "registrations", "new message": "messages", rehearse: "stage", "open virtual stage": "stage", "add speaker": "people", "go to decisions": "abstracts", "see the schedule": "edition-settings", "new series": "series",
  },
  review: { "read the guidelines": "guidelines", "set my availability": "invitations", "open assignments": "assignments", "suggest from orcid": "profile", "see plans": "plan", "sign in with orcid": "connectors", "connect orcid": "connectors", "see invitations": "invitations", declare: "conflicts" },
};

function useActionGo(label: string | undefined, go: string | undefined): (() => void) | undefined {
  const navigate = useNavigate();
  const params = useParams({ strict: false }) as { space?: string };
  const space = params.space ?? "research";
  const page = go ?? (label ? ACTION_PAGES[space]?.[label.toLowerCase()] : undefined);
  if (space === "organize" && label === "New conference") return () => openNewConference();
  if (!page) return undefined;
  return () => void navigate({ to: "/$space/$page", params: { space, page } });
}

function LockedBody({ reason, action, go }: { reason: string; action: string; go?: string }) {
  const toPage = useActionGo(action, go ?? (action === "See plans" ? "plan" : undefined));
  // A Gold-only widget: the one-tap Gold sheet instead of the plan page (17 Dec 2026).
  const onGo = action === "See plans" && !go ? () => openGold() : toPage;
  return (
    <div className="flex h-full min-h-36 flex-col items-start justify-center gap-3 py-2">
      <span className="grid size-9 place-items-center rounded-lg bg-brand-wash text-brand">
        <Lock className="size-[18px]" />
      </span>
      <div>
        <p className="text-[13px] font-medium text-ink">{reason}</p>
        <p className="mt-0.5 max-w-sm text-xs leading-relaxed text-ink-3">Nothing is hidden behind a blur: this widget fills in once you have access.</p>
      </div>
      <Button size="sm" variant="outline" onClick={onGo}>
        {action}
      </Button>
    </div>
  );
}

/** Skeletons in the shape of the content they stand in for. */
export function WidgetSkeleton({ shape }: { shape: SkeletonShape }) {
  if (shape === "briefing") return (
    <div className="grid gap-4 pt-1 @xl:grid-cols-[1fr_2fr] @xl:items-center">
      <div className="flex items-center gap-2"><Skeleton shape="block" width={40} height={40}/><Skeleton width="60%"/></div>
      <div className="grid gap-3">
        <Skeleton shape="block" width="100%" height={36}/>
        {[80,64,76].map(w=><div key={w} className="flex items-center gap-3"><Skeleton shape="block" width={32} height={32}/><Skeleton width={w+"%"}/></div>)}
        <Skeleton shape="block" width="100%" height={40}/>
      </div>
    </div>
  );
  if (shape==="conference" || shape==="stories") return <div className="grid gap-3 overflow-hidden">
    <Skeleton width="66%"/>
    <Skeleton shape="block" width="100%" height={32}/>
    {shape==="conference"?<div className="flex gap-3">{[1,2,3,4].map(i=><div key={i} className="grid w-52 shrink-0 gap-3 rounded-xl border border-line pb-4"><Skeleton shape="block" width="100%" height={64}/><Skeleton width="54%"/><Skeleton width="90%"/><Skeleton width="70%"/></div>)}</div>:<><Skeleton shape="block" width="100%" height={208}/><Skeleton shape="block" width="100%" height={36}/></>}
  </div>;
  if (shape === "metric")
    return (
      <div className="flex flex-col gap-3 pt-1">
        <Skeleton shape="block" width={96} height={30} />
        <Skeleton width="60%" />
        <Skeleton shape="block" width="100%" height={56} />
      </div>
    );
  if (shape === "chart")
    return (
      <div className="flex flex-col gap-3 pt-1">
        <div className="flex gap-2">
          <Skeleton shape="block" width={64} height={22} />
          <Skeleton shape="block" width={64} height={22} />
          <Skeleton shape="block" width={64} height={22} />
        </div>
        <div className="flex h-28 items-end gap-1.5">
          {[40, 62, 48, 75, 58, 88, 70, 95, 66, 80].map((h, i) => (
            <Skeleton key={i} shape="block" width="100%" height={`${h}%`} />
          ))}
        </div>
      </div>
    );
  if (shape === "ring")
    return (
      <div className="flex flex-col gap-3 pt-1">
        <div className="flex items-center gap-4">
          <Skeleton shape="circle" width={60} height={60} />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton width="70%" />
            <Skeleton width="90%" />
          </div>
        </div>
        <Skeleton width="100%" />
        <Skeleton width="85%" />
        <Skeleton width="92%" />
      </div>
    );
  if (shape === "table")
    return (
      <div className="flex flex-col gap-2.5 pt-1">
        <div className="flex gap-3">
          <Skeleton width="40%" />
          <Skeleton width="20%" />
          <Skeleton width="20%" />
        </div>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-3">
            <Skeleton width="40%" />
            <Skeleton shape="block" width="20%" height={8} />
            <Skeleton width="20%" />
          </div>
        ))}
      </div>
    );
  if (shape === "hero")
    return (
      // The briefing card (13 Dec 2026): the bot and greeting, today's line, the ask box.
      <div className="flex flex-col gap-3 pt-1">
        <div className="flex items-center gap-3">
          <Skeleton shape="block" width={40} height={40} />
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton shape="block" width="60%" height={14} />
            <Skeleton shape="block" width="40%" height={10} />
          </div>
        </div>
        <Skeleton shape="block" width="100%" height={40} />
        <Skeleton shape="block" width="100%" height={40} />
      </div>
    );
  if (shape === "tiles")
    return (
      <div className="grid grid-cols-3 gap-2 pt-1">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} shape="block" width="100%" height={64} />
        ))}
      </div>
    );
  return (
    <div className="flex flex-col gap-3.5 pt-1">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex items-center gap-3">
          <Skeleton shape="block" width={36} height={36} />
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton width={`${80 - i * 8}%`} />
            <Skeleton width={`${50 - i * 4}%`} />
          </div>
        </div>
      ))}
    </div>
  );
}

/* ── Status language ──────────────────────────────────────── */

export type Verdict = "verified" | "caution" | "risk" | "pending";

const VERDICT: Record<Verdict, { label: string; cls: string; dot: string }> = {
  verified: { label: "Verified", cls: "bg-ok-wash text-ok", dot: "bg-ok" },
  caution: { label: "Caution", cls: "bg-warn-wash text-warn", dot: "bg-warn" },
  risk: { label: "High risk", cls: "bg-bad-wash text-bad", dot: "bg-bad" },
  pending: { label: "Checking", cls: "bg-sunken text-ink-2", dot: "bg-ink-3 animate-pulse" },
};

export function VerdictPill({ verdict, label, className }: { verdict: Verdict; label?: string; className?: string }) {
  const v = VERDICT[verdict];
  return (
    <span className={cn("inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium", v.cls, className)}>
      <span className={cn("size-1.5 rounded-full", v.dot)} />
      {label ?? v.label}
    </span>
  );
}

export type Stance = "supporting" | "mixed" | "contrasting" | "mentioning";

export const STANCE: Record<Stance, { label: string; bar: string; text: string; wash: string }> = {
  supporting: { label: "Supporting", bar: "bg-ok", text: "text-ok", wash: "bg-ok-wash" },
  mixed: { label: "Mixed", bar: "bg-warn", text: "text-warn", wash: "bg-warn-wash" },
  contrasting: { label: "Contrasting", bar: "bg-bad", text: "text-bad", wash: "bg-bad-wash" },
  mentioning: { label: "Mentioning", bar: "bg-ink-3", text: "text-ink-2", wash: "bg-sunken" },
};

/** A horizontal bar split into parts, each with its own colour. */
export function SplitBar({ parts, className }: { parts: { value: number; className: string; label: string }[]; className?: string }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  return (
    <div className={cn("flex h-2 w-full gap-0.5 overflow-hidden rounded-full", className)} role="img" aria-label={parts.map((p) => `${p.label} ${p.value}`).join(", ")}>
      {parts.map((p) =>
        p.value > 0 ? <span key={p.label} className={cn("h-full first:rounded-l-full last:rounded-r-full", p.className)} style={{ width: `${(p.value / total) * 100}%` }} /> : null,
      )}
    </div>
  );
}

export function Meter({ value, max = 100, tone = "brand", className }: { value: number; max?: number; tone?: "brand" | "ok" | "warn" | "bad" | "ink"; className?: string }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const bar = { brand: "bg-brand", ok: "bg-ok", warn: "bg-warn", bad: "bg-bad", ink: "bg-ink" }[tone];
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-sunken", className)}>
      <div className={cn("h-full rounded-full transition-[width] duration-700", bar)} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Source({ children }: { children: ReactNode }) {
  return <span className="font-mono text-[11px] text-ink-3">{children}</span>;
}

export function Tag({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("inline-flex h-5 shrink-0 items-center rounded-md bg-sunken px-1.5 text-[11px] font-medium text-ink-2", className)}>{children}</span>;
}

/** A small ring for a single 0..100 figure. */
export function Ring({ value, size = 56, stroke = 5, tone = "brand", children }: { value: number; size?: number; stroke?: number; tone?: "brand" | "ok" | "warn" | "bad"; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const color = { brand: "var(--brand)", ok: "var(--ok)", warn: "var(--warn)", bad: "var(--bad)" }[tone];
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--sunken)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - value / 100)}
          style={{ transition: "stroke-dashoffset 900ms cubic-bezier(.16,1,.3,1)" }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

export function SampleNote() {
  return <Source>sample data</Source>;
}

/** A list row used across widgets: leading mark, two lines, trailing slot. */
export function Row({ lead, title, sub, trail, className }: { lead?: ReactNode; title: ReactNode; sub?: ReactNode; trail?: ReactNode; className?: string }) {
  return (
    <li className={cn("flex items-center gap-3 rounded-lg px-1 py-2 hover:bg-sunken/60", className)}>
      {lead}
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium text-ink">{title}</p>
        {sub && <p className="truncate text-xs text-ink-3">{sub}</p>}
      </div>
      {trail}
    </li>
  );
}

/** A small segmented switch (coss segmented control) driven by a value. */
export function Seg<T extends string>({ value, onChange, options, size = "sm", className }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; size?: "sm" | "default"; className?: string }) {
  return (
    <div className={cn("min-w-0 max-w-full overflow-x-auto [scrollbar-width:none]", className)}>
      <SegmentedControl size={size}>
        {options.map((o) => (
          <SegmentedControlItem key={o.value} aria-pressed={value === o.value} data-pressed={value === o.value ? "" : undefined} onClick={() => onChange(o.value)}>
            {o.label}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
    </div>
  );
}
