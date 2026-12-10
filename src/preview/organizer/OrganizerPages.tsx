/**
 * The rest of the organizer workspace, from the live portal's Messages,
 * Connections, Conference series, Virtual Stages hub, the notification bell
 * and the edition gear menu (Letterhead engine, System health & SCVS,
 * Edition setup, Website connection kit). Redrawn, not copied.
 * Sample data.
 */
import { Fragment, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { SignaturePad } from "@/components/hairline/signature-pad";
import { OutlineFrame, SectionHead } from "./OutlineFrame";
import {
  AlertTriangle,
  Bell,
  CalendarDays,
  Check,
  CircleDot,
  ClipboardCheck,
  Code2,
  Copy,
  FileDown,
  FileText,
  HandCoins,
  Mail,
  MailX,
  Mic,
  Plus,
  Radio,
  Send,
  ShieldCheck,
  Sparkles,
  Stamp,
  Upload,
  UserPlus,
  Webhook,
} from "lucide-react";
import { HoldToConfirm } from "@/components/hairline/hold-to-confirm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { Seg, Tag } from "@/widgets/kit";
import { SourceTile } from "@/widgets/sources";
import { Health } from "./DelegatePath";
import { MeetingsPanel } from "./Meetings";
import { SegmentedControl } from "@/components/hairline/segmented-control";
import { EmailLog } from "@/app/organizer/messages/EmailLog";

const hold = () => new Promise<void>((r) => setTimeout(r, 600));

/* ── Inbox (the bell, as a page) ──────────────────────────── */

const INBOX = [
  { id: 1, icon: HandCoins, tone: "warn", title: "Bank wire waiting for approval", body: "V. Krishnan · ₹2,499 · UTR 4021 7781", when: "Today 10:12", act: "Review wire", needs: true },
  { id: 2, icon: UserPlus, tone: "info", title: "2 role applications waiting", body: "A committee member and a speaker, from the public site", when: "Today 09:40", act: "Open requests", needs: true },
  { id: 3, icon: MailX, tone: "bad", title: "Decision email bounced", body: "Author of SV-ICDS-0398 · mailbox full", when: "Today 08:05", act: "Fix address", needs: true, href: "/organize/messages?log=SV-ICDS-0398" },
  { id: 4, icon: AlertTriangle, tone: "warn", title: "Google Analytics check failed", body: "The service account cannot read the property", when: "Yesterday", act: "Open connection", needs: true },
  { id: 5, icon: ClipboardCheck, tone: "ink", title: "4 new submissions", body: "Applied ML 2 · Networks 1 · Health 1", when: "Yesterday", act: "Screen", needs: false },
  { id: 6, icon: Check, tone: "ok", title: "Reviewer 1 submitted a review", body: "SV-ICDS-0412 · Minor revision", when: "2 Dec", act: "View", needs: false },
  { id: 7, icon: FileDown, tone: "ok", title: "Acceptance letter downloaded", body: "A. Rao · SV-ICDS-0361", when: "6 Dec", act: "Email log", needs: false, href: "/organize/messages?log=SV-ICDS-0361" },
  { id: 8, icon: Mail, tone: "ink", title: "1 accepted author hasn't downloaded the letter", body: "N. Kulkarni · SV-ICDS-0352 · sent 5 Dec", when: "Today", act: "Open Accepted", needs: false, href: "/organize/abstracts" },
];
const TONE: Record<string, string> = { warn: "bg-warn-wash text-warn", info: "bg-info-wash text-info", bad: "bg-bad-wash text-bad", ok: "bg-ok-wash text-ok", ink: "bg-sunken text-ink-2" };

export function OrganizerInbox() {
  const navigate = useNavigate();
  const [f, setF] = useState<"needs" | "all">("needs");
  const [done, setDone] = useState<Set<number>>(new Set());
  const list = INBOX.filter((i) => (f === "all" || i.needs) && !done.has(i.id));
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Seg
          value={f}
          onChange={setF}
          options={[
            { value: "needs", label: `Needs you ${INBOX.filter((i) => i.needs && !done.has(i.id)).length}` },
            { value: "all", label: "Everything" },
          ]}
        />
        <Button size="sm" variant="ghost" className="ml-auto">
          <Bell /> Email me a daily summary
        </Button>
      </div>
      {list.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface p-8 text-center">
          <Check className="mx-auto size-6 text-ok" />
          <p className="mt-2 text-[14px] font-semibold text-ink">All clear</p>
          <p className="text-xs text-ink-3">Nothing is waiting on you right now.</p>
        </div>
      ) : (
        <ul className="overflow-hidden rounded-xl border border-line bg-surface">
          {list.map((i) => (
            <li key={i.id} className="flex items-center gap-3 border-b border-line p-3 last:border-0">
              <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", TONE[i.tone])}>
                <i.icon className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-medium text-ink">{i.title}</p>
                <p className="truncate text-xs text-ink-3">
                  {i.body} · {i.when}
                </p>
              </div>
              <Button size="xs" variant={i.needs ? "default" : "outline"} onClick={() => "href" in i && i.href && navigate({ href: i.href })}>
                {i.act}
              </Button>
              <Button size="xs" variant="ghost" onClick={() => setDone((d) => new Set(d).add(i.id))}>
                Done
              </Button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-[11px] text-ink-3">The live bell (5) and Portfolio's "Needs you" become this one list. Things that need you sort first; done items leave.</p>
    </div>
  );
}

/* ── Messages ─────────────────────────────────────────────── */

const AUDIENCES = [
  { id: "all", label: "All registrants", n: 87, d: "Everyone who registered" },
  { id: "paid", label: "Paid registrants", n: 80, d: "Payment confirmed or waived" },
  { id: "unpaid", label: "Unpaid registrants", n: 7, d: "Registered, payment not confirmed" },
  { id: "authors", label: "All authors", n: 121, d: "Corresponding and co-authors" },
  { id: "accepted", label: "Accepted authors", n: 121, d: "Authors of accepted abstracts" },
  { id: "acc-unpaid", label: "Accepted, not yet paid", n: 34, d: "Accepted, no paid registration" },
  { id: "speakers", label: "Speakers", n: 5, d: "Keynote and invited" },
  { id: "committee", label: "Committee", n: 10, d: "Technical and organizing" },
  { id: "reviewers", label: "Reviewers", n: 24, d: "Active for this edition" },
];

/** Messages: write to people, or look up every email already sent. */
export function MessagesStudio() {
  const [tab, setTab] = useState<"compose" | "log">(() => (typeof window !== "undefined" && new URLSearchParams(window.location.search).has("log") ? "log" : "compose"));
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <SegmentedControl
        label="Messages"
        radius="rounded"
        className="self-start"
        value={tab}
        onValueChange={(v) => setTab(v as "compose" | "log")}
        options={[
          { value: "compose", label: "New message" },
          { value: "log", label: "Email log" },
        ]}
      />
      {tab === "compose" ? <MessageComposer /> : <EmailLog />}
    </div>
  );
}

function MessageComposer() {
  const [who, setWho] = useState<Set<string>>(new Set(["acc-unpaid"]));
  const [email, setEmail] = useState(true);
  const [inapp, setInapp] = useState(true);
  const [subject, setSubject] = useState("Your registration for ICDS 2027");
  const [body, setBody] = useState("Dear {{first_name}},\n\nCongratulations again on your accepted paper. Registration closes on 31 January; please complete it so your paper stays in the programme.\n\nThe ICDS 2027 organizing committee");
  const [stage, setStage] = useState<"edit" | "preview">("edit");
  const count = AUDIENCES.filter((a) => who.has(a.id)).reduce((n, a) => n + a.n, 0);
  return (
    <OutlineFrame title="New message" rail="none" pillUntil="xl" items={MSG_OUTLINE}>
    <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
      <div className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4">
        <StepHead id="msg-who" n={1} title="Who" note={`${count} people · duplicates sent once`} />
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-3">
          {AUDIENCES.map((a) => (
            <button
              key={a.id}
              type="button"
              aria-pressed={who.has(a.id)}
              onClick={() =>
                setWho((o) => {
                  const n = new Set(o);
                  if (n.has(a.id)) n.delete(a.id);
                  else n.add(a.id);
                  return n;
                })
              }
              className={cn("rounded-xl border p-2.5 text-left", who.has(a.id) ? "border-brand bg-brand-wash/40" : "border-line hover:bg-sunken/60")}
            >
              <span className="flex items-center justify-between text-[13px] font-medium text-ink">
                {a.label} <span className="num">{a.n}</span>
              </span>
              <span className="block truncate text-[11px] text-ink-3">{a.d}</span>
            </button>
          ))}
        </div>
        <StepHead id="msg-how" n={2} title="How" />
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="flex items-center gap-3 rounded-xl border border-line p-3">
            <SourceTile id="resend" />
            <span className="min-w-0 flex-1 text-[13px]">
              <span className="block font-medium text-ink">Email</span>
              <span className="block text-[11px] text-ink-3">Through Resend · domain verified</span>
            </span>
            <Switch checked={email} onCheckedChange={setEmail} />
          </label>
          <label className="flex items-center gap-3 rounded-xl border border-line p-3">
            <span className="grid size-7 place-items-center rounded-md bg-sunken">
              <Bell className="size-4 text-ink-2" />
            </span>
            <span className="min-w-0 flex-1 text-[13px]">
              <span className="block font-medium text-ink">In-app notice</span>
              <span className="block text-[11px] text-ink-3">{Math.round(count * 0.6)} of {count} have a ScholarVault account</span>
            </span>
            <Switch checked={inapp} onCheckedChange={setInapp} />
          </label>
        </div>
        <StepHead id="msg-what" n={3} title="What" />
        <div className="flex flex-wrap gap-1.5 pointer-coarse:gap-2">
          {["Payment reminder", "Accepted, please register", "Programme update"].map((t) => (
            <button key={t} type="button" className="tap relative h-7 rounded-full border border-line px-3 text-xs text-ink-2 hover:bg-sunken pointer-coarse:h-9">
              {t}
            </button>
          ))}
          <Button size="xs" variant="ghost" className="ml-auto">
            <Sparkles /> Draft with AI
          </Button>
        </div>
        <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" />
        <Textarea rows={6} value={body} onChange={(e) => setBody(e.target.value)} />
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-3 pointer-coarse:gap-2">
          Insert
          {["{{name}}", "{{first_name}}", "{{edition}}", "{{registration_link}}"].map((t) => (
            <button key={t} type="button" onClick={() => setBody((b) => b + " " + t)} className="tap relative rounded-md bg-sunken px-1.5 py-0.5 font-mono text-[11px] text-ink-2 pointer-coarse:min-h-9">
              {t}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
          {stage === "edit" ? (
            <Button onClick={() => setStage("preview")} disabled={!count || (!email && !inapp)}>
              <UserPlus /> Preview recipients
            </Button>
          ) : (
            <>
              <Button variant="ghost" onClick={() => setStage("edit")}>
                Back
              </Button>
              <HoldToConfirm onConfirm={hold} icon={<Send className="size-4" />} labels={{ idle: `Hold to send to ${count}`, success: "Sending" }} />
            </>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <div id="msg-preview" className="scroll-mt-4 overflow-hidden rounded-xl border border-line bg-surface">
          <div className="flex items-center gap-1.5 border-b border-line bg-sunken/50 px-3 py-2 text-[11px] text-ink-3">
            <span className="size-2 rounded-full bg-line-strong" />
            <span className="size-2 rounded-full bg-line-strong" />
            <span className="size-2 rounded-full bg-line-strong" />
            <span className="ml-2">Preview · as P. Iyer sees it</span>
          </div>
          <div className="p-4">
            <p className="text-[10px] font-semibold tracking-wide text-brand-ink">INTERNATIONAL CONFERENCE ON DATA SYSTEMS 2027</p>
            <p className="mt-2 text-[15px] font-semibold text-ink">{subject || "Your subject"}</p>
            <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-ink-2">{body.replaceAll("{{first_name}}", "Priya").replaceAll("{{name}}", "P. Iyer").replaceAll("{{edition}}", "ICDS 2027")}</p>
            <p className="mt-3 border-t border-line pt-2 text-[10px] text-ink-3">Sent by the ICDS 2027 organizers through ScholarVault.</p>
          </div>
        </div>
        {stage === "preview" && (
          <div className="rounded-xl border border-line bg-surface p-3 text-xs">
            <p className="font-medium text-ink">{count} recipients</p>
            <p className="mt-1 text-ink-3">P. Iyer, R. Nair, S. Khan and {count - 3} more. 3 have bounced before and are skipped.</p>
          </div>
        )}
        <div id="msg-sent" className="scroll-mt-4 rounded-xl border border-line bg-surface p-3">
          <p className="text-[13px] font-semibold text-ink">Sent from this edition</p>
          <ul className="mt-2 flex flex-col gap-2 text-xs">
            <li className="flex items-center gap-2">
              <Mail className="size-3.5 text-ink-3" /> <span className="flex-1 text-ink-2">Programme update · 112 people</span> <span className="text-ink-3">28 Nov</span>
            </li>
            <li className="flex items-center gap-2">
              <Mail className="size-3.5 text-ink-3" /> <span className="flex-1 text-ink-2">Payment reminder · 9 people</span> <span className="text-ink-3">20 Nov</span>
            </li>
          </ul>
        </div>
      </div>
    </div>
    </OutlineFrame>
  );
}

const MSG_OUTLINE = [
  { id: "msg-who", title: "Who", level: 2 },
  { id: "msg-how", title: "How", level: 2 },
  { id: "msg-what", title: "What", level: 2 },
  { id: "msg-preview", title: "Preview", level: 2 },
  { id: "msg-sent", title: "Sent before", level: 2 },
];

function StepHead({ id, n, title, note }: { id?: string; n: number; title: string; note?: string }) {
  return (
    <p id={id} className="flex scroll-mt-4 items-center gap-2 text-[13px] font-semibold text-ink">
      <span className="num grid size-5 place-items-center rounded-full bg-sunken text-[11px]">{n}</span>
      {title}
      {note && <span className="ml-auto text-xs font-normal text-ink-3">{note}</span>}
    </p>
  );
}

/* ── Series ───────────────────────────────────────────────── */

const SERIES = [
  { mark: "ICDS", name: "International Conference on Data Systems", years: [["2025", "done"], ["2026", "done"], ["2027", "upcoming"]], stats: [3, 1010, 312, 241] },
  { mark: "AIH", name: "AI in Healthcare and Clinical Research", years: [["2026", "done"]], stats: [1, 18, 9, 4] },
  { mark: "RAI", name: "Research Integrity and Responsible AI Summit", years: [["2026", "done"]], stats: [1, 72, 31, 12] },
];

export function SeriesPage() {
  return (
    <OutlineFrame title="Series" rail="none" pillUntil="lg" items={SERIES.map((s) => ({ id: `series-${s.mark}`, title: s.name, level: 2 }))}>
    <div className="grid gap-3 lg:grid-cols-3">
      {SERIES.map((s) => (
        <div key={s.mark} id={`series-${s.mark}`} className="flex scroll-mt-4 flex-col gap-4 rounded-xl border border-line bg-surface p-4 shadow-card">
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-xl bg-brand-wash text-xs font-bold text-brand-ink">{s.mark}</span>
            <p className="text-[14px] font-semibold leading-snug text-ink">{s.name}</p>
          </div>
          <ol className="flex items-start">
            {s.years.map(([y, st], i) => (
              <li key={y} className="flex flex-1 flex-col items-center gap-1 text-center">
                <div className="flex w-full items-center">
                  <span className={cn("h-px flex-1", i === 0 ? "bg-transparent" : "bg-line-strong")} />
                  <span className={cn("size-3 rounded-full", st === "done" ? "bg-ink-3" : "bg-brand ring-4 ring-brand-wash")} />
                  <span className="h-px flex-1 bg-line-strong" />
                </div>
                <span className="num text-xs font-semibold text-ink">{y}</span>
                <span className="text-[10px] uppercase tracking-wide text-ink-3">{st === "done" ? "Completed" : "Upcoming"}</span>
              </li>
            ))}
            <li className="flex flex-1 flex-col items-center gap-1 text-center">
              <div className="flex w-full items-center">
                <span className="h-px flex-1 border-t border-dashed border-line-strong" />
                <span className="grid size-3 place-items-center rounded-full border border-dashed border-ink-3" />
                <span className="h-px flex-1" />
              </div>
              <Plus className="size-3 text-ink-3" />
              <span className="text-[10px] text-ink-3">Next year</span>
            </li>
          </ol>
          <dl className="grid grid-cols-4 gap-2 border-t border-line pt-3">
            {["Editions", "Abstracts", "Accepted", "Registered"].map((k, i) => (
              <div key={k}>
                <dt className="text-[10px] text-ink-3">{k}</dt>
                <dd className="num text-[15px] font-semibold text-ink">{s.stats[i]}</dd>
              </div>
            ))}
          </dl>
          <Button size="sm" variant="outline" className="self-start">
            Open {s.mark} {s.years[s.years.length - 1][0]}
          </Button>
        </div>
      ))}
    </div>
    </OutlineFrame>
  );
}

/* ── Virtual stages ───────────────────────────────────────── */

export function StagesPage() {
  const [f, setF] = useState<"all" | "live" | "upcoming" | "done">("all");
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {[
          ["Live now", "0", "off-air", Radio],
          ["Upcoming", "1", "ICDS 2027 · 20 Feb", CalendarDays],
          ["Concluded", "2", "replays kept", Check],
          ["Connected", "0", "delegates", CircleDot],
        ].map(([k, v, s, I]) => {
          const Icon = I as typeof Radio;
          return (
            <div key={k as string} className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3">
              <span className="grid size-9 place-items-center rounded-lg bg-sunken text-ink-2">
                <Icon className="size-4" />
              </span>
              <div>
                <p className="text-[11px] text-ink-3">{k as string}</p>
                <p className="num text-lg font-semibold text-ink">
                  {v as string} <span className="text-xs font-normal text-ink-3">{s as string}</span>
                </p>
              </div>
            </div>
          );
        })}
      </div>
      <MeetingsPanel />
      <Seg
        value={f}
        onChange={setF}
        options={[
          { value: "all", label: "All 3" },
          { value: "live", label: "Live 0" },
          { value: "upcoming", label: "Upcoming 1" },
          { value: "done", label: "Concluded 2" },
        ]}
      />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2">
        {(f === "all" || f === "upcoming") && (
          <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
            <div className="flex items-center justify-between">
              <Tag className="bg-sunken text-ink-2">ICDS</Tag>
              <Tag className="bg-info-wash text-info">Upcoming</Tag>
            </div>
            <p className="text-[15px] font-semibold text-ink">International Conference on Data Systems 2027</p>
            <p className="text-xs text-ink-3">20 Feb 2027 · host: General chair · 3 rooms planned</p>
            <p className="rounded-lg bg-sunken/60 px-3 py-2 text-xs text-ink-2">Stage opens for speakers one hour before the first session. Delegates see a Live row in their menu then.</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline">
                <Mic /> Rehearse
              </Button>
              <Button size="sm" variant="ghost">
                <Copy /> Copy join link
              </Button>
              <Button size="sm" className="ml-auto" disabled>
                Start stage · on the day
              </Button>
            </div>
          </div>
        )}
        {(f === "all" || f === "done") &&
          ["Research Integrity and Responsible AI Summit 2026", "AI in Healthcare and Clinical Research 2026"].map((t, i) => (
            <div key={t} className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
              <div className="flex items-center justify-between">
                <Tag className="bg-sunken text-ink-2">{i ? "AIH" : "RAI"}</Tag>
                <Tag className="bg-brand-wash text-brand-ink">Concluded · archived</Tag>
              </div>
              <p className="text-[15px] font-semibold text-ink">{t}</p>
              <p className="text-xs text-ink-3">{i ? "22 Aug 2026 · no recorded sessions" : "14 Nov 2026 · 69 sessions kept with replays"}</p>
              <div className="flex gap-2">
                <Button size="sm" variant="outline">
                  <FileText /> Proceedings
                </Button>
                <Button size="sm" variant="outline">
                  Credentials
                </Button>
              </div>
            </div>
          ))}
      </div>
      <p className="text-[11px] text-ink-3">Built on Cloudflare RealtimeKit. In the menu this lives inside the edition group once a stage is scheduled, with a live dot on the day.</p>
    </div>
  );
}

/* ── Edition settings (was the gear menu) ─────────────────── */

const SETTINGS_SECTIONS = [
  { id: "es-health", title: "Health and trust", icon: ShieldCheck, line: "What a delegate checks before they trust this edition.", C: () => <Health /> },
  { id: "es-setup", title: "Dates, tracks, prices", icon: CalendarDays, line: "The calendar, tracks and fees the edition runs on.", C: () => <Setup /> },
  { id: "es-kit", title: "Website kit", icon: Code2, line: "Put the call, the programme and the badge on your own site.", C: () => <Kit /> },
];

/** Edition settings as one page you read top to bottom, with Hairline's page outline. */
export function EditionSettings() {
  return (
    <OutlineFrame title="Conference settings" items={SETTINGS_SECTIONS.map((s) => ({ id: s.id, title: s.title, level: 2 }))}>
      <div className="flex flex-col gap-10">
        {SETTINGS_SECTIONS.map((s) => (
          <section key={s.id} id={s.id} className="scroll-mt-4">
            <SectionHead icon={<s.icon />} title={s.title} line={s.line} />
            <s.C />
          </section>
        ))}
      </div>
    </OutlineFrame>
  );
}

/** The acceptance letter lives with Abstracts: it goes out with each acceptance. */
export function AcceptanceLetter() {
  return (
    <div className="flex flex-col gap-4">
      <SectionHead icon={<Stamp />} title="Acceptance letter" line="The letter and dossier every accepted author downloads." />
      <Letterhead />
    </div>
  );
}

function Letterhead() {
  const [fmt, setFmt] = useState("smart");
  const [names, setNames] = useState<Record<string, string>>({});
  const [sigs, setSigs] = useState<Record<string, string>>({});
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_260px]">
      <div className="flex flex-col gap-4">
        <div>
          <p className="mb-2 text-[13px] font-semibold text-ink">Format</p>
          <div role="radiogroup" className="grid gap-2 sm:grid-cols-3">
            {[
              ["smart", "Choose by mode", "Virtual talks get one page; in-person and hybrid get the two-page dossier."],
              ["one", "Single page", "Acceptance and credentials on one page, for everyone."],
              ["two", "Two-page dossier", "Page 1 visa invitation, page 2 technical annexure."],
            ].map(([id, t, d]) => (
              <button key={id} type="button" role="radio" aria-checked={fmt === id} onClick={() => setFmt(id)} className={cn("rounded-xl border p-3 text-left", fmt === id ? "border-brand bg-brand-wash/40" : "border-line bg-surface hover:bg-sunken/60")}>
                <span className="block text-[13px] font-medium text-ink">{t}</span>
                <span className="mt-0.5 block text-[11px] leading-snug text-ink-3">{d}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col items-start gap-2 rounded-xl border border-dashed border-line-strong bg-paper p-4">
            <p className="text-[13px] font-medium text-ink">Logo</p>
            <p className="text-[11px] text-ink-3">Square, transparent PNG. The default crest is used until you upload.</p>
            <Button size="xs" variant="outline">
              <Upload /> Upload logo
            </Button>
          </div>
          <div className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-4">
            <p className="text-[13px] font-medium text-ink">Venue and mode</p>
            <Input defaultValue="Virtual · Main stage and two breakout rooms" />
            <p className="text-[11px] text-ink-3">Printed in the header and the instructions section.</p>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {["General chair", "Technical programme chair"].map((r) => (
            <div key={r} className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-4">
              <p className="text-[13px] font-medium text-ink">{r} signature</p>
              <Input placeholder="Name and title" value={names[r] ?? ""} onChange={(x) => setNames((n) => ({ ...n, [r]: x.target.value }))} />
              <SignaturePad
                label="Sign here, or type your name"
                name={names[r] || r}
                ink="#1f2430"
                onSign={(res) => setSigs((m) => ({ ...m, [r]: res.dataUrl }))}
                onClear={() => setSigs((m) => ({ ...m, [r]: "" }))}
              />
              <p className="text-[11px] text-ink-3">Printed on every letter and certificate for this edition. Kept with the edition only.</p>
            </div>
          ))}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline">Sample PDF</Button>
          <Button>Save letter</Button>
        </div>
      </div>
      <div className="rounded-xl border border-line bg-sunken/50 p-3">
        <p className="mb-2 text-[11px] text-ink-3">Live A4 preview</p>
        <div className="aspect-[1/1.414] rounded-md border border-line bg-white p-3 shadow-card">
          <div className="flex items-center gap-1.5">
            <span className="size-4 rounded bg-ink" />
            <span className="h-1.5 w-20 rounded-full bg-ink/70" />
          </div>
          <div className="mt-2 h-1 w-full rounded-full bg-brand/60" />
          <div className="mt-3 rounded border border-ok/40 bg-ok-wash/50 px-1.5 py-1 text-center text-[7px] font-semibold text-ok">OFFICIAL ACCEPTANCE</div>
          <div className="mt-2 flex flex-col gap-1">
            {[90, 80, 95, 70, 85, 60, 88, 75].map((w, i) => (
              <span key={i} className="h-1 rounded-full bg-line-strong" style={{ width: `${w}%` }} />
            ))}
          </div>
          <div className="mt-3 flex items-end justify-between">
            {["General chair", "Technical programme chair"].map((r, i) => (
              <Fragment key={r}>
                {i === 1 && <span className="size-5 rounded-full border border-brand/60" />}
                <span className="flex h-5 w-12 items-end justify-center border-b border-ink/40">{sigs[r] && <img src={sigs[r]} alt={`${r} signature`} className="max-h-5 max-w-full object-contain" />}</span>
              </Fragment>
            ))}
          </div>
          <p className="mt-2 text-center text-[6px] text-ink-3">Verify by QR · ScholarVault registry</p>
        </div>
      </div>
    </div>
  );
}

function Setup() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2">
      <div className="rounded-xl border border-line bg-surface p-4">
        <p className="text-[13px] font-semibold text-ink">Dates</p>
        <ul className="mt-2 flex flex-col gap-2 text-[13px]">
          {[
            ["Submissions close", "10 Jan 2027"],
            ["Review deadline", "24 Jan 2027"],
            ["Decisions sent", "31 Jan 2027"],
            ["Registration closes", "10 Feb 2027"],
            ["Conference", "20–21 Feb 2027"],
          ].map(([k, v]) => (
            <li key={k} className="flex items-center justify-between border-b border-line pb-2 last:border-0">
              <span className="text-ink-2">{k}</span>
              <span className="num font-medium text-ink">{v}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-col gap-3">
        <div className="rounded-xl border border-line bg-surface p-4">
          <p className="text-[13px] font-semibold text-ink">Tracks</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {["Applied ML", "Security and trustworthy AI", "Networks", "Health informatics", "General"].map((t) => (
              <Tag key={t} className="bg-sunken text-ink-2">
                {t}
              </Tag>
            ))}
            <Button size="xs" variant="ghost">
              <Plus /> Track
            </Button>
          </div>
        </div>
        <div className="rounded-xl border border-line bg-surface p-4">
          <p className="text-[13px] font-semibold text-ink">Prices</p>
          <table className="mt-2 w-full text-[13px]">
            <tbody className="divide-y divide-line">
              {[
                ["Student (India)", "₹2,499"],
                ["Faculty (India)", "₹4,999"],
                ["International", "$120"],
                ["Listener", "₹999"],
              ].map(([k, v]) => (
                <tr key={k}>
                  <td className="py-1.5 text-ink-2">{k}</td>
                  <td className="num py-1.5 text-right font-medium text-ink">{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Kit() {
  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-xl border border-line bg-surface p-4">
        <p className="text-[13px] font-semibold text-ink">Embed on your conference site</p>
        <p className="text-xs text-ink-3">Adds the Submit and Register buttons, the live badge and the trust seal. Paste once before {"</body>"}.</p>
        <div className="mt-2 flex items-start gap-2 rounded-lg bg-ink p-3 font-mono text-[11px] leading-relaxed text-primary-foreground">
          <code className="flex-1 break-all">{'<script src="https://scholarvault.in/kit.js" data-edition="icds-2027" async></script>'}</code>
          <Button size="icon-xs" variant="ghost" className="text-primary-foreground" aria-label="Copy">
            <Copy />
          </Button>
        </div>
      </div>
      <div className="rounded-xl border border-line bg-surface p-4">
        <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
          <Webhook className="size-4 text-ink-3" /> Webhooks
        </p>
        <ul className="mt-2 flex flex-col gap-1.5 text-xs">
          {[
            ["registration.confirmed", "https://your-site/hooks/sv", "200 · 2 min ago"],
            ["submission.created", "https://your-site/hooks/sv", "200 · yesterday"],
          ].map(([e, u, s]) => (
            <li key={e} className="flex items-center gap-2 rounded-lg bg-sunken/60 px-2.5 py-1.5">
              <span className="font-mono text-ink">{e}</span>
              <span className="flex-1 truncate text-ink-3">{u}</span>
              <Tag className="bg-ok-wash text-ok">{s}</Tag>
            </li>
          ))}
        </ul>
        <Button size="xs" variant="ghost" className="mt-2">
          <Plus /> Add webhook
        </Button>
      </div>
    </div>
  );
}
