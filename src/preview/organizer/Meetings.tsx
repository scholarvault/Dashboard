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
 *
 * Demo data on: the example meetings, nothing saved. Off: your meetings from stage_meetings (worker
 * /real/platform/stage), New meeting saves one, End / Cancel / Delete change its status (with Undo), Copy link
 * copies the real address and Rejoin / Open the room early open /meet/<room>.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Check, Copy, MoreHorizontal, Plus, Radio } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { cn } from "@/lib/utils";
import { toast } from "@/components/hairline/toast-stack";
import { MeetingComposer, type CreatedMeeting } from "./MeetingComposer";
import { RecordingArchiveLauncher } from "@/app/stage/host/RecordingPanel";
import { usePlatformPost, useStage, type StageMeetingRow } from "@/app/real/platform";
import { useMe,usePost } from "@/app/api";
import { useStageIntentScope } from "@/app/stage/prejoin-intent";
import { withStageWorkspace } from "@/app/stage/return-workspace";

type Meeting = { id: string; name: string; path: string; state: "live" | "scheduled" | "ended"; start: Date; mins: number; people: string[] };

const SAMPLE_NOW = new Date(2026, 11, 5, 15, 12);
/** The clock the rows count from: the sample day with samples, today otherwise (set by MeetingsPanel). */
let NOW = SAMPLE_NOW;

const initials = (name: string) =>
  name
    .replace(/^Dr\.? /, "")
    .split(/[\s.@]+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

/** A stage_meetings row in the panel's own shape. A booked meeting whose time has passed by its length counts as ended. */
function fromRow(r: StageMeetingRow, me: string): Meeting {
  const start = new Date(r.metadata?.start ?? r.created_at);
  const mins = r.metadata?.mins ?? 30;
  const over = r.status === "ended" || r.status === "cancelled" || (r.status === "scheduled" && start.getTime() + mins * 60000 < Date.now() - 6 * 3600000);
  return { id: r.id, name: r.name, path: `/meet/${r.room_key}`, state: over ? "ended" : r.status === "live" ? "live" : "scheduled", start, mins, people: [me, ...(r.metadata?.guests ?? []).map((g) => initials(g.name))] };
}
const START: Meeting[] = [
  { id: "demo", name: "Demo", path: "/meet/demo", state: "live", start: new Date(NOW.getTime() - 4 * 60000), mins: 30, people: ["SR"] },
  { id: "thesis", name: "Thesis committee check-in", path: "/meet/thesis-committee", state: "scheduled", start: new Date(2026, 11, 10, 16, 0), mins: 30, people: ["AR", "PI", "SK"] },
  { id: "speakers", name: "Keynote speakers walk-through", path: "/meet/keynote-walkthrough", state: "scheduled", start: new Date(2026, 11, 14, 11, 0), mins: 45, people: ["MT", "AR"] },
  { id: "calib", name: "Reviewer calibration", path: "/meet/reviewer-calibration", state: "ended", start: new Date(2026, 11, 2, 17, 0), mins: 48, people: ["PI", "AR", "MT", "SK", "+5"] },
];

/** `samples` shows the example meetings (Demo data on, creator's dev server only); otherwise it starts empty. */
export function MeetingsPanel({ samples = false }: { samples?: boolean }) {
  NOW = samples ? SAMPLE_NOW : new Date();
  const [local, setLocal] = useState<Meeting[]>(samples ? START : []);
  const stage = useStage();
  const post = usePlatformPost();
  const me = useMe();
  const scope=useStageIntentScope();
  const mine = initials(me.data?.name ?? "") || "You";
  const real = useMemo(() => (stage.data?.meetings ?? []).map((r) => fromRow(r, mine)), [stage.data, mine]);
  const list = samples ? local : real;
  const rowOf = (id: string) => stage.data?.meetings.find((r) => r.id === id);
  const setStatus = async (id: string, status: string) => {
    const saved=await post<{ok?:boolean;status?:string;meeting?:StageMeetingRow}>(`/stage/meetings/${id}`,{status});
    if(status==="ended" ? saved.ok!==true||saved.status!=="ended" : saved.meeting?.status!==status)throw Error("The server did not confirm the change.");
    await stage.refetch();
  };
  // The app's shared toast: bottom right on desktop, just above the dock on phones, one line wide.
  const act = async (label: string, next: Meeting[], change?: { id: string; status: string }) => {
    if (samples) {
      const restore = local;
      setLocal(next);
      toast(label,change?.status==="ended"?undefined:{ duration: 5000, action: { label: "Undo", onClick: () => setLocal(restore) } });
      return;
    }
    if (!change) return;
    const before = rowOf(change.id)?.status ?? "scheduled";
    try{await setStatus(change.id,change.status);toast(label,change.status==="cancelled"?{duration:5000,action:{label:"Undo",onClick:()=>void setStatus(change.id,before).catch(e=>toast.error("Not restored",{description:e.message}))}}:undefined);}
    catch(e){toast.error("Meeting not changed",{description:e instanceof Error?e.message:"Try again."});}
  };
  const live = list.filter((m) => m.state === "live");
  const next = list.filter((m) => m.state === "scheduled").sort((a, b) => +a.start - +b.start);
  const past = list.filter((m) => m.state === "ended");

  async function add(c: CreatedMeeting):Promise<CreatedMeeting> {
    if (!samples) {
      const saved=await post<{meeting:StageMeetingRow}>("/stage/meetings", { name: c.name, room: c.path.replace(/^\/meet\//, ""), start: c.start?.toISOString() ?? null, mins: c.mins, guests: c.guests.map((g) => ({ name: g.name })) });
      if(!saved.meeting?.id||!saved.meeting.room_key||! /^[a-z0-9-]{2,80}$/.test(saved.meeting.room_key))throw Error("The server did not confirm the room.");
      return {...c,name:saved.meeting.name,path:`/meet/${saved.meeting.room_key}`};
    }
    const m: Meeting = { id: crypto.randomUUID(), name: c.name, path: c.path, state: c.start ? "scheduled" : "live", start: c.start ?? NOW, mins: c.mins, people: ["SR", ...c.guests.map((g) => g.name.replace(/^Dr\. /, "").slice(0, 2).toUpperCase())] };
    setLocal((l) => [m, ...l]);
    return c;
  }

  return (
    <section className="relative flex flex-col gap-3">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold text-ink">Meetings</h3>
          <p className="text-xs text-ink-3">For everything that isn't a conference session: a viva, a committee, a call with the HOD.</p>
        </div>
        <MeetingComposer
          samples={samples}
          owner={scope.owner}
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
            <LiveCard key={scope.owner??"sample"} m={m} samples={samples} onEnd={() => act(`Ended "${m.name}"`, list.map((x) => (x.id === m.id ? { ...x, state: "ended" } : x)), { id: m.id, status: "ended" })} />
          </motion.div>
        ))}
      </AnimatePresence>

      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        <p className="border-b border-line px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-ink-3">Coming up</p>
        {next.length === 0 && <p className="px-4 py-6 text-center text-[13px] text-ink-3">{!samples && stage.isLoading ? "Reading your meetings…" : "Nothing booked. Type a time in New meeting to book one."}</p>}
        <AnimatePresence initial={false}>
          {next.map((m) => (
            <motion.div key={m.id} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>
              <DiaryRow m={m} samples={samples} onCancel={() => act(samples ? `Cancelled "${m.name}". Guests will be told.` : `Cancelled "${m.name}"`, list.filter((x) => x.id !== m.id), { id: m.id, status: "cancelled" })} />
            </motion.div>
          ))}
        </AnimatePresence>
        {past.length > 0 && (
          <>
            <p className="border-y border-line bg-paper px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-ink-3">Earlier</p>
            {past.map((m) => (
              <div key={m.id}><DiaryRow m={m} samples={samples} onCancel={() => act(`Deleted "${m.name}"`, list.filter((x) => x.id !== m.id), { id: m.id, status: "hidden" })} />{!samples&&<div className="px-4 pb-3"><RecordingArchiveLauncher room={m.path.slice("/meet/".length)}/></div>}</div>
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

function LiveCard({ m, onEnd,samples }: { m: Meeting; onEnd: () => Promise<void>;samples:boolean }) {
  const t = useElapsed(m.start);
  const [copied, setCopied] = useState(false);const [ending,setEnding]=useState(false);
  const [presence,setPresence]=useState<{live:boolean;here:number}|null>(null);
  const api=usePost();const apiRef=useRef(api);apiRef.current=api;
  useEffect(()=>{if(samples)return;let active=true,busy=false;const read=async()=>{if(busy||document.hidden)return;busy=true;try{const p=await apiRef.current<{live:boolean;here:number}>("/stage/presence",{room:m.path.replace(/^\/meet\//,"")});if(active)setPresence(typeof p.live==="boolean"&&Number.isFinite(p.here)?p:null)}catch{if(active)setPresence(null)}finally{busy=false}};void read();const timer=window.setInterval(read,20000);document.addEventListener("visibilitychange",read);return()=>{active=false;clearInterval(timer);document.removeEventListener("visibilitychange",read)}},[m.path,samples]);
  async function end(){if(ending||!window.confirm("End this meeting for everyone? This cannot be undone."))return;setEnding(true);try{await onEnd()}finally{setEnding(false)}}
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
        <p className="text-[11px] font-medium uppercase tracking-wider text-white/50">{samples?"Live now · sample":presence?.live?"Live now":presence?"Room ready":"Room open"}</p>
        <p className="truncate text-base font-semibold">{m.name}</p>
        <p className="num text-xs text-white/55">
          Open for {t} · {samples?`${m.people.length} sample invitees`:presence?`${presence.here} in the room`:"Presence unavailable"} · <span className="font-mono">{m.path}</span>
        </p>
      </div>
      <div className="relative flex items-center gap-1.5 pointer-coarse:gap-2">
        <button
          type="button"
          aria-label="Copy link"
          onClick={async () => {
            try{await navigator.clipboard.writeText(`${window.location.origin}${m.path}`);setCopied(true);setTimeout(()=>setCopied(false),1300)}catch{toast.error("Could not copy meeting link")}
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
            <MenuItem variant="destructive" disabled={ending} onClick={()=>void end()}>{ending?"Ending meeting…":"End for everyone"}</MenuItem>
          </MenuPopup>
        </Menu>
        <Button className="rounded-full bg-[#f1ede5] text-[#161513] hover:bg-white" onClick={() => window.open(withStageWorkspace(m.path), "_blank", "noopener")}>
          Rejoin <ArrowRight />
        </Button>
      </div>
    </div>
  );
}

function DiaryRow({ m, onCancel, samples }: { m: Meeting; onCancel: () => void; samples: boolean }) {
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
              void navigator.clipboard?.writeText(`${window.location.origin}${m.path}`).catch(() => undefined);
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
                <MenuItem onClick={() => !samples && window.open(withStageWorkspace(m.path), "_blank", "noopener")}>Open the room early</MenuItem>
                {samples && <MenuItem>Reschedule</MenuItem>}
                <MenuSeparator />
                <MenuItem variant="destructive" onClick={onCancel}>
                  {samples ? "Cancel and tell guests" : "Cancel meeting"}
                </MenuItem>
              </>
            )}
          </MenuPopup>
        </Menu>
      </div>
    </div>
  );
}
