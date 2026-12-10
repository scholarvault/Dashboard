/**
 * Requests, redesigned (Dec 2026): one triage list for everything a person
 * sent in that waits on you, as decided in round 2.
 *  - Role applications (speaker, committee, reviewer) open into an
 *    ApprovalCard.
 *  - Award nominations open into a Hairline ExpandingButtonGroup:
 *    Shortlist, Award, Decline (Decline asks once more).
 *  - Enquiries from the conference site's contact form open into a reply
 *    box with the question above it.
 * A decided row leaves the "Open" view; "Done" keeps it. Sample people;
 * nothing is sent.
 */
import { useMemo, useState } from "react";
import { Award, BadgeCheck, Ban, Inbox, MessageSquareText, Send, Star, UserRoundPlus } from "lucide-react";
import { ApprovalCard } from "@/components/hairline/approval-card";
import { DataTable } from "@/components/hairline/data-table";
import { ExpandingButtonGroup } from "@/components/hairline/expanding-button-group";
import { toast } from "@/components/hairline/toast-stack";
import { Textarea } from "@/components/hairline/textarea";
import { cn } from "@/lib/utils";
import { Seg } from "@/widgets/kit";
import { AsyncButton, wait } from "../kit";

type Kind = "application" | "nomination" | "enquiry";
type Req = { id: string; kind: Kind; name: string; from: string; subject: string; body: string; at: string; done?: string; facts?: [string, string][] };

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
};

export function RequestsBoard() {
  const [rows, setRows] = useState(ROWS);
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

      {shown.length === 0 ? (
        <div className="flex flex-col items-start gap-2 rounded-2xl border border-dashed border-line-strong p-6">
          <Inbox className="size-5 text-ink-3" />
          <p className="text-[13px] font-semibold text-ink">{view === "open" ? "Nothing waiting" : "Nothing decided yet"}</p>
          <p className="max-w-md text-xs text-ink-3">{view === "open" ? "Applications, nominations and questions from your site land here." : "Requests you decide or answer move here."}</p>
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
          renderDetail={(r) => (r.done ? <p className="py-1 text-xs text-ink-3">{r.body}</p> : <Detail r={r} onDone={(d) => finish(r.id, d)} />)}
        />
      )}
      <p className="text-[11px] text-ink-3">Sample requests. Approving or replying would email the person; here nothing is sent.</p>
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

function Detail({ r, onDone }: { r: Req; onDone: (outcome: string) => void }) {
  if (r.kind === "application")
    return (
      <ApprovalCard
        title={`${r.name} wants to join as ${r.subject.toLowerCase()}`}
        description={r.body}
        details={(r.facts ?? []).map(([label, value]) => ({ label, value }))}
        reason="Approving confirms the role and emails them. It doesn't publish a profile until they fill it in."
        approveLabel="Approve"
        denyLabel="Decline"
        onApprove={() => (onDone("Approved"), toast.success(`${r.name} approved`, { description: "Sample: nothing was sent." }))}
        onDeny={() => onDone("Declined")}
        className="max-w-xl"
      />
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
            { id: "short", label: "Shortlist", icon: <Star />, onClick: () => (onDone("Shortlisted"), toast.success(`${r.subject}: shortlisted`)) },
            { id: "award", label: "Award", icon: <BadgeCheck />, tone: "primary", confirm: "Give the award?", confirmLabel: "Award it", onClick: () => (onDone("Awarded"), toast.success(`${r.subject} awarded`, { description: "It appears on the certificate. Sample." })) },
            { id: "decline", label: "Decline", icon: <Ban />, tone: "danger", confirm: "Decline this nomination?", confirmLabel: "Decline", onClick: () => onDone("Declined") },
          ]}
        />
      </div>
    );
  return <Reply r={r} onDone={onDone} />;
}

function Reply({ r, onDone }: { r: Req; onDone: (outcome: string) => void }) {
  const [text, setText] = useState("");
  return (
    <div className="flex max-w-2xl flex-col gap-2 py-1">
      <blockquote className="rounded-lg border-l-2 border-line-strong bg-paper px-3 py-2 text-xs leading-relaxed text-ink-2">{r.body}</blockquote>
      <Textarea value={text} onValueChange={setText} placeholder={`Reply to ${r.name}…`} aria-label={`Reply to ${r.name}`} />
      <div className="flex items-center gap-2">
        <span className="text-[11px] text-ink-3">Goes to their email, from your conference address.</span>
        <AsyncButton
          className="ml-auto"
          disabled={!text.trim()}
          icon={<Send />}
          run={async () => {
            await wait(800);
            onDone("Answered");
            toast.success(`Reply to ${r.name} ready`, { description: "Sample: nothing was sent." });
          }}
          labels={{ idle: "Send reply", pending: "Sending", success: "Sent" }}
        />
      </div>
    </div>
  );
}
