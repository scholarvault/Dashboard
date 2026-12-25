/**
 * New meeting, rethought. No tabs and no form: one line you type the way
 * you would say it ("Viva with Dr Rao, Thu 4pm, 45 min, rao@uni.ac.uk").
 * The line is read as you type and its parts become chips you can adjust.
 *
 * What you typed decides the right-hand side:
 *  - no time, or "now": a green room. Mic level, camera tile, the room
 *    link, and Go live. Creating and checking your devices are one step.
 *  - a time: that day on a timeline next to your calendar. The meeting is
 *    a block you can drag; clashes show at once; guests abroad see their
 *    own clock.
 * People come from those you already work with (committee, reviewers,
 * co-authors) as well as plain email. A paper or slides from the Vault can
 * come along and open on the stage (the live stage has a PDF deck).
 *
 * Marked "Proposed" where the live app does not do it yet.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  AtSign,
  CalendarDays,
  Check,
  Clock3,
  Copy,
  FileText,
  Mic,
  MicOff,
  Minus,
  Plus,
  Radio,
  Sparkles,
  Timer,
  TriangleAlert,
  Users,
  Video,
  VideoOff,
  X,
} from "lucide-react";
import { Dialog, DialogPopup, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SourceTile } from "@/widgets/sources";
import { DatePicker } from "@/components/hairline/date-picker";
import { useLocalPrejoin } from "@/app/stage/local-prejoin";
import { initialDeviceIntent, stageEntryPath, type DeviceIntent } from "@/app/stage/prejoin-intent";

export type CreatedMeeting = { name: string; path: string; start: Date | null; mins: number; guests: Person[]; intent?:DeviceIntent };
type Person = { id: string; name: string; sub: string; email: string; tz?: { city: string; offset: number } };

const SAMPLE_NOW = new Date(2026, 11, 5, 15, 12); // the preview's "now": Sat 5 Dec 2026, 15:12 IST
/**
 * Samples (Demo data on) or real: set by MeetingComposer each time it renders. Real means today's clock, no sample
 * people, no sample Vault files and no sample calendar: only what was typed (guests by email) is used.
 */
let SAMPLES = true;
let NOW = SAMPLE_NOW;
const PEOPLE: Person[] = [
  { id: "rao", name: "Dr. A. Rao", sub: "Committee · ICDS 2027", email: "a.rao@example.ac.uk", tz: { city: "London", offset: -5.5 } },
  { id: "iyer", name: "P. Iyer", sub: "Reviewer · 3 papers", email: "p.iyer@example.edu.in" },
  { id: "thomas", name: "M. Thomas", sub: "Co-author", email: "m.thomas@example.org", tz: { city: "Singapore", offset: 2.5 } },
  { id: "khan", name: "S. Khan", sub: "Head of department", email: "hod@example.edu.in" },
];
const VAULT = [
  { id: "draft", name: "Edge caching draft v3.pdf", sub: "12 pages · edited yesterday" },
  { id: "slides", name: "ICDS talk slides.pdf", sub: "18 slides" },
];
const EXAMPLES = ["Viva prep with Dr Rao Thu 4pm 45 min", "Call with the HOD now", "Reviewer calibration tomorrow 11:00 for 1h", "Co-author sync next mon 6pm"];
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

type Parsed = { title: string; now: boolean; day: Date | null; time: number | null; mins: number | null; emails: string[] };

/** Reads a meeting out of a sentence. Small on purpose: day, time, length, emails. */
function parse(text: string): Parsed {
  let t = ` ${text} `;
  const take = (re: RegExp) => {
    const m = t.match(re);
    if (m) t = t.replace(m[0], " ");
    return m;
  };
  const emails = Array.from(text.matchAll(/[^\s@,]+@[^\s@,]+\.[^\s@,]+/g)).map((m) => m[0]);
  emails.forEach((e) => (t = t.replace(e, " ")));
  const now = !!take(/\b(right now|now|instantly)\b/i);
  let day: Date | null = null;
  let time: number | null = null;
  const inMin = take(/\bin (\d+) ?(min|mins|minutes|m)\b/i);
  if (inMin) {
    const d = new Date(NOW.getTime() + Number(inMin[1]) * 60000);
    day = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    time = d.getHours() * 60 + Math.ceil(d.getMinutes() / 5) * 5;
  }
  if (take(/\btoday\b/i)) day = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate());
  if (take(/\btomorrow\b/i)) day = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + 1);
  const wd = take(/\b(next )?(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(day|nesday|sday|urday)?\b/i);
  if (wd) {
    const target = DAYS.indexOf(wd[2].slice(0, 3).toLowerCase());
    let add = (target - NOW.getDay() + 7) % 7 || 7;
    if (wd[1]) add += add < 7 ? 7 : 0;
    day = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + add);
  }
  const dur = take(/\b(?:for )?(\d+(?:\.\d)?)\s*(h|hr|hrs|hour|hours|m|min|mins|minutes)\b/i) ?? take(/\b(half an hour|an hour)\b/i);
  let mins: number | null = null;
  if (dur) mins = /half/i.test(dur[0]) ? 30 : /an hour/i.test(dur[0]) ? 60 : /^h/i.test(dur[2]) ? Math.round(Number(dur[1]) * 60) : Number(dur[1]);
  const tm = take(/\b(?:at )?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i) ?? take(/\b(?:at )?(\d{1,2}):(\d{2})\b/);
  if (tm) {
    let h = Number(tm[1]) % 24;
    if (tm[3]?.toLowerCase() === "pm" && h < 12) h += 12;
    if (tm[3]?.toLowerCase() === "am" && h === 12) h = 0;
    time = h * 60 + Number(tm[2] ?? 0);
    if (!day) day = time > NOW.getHours() * 60 + NOW.getMinutes() ? new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate()) : new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + 1);
  }
  const title = t.replace(/\s*,\s*/g, " ").replace(/\s+/g, " ").replace(/\b(at|on|for)\s*$/i, "").trim();
  return { title, now, day, time, mins, emails };
}

const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const dayName = (d: Date) => d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 32) || "meeting";

export function MeetingComposer({ onCreate, trigger, samples = true, owner=null }: { onCreate: (m: CreatedMeeting) => Promise<CreatedMeeting>; trigger: React.ReactElement; samples?: boolean;owner?:string|null }) {
  const [open, setOpen] = useState(false);
  const [saving,setSaving]=useState(false);
  const inputRef=useRef<HTMLInputElement>(null);const headingRef=useRef<HTMLHeadingElement>(null);
  const [viewport,setViewport]=useState<{height:number;bottom:number}|null>(null);
  useEffect(()=>{if(!open)return;const vv=window.visualViewport;const size=()=>{if(!vv||!window.matchMedia("(max-width: 767px)").matches||Math.abs(vv.scale-1)>.02){setViewport(null);return;}setViewport({height:Math.max(120,Math.floor(vv.height-16)),bottom:Math.max(0,Math.floor(window.innerHeight-vv.height-vv.offsetTop))})};size();vv?.addEventListener("resize",size);vv?.addEventListener("scroll",size);window.addEventListener("resize",size);return()=>{vv?.removeEventListener("resize",size);vv?.removeEventListener("scroll",size);window.removeEventListener("resize",size)}},[open]);
  SAMPLES = samples;
  NOW = samples ? SAMPLE_NOW : new Date();
  return (
    <Dialog open={open} onOpenChange={next=>{if(next||!saving)setOpen(next)}}>
      <DialogTrigger render={trigger} />
      <DialogPopup
        showCloseButton={false}
        initialFocus={type=>type==="touch"||window.matchMedia("(max-width: 767px), (pointer: coarse)").matches?headingRef.current:inputRef.current}
        style={viewport?{maxHeight:viewport.height,marginBottom:viewport.bottom}:undefined}
        className="overflow-x-hidden overflow-y-auto overscroll-contain p-0 max-sm:rounded-t-2xl sm:max-w-[920px] sm:rounded-3xl [&_input]:max-md:text-[16px] [&_textarea]:max-md:text-[16px] [&_select]:max-md:text-[16px]"
      >
        <DialogTitle ref={headingRef} tabIndex={-1} className="sr-only">New meeting</DialogTitle>
        {open && <Composer key={owner??"sample"} inputRef={inputRef} onSaving={setSaving} owner={owner} onClose={() => {if(!saving)setOpen(false)}} onCreate={onCreate} />}
      </DialogPopup>
    </Dialog>
  );
}

function Composer({ onClose, onCreate, owner, inputRef,onSaving }: { onClose: () => void; onCreate: (m: CreatedMeeting) => Promise<CreatedMeeting>;owner:string|null;inputRef:React.RefObject<HTMLInputElement|null>;onSaving:(saving:boolean)=>void }) {
  const [text, setText] = useState("");
  const [ph, setPh] = useState(0);
  const p = useMemo(() => parse(text), [text]);
  const [minsOverride, setMinsOverride] = useState<number | null>(null);
  const [startOverride, setStartOverride] = useState<number | null>(null);
  /** A day picked on the calendar; it wins over a day typed in the line. */
  const [dayPick, setDayPick] = useState<string | null>(null);
  const [picked, setPicked] = useState<Person[]>([]);
  const [material, setMaterial] = useState<string[]>([]);
  const [done, setDone] = useState<CreatedMeeting | null>(null);
  const [saving,setSaving]=useState(false);const savingRef=useRef(false);
  const [error,setError]=useState("");const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;onSaving(false)}},[onSaving]);

  useEffect(() => {
    if (text) return;
    const id = setInterval(() => setPh((v) => (v + 1) % EXAMPLES.length), 2600);
    return () => clearInterval(id);
  }, [text]);
  useEffect(() => setStartOverride(null), [p.time, p.day?.getTime(), dayPick]);
  const pickedDay = dayPick ? new Date(`${dayPick}T00:00`) : null;
  const day = pickedDay ?? p.day;
  // A picked day with no time typed starts at 10:00; drag it on the day plan.
  const time = p.time ?? (pickedDay ? 600 : null);

  const mins = minsOverride ?? p.mins ?? 30;
  const scheduled = !p.now && day !== null && time !== null;
  const start = scheduled ? startOverride ?? time! : null;
  const title = p.title || "Untitled meeting";
  const guests = [...picked, ...p.emails.filter((e) => !picked.some((x) => x.email === e)).map((e) => ({ id: e, name: e, sub: "Email invite", email: e }))];

  const prejoin=useLocalPrejoin(!scheduled&&!done&&!saving);
  async function submit() {
    if(savingRef.current)return;
    savingRef.current=true;setSaving(true);onSaving(true);setError("");
    const intent=scheduled?initialDeviceIntent():prejoin.intent();
    prejoin.stopAll();
    const m: CreatedMeeting = {
      name: title,
      path: `/meet/${slug(title)}`,
      start: scheduled ? new Date(day!.getFullYear(), day!.getMonth(), day!.getDate(), Math.floor(start! / 60), start! % 60) : null,
      mins,
      guests, intent,
    };
    try{const saved=await onCreate(m);if(mounted.current)setDone(saved);}
    catch(e){if(mounted.current)setError(e instanceof Error?e.message:"Meeting could not be saved. Try again.");}
    finally{savingRef.current=false;if(mounted.current){setSaving(false);onSaving(false);}}
  }

  if (done) return <Ticket m={done} owner={owner} onClose={onClose} />;

  return (
    <div className="grid min-w-0 md:min-h-[560px] md:grid-cols-[minmax(0,1fr)_380px]">
      {/* ---------------- left: the sentence ---------------- */}
      <div className="flex min-w-0 flex-col gap-4 p-4 md:gap-5 md:p-6">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-ink-3">New meeting · Virtual Stage</p>
          <button type="button" aria-label="Close" disabled={saving} onClick={onClose} className="grid size-7 place-items-center rounded-full text-ink-3 hover:bg-sunken hover:text-ink">
            <X className="size-4" />
          </button>
        </div>

        <div>
          <div className="relative">
            <input
              ref={inputRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {if(e.key==="Enter"&&(e.metaKey||e.ctrlKey)){e.preventDefault();void submit();}}}
              aria-label="Describe the meeting"
              className="w-full bg-transparent text-[20px] md:text-[26px] font-semibold leading-tight tracking-[-0.02em] text-ink outline-none"
            />
            {!text && (
              <AnimatePresence mode="wait">
                <motion.span key={ph} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="pointer-events-none absolute inset-0 truncate text-[20px] md:text-[26px] font-semibold leading-tight tracking-[-0.02em] text-ink-3/50">
                  {EXAMPLES[ph]}
                </motion.span>
              </AnimatePresence>
            )}
          </div>
          <p className="mt-1.5 text-xs text-ink-3">Say who, when and how long. Leave out the time to start now.</p>
        </div>

        {/* parsed chips */}
        <div className="flex min-h-8 flex-wrap items-center gap-1.5">
          <AnimatePresence mode="popLayout">
            {scheduled ? (
              <Chip key="day" icon={CalendarDays}>{dayName(day!)}</Chip>
            ) : (
              <Chip key="now" icon={Radio} tone="live">Now</Chip>
            )}
            {scheduled && <Chip key="time" icon={Clock3}>{hhmm(start!)} IST</Chip>}
            <motion.span key="len" layout initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="inline-flex h-8 items-center gap-1 rounded-full border border-line bg-surface pl-2.5 pr-1 text-[13px] text-ink">
              <Timer className="size-3.5 text-ink-3" />
              {mins < 60 ? `${mins} min` : `${mins / 60} h`.replace(".5 h", "½ h")}
              <button type="button" aria-label="Shorter" onClick={() => setMinsOverride(Math.max(15, mins - 15))} className="grid size-6 place-items-center rounded-full hover:bg-sunken">
                <Minus className="size-3" />
              </button>
              <button type="button" aria-label="Longer" onClick={() => setMinsOverride(Math.min(180, mins + 15))} className="grid size-6 place-items-center rounded-full hover:bg-sunken">
                <Plus className="size-3" />
              </button>
            </motion.span>
            {p.emails.map((e) => (
              <Chip key={e} icon={AtSign}>{e}</Chip>
            ))}
          </AnimatePresence>
        </div>

        {/* quick starts, then the calendar for any other day */}
        <div className="flex flex-wrap items-center gap-1.5">
          {!text &&
            ["now", "in 15 min"].map((q) => (
              <button key={q} type="button" onClick={() => { setDayPick(null); setText((t) => (t ? `${t} ${q}` : `Meeting ${q}`)); if(!window.matchMedia("(max-width: 767px), (pointer: coarse)").matches)inputRef.current?.focus(); }} className="h-8 rounded-full bg-sunken px-3 text-xs text-ink-2 hover:bg-line">
                {q}
              </button>
            ))}
          <div className="w-44">
            <DatePicker placeholder="Pick a day" value={dayPick} min={iso(NOW)} onValueChange={setDayPick} />
          </div>
        </div>

        {/* people */}
        {SAMPLES ? (
        <section>
          <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-ink-3">
            <Users className="size-3.5" /> People you work with <span className="font-normal">· sample</span>
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            {PEOPLE.map((x) => {
              const on = picked.some((y) => y.id === x.id);
              return (
                <button
                  key={x.id}
                  type="button"
                  onClick={() => setPicked((l) => (on ? l.filter((y) => y.id !== x.id) : [...l, x]))}
                  className={cn("flex items-center gap-2.5 rounded-xl border p-2 text-left transition", on ? "border-ink bg-paper" : "border-line hover:border-line-strong")}
                >
                  <span className={cn("grid size-8 shrink-0 place-items-center rounded-full text-[11px] font-semibold transition", on ? "bg-ink text-primary-foreground" : "bg-brand-wash text-brand-ink")}>
                    {on ? <Check className="size-4" /> : x.name.replace(/^Dr\. /, "").split(/[ .]+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2)}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-medium text-ink">{x.name}</span>
                    <span className="block truncate text-[11px] text-ink-3">{x.sub}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        ) : (
          <p className="text-xs text-ink-3">Type guest email addresses to include in your meeting details. Share the room link after saving; no emails are sent automatically.</p>
        )}

        {/* material */}
        {SAMPLES && (
        <section>
          <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-ink-3">
            <FileText className="size-3.5" /> Bring to the stage <span className="font-normal">· opens as a shared deck</span>
          </p>
          <div className="flex flex-wrap gap-1.5">
            {VAULT.map((v) => {
              const on = material.includes(v.id);
              return (
                <button key={v.id} type="button" onClick={() => setMaterial((l) => (on ? l.filter((x) => x !== v.id) : [...l, v.id]))} className={cn("flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left transition", on ? "border-brand bg-brand-wash" : "border-line hover:border-line-strong")}>
                  <FileText className={cn("size-4", on ? "text-brand" : "text-ink-3")} />
                  <span>
                    <span className="block text-xs font-medium text-ink">{v.name}</span>
                    <span className="block text-[10px] text-ink-3">{v.sub}</span>
                  </span>
                </button>
              );
            })}
            <button type="button" className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-line-strong px-2.5 text-xs text-ink-2 hover:bg-paper">
              <Sparkles className="size-3.5 text-brand" /> Draft an agenda <span className="rounded bg-sunken px-1 text-[9px] uppercase tracking-wide text-ink-3">Proposed</span>
            </button>
          </div>
        </section>
        )}

        <div className="mt-auto hidden md:block"><MeetingAction scheduled={scheduled} day={day} start={start} saving={saving} error={error} submit={submit} guests={guests}/></div>
      </div>

      {/* ---------------- right: what the time means ---------------- */}
      <div className="relative border-t border-line bg-paper md:border-l md:border-t-0">
        <AnimatePresence mode="wait" initial={false}>
          {scheduled ? (
            <motion.div key="day" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.25 }} className="h-full">
              <DayPlan day={day!} start={start!} mins={mins} onMove={setStartOverride} title={title} guests={guests} />
            </motion.div>
          ) : (
            <motion.div key="room" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.25 }} className="h-full">
              <GreenRoom prejoin={prejoin} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <div className="p-4 md:hidden"><MeetingAction scheduled={scheduled} day={day} start={start} saving={saving} error={error} submit={submit} guests={guests}/></div>
    </div>
  );
}

function MeetingAction({scheduled,day,start,saving,error,submit,guests}:{scheduled:boolean;day:Date|null;start:number|null;saving:boolean;error:string;submit:()=>Promise<void>;guests:Person[]}) {
  return <div className="space-y-2 border-t border-line pt-4">{error&&<p role="alert" className="rounded-lg bg-bad-wash p-2 text-xs text-bad">{error}</p>}<p className="text-xs text-ink-3">{guests.length? `${guests.length} ${guests.length===1?"guest":"guests"} listed. Share the link once saved.`:"No guests listed yet. Share the link once saved."}</p><Button disabled={saving} onClick={()=>void submit()} className={cn("h-10 w-full rounded-full px-5",scheduled?"":"bg-bad text-white hover:bg-bad/90")}>{saving?"Saving meeting…":scheduled?<><CalendarDays/> Save for {dayName(day!)}, {hhmm(start!)}</>:<><Radio/>Create room</>}</Button></div>;
}

function Chip({ icon: Icon, children, tone }: { icon: typeof Clock3; children: React.ReactNode; tone?: "live" }) {
  return (
    <motion.span layout initial={{ opacity: 0, scale: 0.85, y: 4 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.85 }} className={cn("inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[13px]", tone === "live" ? "border-bad/25 bg-bad-wash text-bad" : "border-line bg-surface text-ink")}>
      <Icon className={cn("size-3.5", tone === "live" ? "" : "text-ink-3")} /> {children}
    </motion.span>
  );
}

/* ------------------------------ green room ------------------------------ */

function GreenRoom({prejoin}:{prejoin:ReturnType<typeof useLocalPrejoin>}) {
  const {devices,level,meterReady,toggle}=prejoin;
  const videoRef=useRef<HTMLVideoElement>(null);
  const cam=devices.camera.status==="on",mic=devices.mic.status==="on";
  useEffect(()=>{const el=videoRef.current;if(!el)return;el.srcObject=devices.camera.stream;void el.play().catch(()=>{});return()=>{el.srcObject=null}},[devices.camera.stream]);
  const status=(kind:"mic"|"camera")=>{const d=devices[kind];const name=kind==="mic"?"Microphone":"Camera";return d.status==="on"?`${name} on · ${d.message||"Device connected"}`:d.status==="off"?`${name} off`:d.status==="requesting"?`${name}: waiting for permission`:`${name}: ${d.message}`;};
  return <div className="flex h-full flex-col gap-4 p-4 md:p-5">
    <p className="text-xs font-medium text-ink-3">Green room · local device check</p>
    <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-[#161513]">
      {cam?<video ref={videoRef} autoPlay muted playsInline aria-label="Local camera preview" className="absolute inset-0 h-full w-full object-cover [transform:scaleX(-1)]"/>:<div className="absolute inset-0 grid place-items-center"><VideoOff className="size-12 rounded-full bg-white/10 p-3 text-white/60"/></div>}
      <div role="meter" aria-label="Microphone level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={mic&&meterReady?Math.round(level*100):0} className="absolute bottom-3 left-3 flex h-8 items-end gap-[3px]">
        {Array.from({length:5},(_,i)=><span key={i} className={cn("w-[3px] rounded-full transition-[height]",mic&&meterReady?"bg-[#7bd88f]":"bg-[#6b6760]")} style={{height:mic&&meterReady?Math.max(3,Math.min(25,level*(32-i*4))):3}}/>)}
      </div>
      <span className="absolute right-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-xs text-white">{cam?"Camera on":devices.camera.status==="requesting"?"Waiting for permission":"Camera off"}</span>
    </div>
    <div className="flex justify-center gap-2">
      <RoundToggle on={mic} pending={devices.mic.status==="requesting"} onClick={()=>void toggle("mic")} label={mic?"Mute":devices.mic.status==="requesting"?"Cancel microphone request":"Unmute"} icon={mic?Mic:MicOff}/>
      <RoundToggle on={cam} pending={devices.camera.status==="requesting"} onClick={()=>void toggle("camera")} label={cam?"Camera off":devices.camera.status==="requesting"?"Cancel camera request":"Camera on"} icon={cam?Video:VideoOff}/>
    </div>
    <div className="space-y-2 text-xs text-ink-2" aria-live="polite">
      <p className="flex items-start gap-2"><Mic className="mt-0.5 size-3.5 shrink-0"/>{status("mic")}{mic&&!meterReady?" · Sound level unavailable":""}</p>
      <p className="flex items-start gap-2"><Video className="mt-0.5 size-3.5 shrink-0"/>{status("camera")}</p>
      <p className="text-ink-3">Preview stays on this device. The connection is checked in the actual room; nothing is shared until you join.</p>
    </div>
    <p className="mt-auto rounded-xl border border-line bg-surface p-3 text-xs text-ink-2">Your unique room link is available after the meeting is saved.</p>
  </div>;
}

function RoundToggle({ on,pending,onClick,label,icon:Icon }: { on:boolean;pending:boolean;onClick:()=>void;label:string;icon:typeof Mic }) {
  return <button type="button" aria-label={label} aria-pressed={on} aria-busy={pending} onClick={onClick} className={cn("grid size-11 place-items-center rounded-full border transition",on?"border-line bg-surface text-ink hover:bg-sunken":"border-bad/20 bg-bad-wash text-bad",pending&&"animate-pulse")}><Icon className="size-4.5"/></button>;
}

/* ------------------------------ day plan ------------------------------ */

const FROM = 8 * 60;
const TO = 20 * 60;
const PPM = 0.62; // px per minute

function busyFor(day: Date) {
  const wd = day.getDay();
  if (wd === 0 || wd === 6) return [{ s: 10 * 60, e: 11 * 60, t: "Thesis reading" }];
  return [
    { s: 10 * 60, e: 11 * 60, t: "Lecture · B.Tech III" },
    { s: 14 * 60, e: 15 * 60 + 30, t: "Lab" },
    { s: 17 * 60 + 30, e: 18 * 60, t: "Department meeting" },
  ];
}

function DayPlan({ day, start, mins, onMove, title, guests }: { day: Date; start: number; mins: number; onMove: (m: number) => void; title: string; guests: Person[] }) {
  const busy = SAMPLES ? busyFor(day) : [];
  const clash = busy.find((b) => start < b.e && start + mins > b.s);
  const drag = useRef<{ y: number; start: number } | null>(null);
  const week = Array.from({ length: 7 }, (_, i) => new Date(day.getFullYear(), day.getMonth(), day.getDate() - day.getDay() + i));
  const free = (() => {
    for (let m = Math.max(FROM, start); m + mins <= TO; m += 15) if (!busy.some((b) => m < b.e && m + mins > b.s)) return m;
    return null;
  })();
  const abroad = guests.filter((g) => g.tz);

  return (
    <div className="flex h-full flex-col p-5">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-ink-3">Your day</p>
        {SAMPLES && (
          <span className="inline-flex items-center gap-1 text-[11px] text-ink-3">
            <SourceTile id="gcal" size="sm" className="border-0" /> Google Calendar · sample
          </span>
        )}
      </div>
      <div className="mt-2 grid grid-cols-7 gap-1">
        {week.map((d) => {
          const sel = d.toDateString() === day.toDateString();
          return (
            <span key={d.toISOString()} className={cn("flex flex-col items-center rounded-lg py-1 text-[10px]", sel ? "bg-ink text-primary-foreground" : "text-ink-3")}>
              {d.toLocaleDateString("en-IN", { weekday: "narrow" })}
              <span className="num text-[13px] font-semibold">{d.getDate()}</span>
            </span>
          );
        })}
      </div>

      <div className="relative mt-3 flex-1 overflow-hidden rounded-xl border border-line bg-surface">
        <div className="absolute inset-x-0" style={{ top: -((Math.max(FROM, Math.min(start - 120, TO - 7 * 60)) - FROM) * PPM), height: (TO - FROM) * PPM }}>
          {Array.from({ length: (TO - FROM) / 60 + 1 }, (_, i) => (
            <div key={i} className="absolute inset-x-0 flex items-start gap-2 border-t border-line/70" style={{ top: i * 60 * PPM }}>
              <span className="num -mt-2 w-10 bg-surface pl-2 text-[10px] text-ink-3">{hhmm(FROM + i * 60)}</span>
            </div>
          ))}
          {busy.map((b) => (
            <div key={b.t} className="absolute left-12 right-3 rounded-lg border border-line bg-[repeating-linear-gradient(135deg,var(--sunken)_0_6px,transparent_6px_12px)] px-2 py-1 text-[11px] text-ink-3" style={{ top: (b.s - FROM) * PPM, height: (b.e - b.s) * PPM }}>
              {b.t}
            </div>
          ))}
          <motion.div
            layout
            transition={{ type: "spring", stiffness: 500, damping: 40 }}
            onPointerDown={(e) => {
              (e.target as HTMLElement).setPointerCapture(e.pointerId);
              drag.current = { y: e.clientY, start };
            }}
            onPointerMove={(e) => {
              if (!drag.current) return;
              const next = Math.round((drag.current.start + (e.clientY - drag.current.y) / PPM) / 15) * 15;
              onMove(Math.max(FROM, Math.min(TO - mins, next)));
            }}
            onPointerUp={() => (drag.current = null)}
            className={cn("absolute left-16 right-1 cursor-grab touch-none select-none rounded-lg px-2.5 py-1.5 text-white shadow-float active:cursor-grabbing", clash ? "bg-bad" : "bg-brand")}
            style={{ top: (start - FROM) * PPM, height: Math.max(26, mins * PPM) }}
          >
            <p className="truncate text-[12px] font-semibold">{title}</p>
            <p className="num text-[10px] opacity-85">
              {hhmm(start)}–{hhmm(start + mins)} · drag to move
            </p>
          </motion.div>
        </div>
      </div>

      <AnimatePresence>
        {clash && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="mt-2 overflow-hidden">
            <div className="flex items-center gap-2 rounded-lg bg-bad-wash px-2.5 py-2 text-xs text-bad">
              <TriangleAlert className="size-3.5 shrink-0" />
              <span className="flex-1">Clashes with {clash.t}</span>
              {free !== null && (
                <button type="button" onClick={() => onMove(free)} className="font-semibold underline">
                  Move to {hhmm(free)}
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {abroad.length > 0 && (
        <div className="mt-2 flex flex-col gap-1">
          {abroad.map((g) => {
            const local = start + g.tz!.offset * 60;
            const odd = local < 8 * 60 || local > 20 * 60;
            return (
              <p key={g.id} className="flex items-center justify-between rounded-lg bg-surface px-2.5 py-1.5 text-xs">
                <span className="text-ink-2">
                  {g.name} · {g.tz!.city}
                </span>
                <span className={cn("num font-medium", odd ? "text-warn" : "text-ink")}>{hhmm(((local % 1440) + 1440) % 1440)}{odd ? " · outside hours" : ""}</span>
              </p>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ------------------------------ confirmation ------------------------------ */

function Ticket({ m, onClose,owner }: { m: CreatedMeeting; onClose: () => void;owner:string|null }) {
  const live = !m.start;
  const [copied,setCopied]=useState(false);
  const [copyError,setCopyError]=useState("");
  async function copyLink(){try{await navigator.clipboard.writeText(window.location.origin+m.path);setCopied(true);setCopyError("");}catch{setCopyError("Could not copy automatically. Select the room address above.");}}
  const days = m.start ? Math.round((new Date(m.start.getFullYear(), m.start.getMonth(), m.start.getDate()).getTime() - new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate()).getTime()) / 86400000) : 0;
  return (
    <div className="grid min-h-[460px] grid-cols-[minmax(0,1fr)] place-items-center bg-paper p-4 sm:p-8">
      <motion.div initial={{ opacity: 0, y: 24, rotateX: 25 }} animate={{ opacity: 1, y: 0, rotateX: 0 }} transition={{ type: "spring", stiffness: 160, damping: 18 }} className="w-full max-w-md [perspective:800px]">
        <div className="flex overflow-hidden rounded-2xl bg-surface shadow-float">
          <div className={cn("flex w-20 shrink-0 flex-col items-center justify-center gap-1 text-white sm:w-28", live ? "bg-bad" : "bg-ink")}>
            {live ? (
              <>
                <Radio className="size-6" />
                <span className="text-xs font-semibold uppercase tracking-wider">Ready</span>
              </>
            ) : (
              <>
                <span className="text-xs uppercase tracking-wider opacity-70">{m.start!.toLocaleDateString("en-IN", { weekday: "short" })}</span>
                <span className="num text-4xl font-semibold leading-none">{m.start!.getDate()}</span>
                <span className="text-xs opacity-70">{m.start!.toLocaleDateString("en-IN", { month: "short" })}</span>
              </>
            )}
          </div>
          <div className="relative min-w-0 flex-1 border-l-2 border-dashed border-line p-4">
            <span className="absolute -left-[9px] -top-2 size-4 rounded-full bg-paper" />
            <span className="absolute -bottom-2 -left-[9px] size-4 rounded-full bg-paper" />
            <p className="truncate text-base font-semibold text-ink">{m.name}</p>
            <p className="num mt-0.5 text-[13px] text-ink-2">{live ? `Room open · ${m.mins} min booked` : `${hhmm(m.start!.getHours() * 60 + m.start!.getMinutes())} IST · ${m.mins} min · in ${days} day${days === 1 ? "" : "s"}`}</p>
            <p className="mt-2 truncate font-mono text-[11px] text-ink-3">{window.location.host}{m.path}</p>
            <div className="mt-3 flex -space-x-1.5">
              {m.guests.slice(0, 5).map((g) => (
                <span key={g.id} className="grid size-6 place-items-center rounded-full bg-brand-wash text-[9px] font-semibold text-brand-ink ring-2 ring-surface">
                  {g.name.replace(/^Dr\. /, "").slice(0, 1).toUpperCase()}
                </span>
              ))}
              {!m.guests.length && <span className="text-xs text-ink-3">No guests yet</span>}
            </div>
          </div>
        </div>
        {copyError&&<p role="alert" className="mt-2 text-center text-xs text-bad">{copyError}</p>}
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {!SAMPLES&&<Button size="sm" variant="outline" className="rounded-full" onClick={()=>void copyLink()}>{copied?<Check/>:<Copy/>}{copied?"Copied":"Copy link"}</Button>}
          {live ? (
            <Button className="rounded-full bg-bad text-white hover:bg-bad/90" onClick={() => {if(SAMPLES){onClose();return;}window.location.assign(stageEntryPath(m.path,owner,m.intent??initialDeviceIntent()));}}>
              Enter the room <ArrowRight />
            </Button>
          ) : (
            <>
              {SAMPLES && (
              <>
              <Button size="sm" variant="outline" className="rounded-full">
                <SourceTile id="gcal" size="sm" className="border-0" /> Google
              </Button>
              <Button size="sm" variant="outline" className="rounded-full">
                <SourceTile id="outlook" size="sm" /> Outlook
              </Button>
              </>
              )}
              <Button size="sm" className="rounded-full" onClick={onClose}>
                Done
              </Button>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}
