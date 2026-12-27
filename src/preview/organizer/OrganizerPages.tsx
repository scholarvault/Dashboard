/**
 * The rest of the organizer workspace, from the live portal's Messages,
 * Connections, Conference series, Virtual Stages hub, the notification bell
 * and the edition gear menu (Letterhead engine, System health & SCVS,
 * Edition setup, Website connection kit). Redrawn, not copied.
 * Sample data.
 */
import { useIsAdmin } from "@/app/api";
import { Fragment, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { SignaturePad } from "@/components/hairline/signature-pad";
import { OutlineFrame, SectionHead } from "./OutlineFrame";
import {
  AlertTriangle,
  Bell,
  CalendarDays,
  Check,
  ClipboardCheck,
  Code2,
  Copy,
  FileDown,
  HandCoins,
  Mail,
  MailX,
  Plus,
  ShieldCheck,
  Stamp,
  Upload,
  UserPlus,
  Webhook,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Seg, Tag } from "@/widgets/kit";
import { WhatsAppInbox, WhatsAppDeliveryLog } from "@/app/organizer/messages/whatsapp-inbox";
import { Health } from "./DelegatePath";
import { SegmentedControl } from "@/components/hairline/segmented-control";
import { EmailLog } from "@/app/organizer/messages/EmailLog";
import { MessageComposer } from "@/app/organizer/messages/Composer";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ago } from "@/app/api";
import { needsRows, openConference, useConferences, type Conference } from "@/app/organizer/conferences";
import { useOrgApi, useRealMode, useOpenAuthed } from "@/app/real/organizer";
import { Dialog, DialogPopup, DialogHeader, DialogTitle, DialogDescription, DialogPanel, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { toast } from "@/components/hairline/toast-stack";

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

type InboxItem = { id: number | string; icon: typeof Bell; tone: string; title: string; body: string; when: string; act: string; needs: boolean; href?: string; go?: () => void; read?: boolean; billing?: boolean };
type OrgNotice = { id: string; notification_type: string; title: string; body: string | null; action_url: string | null; action_label: string | null; severity: string | null; read_at: string | null; created_at: string; edition: { slug: string; short_name: string | null; name: string } | null };
const NEED_ICON: Record<string, typeof Bell> = { toScreen: ClipboardCheck, overdueReviews: AlertTriangle, requests: UserPlus, failedPayments: HandCoins, corrections: Stamp };
const NOTICE_ICON: Record<string, typeof Bell> = { organizer_abstract_received: ClipboardCheck, organizer_revision_received: Upload, organizer_payment_failed: HandCoins, organizer_billing_checkout: HandCoins, organizer_registration_started: UserPlus };

/** The inbox on real records: what every conference you run is waiting on, then what organizers were told. */
function useRealInbox(on: boolean): { items: InboxItem[]; loading: boolean; markRead: (id: string) => Promise<void> } {
  const navigate = useNavigate();
  const api = useOrgApi();
  const qc = useQueryClient();
  const confs = useConferences();
  const q = useQuery({ queryKey: ["org-inbox"], enabled: on, refetchInterval: 30_000, refetchOnWindowFocus: true, queryFn: () => api<{ items: OrgNotice[] }>("/real/organizer/inbox") });
  const open = (c: Conference, page: string) => () => (openConference(c.id), navigate({ to: "/$space/$page", params: { space: "organize", page } }));
  const needs: InboxItem[] = confs
    .filter((c) => c.live)
    .flatMap((c) =>
      needsRows(c).map((r) => ({ id: `${c.id}:${r.id}`, icon: NEED_ICON[r.id] ?? Bell, tone: r.id === "failedPayments" || r.id === "overdueReviews" ? "warn" : "info", title: `${r.count} ${r.label}`, body: c.short, when: "Now", act: "Open", needs: true, go: open(c, r.page) })),
    );
  const notices: InboxItem[] = (q.data?.items ?? []).map((n) => {
    const c = confs.find((x) => x.id === n.edition?.slug);
    const local = n.action_url?.startsWith("/organize") ? n.action_url : undefined;
    const billing = n.notification_type === "organizer_billing_checkout";
    return {
      id: n.id, icon: NOTICE_ICON[n.notification_type] ?? Bell, tone: n.read_at ? "ink" : n.severity === "warning" || n.notification_type === "organizer_payment_failed" || billing ? "warn" : "info",
      title: n.title, body: [n.body, n.edition?.short_name ?? n.edition?.name].filter(Boolean).join(" · "), when: ago(n.created_at), act: n.action_label ?? "Open", needs: billing && !n.read_at, billing, read: Boolean(n.read_at),
      href: local, go: !local && c ? open(c, n.notification_type === "organizer_abstract_received" || n.notification_type === "organizer_revision_received" ? "screening" : "registrations") : undefined,
    };
  });
  const markRead = async (id: string) => {
    await api("/me/notifications/read", { method: "POST", body: JSON.stringify({ ids: [id] }) });
    await Promise.all([qc.invalidateQueries({ queryKey: ["org-inbox"] }), qc.invalidateQueries({queryKey:["me-notifications"]})]);
  };
  return { items: [...needs, ...notices], loading: on && q.isLoading, markRead };
}

type AccessApplication = { id:string; requested_role:"reviewer"|"organizer"; status:string; full_name:string; email:string; affiliation:string|null; designation?:string|null; country?:string|null; details:unknown; has_resume:boolean; created_at:string; reviewed_at?:string|null; internal_notes?:string|null };
const ACCESS_ACTIONS: Record<string, string> = {under_review:"Mark under review", approved:"Approve access", declined:"Decline application", withdrawn:"Withdraw access"};
function AccessApplications() {
  const api = useOrgApi();
  const qc = useQueryClient();
  const openAuthed = useOpenAuthed();
  const [expanded,setExpanded] = useState(false);
  const [filter,setFilter] = useState<"pending"|"approved"|"all">("pending");
  const [selected,setSelected] = useState<{application:AccessApplication; status:string}|null>(null);
  const [notes,setNotes] = useState("");
  const [error,setError] = useState("");
  const [saving,setSaving] = useState(false);
  const q = useQuery({queryKey:["access-applications"],queryFn:()=>api<{applications:AccessApplication[]}>("/admin/access-requests"),refetchInterval:30_000,refetchOnWindowFocus:true});
  const applications = q.data?.applications ?? [];
  const pending = applications.filter(a => ["pending","under_review"].includes(a.status));
  const rows = filter === "pending" ? pending : filter === "approved" ? applications.filter(a=>a.status==="approved") : applications;
  const choose = (application:AccessApplication, status:string) => {setSelected({application,status});setNotes(application.internal_notes ?? "");setError("");};
  const update = async () => {
    if (!selected || saving) return;
    setSaving(true);setError("");
    try {
      await api("/admin/access-requests",{method:"PATCH",body:JSON.stringify({id:selected.application.id,status:selected.status,expectedStatus:selected.application.status,notes})});
      await qc.invalidateQueries({queryKey:["access-applications"]});
      await qc.invalidateQueries({queryKey:["me"]});
      setSelected(null);
      toast.success("Application updated");
    } catch(e) {setError(e instanceof Error ? e.message : "Could not update the application.");}
    finally {setSaving(false);}
  };
  return <section className="overflow-hidden rounded-xl border border-line bg-surface">
    <button type="button" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)} className="flex w-full items-center gap-3 p-3 text-left">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-info-wash text-info"><UserPlus className="size-4" /></span>
      <span className="min-w-0 flex-1"><span className="block text-[13px] font-medium text-ink">Workspace access applications</span><span className="block text-xs text-ink-3">{q.isError ? "Could not load" : q.isLoading ? "Checking applications..." : `${pending.length} awaiting review`}</span></span>
      <span className="text-xs text-ink-3">{expanded ? "Hide" : "Manage"}</span>
    </button>
    {expanded && <div className="border-t border-line p-3">
      <Seg value={filter} onChange={setFilter} options={[{value:"pending",label:`Pending ${pending.length}`},{value:"approved",label:"Approved"},{value:"all",label:"All"}]} />
      {q.isError ? <p className="py-3 text-sm text-bad">Could not load the applications. <button onClick={()=>void q.refetch()} className="underline">Retry</button></p> : q.isLoading ? <p className="py-3 text-xs text-ink-3">Loading...</p> : rows.length===0 ? <p className="py-3 text-xs text-ink-3">No applications in this view.</p> : <ul className="mt-2 divide-y divide-line">
      {rows.map(a => <li key={a.id} className="space-y-2 py-3">
        <div className="flex flex-wrap items-start gap-2">
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-ink">{a.full_name || a.email}</p><p className="break-all text-xs text-ink-3">{a.email}</p><p className="text-xs text-ink-3">{a.requested_role==="reviewer"?"Reviewer":"Organizer"} · {a.affiliation || "No affiliation"} · {ago(a.created_at)}</p></div>
          <span className={cn("rounded-md px-2 py-1 text-[11px]",a.status==="approved"?"bg-ok-wash text-ok":["pending","under_review"].includes(a.status)?"bg-warn-wash text-warn":"bg-sunken text-ink-2")}>{a.status.replaceAll("_"," ")}</span>
        </div>
        <details className="text-xs text-ink-2"><summary className="cursor-pointer">Application details</summary><div className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-sunken p-2">{[a.designation,a.country].filter(Boolean).join(" · ")}{a.details != null && <pre className="mt-1 whitespace-pre-wrap break-words font-sans text-xs">{typeof a.details === "string" ? a.details : JSON.stringify(a.details,null,2)}</pre>}{a.internal_notes && <p className="mt-2 text-ink-3">Internal notes: {a.internal_notes}</p>}</div></details>
        <div className="flex flex-wrap gap-1.5">
          {a.has_resume && <Button size="xs" variant="outline" onClick={()=>void openAuthed(`/admin/access-requests?resume=${encodeURIComponent(a.id)}`)}><FileDown /> Resume</Button>}
          {["pending","under_review"].includes(a.status) && <>
            {a.status==="pending" && <Button size="xs" variant="outline" onClick={()=>choose(a,"under_review")}>Review</Button>}
            <Button size="xs" onClick={()=>choose(a,"approved")}>Approve</Button><Button size="xs" variant="ghost" onClick={()=>choose(a,"declined")}>Decline</Button>
          </>}
          {a.status==="approved" && <Button size="xs" variant="outline" onClick={()=>choose(a,"withdrawn")}>Withdraw access</Button>}
        </div>
      </li>)}</ul>}
    </div>}
    {selected && <Dialog open onOpenChange={v=>{if(!v && !saving)setSelected(null);}}><DialogPopup className="max-w-md">
      <DialogHeader><DialogTitle>{ACCESS_ACTIONS[selected.status]}</DialogTitle><DialogDescription>{selected.application.full_name || selected.application.email} · {selected.application.requested_role}. {selected.status==="approved"?"This grants the requested workspace.":selected.status==="withdrawn"?"This removes this application’s grant; separate conference memberships and historical records are preserved.":"This changes the application status."} No email is sent automatically.</DialogDescription></DialogHeader>
      <DialogPanel><label className="text-xs text-ink-2">Internal notes<textarea maxLength={3000} value={notes} onChange={e=>setNotes(e.target.value)} className="mt-1 block min-h-24 w-full rounded-lg border border-line bg-paper p-2 text-sm" /></label>{error && <p role="alert" className="mt-2 text-xs text-bad">{error}</p>}</DialogPanel>
      <DialogFooter><DialogClose render={<Button variant="ghost" disabled={saving}/>}>Cancel</DialogClose><Button onClick={()=>void update()} disabled={saving}>{saving?"Saving...":ACCESS_ACTIONS[selected.status]}</Button></DialogFooter>
    </DialogPopup></Dialog>}
  </section>;
}

export function OrganizerInbox() {
  const navigate = useNavigate();
  const admin = useIsAdmin();
  const real = useRealMode();
  const live = useRealInbox(real);
  const all: InboxItem[] = real ? live.items : INBOX;
  const [f, setF] = useState<"needs" | "all">("needs");
  const [done, setDone] = useState<Set<number | string>>(new Set());
  const list = all.filter((i) => (f === "all" || i.needs) && !done.has(i.id));
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Seg
          value={f}
          onChange={setF}
          options={[
            { value: "needs", label: `Needs you ${all.filter((i) => i.needs && !done.has(i.id)).length}` },
            { value: "all", label: "Everything" },
          ]}
        />
        {!real && (
          <Button size="sm" variant="ghost" className="ml-auto">
            <Bell /> Email me a daily summary
          </Button>
        )}
      </div>
      {real && admin === true && <AccessApplications />}
      {live.loading ? (
        <div className="h-48 animate-pulse rounded-xl border border-line bg-surface" aria-busy="true" />
      ) : list.length === 0 ? (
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
              <Button size="xs" variant={i.needs ? "default" : "outline"} onClick={() => ("go" in i && i.go ? i.go() : "href" in i && i.href && navigate({ href: i.href }))}>
                {i.act}
              </Button>
              {!(real && i.needs && !i.billing) && !(real && i.billing && i.read) && (
                <Button size="xs" variant="ghost" onClick={async () => {
                  try {
                    if (real && typeof i.id === "string" && !i.read) await live.markRead(i.id);
                    if (!real || !i.billing) setDone(d => new Set(d).add(i.id));
                  } catch (e) { toast.error(e instanceof Error ? e.message : "Could not mark notice read."); }
                }}>
                  Done
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="text-[11px] text-ink-3">{real ? "What every conference you run is waiting on, then what you were told. A waiting item leaves when you deal with it; Done marks a notice read." : "The live bell (5) and Portfolio's \"Needs you\" become this one list. Things that need you sort first; done items leave."}</p>
    </div>
  );
}

/* ── Messages ─────────────────────────────────────────────── */

/** Messages: write to people, or look up every email already sent. */
export function MessagesStudio() {
  const [tab, setTab] = useState<"chat" | "compose" | "log">(() => {
    if (typeof window === "undefined") return "chat";
    const q = new URLSearchParams(window.location.search);
    if (q.has("log")) return "log";
    if (q.has("compose")) return "compose";
    return "chat";
  });
  // The WhatsApp chat is the company number: the platform admin's only. Others get Broadcast and the log.
  const admin = useIsAdmin();
  const shown = admin === false && tab === "chat" ? "compose" : tab;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <SegmentedControl
        label="Messages"
        radius="rounded"
        className="max-w-full self-start max-sm:h-auto max-sm:[&>button]:h-auto max-sm:[&>button]:min-h-11 max-sm:[&>button]:whitespace-normal max-sm:[&>button]:px-2"
        value={shown}
        onValueChange={(v) => setTab(v as "chat" | "compose" | "log")}
        options={[
          ...(admin === false ? [] : [{ value: "chat", label: "WhatsApp chat" }]),
          { value: "compose", label: "Broadcast" },
          { value: "log", label: "Delivery log" },
        ]}
      />
      {shown === "chat" ? admin ? <WhatsAppInbox /> : <div className="h-40 animate-pulse rounded-2xl border border-line bg-surface" aria-busy /> : shown === "compose" ? <MessageComposer /> : <DeliveryLog />}
    </div>
  );
}

/** Email and WhatsApp delivery in one place, one channel at a time. */
function DeliveryLog() {
  const [channel, setChannel] = useState<"email" | "whatsapp">("email");
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <SegmentedControl
        label="Channel"
        size="sm"
        radius="rounded"
        className="self-start"
        value={channel}
        onValueChange={(v) => setChannel(v as "email" | "whatsapp")}
        options={[
          { value: "email", label: "Email" },
          { value: "whatsapp", label: "WhatsApp" },
        ]}
      />
      {channel === "email" ? <EmailLog /> : <WhatsAppDeliveryLog />}
    </div>
  );
}

/* ── Series ───────────────────────────────────────────────── */

const SERIES = [
  { mark: "ICDS", name: "International Conference on Data Systems", years: [["2025", "done"], ["2026", "done"], ["2027", "upcoming"]], stats: [3, 1010, 312, 241] },
  { mark: "AIH", name: "AI in Healthcare and Clinical Research", years: [["2026", "done"]], stats: [1, 18, 9, 4] },
  { mark: "RAI", name: "Research Integrity and Responsible AI Summit", years: [["2026", "done"]], stats: [1, 72, 31, 12] },
];

type SeriesRow = { mark: string; name: string; years: string[][]; stats: number[]; open?: Conference };

/** Real series: the editions this account runs, grouped by series, counted from their own records. */
function useRealSeries(): SeriesRow[] {
  const confs = useConferences().filter((c) => c.live);
  const by = new Map<string, Conference[]>();
  for (const c of confs) by.set(c.series, [...(by.get(c.series) ?? []), c]);
  return [...by.values()].map((eds) => {
    const sorted = [...eds].sort((a, b) => a.starts.localeCompare(b.starts));
    const sum = (k: "papers" | "accepted" | "registered") => eds.reduce((a, c) => a + (c.numbers[k] ?? 0), 0);
    const latest = sorted[sorted.length - 1];
    return {
      mark: latest.series.slice(0, 6),
      name: latest.seriesName,
      years: sorted.map((c) => [c.starts.slice(0, 4) || c.short, c.phase === "completed" ? "done" : "upcoming"]),
      stats: [eds.length, sum("papers"), sum("accepted"), sum("registered")],
      open: latest,
    };
  });
}

export function SeriesPage() {
  const real = useRealMode();
  const navigate = useNavigate();
  const live = useRealSeries();
  const SERIES_ROWS: SeriesRow[] = real ? live : SERIES;
  if (real && !SERIES_ROWS.length)
    return (
      <div className="mx-auto mt-10 max-w-sm rounded-xl border border-line bg-surface p-8 text-center">
        <p className="text-[14px] font-semibold text-ink">No series yet</p>
        <p className="mt-1 text-xs text-ink-3">A series is made from a conference's short name. Start one with New conference; each year joins it.</p>
      </div>
    );
  return (
    <OutlineFrame title="Series" rail="none" pillUntil="lg" items={SERIES_ROWS.map((s) => ({ id: `series-${s.mark}`, title: s.name, level: 2 }))}>
    <div className="grid gap-3 lg:grid-cols-3">
      {SERIES_ROWS.map((s) => (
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
            {["Editions", "Abstracts", "Accepted", "Confirmed"].map((k, i) => (
              <div key={k}>
                <dt className="text-[10px] text-ink-3">{k}</dt>
                <dd className="num text-[15px] font-semibold text-ink">{s.stats[i]}</dd>
              </div>
            ))}
          </dl>
          <Button size="sm" variant="outline" className="self-start" onClick={() => s.open && (openConference(s.open.id), navigate({ to: "/$space/$page", params: { space: "organize", page: "home" } }))}>
            Open {s.open?.short ?? `${s.mark} ${s.years[s.years.length - 1][0]}`}
          </Button>
        </div>
      ))}
    </div>
    </OutlineFrame>
  );
}

/* ── Virtual stages ───────────────────────────────────────── */

// The designed stage page, on samples or real data, lives with the stage (owned by the platform rework).
export { StagesPage } from "@/app/organizer/stage/StagesBoard";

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
