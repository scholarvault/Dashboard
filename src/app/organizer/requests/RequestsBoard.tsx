/**
 * Requests, redesigned (Dec 2026): one triage list for everything a person
 * sent in that waits on you, as decided in round 2.
 *  - Role applications (speaker, committee, reviewer) open into an
 *    ApprovalCard.
 *  - Award nominations open into a Hairline ExpandingButtonGroup:
 *    Shortlist, Award, Decline (Decline asks once more).
 *  - Enquiries from the conference site's contact form open into a reply
 *    box with the question above it.
 * A decided row leaves the "Open" view; "Done" keeps it. Sample people with
 * Demo data on. With it off, the open conference's own requests
 * (GET /real/organizer/:slug/requests): role applications
 * (conference_people metadata.application), enquiries and award nominations
 * (conference_inbound_leads) and fee waivers (custom_answers.waiver).
 * Decisions go through production's routes: applications PATCH, leads PATCH,
 * and the submissions route's waiver action.
 */
import { useEffect, useMemo, useState } from "react";
import { Award, BadgeCheck, Ban, GraduationCap, Inbox, MessageSquareText, Send, Star, UserRoundPlus } from "lucide-react";
import { HoldToConfirm } from "@/components/hairline/hold-to-confirm";
import { longDay, useOrgApi, useOrgQuery, useRealMode, useRefreshOrg } from "@/app/real/organizer";
import { ApprovalCard } from "@/components/hairline/approval-card";
import { DataTable } from "@/components/hairline/data-table";
import { ExpandingButtonGroup } from "@/components/hairline/expanding-button-group";
import { toast } from "@/components/hairline/toast-stack";
import { Textarea } from "@/components/hairline/textarea";
import { cn } from "@/lib/utils";
import { Seg } from "@/widgets/kit";
import { AsyncButton, wait } from "../kit";

type Kind = "application" | "nomination" | "enquiry" | "waiver";
type Req = { id: string; kind: Kind; name: string; from: string; subject: string; body: string; at: string; done?: string; facts?: [string, string][]; ref?: string; email?: string; source?: string };

type RealRow = { id: string; ref: string; kind: Kind; status: string; open: boolean; name: string | null; email: string | null; institution: string | null; country?: string | null; subject: string; body: string; facts?: [string, string][]; at: string | null; source?: string };
const OUTCOME: Record<string, string> = { approved: "Approved", declined: "Declined", details_requested: "Details asked", handled: "Answered", reviewed: "Reviewed", shortlisted: "Shortlisted", full_waiver: "100% waived", concession_50: "50% concession", dismissed: "Dismissed" };
/** A real request in the board's own shape. */
function toReq(r: RealRow): Req {
  return {
    id: r.id, ref: r.ref, kind: r.kind, email: r.email ?? undefined, source: r.source,
    name: r.name ?? "Someone",
    from: [r.institution, r.country].filter(Boolean).join(" · ") || (r.kind === "enquiry" ? "From your site" : r.email ?? ""),
    subject: r.subject, body: r.body || "No message.", at: r.at ? longDay(r.at) : "",
    done: r.open ? undefined : OUTCOME[r.status] ?? r.status.replace(/_/g, " "),
    facts: r.facts,
  };
}

const ROWS: Req[] = [
  { id: "r1", kind: "application", name: "S. Gupta", from: "Sample industry lab · United States", subject: "Committee member", body: "Wants to review 6–8 papers and chair one session.", at: "6 Dec", facts: [["Expertise", "Recommender systems, causal inference"], ["Offers", "Review 6–8 papers; chair one session"], ["Conflicts", "None declared"]] },
  { id: "r2", kind: "application", name: "A. Hussain", from: "Sample digital agency · India", subject: "Speaker", body: "Proposes a talk on accessible conference sites.", at: "4 Dec", facts: [["Talk", "Accessible conference sites in practice"], ["Length", "25 minutes"], ["Conflicts", "None declared"]] },
  { id: "r3", kind: "nomination", name: "Track chair, Security", from: "For SV-ICDS-0412", subject: "Best paper", body: "Strongest reviewer scores in the track; clear, reproducible method.", at: "5 Dec" },
  { id: "r4", kind: "nomination", name: "Programme chair", from: "Not linked to a paper", subject: "Young researcher", body: "First-author PhD student with two accepted papers this year.", at: "3 Dec" },
  { id: "r5", kind: "nomination", name: "Track chair, Networks", from: "For SV-ICDS-0384", subject: "Best poster", body: "Clear poster draft; good discussion potential.", at: "2 Dec" },
  { id: "r6", kind: "enquiry", name: "R. Das", from: "From your site's contact form", subject: "Can I present online?", body: "I am registered as faculty but cannot travel. Can I present my accepted paper online?", at: "7 Dec" },
  { id: "r7", kind: "enquiry", name: "Sample university office", from: "From your site's contact form", subject: "Invoice for 6 delegates", body: "We are paying for six faculty together. Can you send one invoice in the university's name?", at: "6 Dec" },
  { id: "r8", kind: "enquiry", name: "T. Menon", from: "From your site's contact form", subject: "Deadline extension?", body: "Will the abstract deadline be extended? Our lab needs another week.", at: "5 Dec" },
];

const KIND: Record<Kind, { label: string; icon: React.ReactNode; tone: string }> = {
  application: { label: "Application", icon: <UserRoundPlus />, tone: "bg-info-wash text-info" },
  nomination: { label: "Nomination", icon: <Award />, tone: "bg-brand-wash text-brand-ink" },
  enquiry: { label: "Enquiry", icon: <MessageSquareText />, tone: "bg-sunken text-ink-2" },
  waiver: { label: "Fee waiver", icon: <GraduationCap />, tone: "bg-ok-wash text-ok" },
};

/** What the real routes take for each decision. */
type Decide = (r: Req, outcome: string, body?: { note?: string }) => Promise<void>;

export function RequestsBoard() {
  const real = useRealMode();
  const q = useOrgQuery<{ rows: RealRow[] }>("org-requests", (slug) => `/real/organizer/${slug}/requests`);
  const api = useOrgApi();
  const refresh = useRefreshOrg();
  const [rows, setRows] = useState(real ? [] : ROWS);
  useEffect(() => {
    if (real) setRows((q.data?.rows ?? []).map(toReq));
  }, [real, q.data]);
  /** Real decisions: the person is emailed by production's route; the row moves to Done. */
  const decide: Decide | undefined = real
    ? async (r, outcome, body) => {
        const slug = q.slug;
        if (!slug || !r.ref) throw new Error("Open a saved conference first.");
        if (r.kind === "application") {
          const action = outcome === "Approved" ? "approve" : outcome === "Details asked" ? "request_details" : "decline";
          await api(`/conferences/${slug}/applications`, { method: "PATCH", body: JSON.stringify({ person_id: r.ref, action, organizer_notes: body?.note }) });
        } else if (r.kind === "waiver") {
          const waiver_decision = outcome === "100% waived" ? "full_waiver" : outcome === "50% concession" ? "concession_50" : "dismissed";
          await api(`/conferences/organizer/${slug}/submissions`, { method: "PATCH", body: JSON.stringify({ submission_id: r.ref, action: "waiver", waiver_decision }) });
        } else {
          const status = outcome === "Shortlisted" ? "shortlisted" : outcome === "Declined" ? "declined" : outcome === "Awarded" ? "reviewed" : "handled";
          await api(`/conferences/${slug}/leads`, { method: "PATCH", body: JSON.stringify({ lead_id: r.ref, status, organizer_note: body?.note }) });
        }
        setRows((all) => all.map((x) => (x.id === r.id ? { ...x, done: outcome } : x)));
        refresh("org-requests");
      }
    : undefined;
  const [kind, setKind] = useState<"all" | Kind>("all");
  const [view, setView] = useState<"open" | "done">("open");
  const count = (k: Kind) => rows.filter((r) => r.kind === k && !r.done).length;
  const shown = useMemo(() => rows.filter((r) => (kind === "all" || r.kind === kind) && (view === "open" ? !r.done : r.done)), [rows, kind, view]);
  const finish = (id: string, done: string) => setTimeout(() => setRows((all) => all.map((r) => (r.id === id ? { ...r, done } : r))), 700);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="-mx-3 w-[calc(100%+1.5rem)] overflow-x-auto px-3 sm:mx-0 sm:w-auto sm:px-0 [scrollbar-width:none]">
          <Seg
            value={kind}
            onChange={setKind}
            options={[
              { value: "all", label: `All ${rows.filter((r) => !r.done).length}` },
              { value: "application", label: `Applications ${count("application")}` },
              { value: "nomination", label: `Nominations ${count("nomination")}` },
              { value: "enquiry", label: `Enquiries ${count("enquiry")}` },
              ...(real || count("waiver") ? [{ value: "waiver" as const, label: `Fee waivers ${count("waiver")}` }] : []),
            ]}
          />
        </div>
        <Seg
          value={view}
          onChange={setView}
          className="ml-auto"
          options={[
            { value: "open", label: "Open" },
            { value: "done", label: "Done" },
          ]}
        />
      </div>

      {real && q.isLoading ? (
        <div className="h-48 animate-pulse rounded-2xl border border-line bg-surface" aria-busy="true" />
      ) : real && q.error ? (
        <p className="rounded-xl bg-bad-wash p-4 text-[13px] text-bad">{(q.error as Error).message}</p>
      ) : shown.length === 0 ? (
        <div className="flex flex-col items-start gap-2 rounded-2xl border border-dashed border-line-strong p-6">
          <Inbox className="size-5 text-ink-3" />
          <p className="text-[13px] font-semibold text-ink">{view === "open" ? "Nothing waiting" : "Nothing decided yet"}</p>
          <p className="max-w-md text-xs text-ink-3">{view === "open" ? `Applications, nominations${real ? ", fee waivers" : ""} and questions from your site land here.` : "Requests you decide or answer move here."}</p>
        </div>
      ) : (
        <DataTable<Req>
          key={`${kind}-${view}`}
          label="Requests"
          noun={["request", "requests"]}
          rows={shown}
          searchable
          searchPlaceholder="Search name or subject"
          columns={[
            { key: "subject", header: "Request", value: (r) => `${r.subject} ${r.name}`, cell: (r) => <Subject r={r} />, searchable: true, card: "title" },
            { key: "name", header: "From", value: (r) => `${r.name} ${r.from}`, cell: (r) => <span className="text-xs text-ink-2">{r.name}<span className="block truncate text-[11px] text-ink-3">{r.from}</span></span>, searchable: true, card: "subtitle", width: "200px" },
            { key: "at", header: view === "open" ? "Received" : "Outcome", value: (r) => r.done ?? r.at, cell: (r) => (r.done ? <span className="rounded-md bg-ok-wash px-1.5 py-px text-[11px] font-medium text-ok">{r.done}</span> : <span className="text-xs text-ink-3">{r.at}</span>), card: "trailing", width: "110px" },
          ]}
          renderDetail={(r) => (r.done ? <p className="py-1 text-xs text-ink-3">{r.body}</p> : <Detail r={r} decide={decide} onDone={(d) => finish(r.id, d)} />)}
        />
      )}
      <p className="text-[11px] text-ink-3">{real ? "Approving, declining or answering emails the person from your conference address." : "Sample requests. Approving or replying would email the person; here nothing is sent."}</p>
    </div>
  );
}

function Subject({ r }: { r: Req }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg [&_svg]:size-4", KIND[r.kind].tone)}>{KIND[r.kind].icon}</span>
      <span className="min-w-0">
        <span className="block truncate text-[13px] font-medium text-ink">{r.subject}</span>
        <span className="block truncate text-[11px] text-ink-3">{KIND[r.kind].label}</span>
      </span>
    </span>
  );
}

/** Run a real decision, or the sample one; errors show and leave the row open. */
function run(decide: Decide | undefined, r: Req, outcome: string, onDone: (o: string) => void, ok?: string, body?: { note?: string }) {
  if (!decide) {
    onDone(outcome);
    if (ok) toast.success(ok, { description: "Sample: nothing was sent." });
    return Promise.resolve();
  }
  return decide(r, outcome, body).then(
    () => void toast.success(ok ?? `${r.subject}: ${outcome.toLowerCase()}`, { description: r.email ? `${r.name} is told at ${r.email}.` : undefined }),
    (e: unknown) => {
      toast.error("That didn't go through", { description: e instanceof Error ? e.message : undefined });
      throw e;
    },
  );
}

function Detail({ r, onDone, decide }: { r: Req; onDone: (outcome: string) => void; decide?: Decide }) {
  if (r.kind === "application")
    return (
      <ApprovalCard
        title={`${r.name} wants to join as ${r.subject.toLowerCase()}`}
        description={r.body}
        details={(r.facts ?? []).map(([label, value]) => ({ label, value }))}
        reason="Approving confirms the role and emails them. It doesn't publish a profile until they fill it in."
        approveLabel="Approve"
        denyLabel="Decline"
        onApprove={() => run(decide, r, "Approved", onDone, `${r.name} approved`)}
        onDeny={() => run(decide, r, "Declined", onDone)}
        className="max-w-xl"
      />
    );
  if (r.kind === "waiver")
    return (
      <div className="flex max-w-xl flex-col gap-3 py-1">
        <p className="text-xs leading-relaxed text-ink-2">{r.body}</p>
        {r.facts?.length ? (
          <dl className="grid gap-1 text-xs">
            {r.facts.map(([k, v]) => (
              <div key={k} className="flex gap-2">
                <dt className="w-16 shrink-0 text-ink-3">{k}</dt>
                <dd className="min-w-0 text-ink">{v}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
          <AsyncButton variant="outline" labels={{ idle: "50%", pending: "Approving", success: "Approved" }} run={() => run(decide, r, "50% concession", onDone, "50% concession approved")} />
          <HoldToConfirm className="w-full" duration={900} labels={{ idle: "Hold to waive 100%", holding: "Keep holding", pending: "Approving", success: "Waived" }} icon={<GraduationCap />} onConfirm={() => run(decide, r, "100% waived", onDone, "100% waiver approved")} />
        </div>
        <button type="button" className="tap relative self-start text-[11px] text-ink-3 hover:text-ink" onClick={() => void run(decide, r, "Dismissed", onDone).catch(() => undefined)}>
          Dismiss
        </button>
      </div>
    );
  if (r.kind === "nomination")
    return (
      <div className="flex flex-col gap-3 py-1">
        <p className="max-w-xl text-xs leading-relaxed text-ink-2">
          <span className="font-medium text-ink">{r.subject}</span>, nominated by {r.name}. {r.body}
        </p>
        <ExpandingButtonGroup
          size="sm"
          label={`Decide on the ${r.subject} nomination`}
          items={[
            { id: "short", label: "Shortlist", icon: <Star />, onClick: () => void run(decide, r, "Shortlisted", onDone, `${r.subject}: shortlisted`).catch(() => undefined) },
            { id: "award", label: "Award", icon: <BadgeCheck />, tone: "primary", confirm: "Give the award?", confirmLabel: "Award it", onClick: () => void run(decide, r, "Awarded", onDone, `${r.subject} awarded`).catch(() => undefined) },
            { id: "decline", label: "Decline", icon: <Ban />, tone: "danger", confirm: "Decline this nomination?", confirmLabel: "Decline", onClick: () => void run(decide, r, "Declined", onDone).catch(() => undefined) },
          ]}
        />
      </div>
    );
  return <Reply r={r} onDone={onDone} decide={decide} />;
}

function Reply({ r, onDone, decide }: { r: Req; onDone: (outcome: string) => void; decide?: Decide }) {
  const [text, setText] = useState("");
  return (
    <div className="flex max-w-2xl flex-col gap-2 py-1">
      <blockquote className="rounded-lg border-l-2 border-line-strong bg-paper px-3 py-2 text-xs leading-relaxed text-ink-2">{r.body}</blockquote>
      <Textarea value={text} onValueChange={setText} placeholder={decide ? `A note on how you answered ${r.name} (kept with the request)…` : `Reply to ${r.name}…`} aria-label={`Reply to ${r.name}`} />
      <div className="flex items-center gap-2">
        <span className="text-[11px] text-ink-3">{decide ? (r.email ? `Write to ${r.email} from Messages; this marks it answered.` : "Marks it answered.") : "Goes to their email, from your conference address."}</span>
        <AsyncButton
          className="ml-auto"
          disabled={!decide && !text.trim()}
          icon={<Send />}
          run={async () => {
            if (decide) return run(decide, r, "Answered", onDone, `${r.subject}: answered`, { note: text.trim() || undefined });
            await wait(800);
            onDone("Answered");
            toast.success(`Reply to ${r.name} ready`, { description: "Sample: nothing was sent." });
          }}
          labels={decide ? { idle: "Mark answered", pending: "Saving", success: "Answered" } : { idle: "Send reply", pending: "Sending", success: "Sent" }}
        />
      </div>
    </div>
  );
}
