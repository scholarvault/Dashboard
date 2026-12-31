import {Mail} from "lucide-react";
import {StudioLaunch} from "./StudioLaunch";
import {EmailDesign} from "./EmailDesign";
import {designOf,type MailDesign} from "@/lib/conferenceMail";
/**
 * Conference settings, redesigned (Dec 2026). Not the old long page with an
 * outline rail: a control panel.
 *  - A header card for the conference: its tile, name, mode and dates.
 *  - Groups on the left, each with a one-line summary and a warning dot when
 *    something is off (dates out of order, a fee with no amount). On phones the
 *    list is a drill-in: tap a group, its panel slides in, Back returns.
 *  - Edits are a draft. A save bar rises from the bottom with the number of
 *    changes, Discard and Save.
 *  - Key dates sit on a proportional rail with a Today line; each is a Hairline
 *    DatePicker. Fees use CurrencyInput, with the early bird price worked out
 *    live. Tracks are a TagInput. The team is Hairline TeamMembers. The danger
 *    zone uses HoldToConfirm.
 * Demo data on: the open conference's sample data, saved nowhere. Demo data
 * off: the edition's own fields, tracks, fees and team
 * (GET /real/organizer/:slug/settings); Save, and the close / offline /
 * archive holds, PATCH the same route (tracks are switched off, never
 * deleted).
 */
import { useMemo, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, Archive, CalendarDays, ChevronLeft, ChevronRight, EyeOff, Footprints, IndianRupee, Lock, Plus, Save, Settings2, Tags, Trash2, Undo2, UsersRound } from "lucide-react";
import { CurrencyInput } from "@/components/hairline/currency-input";
import { DatePicker } from "@/components/hairline/date-picker";
import { HoldToConfirm } from "@/components/hairline/hold-to-confirm";
import { Input } from "@/components/hairline/input";
import { NumberRoll } from "@/components/hairline/number-roll";
import { RadioGroup } from "@/components/hairline/radio-group";
import { StepperInput } from "@/components/hairline/stepper-input";
import { TagInput, type TagInputTag } from "@/components/hairline/tag-input";
import { TeamMembers, type TeamMember } from "@/components/hairline/team-members";
import { toast } from "@/components/hairline/toast-stack";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { ColorPicker } from "@/components/hairline/color-picker";
import { Health } from "@/preview/organizer/DelegatePath";
import { Seg } from "@/widgets/kit";
import { MODE_LABEL, PHASE_LABEL, daysUntil, longDate, shortDate, useCurrentConference, type Conference, type KeyDate, type Mode } from "../conferences";
import { AsyncButton, wait } from "../kit";
import { useOrgApi, useOrgQuery, useRealMode, useRefreshOrg } from "@/app/real/organizer";

type RealSettings = {
  edition: Record<string, unknown>;
  tracks: { id: string; name: string; is_active: boolean }[];
  fees: { id: string; name: string; amount: number; currency: string; is_active: boolean }[];
  team: { id: string; role: string; name: string | null; email: string | null }[];
};
type Ops = { real: boolean; data?: RealSettings; save: (d: Draft, previous: Draft) => Promise<void>; act: (a: "close" | "offline" | "archive") => Promise<void> };

/** The edition as a settings draft, from its own records. */
function istInput(value:unknown){
 const ms=Date.parse(String(value));
 return Number.isFinite(ms)?new Date(ms+19800000).toISOString().slice(0,16):"";
}
function fromReal(c: Conference, r: RealSettings): Draft {
  return {
    name: c.name,
    short: c.short,
    mode: c.mode,
    city: c.city ?? "",
    starts: c.starts,
    ends: c.ends,
    dates: c.dates,
    tracks: r.tracks.filter((t) => t.is_active).map((t) => ({ id: t.id, value: t.name })),
    fees: r.fees.filter((f) => f.is_active).map((f) => ({ id: f.id, label: f.name, currency: f.currency === "USD" || f.currency === "MYR" ? f.currency : "INR", amount: f.amount })),
    early: { on: false, off: 20 },
    submissionOpen:istInput(r.edition.submission_opens_at), registrationOpen:istInput(r.edition.registration_opens_at),
    mail: designOf(r.edition.settings),
    brand: brandOf(r.edition.settings),
  };
}

type Currency = "INR" | "USD" | "MYR";
type Fee = { id: string; label: string; currency: Currency; amount: number | null };
type Draft = {
  name: string;
  short: string;
  mode: Mode;
  city: string;
  starts: string;
  ends: string;
  dates: KeyDate[];
  tracks: TagInputTag[];
  fees: Fee[];
  early: { on: boolean; off: number };
  /** The conference's brand colour, "#RRGGBB" or "" (16 Dec 2026): suggested for letter and certificate accents. */
  submissionOpen:string; registrationOpen:string;
  brand: string; mail:MailDesign;
};

/** The saved brand colour from edition settings, or "". */
function brandOf(settings: unknown): string {
  const v = (settings as { brand_color?: unknown } | null)?.brand_color;
  return typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : "";
}
const BRAND_SWATCHES = ["#4A7A00", "#2F7A4F", "#23406E", "#3B6FD1", "#7A2E2E", "#B5741F", "#B48C32", "#24211C"] as const;

const TRACKS = ["Applied ML", "Security and trustworthy AI", "Networks", "Health informatics", "General"];
const FEES: Fee[] = [
  { id: "student", label: "Student (India)", currency: "INR", amount: 2499 },
  { id: "faculty", label: "Faculty (India)", currency: "INR", amount: 4999 },
  { id: "intl", label: "International", currency: "USD", amount: 120 },
  { id: "listener", label: "Listener", currency: "INR", amount: 999 },
];
/** The order the built-in dates must keep. Dates added by hand are left out. */
const ORDER = ["abstracts", "decisions", "early", "registration", "day"];

function fromConference(c: Conference): Draft {
  return {
    name: c.name,
    short: c.short,
    mode: c.mode,
    city: c.city ?? "",
    starts: c.starts,
    ends: c.ends,
    dates: c.dates,
    tracks: TRACKS.map((t) => ({ id: t, value: t })),
    fees: FEES,
    early: { on: true, off: 20 },
    submissionOpen:"", registrationOpen:"", brand: "", mail:designOf(null),
  };
}

/** Pairs of built-in dates that are out of order, as "A is after B". */
function dateIssues(d: Draft): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of d.dates) if (!k.at) out[k.id] = "Choose a date";
  const known = ORDER.map((id) => d.dates.find((k) => k.id === id)).filter(Boolean) as KeyDate[];
  for (let i = 1; i < known.length; i++) {
    const prev = known[i - 1];
    if (known[i].at < prev.at) out[known[i].id] = `Comes before "${prev.label}"`;
  }
  if (d.ends && d.starts && d.ends < d.starts) out.ends = "Ends before it starts";
  return out;
}

const money = (f: Fee, n: number | null) => (n == null ? "—" : new Intl.NumberFormat("en-IN", { style: "currency", currency: f.currency, maximumFractionDigits: 0 }).format(n));

type GroupId = "studio" | "mail" | "basics" | "dates" | "tracks" | "fees" | "team" | "check" | "danger";
type Group = { id: GroupId; label: string; icon: ReactNode; line: string; summary: (d: Draft) => string; warn?: (d: Draft) => boolean };

const GROUPS: Group[] = [
  {id:"studio",label:"Website Studio",icon:<Mail/>,line:"Design a website draft, plan the programme and preview forms.",summary:()=>"Pages, images and design"},
  {id:"mail",label:"Email design",icon:<Mail/>,line:"Logo, colour and closing line for conference notifications.",summary:d=>d.mail.logo?"Custom logo":"ScholarVault"},
  { id: "basics", label: "Basics", icon: <Settings2 />, line: "Name, format, place and the days it runs.", summary: (d) => `${MODE_LABEL[d.mode]}${d.city ? ` · ${d.city}` : ""}` },
  { id: "dates", label: "Key dates", icon: <CalendarDays />, line: "Deadlines authors and delegates plan around.", summary: (d) => `${d.dates.length} dates`, warn: (d) => Object.keys(dateIssues(d)).length > 0 },
  { id: "tracks", label: "Tracks", icon: <Tags />, line: "What authors pick when they submit.", summary: (d) => `${d.tracks.length} tracks`, warn: (d) => d.tracks.length === 0 },
  { id: "fees", label: "Fees", icon: <IndianRupee />, line: "Registration prices, and the early bird.", summary: (d) => `${d.fees.length} prices${d.early.on ? ` · early bird ${d.early.off}% off` : ""}`, warn: (d) => d.fees.some((f) => f.amount == null || !f.label.trim()) },
  { id: "team", label: "Team", icon: <UsersRound />, line: "Who can run this conference with you.", summary: () => "Roles and invites" },
  { id: "check", label: "Delegate check", icon: <Footprints />, line: "Walk the site the way a delegate would.", summary: () => "Run any time" },
  { id: "danger", label: "Close or archive", icon: <Lock />, line: "Stop submissions, hide the page, archive the year.", summary: () => "Hold to confirm" },
];

export function ConferenceSettings() {
  const c = useCurrentConference();
  const real = useRealMode();
  const q = useOrgQuery<RealSettings>("org-settings", (slug) => `/real/organizer/${slug}/settings`);
  const api = useOrgApi();
  const refresh = useRefreshOrg();
  if (!c) return <p className="text-sm text-ink-3">Open a conference to see its settings.</p>;
  if (real && q.slug && q.isLoading) return <div className="h-64 animate-pulse rounded-2xl border border-line bg-surface" aria-busy="true" />;
  if (real && !q.data && q.error) return <p className="rounded-xl bg-bad-wash p-4 text-[13px] text-bad">{(q.error as Error).message}</p>;
  const ops: Ops = {
    real: real && Boolean(q.slug),
    data: q.data,
    save: async (d, previous) => {
      const changed=(k:keyof Draft)=>JSON.stringify(d[k])!==JSON.stringify(previous[k]);
      await api(`/real/organizer/${q.slug}/settings`, { method: "PATCH", body: JSON.stringify({
        ...Object.fromEntries((["name","short","mode","city","starts","ends","brand","fees","mail","submissionOpen","registrationOpen"] as const).filter(changed).map(k=>[k,d[k]])),
        dates:d.dates.filter(k=>previous.dates.find(v=>v.id===k.id)?.at!==k.at).map(({id,at})=>({id,at})),
        tracks:changed("tracks")?d.tracks.map(t=>t.value):undefined
      }) });
      refresh("org-settings");
    },
    act: async (action) => {
      await api(`/real/organizer/${q.slug}/settings`, { method: "PATCH", body: JSON.stringify({ action }) });
      refresh("org-settings");
    },
  };
  return <Panel key={c.id} c={c} ops={ops} />;
}

function Panel({ c, ops }: { c: Conference; ops: Ops }) {
  const [saved, setSaved] = useState(() => (ops.real && ops.data ? fromReal(c, ops.data) : fromConference(c)));
  const [draft, setDraft] = useState(saved);
  const [beforeImport,rememberImport]=useState<Draft|null>(null);
  function importSettings(input:Record<string,string>|null){
    if(input===null){if(beforeImport)setDraft(beforeImport);rememberImport(null);return}
    const next:Draft={...draft};
    for(const k of ['short','name'] as const)if(typeof input[k]==='string'&&input[k].trim())next[k]=input[k].trim();
    if(input.mode)next.mode=input.mode==='Hybrid'?'hybrid':input.mode==='In person'?'in-person':'online';
    for(const k of ['starts','ends'] as const)if(/^\d{4}-\d\d-\d\d$/.test(input[k]))next[k]=input[k];
    for(const [key,id,label] of [['submissionCloses','abstracts','Abstract deadline'],['registrationCloses','registration','Registration deadline']]){
      if(!/^\d{4}-\d\d-\d\d$/.test(input[key]))continue;
      const item={id,label,at:input[key]};
      next.dates=next.dates.some(x=>x.id===id)?next.dates.map(x=>x.id===id?{...x,at:item.at}:x):[...next.dates,item];
    }
    if(input.submissionOpens)next.submissionOpen=input.submissionOpens+'T00:00';
    if(input.registrationOpens)next.registrationOpen=input.registrationOpens+'T00:00';
    if(input.tracks){
      next.tracks=[...draft.tracks];
      for(const value of input.tracks.split('\n').map(s=>s.trim()).filter(Boolean)){
        if(next.tracks.length<12&&!next.tracks.some(x=>x.value.toLowerCase()===value.toLowerCase()))next.tracks.push({id:crypto.randomUUID(),value});
      }
    }
    if(input.fees){
      next.fees=draft.fees.map(x=>({...x}));
      for(const line of input.fees.split('\n')){
        const [label,currency,raw]=line.split('|').map(s=>s.trim());
        if(!label||!['INR','USD','MYR'].includes(currency)||!/^\d{1,7}(\.\d{1,2})?$/.test(raw))continue;
        const fee=next.fees.find(f=>f.currency===currency&&f.label.trim().toLowerCase()===label.toLowerCase());
        if(fee)fee.amount=Number(raw);
        else next.fees.push({id:'fee-'+crypto.randomUUID(),label,currency:currency as Currency,amount:Number(raw)});
      }
    }
    rememberImport(draft);setDraft(next);
  }
  const [group, setGroup] = useState<GroupId>("basics");
  const [opened, setOpened] = useState(false); // phones: a group's panel is showing
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const changes = useMemo(() => (Object.keys(draft) as (keyof Draft)[]).filter((k) => JSON.stringify(draft[k]) !== JSON.stringify(saved[k])).length, [draft, saved]);
  const g = GROUPS.find((x) => x.id === group)!;

  return (
    <div className="flex flex-col gap-4 pb-24">
      <Header c={c} d={draft} />

      <div className="lg:grid lg:grid-cols-[250px_minmax(0,1fr)] lg:items-start lg:gap-6">
        <nav aria-label="Settings groups" className={cn("flex flex-col gap-1 lg:sticky lg:top-0", opened && "hidden lg:flex")}>
          {GROUPS.map((x) => {
            const on = x.id === group;
            const warn = x.warn?.(draft);
            return (
              <button
                key={x.id}
                type="button"
                onClick={() => (setGroup(x.id), setOpened(true))}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                  "max-lg:border max-lg:border-line max-lg:bg-surface",
                  x.id === "danger" && "max-lg:mt-2",
                  !on && "lg:hover:bg-sunken/70",
                )}
              >
                {on && <motion.span layoutId="settings-on" className="absolute inset-0 hidden rounded-xl border border-line bg-surface shadow-sm lg:block" transition={{ type: "spring", stiffness: 520, damping: 40 }} />}
                <span className={cn("relative grid size-8 shrink-0 place-items-center rounded-lg [&_svg]:size-4", x.id === "danger" ? "bg-bad-wash text-bad" : "bg-sunken text-ink-2")}>{x.icon}</span>
                <span className="relative min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium text-ink">{x.label}</span>
                  <span className="block truncate text-[11px] text-ink-3">{x.summary(draft)}</span>
                </span>
                {warn && <span className="relative size-2 shrink-0 rounded-full bg-warn" aria-label="Needs a look" />}
                <ChevronRight className="relative size-4 shrink-0 text-ink-3 lg:hidden" />
              </button>
            );
          })}
        </nav>

        <section aria-label={g.label} className={cn("min-w-0 overflow-x-clip", !opened && "hidden lg:block")}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={group} initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }} className="flex flex-col gap-4">
              <div className="flex items-start gap-2">
                <Button size="icon-sm" variant="ghost" className="-ml-1.5 lg:hidden" aria-label="All settings" onClick={() => setOpened(false)}>
                  <ChevronLeft />
                </Button>
                <div className="min-w-0">
                  <h2 className="text-[17px] font-semibold tracking-tight text-ink">{g.label}</h2>
                  <p className="text-xs text-ink-3">{g.line}</p>
                </div>
              </div>
              {group === "studio" && <><StudioLaunch stage={importSettings} pending={changes>0} slug={String(ops.data?.edition.slug??"")} edition={ops.data?.edition && {...ops.data.edition, previewEnd:draft.ends, submission_opens_at:draft.submissionOpen,registration_opens_at:draft.registrationOpen,submission_closes_at:draft.dates.find(k=>k.id==="abstracts")?.at??ops.data.edition.submission_closes_at,registration_closes_at:draft.dates.find(k=>k.id==="registration")?.at??ops.data.edition.registration_closes_at}} fees={draft.fees.flatMap(f=>f.amount==null?[]:[{name:f.label,currency:f.currency,amount:f.amount,is_active:true}])} name={draft.name} short={draft.short} tracks={draft.tracks.map(t=>t.value)} date={draft.starts} mode={MODE_LABEL[draft.mode]} /><StudioDefaults/></>}
              {group === "mail" && <EmailDesign value={draft.mail} tag={draft.short} change={mail=>set({mail})}/>}
              {group === "basics" && <Basics d={draft} set={set} />}
              {group === "dates" && <Dates real={ops.real} d={draft} set={set} />}
              {group === "tracks" && <Tracks d={draft} set={set} />}
              {group === "fees" && <Fees d={draft} set={set} goDates={() => setGroup("dates")} />}
              {group === "team" && <Team c={c} ops={ops} />}
              {group === "check" && <Health />}
              {group === "danger" && <Danger c={c} ops={ops} />}
            </motion.div>
          </AnimatePresence>
        </section>
      </div>

      <SaveBar
        changes={changes}
        blocked={Object.keys(dateIssues(draft)).length > 0}
        onDiscard={() => setDraft(saved)}
        onSave={async () => {
          if (ops.real) {
            try {
              await ops.save(draft,saved);
            } catch (e) {
              toast.error("Not saved", { description: e instanceof Error ? e.message : undefined });
              throw e;
            }
            setSaved(draft);
            toast.success("Settings saved", { description: "The conference page and your site read the change." });
            return;
          }
          await wait(800);
          setSaved(draft);
          toast.success("Settings saved", { description: "Sample: kept in this tab only. Nothing was published or emailed." });
        }}
      />
    </div>
  );
}

/* ── header ─────────────────────────────────────────────── */

function Header({ c, d }: { c: Conference; d: Draft }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 sm:p-4">
      <span className="grid size-11 shrink-0 place-items-center rounded-xl text-[12px] font-bold text-white" style={{ background: `var(--chart-${c.tone})` }}>
        {c.series.slice(0, 4)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold text-ink">{d.name || "Untitled conference"}</p>
        <p className="truncate text-xs text-ink-3">
          {d.short} · {MODE_LABEL[d.mode]} · {!d.starts || !d.ends || d.starts === d.ends ? longDate(d.starts) : `${shortDate(d.starts)} – ${longDate(d.ends)}`}
        </p>
      </div>
      <span className="hidden shrink-0 rounded-full bg-sunken px-2.5 py-1 text-[11px] font-medium text-ink-2 sm:inline">{PHASE_LABEL[c.phase]}</span>
      {c.sample && <span className="shrink-0 rounded-full border border-dashed border-line-strong px-2 py-0.5 text-[10px] font-medium text-ink-3">Sample</span>}
    </div>
  );
}

/* ── basics ─────────────────────────────────────────────── */

function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("rounded-2xl border border-line bg-surface p-4", className)}>{children}</div>;
}

function Basics({ d, set }: { d: Draft; set: (p: Partial<Draft>) => void }) {
  const issues = dateIssues(d);
  return (
    <>
      <Card className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_200px]">
        <Input label="Full name" value={d.name} onValueChange={(name) => set({ name })} hint="On the site, letters and certificates." />
        <Input label="Short name" value={d.short} onValueChange={(short) => set({ short })} hint="In emails and the switcher." />
      </Card>
      <Card>
        <RadioGroup
          label="How it runs"
          variant="cards"
          orientation="horizontal"
          value={d.mode}
          onValueChange={(v) => set({ mode: v as Mode })}
          options={[
            { value: "in-person", label: "In person", description: "Everyone at the venue. Letters carry visa details." },
            { value: "online", label: "Online", description: "Talks on the Virtual Stage. One-page letters." },
            { value: "hybrid", label: "Hybrid", description: "A venue, and online talks for those who can't travel." },
          ]}
        />
        <AnimatePresence initial={false}>
          {d.mode !== "online" && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
              <Input className="mt-3" label="City" value={d.city} onValueChange={(city) => set({ city })} placeholder="e.g. New Delhi" hint="The full venue address is in the acceptance letter settings." />
            </motion.div>
          )}
        </AnimatePresence>
        {/* The conference's own colour (16 Dec 2026): the letter studio suggests it first for the accent. */}
        <ColorPicker
          className="mt-3"
          label="Brand colour"
          hint="Your conference's main colour, as on its website. Suggested first for the acceptance letter's accent."
          value={d.brand || null}
          onValueChange={(v) => set({ brand: v ? v.toUpperCase() : "" })}
          format="hex"
          swatches={BRAND_SWATCHES}
        />
      </Card>
      <Card className="grid gap-3 sm:grid-cols-2">
        <DatePicker label="First day" value={d.starts || null} onValueChange={(v) => v && set({ starts: v })} />
        <DatePicker label="Last day" value={d.ends || null} min={d.starts || undefined} onValueChange={(v) => v && set({ ends: v })} error={issues.ends} />
      </Card>
    </>
  );
}

/* ── key dates ──────────────────────────────────────────── */

function Dates({ real, d, set }: { real: boolean; d: Draft; set: (p: Partial<Draft>) => void }) {
  const issues = dateIssues(d);
  const sorted = [...d.dates].sort((a, b) => a.at.localeCompare(b.at));
  const change = (id: string, patch: Partial<KeyDate>) => set({ dates: d.dates.map((k) => (k.id === id ? { ...k, ...patch } : k)) });
  const shift = (iso: string, days: number) => {
    const t = new Date(`${iso}T00:00:00`);
    t.setDate(t.getDate() + days);
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
  };
  return (
    <>
      <Card className="grid gap-3 sm:grid-cols-2">
        {(["submissionOpen","registrationOpen"] as const).map(key=><label key={key} className="grid min-w-0 gap-2 text-sm">{key==="submissionOpen"?"Abstract submissions open":"Registration opens"} · IST
          <input type="datetime-local" className="min-w-0 w-full max-w-full appearance-none rounded-lg border border-line bg-sunken p-2 text-base" value={d[key]} onChange={e=>set({[key]:e.target.value})}/>
        </label>)}
        <p className="text-xs text-ink-3 sm:col-span-2">Leave blank for no opening restriction. Closing dates are managed below.</p>
      </Card>
      <Rail dates={sorted.filter(k=>k.at)} issues={issues} />
      <Card className="p-0">
        <ul className="divide-y divide-line">
          <AnimatePresence initial={false}>
            {d.dates.map((k) => {
              const n = daysUntil(k.at);
              const builtIn = ORDER.includes(k.id);
              return (
                <motion.li key={k.id} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                  <div className="grid items-start gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_220px_auto] sm:items-center sm:gap-3">
                    <div className="min-w-0">
                      {builtIn ? <p className="text-[13px] font-medium text-ink">{k.label}</p> : <Input aria-label="Date name" size="sm" value={k.label} onValueChange={(label) => change(k.id, { label })} />}
                      <p className={cn("text-[11px]", issues[k.id] ? "text-warn" : "text-ink-3")}>
                        {issues[k.id] ? (
                          <span className="inline-flex items-center gap-1">
                            <AlertTriangle className="size-3" /> {issues[k.id]}
                          </span>
                        ) : n < 0 ? `${-n} days ago` : n === 0 ? "Today" : `In ${n} days`}
                      </p>
                    </div>
                    <DatePicker label={<span className="sr-only">{k.label}</span>} value={k.at || null} onValueChange={(v) => v && change(k.id, { at: v })} />
                    <div className="flex gap-1">
                      {k.id === "abstracts" && !!k.at && (
                        <Button size="xs" variant="outline" onClick={() => (change(k.id, { at: shift(k.at, 7) }), toast.success("Abstracts close a week later", { description: "Save to change it on the site." }))}>
                          +7 days
                        </Button>
                      )}
                      {(!builtIn || !k.at) && (
                        <Button size="icon-xs" variant="ghost" aria-label={`Remove ${k.label}`} onClick={() => set({ dates: d.dates.filter((x) => x.id !== k.id) })}>
                          <Trash2 />
                        </Button>
                      )}
                    </div>
                  </div>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
        <div className="border-t border-line p-2">
          {real ? <div className="flex flex-wrap gap-2">{[["abstracts","Submissions close"],["registration","Registration closes"]].map(([id,label])=>d.dates.some(k=>k.id===id)?null:<Button key={id} size="sm" variant="ghost" onClick={()=>set({dates:[...d.dates,{id,label,at:""}]})}><Plus/>{label}</Button>)}</div> : <Button size="sm" variant="ghost" onClick={() => set({ dates: [...d.dates, { id: `own-${Date.now()}`, label: "Camera-ready due", at: d.dates.at(-1)?.at ?? d.starts }] })}>
            <Plus /> Add a date
          </Button>}
        </div>
      </Card>
    </>
  );
}

/** The dates on one line, spaced by how far apart they really are, with Today. */
function Rail({ dates, issues }: { dates: KeyDate[]; issues: Record<string, string> }) {
  if (!dates.length) return null;
  const t = (iso: string) => new Date(`${iso}T00:00:00`).getTime();
  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const lo = Math.min(t(dates[0].at), t(todayIso));
  const hi = Math.max(t(dates.at(-1)!.at), t(todayIso));
  const pos = (iso: string) => (hi === lo ? 50 : ((t(iso) - lo) / (hi - lo)) * 100);
  return (
    <Card className="px-5 pb-3 pt-9 sm:px-8">
      <div className="relative h-10 sm:h-[92px]">
        <div className="absolute inset-x-0 top-2 h-0.5 rounded-full bg-line" />
        <motion.div className="absolute left-0 top-2 h-0.5 rounded-full bg-ink" initial={false} animate={{ width: `${pos(todayIso)}%` }} transition={{ type: "spring", stiffness: 200, damping: 30 }} />
        <motion.span className="absolute -top-7 -translate-x-1/2 whitespace-nowrap rounded-full bg-ink px-1.5 py-px text-[10px] font-medium text-primary-foreground" initial={false} animate={{ left: `${pos(todayIso)}%` }}>
          Today
        </motion.span>
        {dates.map((k, i) => (
          <motion.div key={k.id} layout className="absolute top-0 flex -translate-x-1/2 flex-col items-center" initial={false} animate={{ left: `${pos(k.at)}%` }} transition={{ type: "spring", stiffness: 260, damping: 30 }}>
            <span className={cn("size-[18px] rounded-full border-2 bg-surface", issues[k.id] ? "border-warn" : t(k.at) < t(todayIso) ? "border-ink bg-ink" : "border-ink")} />
            <span
              className={cn(
                "absolute hidden w-24 text-[10px] leading-tight text-ink-2 sm:block",
                i % 2 === 1 ? "top-[54px]" : "top-6",
                pos(k.at) < 8 ? "left-0 text-left" : pos(k.at) > 92 ? "right-0 text-right" : "left-1/2 -translate-x-1/2 text-center",
              )}
            >
              {k.label}
              <span className="block text-ink-3">{shortDate(k.at)}</span>
            </span>
          </motion.div>
        ))}
      </div>
    </Card>
  );
}

/* ── tracks ─────────────────────────────────────────────── */

function Tracks({ d, set }: { d: Draft; set: (p: Partial<Draft>) => void }) {
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_260px]">
      <Card>
        <TagInput
          label="Tracks"
          placeholder="Add a track and press Enter"
          hint="Paste a list to add several. Authors pick one when they submit."
          value={d.tracks}
          onValueChange={(tracks) => set({ tracks })}
          max={12}
          suggestions={["Education technology", "Natural language processing", "Computer vision", "Data engineering", "Human–computer interaction"].map((value) => ({ value }))}
        />
      </Card>
      <div className="rounded-2xl border border-dashed border-line-strong p-3">
        <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-ink-3">How authors see it</p>
        <div className="rounded-xl border border-line bg-surface p-1 shadow-sm">
          {d.tracks.length === 0 && <p className="p-2 text-xs text-ink-3">No tracks yet. Authors can't submit until there's one.</p>}
          <AnimatePresence initial={false}>
            {d.tracks.map((t, i) => (
              <motion.p key={t.id} layout initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96 }} className={cn("truncate rounded-lg px-2.5 py-1.5 text-[13px] text-ink", i === 0 && "bg-sunken")}>
                {t.label ?? t.value}
              </motion.p>
            ))}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

/* ── fees ───────────────────────────────────────────────── */

function Fees({ d, set, goDates }: { d: Draft; set: (p: Partial<Draft>) => void; goDates: () => void }) {
  const early = d.dates.find((k) => k.id === "early");
  const change = (id: string, patch: Partial<Fee>) => set({ fees: d.fees.map((f) => (f.id === id ? { ...f, ...patch } : f)) });
  const cut = (n: number | null) => (n == null ? null : Math.round(n * (1 - d.early.off / 100)));
  return (
    <>
      <Card className="p-0">
        <div className="hidden grid-cols-[minmax(0,1fr)_96px_170px_110px_32px] gap-3 border-b border-line px-3 py-2 text-[11px] font-medium text-ink-3 md:grid">
          <span>Category</span>
          <span>Currency</span>
          <span>Price</span>
          <span className="text-right">{d.early.on ? "Early bird" : ""}</span>
          <span />
        </div>
        <ul className="divide-y divide-line">
          <AnimatePresence initial={false}>
            {d.fees.map((f) => (
              <motion.li key={f.id} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 p-3 md:grid-cols-[minmax(0,1fr)_96px_170px_110px_32px] md:gap-3">
                  <Input aria-label="Category" size="sm" value={f.label} onValueChange={(label) => change(f.id, { label })} error={f.label.trim() ? undefined : "Name it"} />
                  <Seg value={f.currency} onChange={(currency) => change(f.id, { currency, amount: f.amount })} options={[{ value: "INR", label: "₹" }, { value: "USD", label: "$" }, { value: "MYR", label: "RM" }]} />
                  <CurrencyInput label={<span className="sr-only">{`${f.label} price`}</span>} size="sm" locale="en-IN" currency={f.currency} value={f.amount} min={0} onValueChange={(amount) => change(f.id, { amount })} error={f.amount == null ? "Set a price" : undefined} className="max-md:col-span-1" />
                  <div className="flex items-center justify-end gap-1 md:contents">
                  <span className="num text-right text-[13px] font-medium text-ink max-md:text-xs">
                    {d.early.on && f.amount != null ? (
                      <>
                        <span className="text-ink-3 md:hidden">Early </span>
                        {money(f, cut(f.amount))}
                      </>
                    ) : null}
                  </span>
                  <Button size="icon-xs" variant="ghost" aria-label={`Remove ${f.label}`} onClick={() => set({ fees: d.fees.filter((x) => x.id !== f.id) })}>
                    <Trash2 />
                  </Button>
                  </div>
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
        <div className="border-t border-line p-2">
          <Button size="sm" variant="ghost" onClick={() => set({ fees: [...d.fees, { id: `fee-${Date.now()}`, label: "New category", currency: "INR", amount: null }] })}>
            <Plus /> Add a category
          </Button>
        </div>
      </Card>

      <Card className="flex flex-col gap-3">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-ink">Early bird</p>
            <p className="text-xs text-ink-3">
              {early ? (
                <>
                  Ends on the Early bird date in Key dates, {longDate(early.at)}.{" "}
                  <button type="button" className="font-medium text-ink underline underline-offset-2" onClick={goDates}>
                    Change it
                  </button>
                </>
              ) : (
                "Add an Early bird date in Key dates to set when it ends."
              )}
            </p>
          </div>
          <Switch checked={d.early.on} onCheckedChange={(on) => set({ early: { ...d.early, on } })} aria-label="Early bird" />
        </div>
        <AnimatePresence initial={false}>
          {d.early.on && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
              <div className="flex flex-wrap items-end gap-4 pt-1">
                <StepperInput label="Off every price" value={d.early.off} onValueChange={(off) => set({ early: { ...d.early, off } })} min={5} max={50} step={5} unit="%" />
                <p className="text-xs text-ink-3">
                  {d.fees[0]?.label || "The first category"} pays <span className="num font-semibold text-ink">{d.fees[0]?.currency === "USD" ? "$" : "₹"}<NumberRoll value={cut(d.fees[0]?.amount ?? 0) ?? 0} /></span> before the date.
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </Card>
      <p className="text-[11px] text-ink-3">Sample prices. Payment gateways are switched on per conference in the Connections tab.</p>
    </>
  );
}

/* ── team ───────────────────────────────────────────────── */

const ROLES = [
  { value: "organizer", label: "Organizer", description: "Everything except money and the team." },
  { value: "track", label: "Track chair", description: "Screens and decides papers in their tracks." },
  { value: "finance", label: "Finance", description: "Registrations, refunds and invoices." },
  { value: "viewer", label: "Viewer", description: "Sees everything, changes nothing." },
];

function Team({ c, ops }: { c: Conference; ops: Ops }) {
  if (ops.real) return <RealTeam c={c} rows={ops.data?.team ?? []} />;
  return <SampleTeam c={c} />;
}

/** The real team (conference_members). Team changes have no route in this app yet, so they say so. */
function RealTeam({ c, rows }: { c: Conference; rows: RealSettings["team"] }) {
  const [members, setMembers] = useState<TeamMember[]>(rows.map((m) => ({ id: m.id, name: m.name ?? m.email ?? "Member", email: m.email ?? "", role: m.role === "chair" ? "Chair" : m.role, status: "active" as const, locked: m.role === "chair" })));
  const notHere = async () => {
    throw new Error("Team changes aren't connected in this app yet.");
  };
  return <TeamMembers title={`People on ${c.short}`} description="Everyone with an active role on this conference." roles={ROLES} inviteRole="organizer" value={members} onValueChange={setMembers} onInvite={notHere} onRoleChange={notHere} onRemove={notHere} onResend={notHere} resendAfter={30} />;
}

function SampleTeam({ c }: { c: Conference }) {
  const [members, setMembers] = useState<TeamMember[]>([
    { id: "me", name: "Shyam R", email: "shyam@example.edu", role: "Chair", status: "active", lastActiveAt: Date.now(), you: true, locked: true },
    { id: "t1", name: "Sample organizer", email: "organizer@example.edu", role: "organizer", status: "active", lastActiveAt: Date.now() - 3 * 3600_000 },
    { id: "t2", email: "finance@example.org", role: "finance", status: "invited", invitedAt: Date.now() - 40_000 },
  ]);
  return (
    <TeamMembers
      title={`People on ${c.short}`}
      description="Sample team. Invites show here and are never emailed from this preview."
      roles={ROLES}
      inviteRole="organizer"
      value={members}
      onValueChange={setMembers}
      onInvite={async (emails, role) => {
        await wait(700);
        return emails.map((email) => ({ id: email, email, role, status: "invited" as const, invitedAt: Date.now() }));
      }}
      onRoleChange={() => wait(500)}
      onRemove={() => wait(500)}
      onResend={() => wait(500)}
      resendAfter={30}
    />
  );
}

/* ── danger zone ────────────────────────────────────────── */

function Danger({ c, ops }: { c: Conference; ops?: Ops }) {
  const [done, setDone] = useState<Record<string, boolean>>({});
  const rows = [
    { id: "close", icon: <Lock />, title: "Close submissions now", line: "The Submit button on your site turns into “Submissions closed”. Papers already in stay in.", hold: "Hold to close" },
    { id: "hide", icon: <EyeOff />, title: "Take the conference page offline", line: "Visitors see a short holding page. Authors keep their dashboards.", hold: "Hold to take offline" },
    { id: "archive", icon: <Archive />, title: `Archive ${c.short}`, line: "Read-only from then on. Certificates and DOIs keep working; nothing is deleted.", hold: "Hold to archive" },
  ];
  return (
    <div className="flex flex-col gap-2">
      {rows.map((r) => (
        <div key={r.id} className={cn("flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center", done[r.id] ? "border-line bg-paper" : "border-bad/25 bg-surface")}>
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-bad-wash text-bad [&_svg]:size-4">{r.icon}</span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-ink">{r.title}</p>
            <p className="text-xs text-ink-3">{r.line}</p>
          </div>
          {done[r.id] ? (
            ops?.real ? (
              <span className="text-xs font-medium text-ink-2">Done</span>
            ) : (
              <Button size="sm" variant="outline" onClick={() => setDone((x) => ({ ...x, [r.id]: false }))}>
                <Undo2 /> Undo
              </Button>
            )
          ) : (
            <HoldToConfirm
              duration={1200}
              labels={{ idle: r.hold, holding: "Keep holding", pending: "Working", success: "Done" }}
              onConfirm={async () => {
                if (ops?.real) {
                  try {
                    await ops.act(r.id as "close" | "offline" | "archive");
                  } catch (e) {
                    toast.error("Not done", { description: e instanceof Error ? e.message : undefined });
                    throw e;
                  }
                  setDone((x) => ({ ...x, [r.id]: true }));
                  toast.success(`${r.title}: done`);
                  return;
                }
                await wait(600);
                setDone((x) => ({ ...x, [r.id]: true }));
                toast.success(`${r.title}: done`, { description: "Sample: nothing changed on the live site." });
              }}
            />
          )}
        </div>
      ))}
      <p className="text-[11px] text-ink-3">Each one needs a long press so it can't happen by a stray tap.{ops?.real ? "" : " Sample: nothing here touches a real conference."}</p>
    </div>
  );
}

/* ── save bar ───────────────────────────────────────────── */

function SaveBar({ changes, blocked, onDiscard, onSave }: { changes: number; blocked: boolean; onDiscard: () => void; onSave: () => Promise<void> }) {
  return (
    <AnimatePresence>
      {changes > 0 && (
        <motion.div
          initial={{ y: 24, opacity: 0, scale: 0.97 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: 24, opacity: 0, scale: 0.97 }}
          transition={{ type: "spring", stiffness: 420, damping: 34 }}
          className="fixed inset-x-3 bottom-[96px] z-40 mx-auto flex max-w-md items-center gap-2 rounded-2xl border border-line bg-surface p-2 pl-4 shadow-float md:bottom-5 [:root[data-dock-hidden]_&]:bottom-[max(env(safe-area-inset-bottom),14px)]"
          role="status"
        >
          <p className="min-w-0 flex-1 text-[13px] text-ink">
            {blocked ? (
              <span className="flex items-center gap-1.5 text-warn">
                <AlertTriangle className="size-4 shrink-0" /> Fix the dates first
              </span>
            ) : (
              <>
                <span className="num font-semibold">
                  <NumberRoll value={changes} />
                </span>{" "}
                unsaved {changes === 1 ? "change" : "changes"}
              </>
            )}
          </p>
          <Button size="sm" variant="ghost" onClick={onDiscard}>
            Discard
          </Button>
          <AsyncButton run={onSave} disabled={blocked} icon={<Save />} labels={{ idle: "Save", pending: "Saving", success: "Saved" }} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function StudioDefaults(){
 const snippet='<div data-sv-contact></div>\n<script defer src="https://app.scholarvault.in/conference-contact.js"></script>';
 return <section className="grid min-w-0 gap-4">
 <div className="rounded-xl border border-line bg-surface p-4"><p className="text-xs text-ink-2">All editions · Automatic</p><h3 className="my-2 font-semibold">Corresponding author</h3>
 <p className="text-sm">Email receives official decisions. Authors can add one other way to reach them for conference updates.</p>
 <div className="mt-4 grid gap-2 border-t border-line pt-3 text-sm"><span>Phone · WhatsApp, calls, SMS or Viber</span><span>Username or ID · Telegram, LINE or Messenger</span></div></div>
 <details><summary className="cursor-pointer text-sm font-medium">Use on a separate conference website</summary><p className="my-3 text-sm">Add once inside your abstract form template. Submit the entire form as FormData to the ScholarVault abstract endpoint. All editions using this template inherit updates.</p>
 <textarea readOnly onFocus={e=>e.target.select()} className="w-full rounded-lg border border-line bg-sunken p-3 font-mono text-sm" rows={5} aria-label="Contact embed code" value={snippet}/></details></section>
}
