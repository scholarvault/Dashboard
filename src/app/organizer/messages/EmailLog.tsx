/**
 * Email log: every email the platform sent for a conference, in one place.
 *
 * Production already records this, so the page maps onto real tables:
 *  - `conference_email_outbox`: one row per email (edition, template_key,
 *    recipient, status pending/processing/sent/failed, provider_message_id,
 *    attempts, last_error, sent_at).
 *  - `conference_email_provider_events`: Resend's webhook events for that
 *    message (delivered, opened, clicked, bounced, complained).
 * With Demo data on the rows are samples shaped like those two tables. Off, the
 * Worker reads them for the chosen conference (or all of the organizer's):
 * GET /api/real/platform/messages/outbox (worker/prod/real/platform.ts).
 *
 * A paper can open the log filtered to itself: /organize/messages?log=SV-ICDS-0361
 */
import { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { AlertTriangle, ArrowUpRight, Award, BadgeCheck, CircleDollarSign, ClipboardCheck, FileCheck2, FileText, GraduationCap, Mail, MailCheck, MailOpen, MailX, Megaphone, RotateCw, Send, UserPlus } from "lucide-react";
import { ConfirmAction } from "@/components/hairline/confirm-action";
import { CopyButton } from "@/components/hairline/copy-button";
import { DataTable } from "@/components/hairline/data-table";
import { FilterBar, matchFilters, type Filter, type FilterField, type NewFilter } from "@/components/hairline/filter-bar";
import { PillSelect } from "@/components/hairline/pill-select";
import { toast } from "@/components/hairline/toast-stack";
import { cn } from "@/lib/utils";
import { useConferences, useCurrentConference } from "../conferences";
import { useDemo } from "@/app/demo";
import { useOutbox, usePlatformPost, type OutboxItem } from "@/app/real/platform";

/* ── what production sends (template_key) ────────────────── */

type Kind = "submission" | "decision" | "review" | "registration" | "payment" | "waiver" | "certificate" | "people" | "broadcast";
const KIND: Record<Kind, { label: string; icon: typeof Mail }> = {
  submission: { label: "Submission", icon: FileText },
  decision: { label: "Decision", icon: FileCheck2 },
  review: { label: "Review", icon: ClipboardCheck },
  registration: { label: "Registration", icon: BadgeCheck },
  payment: { label: "Payment", icon: CircleDollarSign },
  waiver: { label: "Fee waiver", icon: GraduationCap },
  certificate: { label: "Certificate", icon: Award },
  people: { label: "Roles and requests", icon: UserPlus },
  broadcast: { label: "Broadcast", icon: Megaphone },
};
const TEMPLATE: Record<string, { kind: Kind; subject: string }> = {
  submission_received: { kind: "submission", subject: "Submission received" },
  guest_submission_confirmation: { kind: "submission", subject: "Confirm your submission" },
  submission_accepted: { kind: "decision", subject: "Your paper is accepted, letter attached" },
  revision_requested: { kind: "decision", subject: "Revision requested" },
  registration_confirmed: { kind: "registration", subject: "Registration confirmed" },
  payment_required: { kind: "payment", subject: "Complete your registration payment" },
  payment_confirmed: { kind: "payment", subject: "Payment received" },
  payment_failed: { kind: "payment", subject: "Payment did not go through" },
  travel_grant_approved: { kind: "waiver", subject: "Your fee waiver is approved" },
  credential_issued: { kind: "certificate", subject: "Your certificate is ready" },
  role_application_received: { kind: "people", subject: "Application received" },
  // The rest of what production's outbox holds, and the dashboard's own broadcasts.
  guest_access_token: { kind: "submission", subject: "Your access link" },
  submission_screening: { kind: "decision", subject: "Screening result" },
  submission_rejected: { kind: "decision", subject: "Decision on your paper" },
  reviewer_invitation: { kind: "review", subject: "Invitation to review" },
  review_assigned: { kind: "review", subject: "A paper to review" },
  review_submitted: { kind: "review", subject: "Review received" },
  review_correction: { kind: "review", subject: "A note on your review" },
  credential_reissued: { kind: "certificate", subject: "Your corrected certificate" },
  credential_revoked: { kind: "certificate", subject: "Certificate withdrawn" },
  recipient_claim_created: { kind: "certificate", subject: "Claim your certificate" },
  credential_correction_received: { kind: "certificate", subject: "Correction request received" },
  credential_correction_requested: { kind: "certificate", subject: "A correction was requested" },
  role_application_approved: { kind: "people", subject: "Application approved" },
  role_application_declined: { kind: "people", subject: "Application declined" },
  inbound_lead_received: { kind: "people", subject: "Enquiry received" },
  organizer_broadcast: { kind: "broadcast", subject: "Message from the organizers" },
};

/** A real outbox row in the log's own shape. */
function fromOutbox(x: OutboxItem): Row {
  const t = TEMPLATE[x.template] ?? { kind: "people" as Kind, subject: x.template.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()) };
  return {
    id: x.id,
    conf: x.conf,
    template: x.template,
    kind: t.kind,
    subject: x.subject || t.subject,
    to: x.to,
    name: x.name,
    paper: x.paper ?? undefined,
    at: Date.parse(x.at),
    status: x.status,
    message: x.message,
    events: x.events.map((e) => ({ what: e.what, at: Date.parse(e.at), tone: e.tone })),
    error: x.error ?? undefined,
  };
}

/* ── the log ─────────────────────────────────────────────── */

type Status = "Queued" | "Sent" | "Delivered" | "Opened" | "Bounced" | "Failed";
type Event = { what: string; at: number; tone?: "bad" | "ok" };
type Row = { id: string; conf: string; template: string; kind: Kind; subject: string; to: string; name: string; paper?: string; at: number; status: Status; message: string; events: Event[]; error?: string };

const MIN = 60_000;
const NOW = Date.now();
const STATUS_TONE: Record<Status, string> = {
  Queued: "bg-sunken text-ink-2",
  Sent: "bg-sunken text-ink-2",
  Delivered: "bg-info-wash text-info",
  Opened: "bg-ok-wash text-ok",
  Bounced: "bg-bad-wash text-bad",
  Failed: "bg-bad-wash text-bad",
};

// [conference, template, sample name, sample address, paper, minutes ago, status, error?]
const SEED: [string, string, string, string, string | undefined, number, Status, string?][] = [
  ["icds-2027", "submission_accepted", "A. Rao", "a.rao@sample.edu", "SV-ICDS-0361", 3 * 24 * 60, "Opened"],
  ["icds-2027", "travel_grant_approved", "A. Rao", "a.rao@sample.edu", "SV-ICDS-0361", 3 * 24 * 60 - 20, "Opened"],
  ["icds-2027", "registration_confirmed", "A. Rao", "a.rao@sample.edu", "SV-ICDS-0361", 2 * 24 * 60, "Opened"],
  ["icds-2027", "submission_received", "A. Rao", "a.rao@sample.edu", "SV-ICDS-0361", 19 * 24 * 60, "Opened"],
  ["icds-2027", "submission_accepted", "V. Sethi", "v.sethi@sample.ac.in", "SV-ICDS-0358", 3 * 24 * 60 + 4, "Opened"],
  ["icds-2027", "payment_required", "V. Sethi", "v.sethi@sample.ac.in", "SV-ICDS-0358", 2 * 24 * 60, "Delivered"],
  ["icds-2027", "submission_accepted", "N. Kulkarni", "n.kulkarni@sample.edu", "SV-ICDS-0352", 3 * 24 * 60 + 9, "Delivered"],
  ["icds-2027", "revision_requested", "Author of 0398", "author0398@sample.org", "SV-ICDS-0398", 9 * 60, "Bounced", "Mailbox full (552). Resend will not retry this address."],
  ["icds-2027", "payment_failed", "V. Krishnan", "v.krishnan@sample.in", undefined, 26 * 60, "Delivered"],
  ["icds-2027", "payment_confirmed", "S. Menon", "s.menon@sample.edu", undefined, 5 * 60, "Opened"],
  ["icds-2027", "registration_confirmed", "S. Menon", "s.menon@sample.edu", undefined, 5 * 60 - 1, "Opened"],
  ["icds-2027", "submission_received", "M. Joseph", "m.joseph@sample.edu", "SV-ICDS-0405", 14 * 24 * 60, "Opened"],
  ["icds-2027", "guest_submission_confirmation", "R. Iyer", "r.iyer@sample.org", "SV-ICDS-0419", 22 * 60, "Delivered"],
  ["icds-2027", "role_application_received", "P. Nair", "p.nair@sample.edu", undefined, 40, "Sent"],
  ["icds-2027", "credential_issued", "Reviewer 1", "reviewer1@sample.edu", undefined, 6, "Queued"],
  ["icds-2027", "submission_received", "K. Das", "k.das@sample.in", "SV-ICDS-0421", 75, "Failed", "Resend rejected the request: the sending domain was not verified at that moment. 3 attempts."],
  ["ncra-2027", "submission_received", "T. Bose", "t.bose@sample.edu", "SV-NCRA-0044", 2 * 60, "Opened"],
  ["ncra-2027", "registration_confirmed", "L. Fernandes", "l.fernandes@sample.in", undefined, 8 * 60, "Delivered"],
  ["ncra-2027", "payment_confirmed", "L. Fernandes", "l.fernandes@sample.in", undefined, 8 * 60 + 2, "Opened"],
  ["ncra-2027", "guest_submission_confirmation", "H. Ali", "h.ali@sample.org", "SV-NCRA-0047", 30 * 60, "Bounced", "No such mailbox (550). Check the spelling of the address."],
];

const SAMPLE_ROWS: Row[] = SEED.map(([conf, template, name, to, paper, ago, status, error], i) => {
  const t = TEMPLATE[template];
  const at = NOW - ago * MIN;
  const events: Event[] = [{ what: "Queued in the outbox", at }];
  if (status === "Failed") events.push({ what: "Resend refused it", at: at + MIN, tone: "bad" });
  if (status !== "Queued" && status !== "Failed") events.push({ what: "Sent through Resend", at: at + MIN / 2 });
  if (status === "Bounced") events.push({ what: "Bounced", at: at + 2 * MIN, tone: "bad" });
  if (status === "Delivered" || status === "Opened") events.push({ what: "Delivered", at: at + MIN });
  if (status === "Opened") events.push({ what: "Opened", at: at + 47 * MIN, tone: "ok" });
  return { id: `m${i}`, conf, template, kind: t.kind, subject: t.subject, to, name, paper, at, status, message: `re_${(0x5a1f3 * (i + 7)).toString(16).slice(0, 8)}`, events, error };
});

/* ── helpers ─────────────────────────────────────────────── */

const fmt = (t: number) => {
  const mins = Math.round((Date.now() - t) / MIN);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  if (mins < 24 * 60) return `${Math.round(mins / 60)} h ago`;
  return new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};
const clock = (t: number) => new Date(t).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);

const FIELDS: FilterField<Row>[] = [
  { id: "kind", label: "Kind", type: "option", icon: <Mail className="size-3.5" />, options: (Object.keys(KIND) as Kind[]).map((k) => ({ value: k, label: KIND[k].label })) },
  { id: "status", label: "Status", type: "option", icon: <MailCheck className="size-3.5" />, options: (["Queued", "Sent", "Delivered", "Opened", "Bounced", "Failed"] as Status[]).map((s) => ({ value: s, label: s })) },
  { id: "paper", label: "Paper", type: "text", icon: <FileText className="size-3.5" /> },
  { id: "to", label: "Recipient", type: "text", icon: <Send className="size-3.5" />, get: (r) => `${r.name} ${r.to}` },
  { id: "at", label: "Sent", type: "date", get: (r) => new Date(r.at) },
];

/** Plain words to filters: "bounced", "acceptance", "payment last 7 days", "SV-ICDS-0361". */
function parse(text: string): NewFilter[] {
  const t = text.toLowerCase();
  const out: NewFilter[] = [];
  const statuses = (["Queued", "Sent", "Delivered", "Opened", "Bounced", "Failed"] as Status[]).filter((s) => t.includes(s.toLowerCase()));
  if (/not (delivered|arrive)|problem|undelivered/.test(t)) statuses.push("Bounced", "Failed");
  if (statuses.length) out.push({ field: "status", op: "is", values: [...new Set(statuses)] });
  const kinds = (Object.keys(KIND) as Kind[]).filter((k) => t.includes(k) || t.includes(KIND[k].label.toLowerCase()) || (k === "decision" && /accept|revision|reject/.test(t)) || (k === "waiver" && /grant/.test(t)));
  if (kinds.length) out.push({ field: "kind", op: "is", values: kinds });
  const ref = text.match(/sv-[a-z]+-\d+/i);
  if (ref) out.push({ field: "paper", op: "contains", text: ref[0].toUpperCase() });
  const days = t.match(/(?:last|past) (\d+) days?/);
  if (days) out.push({ field: "at", op: "within", days: Number(days[1]) });
  else if (/today|24 hours/.test(t)) out.push({ field: "at", op: "within", days: 1 });
  return out;
}

/* ── page ────────────────────────────────────────────────── */

export function EmailLog() {
  const navigate = useNavigate();
  const all = useConferences();
  const current = useCurrentConference();
  const fromPaper = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("log");
  const [conf, setConf] = useState<string>(fromPaper ? current?.id ?? "all" : "all");
  const [filters, setFilters] = useState<Filter[]>(() => (fromPaper ? [{ id: "f-paper", field: "paper", op: "contains", text: fromPaper }] : []));
  const [demo] = useDemo();
  const outbox = useOutbox(conf);
  const post = usePlatformPost();
  const ROWS = useMemo(() => (demo ? SAMPLE_ROWS : (outbox.data?.items ?? []).map(fromOutbox)), [demo, outbox.data]);

  const scoped = useMemo(() => ROWS.filter((r) => conf === "all" || r.conf === conf), [ROWS, conf]);
  const rows = useMemo(() => matchFilters(scoped, filters, FIELDS).sort((a, b) => b.at - a.at), [scoped, filters]);
  const shortOf = (id: string) => (id === "all" ? "All app users" : all.find((c) => c.id === id)?.short ?? id);

  const sent = scoped.filter((r) => r.status !== "Queued" && r.status !== "Failed");
  const reached = scoped.filter((r) => r.status === "Delivered" || r.status === "Opened");
  const opened = scoped.filter((r) => r.status === "Opened");
  const trouble = scoped.filter((r) => r.status === "Bounced" || r.status === "Failed");

  // Demo: the conferences that have sample rows. Real: every conference you run, so an empty one can be chosen too.
  const conferences = [{ value: "all", label: "All conferences" }, ...all.filter((c) => (demo ? ROWS.some((r) => r.conf === c.id) : c.live)).map((c) => ({ value: c.id, label: c.short, description: c.name }))];

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <PillSelect label="Conference" options={conferences} value={conf} onValueChange={setConf} />
        <p className="text-xs text-ink-3">Every email sent through Resend: submissions, decisions, registrations, payments, waivers and certificates.</p>
      </div>

      {/* Four numbers; trouble is the one that needs you. */}
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat icon={Send} label="Sent" value={String(sent.length)} sub={`${scoped.length - sent.length} queued or failed`} />
        <Stat icon={MailCheck} label="Delivered" value={`${pct(reached.length, sent.length)}%`} sub={`${reached.length} of ${sent.length}`} />
        {/* Real mail with no open ever recorded: Resend's open tracking is off, so 0% would be a false number. */}
        {!demo && reached.length > 0 && opened.length === 0 ? (
          <Stat icon={MailOpen} label="Opened" value="Not tracked" sub="Open tracking is off in Resend" />
        ) : (
          <Stat icon={MailOpen} label="Opened" value={`${pct(opened.length, reached.length)}%`} sub={`${opened.length} of ${reached.length} delivered`} />
        )}
        <button
          type="button"
          onClick={() => setFilters([{ id: "f-trouble", field: "status", op: "is", values: ["Bounced", "Failed"] }])}
          className={cn("rounded-2xl border p-3 text-left transition-colors", trouble.length ? "border-bad/30 bg-bad-wash/40 hover:bg-bad-wash/70" : "border-line bg-surface")}
        >
          <span className="flex items-center gap-1.5 text-xs font-medium text-ink-2">
            <MailX className="size-3.5" /> Didn't arrive
          </span>
          <span className={cn("num mt-1 block text-2xl font-semibold leading-none tracking-tight", trouble.length ? "text-bad" : "text-ink")}>{trouble.length}</span>
          <span className="mt-1 block truncate text-[11px] text-ink-3">{trouble.length ? "Bounced or failed · show them" : "Nothing bounced"}</span>
        </button>
      </div>

      <FilterBar
        label="Filter emails"
        fields={FIELDS}
        value={filters}
        onValueChange={setFilters}
        count={rows.length}
        total={scoped.length}
        noun={["email", "emails"]}
        parse={parse}
      />

      <DataTable<Row>
        key={`${conf}-${filters.length}`}
        label="Emails sent"
        noun={["email", "emails"]}
        rows={rows}
        getRowId={(r) => r.id}
        rowLabel={(r) => `${r.subject} to ${r.name}`}
        searchable
        searchPlaceholder="Search subject, name, address, paper"
        defaultSort={{ key: "at", dir: "desc" }}
        pageSize={12}
        columns={[
          {
            key: "subject",
            header: "Email",
            value: (r) => `${r.subject} ${r.name} ${r.to} ${r.paper ?? ""}`,
            searchable: true,
            card: "title",
            cell: (r) => {
              const K = KIND[r.kind].icon;
              return (
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-sunken text-ink-2">
                    <K className="size-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-medium text-ink">{r.subject}</span>
                    <span className="block truncate text-xs text-ink-3">
                      {r.name}
                      {r.paper ? ` · ${r.paper}` : ""}
                      {conf === "all" ? ` · ${shortOf(r.conf)}` : ""}
                    </span>
                  </span>
                </span>
              );
            },
          },
          { key: "kind", header: "Kind", value: (r) => KIND[r.kind].label, cell: (r) => <span className="text-xs text-ink-2">{KIND[r.kind].label}</span>, card: "hidden", width: "140px" },
          { key: "at", header: "When", value: (r) => r.at, cell: (r) => <span className="text-xs text-ink-2">{fmt(r.at)}</span>, sortable: true, card: "subtitle", width: "100px" },
          { key: "status", header: "Status", value: (r) => r.status, cell: (r) => <StatusPill s={r.status} />, sortable: true, card: "trailing", width: "110px" },
        ]}
        renderDetail={(r) => (
          <div className="grid min-w-0 gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <ol className="flex min-w-0 flex-col gap-2 rounded-2xl border border-line bg-surface p-3">
              {r.events.map((e, i) => (
                <li key={i} className="flex items-center gap-2.5 text-[13px]">
                  <span className={cn("size-2 shrink-0 rounded-full", e.tone === "bad" ? "bg-bad" : e.tone === "ok" ? "bg-ok" : "bg-ink-3")} />
                  <span className={cn("min-w-0 flex-1", e.tone === "bad" ? "font-medium text-bad" : "text-ink")}>{e.what}</span>
                  <span className="num shrink-0 text-xs text-ink-3">{clock(e.at)}</span>
                </li>
              ))}
              {r.error && (
                <li className="mt-1 flex gap-2 rounded-xl bg-bad-wash/50 p-2.5 text-xs text-bad">
                  <AlertTriangle className="mt-px size-3.5 shrink-0" /> {r.error}
                </li>
              )}
            </ol>
            <div className="flex min-w-0 flex-col gap-2 rounded-2xl border border-line bg-surface p-3 text-xs">
              <Line k="To" v={r.to} />
              <Line k="Template" v={r.template} mono />
              <span className="flex items-center gap-2">
                <span className="w-20 shrink-0 text-ink-3">Resend ID</span>
                <span className="num min-w-0 truncate font-mono text-ink-2">{r.message}</span>
                <CopyButton text={r.message} size="sm" label="Copy Resend ID" />
              </span>
              <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                {(demo || r.status !== "Bounced") && (
                  <ConfirmAction
                    icon={<RotateCw className="size-4" />}
                    label={r.status === "Bounced" ? "Resend to a new address" : "Resend"}
                    labels={{ pending: demo ? "Queuing" : "Sending", success: demo ? "Queued" : "Sent" }}
                    onConfirm={async () => {
                      if (demo) {
                        await new Promise((res) => setTimeout(res, 600));
                        toast.success("Ready to resend", { description: "Sample: nothing was sent." });
                        return;
                      }
                      try {
                        await post(`/messages/outbox/${r.id}/resend`, {});
                        toast.success("Sent again", { description: r.to });
                      } catch (e) {
                        toast.error("Not sent", { description: e instanceof Error ? e.message : String(e) });
                        throw e;
                      }
                    }}
                  />
                )}
                {r.paper && (
                  <button
                    type="button"
                    onClick={() => navigate({ to: "/$space/$page", params: { space: "organize", page: "abstracts" } })}
                    className="inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-medium text-ink-2 hover:bg-sunken hover:text-ink"
                  >
                    Open paper <ArrowUpRight className="size-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      />

      <p className="text-[11px] text-ink-3">
        {demo
          ? "Sample emails and addresses. With real data this reads production's email outbox and Resend's delivery events for the chosen conference; letter downloads and bounces also reach the Inbox."
          : outbox.isLoading
            ? "Reading the email outbox…"
            : outbox.error
              ? `The email outbox couldn't be read: ${outbox.error.message}`
              : "From the email outbox and Resend's delivery events (conference_email_outbox, conference_email_provider_events)."}
      </p>
    </div>
  );
}

function Stat({ icon: I, label, value, sub }: { icon: typeof Mail; label: string; value: string; sub: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-3">
      <span className="flex items-center gap-1.5 text-xs font-medium text-ink-2">
        <I className="size-3.5" /> {label}
      </span>
      <span className="num mt-1 block text-2xl font-semibold leading-none tracking-tight text-ink">{value}</span>
      <span className="mt-1 block truncate text-[11px] text-ink-3">{sub}</span>
    </div>
  );
}

function StatusPill({ s }: { s: Status }) {
  return <span className={cn("inline-flex h-6 items-center rounded-full px-2 text-[11px] font-medium", STATUS_TONE[s])}>{s}</span>;
}

function Line({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <span className="w-20 shrink-0 text-ink-3">{k}</span>
      <span className={cn("min-w-0 truncate text-ink-2", mono && "font-mono")}>{v}</span>
    </span>
  );
}
