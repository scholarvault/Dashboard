/**
 * Conference Home widgets on real data (12 Dec 2026).
 *
 * When the open conference is a real edition (Conference.live), each widget in organizer.tsx / organizer-more.tsx
 * hands over to its Live* twin here, fed by GET /organizer/edition/:slug. Samples and local drafts keep the old
 * bodies. An empty widget says how it fills and links to the page that does it: no placeholder numbers.
 */
import { useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowRight, Award, BookUser, CalendarDays, ClipboardList, Copy, FileCheck2, HandCoins, IndianRupee, Mail, Mic, ShieldCheck, Send, ShoppingCart, Ticket, UserPlus, UsersRound, Workflow } from "lucide-react";
import { Sparkline } from "@/components/hairline/sparkline";
import { StageBars } from "@/components/hairline/stage-bars";
import { Button } from "@/components/ui/button";
import { liveState, useEditionDetail, useTokenGetter, type EditionDetail, type Live } from "@/app/api";
import { useQuery } from "@tanstack/react-query";
import { useCurrentConference, type Conference } from "@/app/organizer/conferences";
import { Meter, Ring, Row, Seg, Source, SplitBar, Tag, Widget } from "./kit";
import { cn } from "@/lib/utils";
import { formatConferenceMoney, formatConferenceRevenue } from "@/lib/conference-registration-metrics";
import { useOrgQuery } from "@/app/real/organizer";

export type LiveEdition = { c: Conference; q: Live<EditionDetail> };

/** The open conference's real lists, or null when it is a sample or a local draft. Call before any early return. */
export function useLiveEdition(): LiveEdition | null {
  const c = useCurrentConference();
  const q = useEditionDetail(c?.live ? c.id : null);
  return c?.live && q.live ? { c, q } : null;
}

function useGo() {
  const navigate = useNavigate();
  return (page: string) => navigate({ to: "/$space/$page", params: { space: "organize", page } });
}

/** An empty widget that says how it fills, and opens the page that does it. */
function HowItFills({ steps, action, page }: { steps: string[]; action: string; page: string }) {
  const go = useGo();
  return (
    <div className="flex flex-col gap-3">
      <ol className="flex flex-col gap-1.5">
        {steps.map((s, i) => (
          <li key={s} className="flex items-start gap-2 text-[12px] leading-snug text-ink-2">
            <span className="num grid size-4 shrink-0 place-items-center rounded-full bg-sunken text-[10px] font-semibold text-ink-3">{i + 1}</span>
            {s}
          </li>
        ))}
      </ol>
      <Button size="sm" variant="outline" className="self-start" onClick={() => void go(page)}>
        {action} <ArrowRight />
      </Button>
    </div>
  );
}

const label = (k: string) => k.replace(/_/g, " ").replace(/^./, (x) => x.toUpperCase());
const shortDay = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "");
const footer = (what: string) => <Source>{what} · live from ScholarVault</Source>;

/* ── Submissions funnel ───────────────────────────────────── */

export function LiveFunnel({ c, q }: LiveEdition) {
  const f = q.data?.funnel;
  return (
    <Widget
      title="Submissions"
      icon={<ClipboardList />}
      meta={`${c.short} · edition ${c.edition}`}
      span={2}
      skeleton="chart"
      state={liveState(q, (d) => d.funnel.submitted === 0)}
      footer={footer("conference_submissions")}
      empty={{ icon: <ClipboardList />, title: "No submissions yet", body: "", custom: <HowItFills steps={["Open the call for papers", "Put the submission form on your website", "Each abstract lands here and moves right as you screen and decide"]} action="Open the call" page="edition-settings" /> }}
    >
      {f && (
        <StageBars
          className="!rounded-none !bg-transparent !shadow-none [&>div]:!p-0"
          stages={[
            { id: "in", label: "Submitted" },
            { id: "desk", label: "Screened" },
            { id: "review", label: "Reviewed" },
            { id: "decided", label: "Decided" },
            { id: "accepted", label: "Accepted" },
            { id: "registered", label: "Paper registered" },
          ]}
          periods={[{ id: "all", label: "All time", values: [f.submitted, f.screened, f.inReview, f.decided, f.accepted, f.registered] }]}
          defaultValue="all"
        />
      )}
    </Widget>
  );
}

/* ── Decision queue ───────────────────────────────────────── */

const STEP = { screen: "Screening", assign: "Needs reviewers", decide: "Needs a decision" } as const;

export function LiveQueue({ c, q }: LiveEdition) {
  const go = useGo();
  const items = q.data?.queue ?? [];
  const n = (s: keyof typeof STEP) => items.filter((x) => x.step === s).length;
  return (
    <Widget
      title="Decision queue"
      icon={<Workflow />}
      meta={items.length ? `${n("screen")} screening · ${n("assign") + n("decide")} after screening` : c.short}
      span={2}
      skeleton="table"
      state={liveState(q, (d) => d.queue.length === 0)}
      footer={<span>Decisions email the author. Each one is held, and logged.</span>}
      empty={{ icon: <ShieldCheck />, title: "Queue is clear", body: "Every submission is screened and decided. New ones land here first." }}
    >
      <ul className="-mx-1 flex flex-col">
        {items.slice(0, 6).map((s) => (
          <li key={s.id}>
            <button type="button" onClick={() => void go(s.step === "screen" ? "screening" : "abstracts")} className="flex w-full flex-col items-start rounded-lg px-2 py-2 text-left hover:bg-sunken/60">
              {s.number && <span className="font-mono text-[10px] text-ink-3">{s.number}</span>}
              <span className="w-full truncate text-[13px] font-medium text-ink">{s.title}</span>
              <span className="text-[11px] text-ink-3">
                {s.track ? `${s.track} · ` : ""}
                {STEP[s.step]}
                {s.at ? ` · ${shortDay(s.at)}` : ""}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {items.length > 6 && <p className="mt-1 text-[11px] text-ink-3">and {items.length - 6} more in Abstracts</p>}
    </Widget>
  );
}

/* ── Registrations ────────────────────────────────────────── */

export function LiveRegistrations({ q }: LiveEdition) {
  const r = q.data?.registrations;
  const days = r ? Object.entries(r.days).sort(([a], [b]) => a.localeCompare(b)) : [];
  let run = 0;
  const series = days.map(([, v]) => (run += v));
  return (
    <Widget
      title="Registrations"
      icon={<IndianRupee />}
      meta={r ? `${r.confirmed} confirmed · ${r.pending} awaiting payment` : undefined}
      skeleton="metric"
      state={liveState(q, (d) => d.registrations.total === 0)}
      footer={footer("conference_registrations")}
      empty={{ icon: <IndianRupee />, title: "No registrations yet", body: "", custom: <HowItFills steps={["Set fees and categories (author, student, listener)", "Accepted authors get a registration link with the decision", "Each payment or waiver shows here"]} action="Set up registration" page="registrations" /> }}
    >
      {r && (
        <>
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="num text-3xl font-semibold tracking-tight text-ink">{r.confirmed}</p>
              <p className="text-xs text-ink-3">
                confirmed · {formatConferenceRevenue(r.collectedByCurrency)} collected
              </p>
            </div>
            {series.length > 1 && <Sparkline data={series} width={120} height={40} variant="area" color="text-brand" showLastPoint />}
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            {Object.entries(r.byType)
              .sort((a, b) => b[1] - a[1])
              .slice(0, 3)
              .map(([k, v]) => (
                <div key={k} className="rounded-lg bg-sunken px-2 py-1.5">
                  <p className="num text-sm font-semibold text-ink">{v}</p>
                  <p className="truncate text-[11px] text-ink-3">{label(k)}</p>
                </div>
              ))}
          </div>
        </>
      )}
    </Widget>
  );
}

/* ── Checkout drop-offs: registrations still unpaid ───────── */

export function LiveDropoffs({ q }: LiveEdition) {
  const r = q.data?.registrations;
  const waiting = r?.recentPending ?? [];
  return (
    <Widget
      title="Unpaid registrations"
      icon={<ShoppingCart />}
      meta="Awaiting payment, not confirmed"
      state={liveState(q, (d) => d.registrations.pending === 0)}
      footer={footer("conference_registrations")}
      empty={{ icon: <ShoppingCart />, title: "Nobody is waiting to pay", body: "Registrations that started checkout and haven't paid show here, with a reminder button." }}
    >
      {r && (
        <>
          <div className="flex items-baseline gap-2">
            <span className="num text-3xl font-semibold tracking-tight text-ink">{r.pending}</span>
            <span className="text-sm text-ink-2">unconfirmed registrations</span>
          </div>
          <ul className="-mx-1 mt-2 flex flex-col">
            {waiting.slice(0, 3).map((x) => (
              <Row key={x.number ?? x.at} title={x.number ?? "Registration"} sub={`${label(x.type)} · ${formatConferenceMoney(x.amount, x.currency)} · ${shortDay(x.at)}`} className="py-1.5" />
            ))}
          </ul>
        </>
      )}
    </Widget>
  );
}

/* ── Requests: applications, enquiries, waivers ───────────── */

export function LiveRequests({ q }: LiveEdition) {
  const go = useGo();
  const r = q.data?.requests;
  const n = r ? r.applications.length + r.enquiries.length + r.waivers.length : 0;
  return (
    <Widget
      title="Requests"
      icon={<HandCoins />}
      meta={r ? `${n} waiting` : undefined}
      state={liveState(q, () => n === 0)}
      footer={footer("conference_person_roles, conference_inbound_leads, waivers")}
      empty={{
        icon: <HandCoins />,
        title: "Nothing waiting",
        body: "",
        custom: <HowItFills steps={["Speakers and committee apply from your site; enquiries come from its forms", "Authors ask for a fee waiver on their submission", "Each waits here until you decide"]} action="Open Requests" page="requests" />,
      }}
    >
      {r && (
        <>
          <ul className="-mx-1 flex flex-col">
            {r.applications.slice(0, 3).map((a) => (
              <Row key={a.name + a.role} title={a.name} sub={`Applied as ${label(a.role).toLowerCase()}`} className="py-1.5" />
            ))}
            {r.waivers.slice(0, 2).map((w) => (
              <Row key={w.number ?? w.title} title="Fee waiver" sub={w.title} className="py-1.5" />
            ))}
            {r.enquiries.slice(0, 2).map((e) => (
              <Row key={e.name + e.at} title={e.name} sub={`${label(e.source)} · ${shortDay(e.at)}`} className="py-1.5" />
            ))}
          </ul>
          <Button size="sm" variant="outline" className="mt-2 w-full" onClick={() => void go("requests")}>
            Review requests
          </Button>
        </>
      )}
    </Widget>
  );
}

/* ── Possible duplicates: same title twice ────────────────── */

export function LiveDuplicates({ q }: LiveEdition) {
  const groups = q.data?.duplicates ?? [];
  return (
    <Widget
      title="Possible duplicates"
      icon={<Copy />}
      meta={groups.length ? `${groups.length} ${groups.length === 1 ? "title" : "titles"} sent more than once` : "same title"}
      state={liveState(q, (d) => d.duplicates.length === 0)}
      footer={<Source>title match across this edition · live from ScholarVault</Source>}
      empty={{ icon: <Copy />, title: "No repeated titles", body: "No two submissions in this edition share a title. Text-level matching (the same abstract under a new title) isn't running yet." }}
    >
      <ul className="flex flex-col gap-2">
        {groups.slice(0, 3).map((g) => (
          <li key={g[0].title} className="rounded-lg border border-line p-2.5">
            <p className="truncate text-[13px] font-medium text-ink">{g[0].title}</p>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {g.map((x, i) => (
                <Tag key={(x.number ?? "") + i} className="font-mono">
                  {x.number ? `…${x.number.slice(-6)}` : `copy ${i + 1}`}
                </Tag>
              ))}
            </div>
          </li>
        ))}
      </ul>
      {groups.length > 3 && <p className="mt-2 text-[11px] text-ink-3">and {groups.length - 3} more in Abstracts</p>}
    </Widget>
  );
}

/* ── Programme: the edition's sessions ────────────────────── */

export function LiveProgramme({ q }: LiveEdition) {
  const list = q.data?.sessions ?? [];
  const days = Object.entries(
    list.reduce<Record<string, typeof list>>((m, s) => {
      const k = s.at ? s.at.slice(0, 10) : "unscheduled";
      (m[k] = m[k] ?? []).push(s);
      return m;
    }, {}),
  ).sort(([a], [b]) => a.localeCompare(b));
  return (
    <Widget
      title="Programme"
      icon={<CalendarDays />}
      meta={list.length ? `${list.length} sessions · ${days.length} ${days.length === 1 ? "day" : "days"}` : undefined}
      span={2}
      state={liveState(q, (d) => d.sessions.length === 0)}
      footer={footer("conference_live_sessions")}
      empty={{ icon: <CalendarDays />, title: "No sessions yet", body: "", custom: <HowItFills steps={["Create sessions in Virtual Stage", "Place accepted papers into them", "The programme publishes to your conference page"]} action="Open Virtual Stage" page="stage" /> }}
    >
      <div className="grid gap-3 @lg:grid-cols-2">
        {days.slice(0, 4).map(([day, xs]) => (
          <div key={day} className="rounded-xl border border-line p-3">
            <p className="text-[11px] font-medium text-ink-3">{day === "unscheduled" ? "Not scheduled" : new Date(`${day}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}</p>
            <ul className="mt-1.5 flex flex-col gap-1">
              {xs.slice(0, 5).map((s) => (
                <li key={s.id} className="flex items-center gap-2 text-[12px]">
                  <span className="num w-10 shrink-0 text-ink-3">{s.at ? new Date(s.at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }) : "–"}</span>
                  <span className="min-w-0 flex-1 truncate text-ink">{s.name}</span>
                  {s.peak ? <span className="num text-[10px] text-ink-3">{s.peak} peak</span> : null}
                </li>
              ))}
              {xs.length > 5 && <li className="text-[11px] text-ink-3">+{xs.length - 5} more</li>}
            </ul>
          </div>
        ))}
      </div>
    </Widget>
  );
}

/* ── Certificates ─────────────────────────────────────────── */

export function LiveCredentials({ c, q }: LiveEdition) {
  const d = q.data?.credentials;
  const accepted = q.data?.funnel.accepted ?? 0;
  const pct = d && accepted ? Math.min(100, Math.round((d.issued / accepted) * 100)) : 0;
  const ended = c.phase === "completed";
  return (
    <Widget
      title="Certificates"
      icon={<Award />}
      meta="for this edition"
      state={liveState(q, (x) => x.credentials.issued === 0)}
      footer={footer("conference_credentials")}
      empty={{
        icon: <Award />,
        title: ended ? "None issued yet" : "Issued after the conference",
        body: "",
        custom: <HowItFills steps={["Mark who presented, chaired and attended", "Issue certificates in one go", "Each gets a number and a QR anyone can verify"]} action="Open Certificates" page="credentials" />,
      }}
    >
      {d && (
        <>
          <div className="flex items-center gap-4">
            <Ring value={pct} tone="ok" size={60}>
              <span className="num text-xs font-semibold text-ink">{d.issued}</span>
            </Ring>
            <div className="text-xs text-ink-2">
              <p className="text-[13px] font-medium text-ink">{d.issued} issued</p>
              <p>{accepted ? `${accepted} accepted papers in this edition` : "Verifiable by number and QR"}</p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-1">
            {Object.entries(d.byType).map(([k, v]) => (
              <Tag key={k}>
                {label(k)} {v}
              </Tag>
            ))}
          </div>
        </>
      )}
    </Widget>
  );
}

/* ── Email outbox ─────────────────────────────────────────── */

const TEMPLATE: Record<string, string> = {
  guest_submission_confirmation: "Submission received",
  submission_screening: "Screening result",
  submission_accepted: "Decision: accepted",
  guest_access_token: "Sign-in link",
  registration_confirmed: "Registration confirmed",
  reviewer_invitation: "Reviewer invitation",
  review_assigned: "Review assigned",
  revision_requested: "Revision requested",
  payment_required: "Payment reminder",
  payment_confirmed: "Payment received",
  travel_grant_approved: "Travel grant approved",
};

export function LiveOutbox({ q }: LiveEdition) {
  const o = q.data?.outbox;
  const top = o ? Object.entries(o.byTemplate).sort((a, b) => b[1] - a[1]).slice(0, 4) : [];
  return (
    <Widget
      title="Email outbox"
      icon={<Mail />}
      meta={o?.last ? `last sent ${shortDay(o.last)}` : "this edition"}
      state={liveState(q, (d) => d.outbox.sent + d.outbox.queued + d.outbox.failed === 0)}
      footer={footer("conference_email_outbox")}
      empty={{ icon: <Mail />, title: "No emails sent yet", body: "Confirmations, decisions and reminders are logged here as they go out, so you can see who got what and when." }}
    >
      {o && (
        <>
          <div className="mb-2 flex gap-3 text-xs text-ink-2">
            <span>
              <b className="num text-ink">{o.sent}</b> sent
            </span>
            {o.queued > 0 && (
              <span>
                <b className="num text-ink">{o.queued}</b> not sent yet
              </span>
            )}
            <span className={o.failed ? "text-bad" : ""}>
              <b className="num">{o.failed}</b> failed
            </span>
          </div>
          <ul className="-mx-1 flex flex-col">
            {top.map(([k, v]) => (
              <Row key={k} title={TEMPLATE[k] ?? label(k)} trail={<span className="num text-xs text-ink-3">{v}</span>} className="py-1.5" />
            ))}
          </ul>
        </>
      )}
    </Widget>
  );
}

/* ── Reviewers ────────────────────────────────────────────── */

export function LiveReviewerLoad({ q }: LiveEdition) {
  const r = q.data?.reviewers;
  return (
    <Widget
      title="Reviewer load"
      icon={<UsersRound />}
      meta={r ? `${r.load} ${r.load === 1 ? "reviewer" : "reviewers"} · ${r.assigned} assigned` : undefined}
      state={liveState(q, (d) => d.reviewers.assigned === 0)}
      footer={footer("conference_review_assignments")}
      empty={{ icon: <UsersRound />, title: "No reviews assigned yet", body: "", custom: <HowItFills steps={["Invite reviewers by email", "Assign papers after screening; conflicts are checked first", "Load and late reviews show here"]} action="Open Reviewers" page="reviewers" /> }}
    >
      {r && (
        <div className="flex flex-col gap-3">
          <div>
            <div className="mb-1 flex justify-between text-xs">
              <span className="font-medium text-ink">Reviews done</span>
              <span className="num text-ink-3">
                {r.done}/{r.assigned}
              </span>
            </div>
            <Meter value={r.done} max={Math.max(1, r.assigned)} tone="ink" />
          </div>
          {r.overdue > 0 && <Tag className="self-start bg-warn-wash text-warn">{r.overdue} overdue</Tag>}
        </div>
      )}
    </Widget>
  );
}

export function LiveInvites({ q }: LiveEdition) {
  const r = q.data?.reviewers;
  return (
    <Widget
      title="Reviewer invitations"
      icon={<UserPlus />}
      meta={r ? `${r.accepted} accepted` : undefined}
      state={liveState(q, (d) => d.reviewers.invited === 0)}
      footer={footer("conference_reviewer_invitations")}
      empty={{ icon: <UserPlus />, title: "Invite reviewers", body: "", custom: <HowItFills steps={["Invite by email, or pick from people who applied on your site", "They accept and declare conflicts", "They see only the papers you assign"]} action="Invite reviewers" page="reviewers" /> }}
    >
      {r && (
        <SplitBar
          parts={[
            { value: r.accepted, className: "bg-ok", label: "Accepted" },
            { value: r.pending, className: "bg-warn", label: "Pending" },
            { value: r.declined, className: "bg-bad", label: "Declined" },
          ].filter((p) => p.value > 0)}
        />
      )}
    </Widget>
  );
}

/* ── Speakers and committee ───────────────────────────────── */


/**
 * Speakers and committee, in the designed widget's own look, from the same records as People and programme
 * (GET /real/organizer/:slug/people: the site lists plus conference roles), so Home and the page agree.
 */
export function LiveSpeakers({ q: edition }: LiveEdition) {
  const go = useGo();
  const q = useOrgQuery<{ speakers: { status: string }[]; committee: { status: string }[] }>("org-people", (slug) => `/real/organizer/${slug}/people`);
  const speakers = q.data?.speakers ?? [];
  const committee = q.data?.committee ?? [];
  const line = (xs: { status: string }[]) => {
    const c = xs.filter((p) => p.status === "confirmed").length;
    const i = xs.filter((p) => p.status === "invited").length;
    return [`${c} confirmed`, i ? `${i} invited` : null].filter(Boolean).join(" · ");
  };
  const state = q.isLoading ? "loading" : q.error ? "error" : speakers.length + committee.length === 0 ? "empty" : "active";
  void edition;
  return (
    <Widget
      title="Speakers and committee"
      icon={<Mic />}
      meta="on the conference site"
      state={state}
      footer={footer("conf_speakers · conf_committee · conference_person_roles")}
      empty={{ icon: <Mic />, title: "No speakers yet", body: "", custom: <HowItFills steps={["Add keynote speakers and the committee", "They confirm from an email link", "They publish to your conference page in the order you set"]} action="Open People" page="people" /> }}
    >
      <ul className="flex flex-col">
        <Row lead={<UsersRound className="size-4 text-ink-3" />} title="Speakers" sub={line(speakers)} trail={<span className="num text-[13px] font-semibold">{speakers.length}</span>} />
        <Row lead={<BookUser className="size-4 text-ink-3" />} title="Committee" sub={line(committee)} trail={<span className="num text-[13px] font-semibold">{committee.length}</span>} />
      </ul>
      <Button size="xs" variant="outline" className="mt-2" onClick={() => void go("people")}>
        <UserPlus /> Add speaker
      </Button>
    </Widget>
  );
}

/** For widgets that have no table behind them yet: says so and how it will fill, instead of sample content. */
export function NotYetWidget({ title, icon, steps, action, page }: { title: string; icon: ReactNode; steps: string[]; action: string; page: string }) {
  return (
    <Widget title={title} icon={icon} state="empty" empty={{ icon, title: "Fills in as you run the conference", body: "", custom: <HowItFills steps={steps} action={action} page={page} /> }}>
      {null}
    </Widget>
  );
}




/** Under Virtual Stage's meetings: the open conference's real sessions, from conference_live_sessions. */
export function StageSessionsReal() {
  const live = useLiveEdition();
  if (!live) return null;
  return <LiveProgramme {...live} />;
}

/* ── Acceptance letters, grants, payments to approve, messages (13 Dec 2026, 1:1 parity) ── */

/** Acceptance letters: accepted papers against the acceptance emails that carried their letter. */
export function LiveLetters({ q }: LiveEdition) {
  const go = useGo();
  const accepted = q.data?.funnel.accepted ?? 0;
  const sent = Math.min(accepted, q.data?.outbox.byTemplate.submission_accepted ?? 0);
  const toSend = Math.max(0, accepted - sent);
  return (
    <Widget
      title="Acceptance letters"
      icon={<FileCheck2 />}
      meta={`${accepted} accepted`}
      state={liveState(q, (d) => d.funnel.accepted === 0)}
      footer={footer("conference_submissions · conference_email_outbox")}
      empty={{ icon: <FileCheck2 />, title: "No letters yet", body: "Letters go out with each acceptance. Set up the letterhead first.", action: "Open letterhead", go: "letter" }}
    >
      <dl className="grid grid-cols-3 gap-2">
        {(
          [
            [accepted, "accepted"],
            [sent, "sent"],
            [toSend, "to send"],
          ] as const
        ).map(([v, l]) => (
          <div key={l}>
            <dt className={cn("num text-xl font-semibold", l === "to send" && v > 0 ? "text-warn" : "text-ink")}>{v}</dt>
            <dd className="text-[11px] text-ink-3">{l}</dd>
          </div>
        ))}
      </dl>
      <Meter value={accepted ? (sent / accepted) * 100 : 0} className="mt-3" />
      <Button size="xs" variant="ghost" className="-ml-2 mt-2" onClick={() => void go("letter")}>
        Open letterhead <ArrowRight />
      </Button>
    </Widget>
  );
}

/** Travel grants and waivers: grants approved, registrations waived, waiver requests still open. */
export function LiveGrants({ q }: LiveEdition) {
  const go = useGo();
  const grants = q.data?.outbox.byTemplate.travel_grant_approved ?? 0;
  const waived = q.data?.registrations.waived ?? 0;
  const open = q.data?.requests.waivers.length ?? 0;
  const decided = q.data?.requests.decidedWaivers ?? 0;
  const all = decided + open;
  return (
    <Widget
      title="Travel grants and waivers"
      icon={<Ticket />}
      meta="grants issued with decisions"
      state={liveState(q, () => grants + waived + all === 0)}
      footer={footer("conference_registrations · waiver requests")}
      empty={{ icon: <Ticket />, title: "No grants yet", body: "Grant a full or partial waiver with an acceptance; the author gets a one-time code for checkout.", action: "Open requests", go: "requests" }}
    >
      <div className="flex items-center gap-3">
        <Ring value={all ? (decided / all) * 100 : 100} size={52}>
          <span className="num text-xs font-semibold text-ink">
            {decided}/{all}
          </span>
        </Ring>
        <p className="text-xs text-ink-2">
          <span className="block text-[13px] font-medium text-ink">
            {decided} of {all} waiver requests decided
          </span>
          {open} still open · {waived} registrations waived
        </p>
      </div>
      <SplitBar
        className="mt-3"
        parts={[
          { value: grants, className: "bg-ok", label: "Grants approved" },
          { value: waived, className: "bg-brand", label: "Registrations waived" },
          { value: open, className: "bg-line-strong", label: "Requests open" },
        ]}
      />
      <Button size="xs" variant="ghost" className="-ml-2 mt-2" onClick={() => void go("requests")}>
        Open requests <ArrowRight />
      </Button>
    </Widget>
  );
}

/** Payments to approve: registrations whose payment hasn't cleared, to check on the Registrations page. */
export function LiveWires({ q }: LiveEdition) {
  const go = useGo();
  const waiting = q.data?.registrations.recentPending ?? [];
  const pending = q.data?.registrations.pending ?? 0;
  return (
    <Widget
      title="Payments to approve"
      icon={<HandCoins />}
      meta={`${pending} waiting`}
      state={liveState(q, (d) => d.registrations.pending === 0)}
      footer={footer("conference_registrations")}
      empty={{ icon: <HandCoins />, title: "Bank transfers land here", body: "Delegates who pay by NEFT, RTGS or UPI appear here with their UTR. Approve once it matches your statement." }}
    >
      <ul className="flex flex-col gap-2">
        {waiting.slice(0, 3).map((r, i) => (
          <li key={r.number ?? i} className="flex flex-col gap-2 rounded-lg border border-line p-2.5">
            <div className="flex items-center gap-2">
              <p className="flex-1 truncate text-[13px] font-medium text-ink">{label(r.type)}</p>
              <span className="num text-[13px] font-semibold text-ink">{formatConferenceMoney(r.amount, r.currency)}</span>
            </div>
            <div className="flex items-center gap-2">
              <Tag className="bg-warn-wash text-warn">{label(r.payment)}</Tag>
              <span className="font-mono text-[10px] text-ink-3">{r.number ?? ""}</span>
            </div>
          </li>
        ))}
      </ul>
      <Button size="xs" variant="outline" className="mt-2" onClick={() => void go("registrations")}>
        Check payments <ArrowRight />
      </Button>
    </Widget>
  );
}

/** Messages: who still needs a message (from the funnel and registrations), and what was sent. */
export function LiveMessages({ q }: LiveEdition) {
  const go = useGo();
  const [seg, setSeg] = useState<"suggested" | "sent">("suggested");
  const d = q.data;
  const unregistered = d ? Math.max(0, d.funnel.accepted - d.funnel.registered) : 0;
  const unpaid = d?.registrations.pending ?? 0;
  const suggested = [
    unregistered > 0 && { title: "Accepted, no confirmed registration", sub: `${unregistered} ${unregistered === 1 ? "paper" : "papers"}` },
    unpaid > 0 && { title: "Unpaid registrants", sub: `${unpaid} ${unpaid === 1 ? "delegate" : "delegates"} · checkout not finished` },
  ].filter(Boolean) as { title: string; sub: string }[];
  const sent = d ? Object.entries(d.outbox.byTemplate).sort((a, b) => b[1] - a[1]).slice(0, 3) : [];
  return (
    <Widget
      title="Messages"
      icon={<Send />}
      meta="email and in-app"
      state={liveState(q, (x) => x.outbox.sent === 0 && suggested.length === 0)}
      footer={footer("conference_email_outbox")}
      empty={{ icon: <Mail />, title: "Nothing sent yet", body: "Write once to registrants, authors, speakers or reviewers. You see who receives it before it goes.", action: "New message", go: "messages" }}
    >
      <Seg
        value={seg}
        onChange={setSeg}
        className="mb-2"
        options={[
          { value: "suggested", label: "Suggested" },
          { value: "sent", label: "Sent" },
        ]}
      />
      {seg === "suggested" ? (
        suggested.length ? (
          <ul className="flex flex-col">
            {suggested.map((s, i) => (
              <Row key={s.title} title={s.title} sub={s.sub} trail={<Button size="xs" variant={i ? "outline" : "default"} onClick={() => void go("messages")}>Draft</Button>} />
            ))}
          </ul>
        ) : (
          <p className="py-2 text-xs text-ink-3">Every accepted paper has a confirmed registration.</p>
        )
      ) : (
        <ul className="flex flex-col">
          {sent.map(([k, v]) => (
            <Row key={k} title={TEMPLATE[k] ?? label(k)} sub={`${v} sent`} />
          ))}
        </ul>
      )}
    </Widget>
  );
}

/* ── Trust score: the same public conference check authors run, on your conferences' own sites ── */

type TrustRow = { slug: string; name: string; site: string | null; report: { verdict: string; score: number; checks: { label: string; state: string }[]; at?: string } | null };

/** Overview: each conference's latest conference check (verification_history, anyone's, by its website's domain). */
export function LiveTrust({ confs }: { confs: Conference[] }) {
  const token = useTokenGetter();
  const live = confs.filter((c) => c.live);
  const q = useQuery({
    queryKey: ["org-trust", live.map((c) => c.id).join(",")],
    enabled: live.length > 0,
    queryFn: async (): Promise<TrustRow[]> => {
      const t = await token();
      return Promise.all(
        live.map(async (c) => {
          const pub = (await fetch(`/api/public/conference/${encodeURIComponent(c.id)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as { website?: string | null } | null;
          const site = pub?.website ?? null;
          if (!site) return { slug: c.id, name: c.short, site, report: null };
          const r = (await fetch(`/api/real/researcher/checks/lookup?q=${encodeURIComponent(site)}`, { headers: t ? { Authorization: `Bearer ${t}` } : {} }).then((x) => (x.ok ? x.json() : null)).catch(() => null)) as { report: TrustRow["report"] } | null;
          return { slug: c.id, name: c.short, site, report: r?.report ?? null };
        }),
      );
    },
  });
  const rows = q.data ?? [];
  const scored = rows.filter((r) => r.report);
  const top = scored[0]?.report ?? null;
  const gaps = top ? top.checks.filter((c) => c.state === "warn" || c.state === "fail").slice(0, 3) : [];
  const state = !live.length ? "empty" : q.isLoading ? "loading" : q.error ? "error" : scored.length ? "active" : "empty";
  const tone = top ? (top.verdict === "verified" ? "ok" : top.verdict === "risk" ? "bad" : "warn") : "ok";
  return (
    <Widget
      title="Trust score"
      icon={<ShieldCheck />}
      meta="what authors see"
      skeleton="ring"
      state={state}
      footer={footer("verification_history")}
      empty={{ icon: <ShieldCheck />, title: "Not scored yet", body: "Once your conference site is on file and checked, the same public checks authors run show here with what to fix.", action: "Open the conference page", go: "conference-page" }}
    >
      {top && (
        <>
          <div className="flex items-center gap-4">
            <Ring value={top.score} tone={tone} size={64}>
              <span className="num text-base font-semibold text-ink">{top.score}</span>
            </Ring>
            <div className="text-xs text-ink-2">
              <p className="text-[13px] font-medium text-ink">
                {scored[0].name}: {top.verdict === "verified" ? "Verified" : top.verdict === "risk" ? "At risk" : "Caution"}
                {gaps.length ? `, with ${gaps.length === 1 ? "one gap" : `${gaps.length} gaps`}` : ""}
              </p>
              <p>{top.verdict === "verified" ? "Authors see a green seal on your call." : "Authors see this verdict when they check your call."}</p>
            </div>
          </div>
          <ul className="mt-3 flex flex-col gap-1.5 text-xs">
            {gaps.map((g) => (
              <li key={g.label} className="flex items-center gap-2 text-ink-2">
                <span className={cn("size-1.5 shrink-0 rounded-full", g.state === "fail" ? "bg-bad" : "bg-warn")} /> {g.label}
              </li>
            ))}
            {rows
              .filter((r) => r !== scored[0])
              .map((r) => (
                <li key={r.slug} className="flex items-center gap-2 text-ink-3">
                  <span className="size-1.5 shrink-0 rounded-full bg-line-strong" /> {r.name}: {r.report ? `${r.report.score}` : r.site ? "not checked yet" : "no website on file"}
                </li>
              ))}
          </ul>
        </>
      )}
    </Widget>
  );
}
