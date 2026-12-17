/**
 * Inbox, the researcher's (/research/inbox): everything addressed to you, from
 * three senders. Conference organizers (decisions, changes asked, review
 * invitations, certificates, announcements), the ScholarVault team
 * (maintenance, policy), and the system on your behalf (a saved call closing,
 * a check finished). The bell in the top bar shows the same notices.
 *
 *   views     Needs you (anything waiting on you, soonest due first), All,
 *             Conferences, ScholarVault, Done. Counts roll; the pill slides.
 *   list      grouped Today, Yesterday, This week, Earlier. Unread is bold
 *             with a dot; due dates turn amber at three days. Hover a row
 *             for Done and read or unread.
 *   reader    the notice with its context in place: the changes asked and
 *             how many you've ticked, the certificate itself, the review
 *             invitation with Accept or Decline. Done files it, with Undo;
 *             Snooze brings it back later; read state follows you.
 *   keys      j and k move, Enter opens its page, e marks it done, u flips
 *             read, s snoozes until tomorrow.
 *   phone     the list, then the notice full width with a back arrow.
 *
 * Data: the sample store (src/app/flow/store.ts), whose notices map to
 * production's conference_notifications rows; see Notice there.
 */
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import { AlarmClock, ArrowLeft, ArrowRight, Award, BellRing, CalendarClock, Check, CheckCheck, CircleCheck, ClipboardList, FileText, Mail, MailOpen, Megaphone, ScanSearch, Search, Undo2, Wrench, X } from "lucide-react";
import { DropdownMenu } from "@/components/hairline/dropdown-menu";
import { EmptyState } from "@/components/hairline/empty-state";
import { NumberRoll } from "@/components/hairline/number-roll";
import { RelativeTime } from "@/components/hairline/relative-time";
import { toast } from "@/components/hairline/toast-stack";
import { LogoMark } from "@/components/brand/logo";
import { Hint, HintGroup, InfoTip } from "@/components/hint";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useDemo } from "@/app/demo";
import { useViewer } from "@/app/conference/viewer";
import { credentialsFor } from "@/app/public/records";
import { MiniCertificate } from "@/app/flow/MyCertificates";
import { cue } from "@/app/flow/sound";
import { markDone as sampleDone, restore as sampleRestore, setRead as sampleRead, snooze as sampleSnooze, useFlow, type Notice, type NoticeKind } from "@/app/flow/store";
import { useRealInbox } from "@/app/real/researcher-inbox";
import { useMyCertificates } from "@/app/api";

type Ops = { markDone: (ids: string[]) => void; restore: (ids: string[]) => void; setRead: (ids: string[], read: boolean) => void; snooze: (ids: string[], until: string) => void };
const SAMPLE_OPS: Ops = { markDone: sampleDone, restore: sampleRestore, setRead: sampleRead, snooze: sampleSnooze };
/** The four actions: the sample store with Demo data on, the real inbox with it off. */
const OpsContext = createContext<Ops>(SAMPLE_OPS);

type View = "action" | "all" | "conferences" | "scholarvault" | "done";
const VIEWS: { id: View; label: string }[] = [
  { id: "action", label: "Needs you" },
  { id: "all", label: "All" },
  { id: "conferences", label: "Conferences" },
  { id: "scholarvault", label: "ScholarVault" },
  { id: "done", label: "Done" },
];
const EASE = [0.16, 1, 0.3, 1] as const;
const DAY = 86_400_000;

const KIND_ICON: Record<NoticeKind, ReactNode> = {
  paper: <FileText />,
  certificate: <Award />,
  payment: <CircleCheck />,
  review: <ClipboardList />,
  conference: <Megaphone />,
  deadline: <CalendarClock />,
  check: <ScanSearch />,
  platform: <Wrench />,
};

const daysUntil = (due: string) => Math.ceil((new Date(`${due}T23:59:00+05:30`).getTime() - Date.now()) / DAY);
const dueLabel = (due: string) => {
  const d = daysUntil(due);
  return d < 0 ? "overdue" : d === 0 ? "due today" : d === 1 ? "due tomorrow" : `due in ${d} days`;
};
const tomorrowNine = () => {
  const t = new Date(Date.now() + DAY);
  t.setHours(9, 0, 0, 0);
  return t.toISOString();
};

function bucket(at: string) {
  const d = new Date(at);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const t = d.getTime();
  if (t >= today.getTime()) return "Today";
  if (t >= today.getTime() - DAY) return "Yesterday";
  if (t >= today.getTime() - 6 * DAY) return "This week";
  return "Earlier";
}

export function ResearcherInbox() {
  const [demo] = useDemo();
  const flow = useFlow();
  const navigate = useNavigate();
  const [view, setView] = useState<View>("action");
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);

  // Demo off: conference_notifications in the same Notice shape; Done and Snooze kept on this device.
  const real = useRealInbox();
  const ops: Ops = demo ? SAMPLE_OPS : real;
  const { markDone, restore, setRead, snooze } = ops;
  const now = Date.now();
  const mine = useMemo(() => (demo ? flow.inbox.filter((n) => n.side === "author") : real.notices), [flow.inbox, demo, real.notices]);
  const live = mine.filter((n) => !n.archived && !(n.snoozed && new Date(n.snoozed).getTime() > now));
  const inView = (v: View) =>
    v === "done"
      ? mine.filter((n) => n.archived)
      : v === "action"
        ? live.filter((n) => n.action)
        : v === "conferences"
          ? live.filter((n) => (n.source ?? "organizer") === "organizer")
          : v === "scholarvault"
            ? live.filter((n) => n.source === "scholarvault" || n.source === "system")
            : live;
  const needle = q.trim().toLowerCase();
  const list = inView(view)
    .filter((n) => !needle || `${n.title} ${n.body ?? ""} ${n.from ?? ""} ${n.ref ?? ""}`.toLowerCase().includes(needle))
    .sort((a, b) => (view === "action" ? (a.due ?? "9999").localeCompare(b.due ?? "9999") : b.at.localeCompare(a.at)));
  const open = openId ? mine.find((n) => n.id === openId) ?? null : null;
  const unread = live.filter((n) => !n.read).length;

  const select = (n: Notice | null) => {
    setOpenId(n?.id ?? null);
    if (n && !n.read) setRead([n.id], true);
  };
  const done = (n: Notice) => {
    const i = list.findIndex((x) => x.id === n.id);
    markDone([n.id]);
    cue("sent");
    if (openId === n.id) setOpenId(list[i + 1]?.id ?? list[i - 1]?.id ?? null);
    toast("Marked done", { description: n.title, action: { label: "Undo", onClick: () => restore([n.id]) } });
  };
  const later = (n: Notice, until: string, label: string) => {
    snooze([n.id], until);
    if (openId === n.id) setOpenId(null);
    toast(`Snoozed until ${label}`, { description: n.title, action: { label: "Undo", onClick: () => restore([n.id]) } });
  };

  // Keyboard: j/k, Enter, e, u, s. Not while typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable || document.querySelector("[role=dialog],[role=menu]")) return;
      const i = list.findIndex((n) => n.id === openId);
      if (e.key === "j" || e.key === "k") {
        e.preventDefault();
        const next = list[Math.max(0, Math.min(list.length - 1, i + (e.key === "j" ? 1 : -1)))] ?? list[0];
        if (next) select(next);
        listRef.current?.querySelector(`[data-id="${next?.id}"]`)?.scrollIntoView({ block: "nearest" });
      } else if (open && e.key === "e" && !open.archived) done(open);
      else if (open && e.key === "u") setRead([open.id], !open.read);
      else if (open && e.key === "s") later(open, tomorrowNine(), "tomorrow, 9 am");
      else if (open && e.key === "Enter" && open.href) {
        if (/^https?:/.test(open.href)) window.open(open.href, "_blank", "noopener");
        else void navigate({ to: open.href });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!demo && (!real.live || (!real.loading && mine.length === 0)))
    return (
      <div className="rounded-2xl border border-line bg-surface py-6 shadow-card">
        <EmptyState scene="inbox" title="Your inbox is empty" description="Decisions on your papers, changes organizers ask for, certificates, review invitations and notes from the ScholarVault team arrive here." />
      </div>
    );

  return (
    <OpsContext.Provider value={ops}>
    <div className="@container flex h-[calc(100dvh-7.5rem)] min-h-[520px] flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card max-md:h-[calc(100dvh-10rem)]">
      <div className="grid min-h-0 flex-1 grid-cols-1 @4xl:grid-cols-[minmax(320px,400px)_1fr]">
        {/* the list */}
        <section className={cn("flex min-h-0 flex-col border-line @4xl:border-r", open && "@max-4xl:hidden")} aria-label="Notices">
          <div className="flex flex-col gap-2 border-b border-line p-3">
            <div className="flex items-center gap-2">
              <p className="text-sm font-semibold text-ink">
                <NumberRoll value={unread} className="num" /> unread
              </p>
              <InfoTip>
                From conference organizers, the ScholarVault team, and the system on your behalf. Keys: <b>j</b>/<b>k</b> move, <b>Enter</b> opens, <b>e</b> done, <b>u</b> read or unread, <b>s</b> snooze.
              </InfoTip>
              <HintGroup>
                <span className="ml-auto" />
                <Hint label="Mark every notice here as read">
                  <Button size="icon-sm" variant="ghost" aria-label="Mark all read" disabled={!list.some((n) => !n.read)} onClick={() => (setRead(list.map((n) => n.id), true), toast("All marked read"))}>
                    <CheckCheck />
                  </Button>
                </Hint>
              </HintGroup>
            </div>
            <div className="-mx-1 flex gap-0.5 overflow-x-auto px-1 [scrollbar-width:none]">
              {VIEWS.map((v) => {
                const n = inView(v.id).length;
                return (
                  <button key={v.id} type="button" aria-pressed={view === v.id} onClick={() => (setView(v.id), setOpenId(null))} className={cn("relative inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2 text-[11.5px] transition-colors pointer-coarse:h-11 pointer-coarse:min-w-11 pointer-coarse:justify-center", view === v.id ? "text-paper" : "text-ink-2 hover:bg-sunken")}>
                    {view === v.id && <motion.span layoutId="inbox-view" className="absolute inset-0 rounded-full bg-ink" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                    <span className="relative">{v.label}</span>
                    {v.id !== "done" && n > 0 && <span className={cn("num relative text-[10.5px]", view === v.id ? "text-paper/70" : v.id === "action" ? "font-semibold text-warn" : "text-ink-3")}>{n}</span>}
                  </button>
                );
              })}
            </div>
            <label className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 z-10 size-3.5 -translate-y-1/2 text-ink-3" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search notices" aria-label="Search notices" className="h-8 pl-8 text-xs" />
            </label>
          </div>

          {!list.length ? (
            <div className="grid flex-1 place-items-center p-4">
              <EmptyState
                scene={needle ? "search" : "done"}
                title={needle ? "Nothing matches" : view === "action" ? "Nothing needs you" : view === "done" ? "Nothing done yet" : "All clear"}
                description={needle ? "Try another word." : view === "action" ? "When an organizer asks for something, or a deadline you saved is close, it waits here." : view === "done" ? "Notices you mark done are kept here." : "New notices arrive here."}
                secondaryAction={needle ? { label: "Clear search", onAction: () => setQ("") } : undefined}
              />
            </div>
          ) : (
            <ul ref={listRef} className="min-h-0 flex-1 overflow-y-auto">
              {list.map((n, i) => {
                const head = view !== "action" && (i === 0 || bucket(list[i - 1].at) !== bucket(n.at)) ? bucket(n.at) : null;
                return (
                  <li key={n.id} data-id={n.id}>
                    {head && <p className="sticky top-0 z-[1] border-b border-line bg-surface/95 px-3 py-1.5 text-[10.5px] font-medium uppercase tracking-wide text-ink-3 backdrop-blur">{head}</p>}
                    <Row n={n} active={n.id === openId} onOpen={() => select(n)} onDone={() => done(n)} />
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* the reader */}
        <section className={cn("min-h-0 flex-col bg-paper/40", open ? "flex" : "hidden @4xl:flex")} aria-label="Notice">
          <AnimatePresence mode="wait" initial={false}>
            {open ? (
              <motion.div key={open.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.22, ease: EASE }} className="flex min-h-0 flex-1 flex-col">
                <Reader n={open} onBack={() => setOpenId(null)} onDone={() => done(open)} onLater={(until, label) => later(open, until, label)} />
              </motion.div>
            ) : (
              <motion.div key="none" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="grid flex-1 place-items-center p-6 text-center">
                <div className="max-w-xs">
                  <span className="mx-auto grid size-11 place-items-center rounded-2xl bg-sunken text-ink-3">
                    <MailOpen className="size-5" />
                  </span>
                  <p className="mt-3 text-sm font-medium text-ink">Pick a notice</p>
                  <p className="mt-1 text-xs leading-relaxed text-ink-3">
                    Or press <Kbd>j</Kbd> to start at the top. <Kbd>e</Kbd> marks it done, <Kbd>s</Kbd> snoozes it until tomorrow.
                  </p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      </div>
    </div>
    </OpsContext.Provider>
  );
}

function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="mx-0.5 inline-grid h-5 min-w-5 place-items-center rounded border border-line bg-surface px-1 font-sans text-[10.5px] text-ink-2">{children}</kbd>;
}

/** Who it's from, as a mark: the conference's initials, our logo, or what the system did. */
function SenderMark({ n, size = "sm" }: { n: Notice; size?: "sm" | "md" }) {
  const box = size === "md" ? "size-10 rounded-xl" : "size-9 rounded-lg";
  if (n.source === "scholarvault")
    return (
      <span className={cn("grid shrink-0 place-items-center overflow-hidden bg-surface ring-1 ring-line", box)}>
        <LogoMark size={size === "md" ? 30 : 24} />
      </span>
    );
  if (n.source === "system")
    return <span className={cn("grid shrink-0 place-items-center bg-sunken text-ink-2 [&_svg]:size-4", box)}>{KIND_ICON[n.kind ?? "check"]}</span>;
  const initials = (n.from ?? "?").split(/\s+/)[0].slice(0, 4).toUpperCase();
  return (
    <span className={cn("relative grid shrink-0 place-items-center border border-brand/25 bg-brand-wash font-bold text-brand-ink", box, size === "md" ? "text-[11px]" : "text-[8.5px] tracking-[-0.02em]")}>
      {initials}
      <span className="absolute -bottom-1 -right-1 grid size-4 place-items-center rounded-full bg-surface text-ink-2 ring-1 ring-line [&_svg]:size-2.5">{KIND_ICON[n.kind ?? "conference"]}</span>
    </span>
  );
}

function DueChip({ due }: { due: string }) {
  const d = daysUntil(due);
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10.5px] font-medium", d <= 3 ? "bg-warn-wash text-warn" : "bg-sunken text-ink-2")}>
      <AlarmClock className="size-2.5" /> {dueLabel(due)}
    </span>
  );
}

function Row({ n, active, onOpen, onDone }: { n: Notice; active: boolean; onOpen: () => void; onDone: () => void }) {
  const { setRead } = useContext(OpsContext);
  return (
    <div className={cn("group relative flex gap-3 border-b border-line px-3 py-3 transition-colors", active ? "bg-sunken" : "hover:bg-paper")}>
      {active && <motion.span layoutId="inbox-active" className="absolute inset-y-0 left-0 w-0.5 bg-ink" />}
      <button type="button" onClick={onOpen} className="absolute inset-0 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50" aria-label={`${n.read ? "" : "Unread: "}${n.title}`} />
      <SenderMark n={n} />
      <div className="pointer-events-none min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <p className={cn("min-w-0 flex-1 truncate text-[11.5px]", n.read ? "text-ink-3" : "font-medium text-ink-2")}>{n.from ?? "ScholarVault"}</p>
          <RelativeTime date={n.at} className="shrink-0 text-[10.5px] text-ink-3 group-hover:opacity-0" />
        </div>
        <p className={cn("mt-0.5 line-clamp-2 text-[13px] leading-snug", n.read ? "text-ink-2" : "font-semibold text-ink")}>{n.title}</p>
        {n.body && <p className="mt-0.5 truncate text-[11.5px] text-ink-3">{n.body}</p>}
        {(n.due && n.action) || n.archived ? (
          <div className="mt-1.5 flex gap-1.5">
            {n.due && n.action && !n.archived && <DueChip due={n.due} />}
            {n.archived && (
              <span className="inline-flex items-center gap-1 text-[10.5px] text-ink-3">
                <Check className="size-2.5" /> Done
              </span>
            )}
          </div>
        ) : null}
      </div>
      {!n.read && <span aria-hidden className="absolute right-3 top-[38px] size-2 rounded-full bg-brand" />}
      {!n.archived && (
        <HintGroup>
          <div className="absolute right-2 top-2 hidden gap-0.5 rounded-lg border border-line bg-surface p-0.5 shadow-sm group-hover:flex group-focus-within:flex">
            <Hint label="Done (e)">
              <button type="button" onClick={onDone} aria-label="Mark done" className="grid size-6 place-items-center rounded-md text-ink-2 hover:bg-sunken">
                <Check className="size-3.5" />
              </button>
            </Hint>
            <Hint label={n.read ? "Mark unread (u)" : "Mark read (u)"}>
              <button type="button" onClick={() => setRead([n.id], !n.read)} aria-label={n.read ? "Mark unread" : "Mark read"} className="grid size-6 place-items-center rounded-md text-ink-2 hover:bg-sunken">
                {n.read ? <Mail className="size-3.5" /> : <MailOpen className="size-3.5" />}
              </button>
            </Hint>
          </div>
        </HintGroup>
      )}
    </div>
  );
}

/* ── the reader ──────────────────────────────────────────── */

function Reader({ n, onBack, onDone, onLater }: { n: Notice; onBack: () => void; onDone: () => void; onLater: (until: string, label: string) => void }) {
  const navigate = useNavigate();
  const { setRead, restore } = useContext(OpsContext);
  const [demo] = useDemo();
  const sender = n.source === "scholarvault" ? "The ScholarVault team" : n.source === "system" ? "ScholarVault, on your behalf" : `${n.from ?? "Conference"} organizers`;
  const laterAt = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-1 border-b border-line px-2 py-2 sm:px-3">
        <Button size="icon-sm" variant="ghost" aria-label="Back to the list" onClick={onBack} className="@4xl:hidden">
          <ArrowLeft />
        </Button>
        <HintGroup>
          {!n.archived ? (
            <Hint label="Handled: file it under Done (e)">
              <Button size="sm" variant="outline" onClick={onDone}>
                <Check /> Done
              </Button>
            </Hint>
          ) : (
            <Hint label="Back to the inbox">
              <Button size="sm" variant="outline" onClick={() => restore([n.id])}>
                <Undo2 /> Move back
              </Button>
            </Hint>
          )}
          {!n.archived && (
            <DropdownMenu
              label="Snooze"
              items={[
                { id: "3h", label: "In 3 hours", onSelect: () => onLater(laterAt(3), "in 3 hours") },
                { id: "tmr", label: "Tomorrow, 9 am", shortcut: "S", onSelect: () => onLater(tomorrowNine(), "tomorrow, 9 am") },
                { id: "week", label: "Next week", onSelect: () => onLater(laterAt(24 * 7), "next week") },
              ]}
              trigger={
                <Button size="sm" variant="ghost">
                  <AlarmClock /> Snooze
                </Button>
              }
            />
          )}
          <span className="ml-auto" />
          <Hint label={n.read ? "Mark unread (u)" : "Mark read (u)"}>
            <Button size="icon-sm" variant="ghost" aria-label={n.read ? "Mark unread" : "Mark read"} onClick={() => setRead([n.id], !n.read)}>
              {n.read ? <Mail /> : <MailOpen />}
            </Button>
          </Hint>
        </HintGroup>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="mx-auto max-w-2xl">
          <div className="flex items-center gap-3">
            <SenderMark n={n} size="md" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium text-ink">{sender}</p>
              <p className="text-[11.5px] text-ink-3">
                <RelativeTime date={n.at} /> · {new Date(n.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
              </p>
            </div>
            {n.due && n.action && !n.archived && <DueChip due={n.due} />}
          </div>
          <h2 className="mt-4 text-xl font-semibold leading-snug tracking-tight text-ink">{n.title}</h2>
          {n.body && <p className="mt-2 text-[14px] leading-relaxed text-ink-2">{n.body}</p>}
          <div className="mt-5">
            <Context n={n} onDone={onDone} />
          </div>
          {n.href && (
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <Button onClick={() => (/^https?:/.test(n.href!) ? void window.open(n.href!, "_blank", "noopener") : navigate({ to: n.href! }))}>
                {openLabel(n.kind)} <ArrowRight />
              </Button>
              <span className="text-[11px] text-ink-3 max-md:hidden">
                or press <Kbd>Enter</Kbd>
              </span>
            </div>
          )}
          {n.source === "scholarvault" && <p className="mt-6 border-t border-line pt-3 text-[11.5px] text-ink-3">Sent to everyone using ScholarVault.{demo ? " Sample notice." : ""}</p>}
        </div>
      </div>
    </div>
  );
}

function openLabel(kind?: NoticeKind) {
  switch (kind) {
    case "paper":
      return "Open your paper";
    case "certificate":
      return "Open your certificates";
    case "review":
      return "Open in Review";
    case "conference":
      return "Open the conference page";
    case "deadline":
      return "Open My conferences";
    case "check":
      return "Open the report";
    default:
      return "Open";
  }
}

/** What the notice is about, shown in place so most of them need no click. */
function Context({ n, onDone }: { n: Notice; onDone: () => void }) {
  const flow = useFlow();
  const [demo] = useDemo();
  const v = useViewer();
  const realCerts = useMyCertificates();
  if (n.kind === "paper" && n.ref) {
    const p = flow.papers[n.ref];
    const notes = p?.status === "changes" ? p.ask?.notes ?? [] : [];
    if (!notes.length) return null;
    const ticked = notes.filter((x) => x.done).length;
    return (
      <div className="rounded-xl border border-line bg-surface p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-ink">What they asked</p>
          <span className="num text-[11px] text-ink-3">
            {ticked} of {notes.length} ticked
          </span>
        </div>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-sunken">
          <motion.div className="h-full rounded-full bg-ok" initial={{ width: 0 }} animate={{ width: `${(ticked / notes.length) * 100}%` }} transition={{ duration: 0.6, ease: EASE }} />
        </div>
        <ul className="mt-2.5 flex flex-col gap-1.5">
          {notes.map((x) => (
            <li key={x.id} className="flex items-start gap-2 text-[13px]">
              <span className={cn("mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border", x.done ? "border-ok bg-ok text-white" : "border-line-strong")}>{x.done && <Check className="size-2.5" />}</span>
              <span className={cn(x.done ? "text-ink-3 line-through" : "text-ink")}>{x.text}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2.5 text-[11.5px] text-ink-3">You tick them and send the new file on your paper's page. Sending it marks this done.</p>
      </div>
    );
  }
  if (n.kind === "certificate" && n.ref) {
    const c = (demo ? credentialsFor(v.email, demo) : realCerts.data?.items ?? []).find((x) => x.number === n.ref);
    if (!c) return null;
    return (
      <div className="flex items-center gap-4 rounded-xl border border-line bg-[radial-gradient(120%_90%_at_50%_0%,var(--color-paper),var(--color-sunken))] p-4">
        <MiniCertificate c={c} />
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-ink">{c.kind}</p>
          <p className="mt-0.5 text-xs text-ink-2">{c.for}</p>
          <p className="num mt-1.5 text-[11px] text-ink-3">{c.number}</p>
        </div>
      </div>
    );
  }
  // The sample's Accept / Decline; a real assignment is answered on its page in Review.
  if (n.kind === "review" && n.action && !n.archived && demo) return <ReviewAnswer onDone={onDone} />;
  if (n.kind === "deadline")
    return (
      <p className="flex items-center gap-2 rounded-xl border border-line bg-surface p-3 text-xs text-ink-2">
        <BellRing className="size-4 shrink-0 text-ink-3" /> You get these because you saved the call. Unsave it in My conferences to stop them.
      </p>
    );
  return null;
}

/** Accept or decline in place; a decline says why, in one tap. */
function ReviewAnswer({ onDone }: { onDone: () => void }) {
  const [declining, setDeclining] = useState(false);
  const decline = (why: string) => {
    toast("Declined", { description: `ICDS 2027 is told: “${why}”. Sample: nothing was sent.` });
    onDone();
  };
  return (
    <div className="rounded-xl border border-line bg-surface p-3">
      <p className="text-xs font-medium text-ink">Your answer</p>
      <p className="mt-0.5 text-[11.5px] text-ink-3">Accepting puts the paper in your Review workspace. You see the abstract first, and can still say you have a conflict.</p>
      <AnimatePresence mode="wait" initial={false}>
        {!declining ? (
          <motion.div key="ask" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-2.5 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => (toast.success("Accepted", { description: "It's in Review → Assignments. Sample: nothing was sent." }), cue("sent"), onDone())}>
              <Check /> Accept
            </Button>
            <Button size="sm" variant="outline" onClick={() => setDeclining(true)}>
              <X /> Decline
            </Button>
          </motion.div>
        ) : (
          <motion.div key="why" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-2.5 flex flex-wrap gap-1.5">
            {["No time before 2 Jan", "Outside my area", "I have a conflict"].map((w) => (
              <button key={w} type="button" onClick={() => decline(w)} className="rounded-full border border-line px-3 py-1 text-xs text-ink-2 hover:bg-sunken">
                {w}
              </button>
            ))}
            <button type="button" onClick={() => setDeclining(false)} className="px-2 text-xs text-ink-3 hover:text-ink">
              Back
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
