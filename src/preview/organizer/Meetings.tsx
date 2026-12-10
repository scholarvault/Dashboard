/**
 * Meetings on the Virtual Stage (Cloudflare RealtimeKit), not tied to a
 * conference. Rethought rather than restyled:
 *  - the meeting that is live now is the one thing that matters, so it is
 *    a card of its own with a running clock and Rejoin;
 *  - upcoming meetings read like a diary: date tile, time, who, how soon;
 *  - rare actions (end for everyone, reschedule, cancel, delete) live in a
 *    menu, and destructive ones can be undone for a few seconds instead of
 *    asking "are you sure" first.
 * New meetings start in MeetingComposer.
 */
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Check, Copy, MoreHorizontal, Plus, Radio } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { cn } from "@/lib/utils";
import { toast } from "@/components/hairline/toast-stack";
import { MeetingComposer, type CreatedMeeting } from "./MeetingComposer";

type Meeting = { id: string; name: string; path: string; state: "live" | "scheduled" | "ended"; start: Date; mins: number; people: string[] };

const NOW = new Date(2026, 11, 5, 15, 12);
const START: Meeting[] = [
  { id: "demo", name: "Demo", path: "/meet/demo", state: "live", start: new Date(NOW.getTime() - 4 * 60000), mins: 30, people: ["SR"] },
  { id: "thesis", name: "Thesis committee check-in", path: "/meet/thesis-committee", state: "scheduled", start: new Date(2026, 11, 10, 16, 0), mins: 30, people: ["AR", "PI", "SK"] },
  { id: "speakers", name: "Keynote speakers walk-through", path: "/meet/keynote-walkthrough", state: "scheduled", start: new Date(2026, 11, 14, 11, 0), mins: 45, people: ["MT", "AR"] },
  { id: "calib", name: "Reviewer calibration", path: "/meet/reviewer-calibration", state: "ended", start: new Date(2026, 11, 2, 17, 0), mins: 48, people: ["PI", "AR", "MT", "SK", "+5"] },
];

export function MeetingsPanel() {
  const [list, setList] = useState(START);
  // The app's shared toast: bottom right on desktop, just above the dock on phones, one line wide.
  const act = (label: string, next: Meeting[]) => {
    const restore = list;
    setList(next);
    toast(label, { duration: 5000, action: { label: "Undo", onClick: () => setList(restore) } });
  };
  const live = list.filter((m) => m.state === "live");
  const next = list.filter((m) => m.state === "scheduled").sort((a, b) => +a.start - +b.start);
  const past = list.filter((m) => m.state === "ended");

  function add(c: CreatedMeeting) {
    const m: Meeting = { id: crypto.randomUUID(), name: c.name, path: c.path, state: c.start ? "scheduled" : "live", start: c.start ?? NOW, mins: c.mins, people: ["SR", ...c.guests.map((g) => g.name.replace(/^Dr\. /, "").slice(0, 2).toUpperCase())] };
    setList((l) => [m, ...l]);
  }

  return (
    <section className="relative flex flex-col gap-3">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold text-ink">Meetings</h3>
          <p className="text-xs text-ink-3">For everything that isn't a conference session: a viva, a committee, a call with the HOD.</p>
        </div>
        <MeetingComposer
          onCreate={add}
          trigger={
            <Button size="sm" className="rounded-full">
              <Plus /> New meeting
            </Button>
          }
        />
      </div>

      <AnimatePresence initial={false}>
        {live.map((m) => (
          <motion.div key={m.id} layout initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98 }}>
            <LiveCard m={m} onEnd={() => act(`Ended "${m.name}"`, list.map((x) => (x.id === m.id ? { ...x, state: "ended" } : x)))} onDelete={() => act(`Deleted "${m.name}"`, list.filter((x) => x.id !== m.id))} />
          </motion.div>
        ))}
      </AnimatePresence>

      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        <p className="border-b border-line px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-ink-3">Coming up</p>
        {next.length === 0 && <p className="px-4 py-6 text-center text-[13px] text-ink-3">Nothing booked. Type a time in New meeting to book one.</p>}
        <AnimatePresence initial={false}>
          {next.map((m) => (
            <motion.div key={m.id} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>
              <DiaryRow m={m} onCancel={() => act(`Cancelled "${m.name}". Guests will be told.`, list.filter((x) => x.id !== m.id))} />
            </motion.div>
          ))}
        </AnimatePresence>
        {past.length > 0 && (
          <>
            <p className="border-y border-line bg-paper px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-ink-3">Earlier</p>
            {past.map((m) => (
              <DiaryRow key={m.id} m={m} onCancel={() => act(`Deleted "${m.name}"`, list.filter((x) => x.id !== m.id))} />
            ))}
          </>
        )}
      </div>
    </section>
  );
}

function useElapsed(from: Date) {
  const [s, setS] = useState(Math.round((NOW.getTime() - from.getTime()) / 1000));
  useEffect(() => {
    const id = setInterval(() => setS((v) => v + 1), 1000);
    return () => clearInterval(id);
  }, []);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function LiveCard({ m, onEnd, onDelete }: { m: Meeting; onEnd: () => void; onDelete: () => void }) {
  const t = useElapsed(m.start);
  const [copied, setCopied] = useState(false);
  return (
    <div className="relative flex flex-wrap items-center gap-4 overflow-hidden rounded-2xl bg-[#161513] p-4 text-[#f1ede5]">
      <div className="absolute -left-16 -top-16 size-48 rounded-full bg-bad/25 blur-3xl" />
      <span className="relative grid size-11 place-items-center">
        <motion.span animate={{ scale: [1, 1.6], opacity: [0.5, 0] }} transition={{ duration: 1.6, repeat: Infinity }} className="absolute inset-0 rounded-full bg-bad" />
        <span className="relative grid size-11 place-items-center rounded-full bg-bad text-white">
          <Radio className="size-5" />
        </span>
      </span>
      <div className="relative min-w-0 flex-1">
        <p className="text-[11px] font-medium uppercase tracking-wider text-white/50">Live now</p>
        <p className="truncate text-base font-semibold">{m.name}</p>
        <p className="num text-xs text-white/55">
          {t} · {m.people.length} in the room · <span className="font-mono">{m.path}</span>
        </p>
      </div>
      <div className="relative flex items-center gap-1.5 pointer-coarse:gap-2">
        <button
          type="button"
          aria-label="Copy link"
          onClick={() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1300);
          }}
          className="tap relative grid size-9 place-items-center rounded-full bg-white/10 hover:bg-white/15"
        >
          {copied ? <Check className="size-4 text-[#7bd88f]" /> : <Copy className="size-4" />}
        </button>
        <Menu>
          <MenuTrigger render={<button type="button" aria-label="More" className="tap relative grid size-9 place-items-center rounded-full bg-white/10 hover:bg-white/15" />}>
            <MoreHorizontal className="size-4" />
          </MenuTrigger>
          <MenuPopup align="end">
            <MenuItem onClick={onEnd}>End for everyone</MenuItem>
            <MenuSeparator />
            <MenuItem variant="destructive" onClick={onDelete}>
              Delete meeting
            </MenuItem>
          </MenuPopup>
        </Menu>
        <Button className="rounded-full bg-[#f1ede5] text-[#161513] hover:bg-white">
          Rejoin <ArrowRight />
        </Button>
      </div>
    </div>
  );
}

function DiaryRow({ m, onCancel }: { m: Meeting; onCancel: () => void }) {
  const ended = m.state === "ended";
  const days = Math.round((new Date(m.start.getFullYear(), m.start.getMonth(), m.start.getDate()).getTime() - new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate()).getTime()) / 86400000);
  const [copied, setCopied] = useState(false);
  return (
    <div className={cn("group flex items-center gap-3 border-b border-line px-4 py-3 last:border-0 hover:bg-paper", ended && "opacity-70")}>
      <span className={cn("flex w-11 shrink-0 flex-col items-center rounded-lg py-1", ended ? "bg-sunken text-ink-3" : "bg-brand-wash text-brand-ink")}>
        <span className="text-[9px] font-semibold uppercase">{m.start.toLocaleDateString("en-IN", { weekday: "short" })}</span>
        <span className="num text-base font-semibold leading-none">{m.start.getDate()}</span>
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-semibold text-ink">{m.name}</p>
        <p className="num text-xs text-ink-3">
          {m.start.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false })} IST · {m.mins} min
        </p>
      </div>
      <span className="hidden -space-x-1.5 sm:flex">
        {m.people.slice(0, 4).map((p, i) => (
          <span key={i} className="grid size-6 place-items-center rounded-full bg-sunken text-[9px] font-semibold text-ink-2 ring-2 ring-surface">
            {p}
          </span>
        ))}
      </span>
      <span className={cn("w-20 text-right text-xs", ended ? "text-ink-3" : "font-medium text-ink")}>{ended ? "Ended" : days <= 1 ? "Tomorrow" : `In ${days} days`}</span>
      <div className="flex w-[68px] justify-end gap-0.5 opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:w-auto pointer-coarse:gap-2 pointer-coarse:opacity-100">
        {!ended && (
          <button
            type="button"
            aria-label="Copy link"
            onClick={() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1300);
            }}
            className="tap relative grid size-8 place-items-center rounded-full text-ink-2 hover:bg-sunken pointer-coarse:size-9"
          >
            {copied ? <Check className="size-4 text-ok" /> : <Copy className="size-4" />}
          </button>
        )}
        <Menu>
          <MenuTrigger render={<button type="button" aria-label="More" className="tap relative grid size-8 place-items-center rounded-full text-ink-2 hover:bg-sunken pointer-coarse:size-9" />}>
            <MoreHorizontal className="size-4" />
          </MenuTrigger>
          <MenuPopup align="end">
            {ended ? (
              <MenuItem variant="destructive" onClick={onCancel}>
                Delete
              </MenuItem>
            ) : (
              <>
                <MenuItem>Open the room early</MenuItem>
                <MenuItem>Reschedule</MenuItem>
                <MenuSeparator />
                <MenuItem variant="destructive" onClick={onCancel}>
                  Cancel and tell guests
                </MenuItem>
              </>
            )}
          </MenuPopup>
        </Menu>
      </div>
    </div>
  );
}
