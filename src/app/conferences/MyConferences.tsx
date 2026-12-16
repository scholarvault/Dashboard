/**
 * My conferences (/research/conferences): every conference you're part of,
 * as a journey. Designed fresh from the job production's page does (saved,
 * submitted, attended; deadlines; find and check a conference), not its
 * layout.
 *
 *   ribbon     the next ten weeks on one line: today, every deadline that is
 *              yours (a revision due, an invitation to answer, a call you
 *              saved closing) and conference days. The nearest one counts down.
 *   journeys   one card per conference you're in: your roles, a six-stop
 *              stepper (saved, submitted, decision, registered, the days,
 *              certificate) and the one next step as the main button.
 *              Add to calendar writes a real .ics file.
 *   open calls calls you saved, closing soonest first.
 *   finished   past conferences, small, with what you took away.
 *   rail       calls that match you and the conference check (wide screens
 *              beside, phones below).
 *
 * Data: the sample records (papers, certificates) and the flow store, so a
 * revision sent elsewhere moves the card here too. With real data on, the
 * same shapes come from production's tables: conference_submissions and
 * conference_registrations (journeys and the stepper), credentials
 * (finished), saved_conference_editions (open calls) and
 * conference_notifications (review invitations, deadline reminders).
 */
import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Award, Bookmark, BookmarkCheck, CalendarPlus, Check, Clock3, MapPin, ShieldCheck, Trophy, Video, X } from "lucide-react";
import { EmptyState } from "@/components/hairline/empty-state";
import { Hint, HintGroup, InfoTip } from "@/components/hint";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useDemo } from "@/app/demo";
import { useViewer } from "@/app/conference/viewer";
import { saveCall, savedCalls, unsaveCall, useFlow } from "@/app/flow/store";
import { credentialsFor, papersFor, type Credential, type Paper } from "@/app/public/records";
import { VerdictPill } from "@/widgets/kit";
import { CALLS, type Call as SampleCall } from "@/app/research/venues";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "@/components/hairline/toast-stack";
import { useMyCertificates, useTokenGetter } from "@/app/api";
import { callEvidence, callVerdict, dateRange, modeLabel, saveRealCall, unsaveRealCall, useResearcherOverview, type RealEdition, type ResearcherOverview } from "@/app/real/researcher";

/** A call as the cards draw it; a real one also says how to save or unsave it. */
type Call = SampleCall & { real?: { editionId?: string; url?: string | null; savedId?: string; slug?: string } };

const EASE = [0.16, 1, 0.3, 1] as const;
const DAY = 86_400_000;
const STAGES = ["Saved", "Submitted", "Decision", "Registered", "The days", "Certificate"] as const;

type Role = "Author" | "Co-author" | "Reviewer" | "Session chair" | "Speaker" | "Attendee" | "Award";
type Step = { label: string; detail: string; href?: string; due?: string; urgent?: boolean };
type Journey = {
  id: string;
  name: string;
  series: string;
  mark: string;
  dates: string;
  start: string;
  end: string;
  mode: string;
  roles: Role[];
  stage: number;
  next?: Step;
  papers: Paper[];
  certs: Credential[];
  page?: string;
};
type Pin = { at: string; label: string; tone: "due" | "event" | "call"; href?: string };
const fmt = (iso: string, o: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) => new Date(iso).toLocaleDateString("en-IN", o);
const days = (iso: string) => Math.ceil((new Date(iso).getTime() - Date.now()) / DAY);

/** A calendar file for the conference days, so it lands in Google, Outlook or Apple Calendar. */
function downloadIcs(j: Journey) {
  const d = (iso: string) => iso.slice(0, 10).replace(/-/g, "");
  const end = new Date(new Date(j.end).getTime() + DAY).toISOString();
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ScholarVault//My conferences//EN",
    "BEGIN:VEVENT",
    `UID:${j.id}@scholarvault.in`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    `DTSTART;VALUE=DATE:${d(j.start)}`,
    `DTEND;VALUE=DATE:${d(end)}`,
    `SUMMARY:${j.name}`,
    `DESCRIPTION:${j.series}. ${j.mode}.`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  a.download = `${j.id}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* ── real data (Demo data off) ─────────────────────────────── */

/** Roles that make it your conference as a researcher; running it (chair, organizer, managers) lives in Organize. */
const ROLE: Record<string, Role> = { reviewer: "Reviewer", speaker: "Speaker", session_chair: "Session chair", author: "Author", attendee: "Attendee" };
const isoDay = (iso: string | null) => (iso ?? "").slice(0, 10);

function editionCall(e: RealEdition): Call {
  return { id: `ed:${e.id}`, name: e.name, series: e.fullName, closes: isoDay(e.closesAt), dates: dateRange(e.startsAt, e.endsAt), mode: e.place ? `${modeLabel(e.mode)}, ${e.place}` : modeLabel(e.mode), verdict: "verified", fit: "Run on ScholarVault: its page and organizers are verified", real: { editionId: e.id, slug: e.slug } };
}

/** Your conferences from conference_submissions, conference_registrations, roles, saved calls and certificates. */
function realJourneys(ov: ResearcherOverview, papers: Paper[], certs: Credential[]) {
  const now = Date.now();
  const editions = new Map<string, RealEdition>();
  const roles = new Map<string, Set<Role>>();
  const add = (e: RealEdition | null, r?: Role) => {
    if (!e) return;
    editions.set(e.slug, e);
    if (!roles.has(e.slug)) roles.set(e.slug, new Set());
    if (r) roles.get(e.slug)!.add(r);
  };
  ov.submissions.forEach((s) => add(s.edition, "Author"));
  ov.registrations.forEach((r) => add(r.edition, "Attendee"));
  ov.roles.filter((m) => ROLE[m.role]).forEach((m) => add(m.edition, ROLE[m.role]));

  const coming: Journey[] = [];
  for (const [slug, e] of editions) {
    const end = e.endsAt ?? e.startsAt;
    if (end && new Date(end).getTime() < now - 86_400_000) continue;
    const subs = ov.submissions.filter((s) => s.edition?.slug === slug);
    const mine = papers.filter((p) => p.edition.slug === slug);
    const reg = ov.registrations.find((r) => r.edition?.slug === slug);
    const changes = subs.find((s) => s.screening === "revision_required" || /revision/.test(s.decision ?? ""));
    const accepted = subs.find((s) => s.decision === "accepted");
    const waiting = subs.find((s) => !s.decision || s.decision === "pending");
    const ref = (id: string) => mine.find((p) => p.reference === subs.find((s) => s.id === id)?.number)?.reference ?? subs.find((s) => s.id === id)?.number ?? "";
    const paid = reg?.payment === "paid" || reg?.payment === "completed";
    const next: Step | undefined = changes
      ? { label: "Send the revised file", detail: `${ref(changes.id)} · changes asked`, href: `/p/${ref(changes.id)}`, due: changes.revisionDue ?? undefined, urgent: true }
      : reg && !paid
        ? { label: "Complete your registration payment", detail: reg.number ?? "Registration started", href: "/research/papers", urgent: true }
        : accepted && !reg
          ? { label: "Register to present", detail: ref(accepted.id), href: `/p/${ref(accepted.id)}/register` }
          : waiting
            ? { label: "Waiting for screening", detail: `${ref(waiting.id)} · nothing to do yet`, href: `/p/${ref(waiting.id)}` }
            : undefined;
    coming.push({
      id: slug,
      name: e.name,
      series: e.fullName,
      mark: e.mark,
      dates: dateRange(e.startsAt, e.endsAt),
      start: isoDay(e.startsAt) || isoDay(e.closesAt),
      end: isoDay(e.endsAt ?? e.startsAt) || isoDay(e.closesAt),
      mode: e.place ? `${modeLabel(e.mode)}, ${e.place}` : modeLabel(e.mode),
      roles: [...(roles.get(slug) ?? [])],
      // Reviewing only: no author steps to mark (-1), and the next step is the review itself.
      stage: paid ? 3 : accepted ? 2 : subs.length ? 1 : reg ? 3 : ov.saved.some((x) => x.edition.slug === slug) ? 0 : -1,
      next: next ?? (roles.get(slug)?.has("Reviewer") ? { label: "Your reviews for this conference", detail: "Open them in the Review workspace", href: "/review/assignments" } : undefined),
      papers: mine,
      certs: [],
      page: `/c/${slug}`,
    });
  }
  coming.sort((a, b) => a.start.localeCompare(b.start));

  const byEdition = new Map<string, Credential[]>();
  for (const c of certs.filter((x) => x.status === "issued")) byEdition.set(c.edition.name, [...(byEdition.get(c.edition.name) ?? []), c]);
  const finished: Journey[] = [...byEdition.entries()]
    .map(([name, cs]) => {
      const r = new Set<Role>();
      for (const c of cs) {
        const k = c.kind.toLowerCase();
        r.add(k.includes("award") ? "Award" : k.includes("chair") ? "Session chair" : k.includes("review") ? "Reviewer" : k.includes("talk") || k.includes("speaker") ? "Speaker" : k.includes("presentation") ? "Author" : "Attendee");
      }
      return { id: name, name, series: cs[0].edition.series, mark: name.split(" ")[0], dates: cs[0].edition.dates, start: cs[0].issuedAt, end: cs[0].issuedAt, mode: cs[0].edition.mode, roles: [...r], stage: 5, papers: [], certs: cs } satisfies Journey;
    })
    .sort((a, b) => b.start.localeCompare(a.start));

  const savedIds = new Set(ov.saved.map((s) => s.edition.id));
  const calls: Call[] = [
    ...ov.saved.filter((s) => s.edition.closesAt && new Date(s.edition.closesAt).getTime() > now).map((s) => editionCall(s.edition)),
    ...ov.savedItems.map((x) => {
      const hit = ov.calls.find((c) => c.url && x.url && c.url.replace(/\/$/, "") === x.url.replace(/\/$/, ""));
      return hit
        ? ({ id: `ix:${hit.id}`, name: hit.name, series: hit.field ?? (x.domain ?? ""), closes: hit.closes, dates: dateRange(hit.starts, hit.ends), mode: hit.place ? `${modeLabel(hit.mode)}, ${hit.place}` : modeLabel(hit.mode), verdict: callVerdict(hit.evidence), fit: callEvidence(hit.evidence), real: { url: x.url, savedId: x.id } } satisfies Call)
        : null;
    }).filter((c): c is NonNullable<typeof c> => Boolean(c)),
  ].sort((a, b) => a.closes.localeCompare(b.closes));
  const savedUrls = new Set(ov.savedItems.map((x) => x.url));
  const suggested: Call[] = [
    ...ov.open.filter((e) => !savedIds.has(e.id)).map((e) => editionCall(e)),
    ...ov.calls.filter((c) => !savedUrls.has(c.url)).map((c) => ({ id: `ix:${c.id}`, name: c.name, series: c.field ?? "", closes: c.closes, dates: dateRange(c.starts, c.ends), mode: c.place ? `${modeLabel(c.mode)}, ${c.place}` : modeLabel(c.mode), verdict: callVerdict(c.evidence), fit: callEvidence(c.evidence), real: { url: c.url } }) satisfies Call),
  ].slice(0, 6);

  const pins: Pin[] = [
    ...calls.map((c) => ({ at: c.closes, label: `${c.name} closes`, tone: "call" as const, href: c.real?.slug ? `/c/${c.real.slug}` : undefined })),
    ...coming.flatMap((j) => (j.next?.due ? [{ at: isoDay(j.next.due), label: `${j.next.label} · ${j.name}`, tone: "due" as const, href: j.next.href }] : [])),
    ...coming.filter((j) => j.start).map((j) => ({ at: j.start, label: `${j.name} begins`, tone: "event" as const, href: j.page })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  return { coming, finished, calls, suggested, pins };
}

function useJourneys() {
  const [demo] = useDemo();
  const v = useViewer();
  const flow = useFlow();
  const ov = useResearcherOverview();
  const certs = useMyCertificates();
  const real = useMemo(() => (demo || !ov.data ? null : realJourneys(ov.data, papersFor(v.email, false), certs.data?.items ?? [])), [demo, ov.data, certs.data, v.email]);
  const sample = useMemo(() => {
    if (!demo) return null;
    const papers = papersFor(v.email, demo);
    const certs = credentialsFor(v.email, demo).filter((c) => c.status === "issued");
    const invited = flow.inbox.find((n) => n.side === "author" && n.kind === "review" && n.action && !n.archived);

    // ICDS 2027: the papers you're on, and the step that matters most.
    const icds = papers.filter((p) => p.edition.slug === "icds-2027");
    const mine = (p: Paper) => p.authors.some((a) => a.email === v.email && a.presenting);
    const changes = icds.find((p) => p.screening === "revision_required" || p.decision === "minor_revision" || p.decision === "major_revision");
    const waiting = icds.find((p) => p.screening === "pending");
    const accepted = icds.find((p) => p.decision === "accepted");
    const roles: Role[] = [];
    if (icds.some(mine)) roles.push("Author");
    if (icds.some((p) => !mine(p))) roles.push("Co-author");
    if (invited) roles.push("Reviewer");
    const next: Step | undefined = changes
      ? { label: "Send the revised file", detail: `${changes.reference} · changes asked`, href: `/p/${changes.reference}`, due: changes.revisionDue, urgent: true }
      : invited
        ? { label: "Answer the review invitation", detail: "One paper on edge caching", href: "/research/inbox", due: invited.due }
        : waiting
          ? { label: "Waiting for screening", detail: `${waiting.reference} · nothing to do yet`, href: `/p/${waiting.reference}` }
          : accepted
            ? { label: "Register to present", detail: accepted.reference, href: `/p/${accepted.reference}/register` }
            : undefined;
    const coming: Journey[] = icds.length
      ? [
          {
            id: "icds-2027",
            name: "ICDS 2027",
            series: "International Conference on Data Systems",
            mark: "ICDS",
            dates: "20–21 Feb 2027",
            start: "2027-02-20",
            end: "2027-02-21",
            mode: "Virtual",
            roles,
            // Where *you* are: your own papers decide it, not a co-author's registration.
            stage: icds.some((p) => mine(p) && p.registration?.payment === "paid") ? 4 : icds.some((p) => mine(p) && p.decision === "accepted") ? 3 : icds.some(mine) ? 2 : 1,
            next,
            papers: icds,
            certs: [],
            page: "/c/icds-2027",
          },
        ]
      : [];

    // Finished: one per edition you hold certificates from.
    const byEdition = new Map<string, Credential[]>();
    for (const c of certs) byEdition.set(c.edition.name, [...(byEdition.get(c.edition.name) ?? []), c]);
    const finished: Journey[] = [...byEdition.entries()]
      .map(([name, cs]) => {
        const r = new Set<Role>();
        for (const c of cs) {
          const k = c.kind.toLowerCase();
          r.add(k.includes("award") ? "Award" : k.includes("chair") ? "Session chair" : k.includes("review") ? "Reviewer" : k.includes("talk") ? "Speaker" : k.includes("presentation") ? "Author" : "Attendee");
        }
        return { id: name, name, series: cs[0].edition.series, mark: name.split(" ")[0], dates: cs[0].edition.dates, start: cs[0].issuedAt, end: cs[0].issuedAt, mode: cs[0].edition.mode, roles: [...r], stage: 5, papers: [], certs: cs } satisfies Journey;
      })
      .sort((a, b) => b.start.localeCompare(a.start));

    const saved = savedCalls(flow);
    const calls = CALLS.filter((c) => saved.includes(c.id)).sort((a, b) => a.closes.localeCompare(b.closes));
    const suggested = CALLS.filter((c) => !saved.includes(c.id));

    const pins: Pin[] = [
      ...calls.map((c) => ({ at: c.closes, label: `${c.name} abstracts close`, tone: "call" as const, href: "/research/inbox" })),
      ...(invited?.due ? [{ at: invited.due, label: "Answer review invitation", tone: "due" as const, href: "/research/inbox" }] : []),
      ...(changes?.revisionDue ? [{ at: changes.revisionDue, label: `Revision due · ${changes.reference.slice(-3)}`, tone: "due" as const, href: `/p/${changes.reference}` }] : []),
      ...coming.map((j) => ({ at: j.start, label: `${j.name} begins`, tone: "event" as const, href: j.page })),
    ].sort((a, b) => a.at.localeCompare(b.at));

    return { coming, finished, calls, suggested, pins };
  }, [demo, v.email, flow]);
  return { data: demo ? sample : real, loading: !demo && ov.isLoading };
}

export function MyConferences() {
  const { data, loading } = useJourneys();
  const [demo] = useDemo();
  if (loading) return <div className="h-40 animate-pulse rounded-2xl bg-sunken" aria-busy="true" />;
  // Demo off with nothing of yours: the empty state, and the calls that match you below it.
  if (!demo && data && !data.coming.length && !data.finished.length && !data.calls.length)
    return (
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="rounded-2xl border border-line bg-surface py-6 shadow-card">
          <EmptyState scene="inbox" title="No conferences yet" description="Conferences you save, submit to, review for or attend gather here, each with the one step that's next." secondaryAction={{ label: "Check a conference first", href: "/research/venue" }} />
        </div>
        <aside className="flex min-w-0 flex-col gap-4 xl:sticky xl:top-4 xl:self-start">
          <CheckBox />
          <Suggested calls={data.suggested} sample={false} />
        </aside>
      </div>
    );
  if (!data || (!data.coming.length && !data.finished.length && !data.calls.length))
    return (
      <div className="rounded-2xl border border-line bg-surface py-6 shadow-card">
        <EmptyState scene="inbox" title="No conferences yet" description="Conferences you save, submit to, review for or attend gather here, each with the one step that's next." secondaryAction={{ label: "Check a conference first", href: "/research/venue" }} />
      </div>
    );
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex min-w-0 flex-col gap-4">
        <Ribbon pins={data.pins} />
        {data.coming.length > 0 && (
          <Section title="Coming up" note="The conferences you're part of that haven't happened yet.">
            {data.coming.map((j) => (
              <JourneyCard key={j.id} j={j} />
            ))}
          </Section>
        )}
        <Section title="Open calls you saved" note="Calls you saved. Each one sends you a reminder in your inbox three days before it closes.">
          {data.calls.length ? (
            <ul className="flex flex-col gap-2.5">
              <AnimatePresence initial={false}>
                {data.calls.map((c) => (
                  <motion.li key={c.id} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.3, ease: EASE }}>
                    <SavedCall c={c} />
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          ) : (
            <p className="rounded-2xl border border-dashed border-line-strong px-4 py-5 text-center text-xs text-ink-3">No saved calls. Save one from the list of calls that match you, and it waits here with its countdown.</p>
          )}
        </Section>
        {data.finished.length > 0 && (
          <Section title="Finished" note="Past conferences, with what you took away from each.">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-3">
              {data.finished.map((j, i) => (
                <motion.div key={j.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04, duration: 0.35, ease: EASE }}>
                  <Finished j={j} />
                </motion.div>
              ))}
            </div>
          </Section>
        )}
      </div>
      <aside className="flex min-w-0 flex-col gap-4 xl:sticky xl:top-4 xl:self-start">
        <CheckBox />
        <Suggested calls={data.suggested} sample={demo} />
      </aside>
    </div>
  );
}

function Section({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5">
      <div className="flex items-center gap-1.5 px-1">
        <h2 className="text-[13px] font-semibold text-ink">{title}</h2>
        <InfoTip>{note}</InfoTip>
      </div>
      {children}
    </section>
  );
}

function Mark({ text, size = "md" }: { text: string; size?: "sm" | "md" }) {
  return <span className={cn("grid shrink-0 place-items-center rounded-xl border border-brand/25 bg-brand-wash font-bold tracking-tight text-brand-ink", size === "md" ? "size-11 text-[11px]" : "size-9 text-[10px]")}>{text.slice(0, 5)}</span>;
}

function Countdown({ at, label }: { at: string; label: string }) {
  const d = days(at);
  return (
    <span className={cn("inline-flex shrink-0 flex-col items-center rounded-xl px-3 py-1.5 leading-none", d <= 3 ? "bg-warn-wash text-warn" : "bg-sunken text-ink-2")}>
      <span className="num text-lg font-semibold">{Math.max(0, d)}</span>
      <span className="mt-0.5 text-[10px]">
        {d === 1 ? "day" : "days"} {label}
      </span>
    </span>
  );
}

/* ── the next ten weeks ───────────────────────────────────── */

function Ribbon({ pins }: { pins: Pin[] }) {
  const from = Date.now() - 3 * DAY;
  const to = from + 80 * DAY;
  const x = (iso: string) => Math.min(100, Math.max(0, ((new Date(iso).getTime() - from) / (to - from)) * 100));
  const inRange = pins.filter((p) => new Date(p.at).getTime() <= to);
  const nearest = pins.find((p) => days(p.at) >= 0);
  const months: { label: string; at: number }[] = [];
  for (let d = new Date(from); d.getTime() <= to; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    const first = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
    if (first >= from) months.push({ label: fmt(new Date(first).toISOString(), { month: "short" }), at: ((first - from) / (to - from)) * 100 });
  }
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[13px] font-semibold text-ink">The next ten weeks</h2>
        {nearest && (
          <p className="text-xs text-ink-2">
            Next: <span className="font-medium text-ink">{nearest.label}</span> · {days(nearest.at) === 0 ? "today" : `in ${days(nearest.at)} days`}
          </p>
        )}
      </div>
      <HintGroup>
        <div className="relative mt-4 h-16 overflow-x-clip">
          <div className="absolute inset-x-0 top-8 h-px bg-line-strong" />
          {months.map((m) => (
            <span key={m.label} className="absolute top-11 -translate-x-1/2 text-[10px] text-ink-3" style={{ left: `${m.at}%` }}>
              {m.label}
            </span>
          ))}
          <span className="absolute top-3 -translate-x-1/2 text-[10px] font-medium text-ink" style={{ left: `${x(new Date().toISOString())}%` }}>
            Today
          </span>
          <span className="absolute top-[26px] size-3 -translate-x-1/2 rounded-full border-2 border-surface bg-ink ring-4 ring-ink/10" style={{ left: `${x(new Date().toISOString())}%` }} />
          {inRange.map((p, i) => {
            const dot = (
              <motion.span
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ delay: 0.15 + i * 0.06, type: "spring", stiffness: 500, damping: 26 }}
                className={cn("absolute top-[26px] block size-3 -translate-x-1/2 rounded-full border-2 border-surface", p.tone === "due" ? "bg-warn" : p.tone === "call" ? "border-ink bg-surface" : "bg-ok")}
                style={{ left: `${x(p.at)}%` }}
              />
            );
            return (
              <Hint key={p.label} label={`${p.label} · ${fmt(p.at, { weekday: "short", day: "numeric", month: "short" })}`}>
                {p.href ? (
                  <Link to={p.href} aria-label={p.label} className="tap absolute inset-y-0 w-4 -translate-x-1/2 outline-none" style={{ left: `${x(p.at)}%` }}>
                    {dot}
                  </Link>
                ) : (
                  dot
                )}
              </Hint>
            );
          })}
        </div>
      </HintGroup>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5">
        {inRange.map((p) => (
          <li key={p.label} className="inline-flex items-center gap-1.5 text-[11.5px] text-ink-2">
            <span className={cn("size-2 rounded-full", p.tone === "due" ? "bg-warn" : p.tone === "call" ? "border-[1.5px] border-ink" : "bg-ok")} />
            <span className="num text-ink-3">{fmt(p.at)}</span> {p.label}
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ── one conference you're in ───────────────────────────── */

function JourneyCard({ j }: { j: Journey }) {
  return (
    <article className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
      <div className="flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <Mark text={j.mark} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="text-[15px] font-semibold tracking-tight text-ink">{j.name}</h3>
              {j.roles.map((r) => (
                <span key={r} className="rounded-full bg-sunken px-2 py-0.5 text-[10.5px] font-medium text-ink-2">
                  {r}
                </span>
              ))}
            </div>
            <p className="mt-0.5 truncate text-xs text-ink-3">{j.series}</p>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-ink-2">
              <span className="inline-flex items-center gap-1">
                <Clock3 className="size-3" /> {j.dates} · in {days(j.start)} days
              </span>
              <span className="inline-flex items-center gap-1">
                {j.mode === "Virtual" ? <Video className="size-3" /> : <MapPin className="size-3" />} {j.mode}
              </span>
            </p>
          </div>
          <HintGroup>
            <Hint label="Saves a calendar file for Google, Outlook or Apple Calendar">
              <Button size="icon-sm" variant="ghost" aria-label="Add to calendar" onClick={() => downloadIcs(j)}>
                <CalendarPlus />
              </Button>
            </Hint>
          </HintGroup>
        </div>

        <Stepper stage={j.stage} />

        {j.next && (
          <div className={cn("flex flex-col gap-3 rounded-xl border p-3 sm:flex-row sm:items-center", j.next.urgent ? "border-warn/40 bg-warn-wash/40" : "border-line bg-paper")}>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-medium uppercase tracking-wide text-ink-3">Next for you</p>
              <p className="text-[14px] font-semibold text-ink">{j.next.label}</p>
              <p className="text-xs text-ink-2">
                {j.next.detail}
                {j.next.due && ` · due ${fmt(j.next.due)}`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {j.next.due && <Countdown at={j.next.due} label="left" />}
              {j.next.href && (
                <Button size="sm" variant={j.next.urgent ? "default" : "outline"} render={<Link to={j.next.href} />} className="max-sm:flex-1">
                  {j.next.urgent ? "Do it now" : "Open"} <ArrowRight />
                </Button>
              )}
            </div>
          </div>
        )}

        {j.papers.length > 0 && (
          <div>
            <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-ink-3">Your papers here</p>
            <ul className="divide-y divide-line rounded-xl border border-line">
              {j.papers.map((p) => (
                <li key={p.reference}>
                  <Link to="/p/$reference" params={{ reference: p.reference }} className="flex flex-col items-start gap-1 px-3 py-2 text-left transition-colors hover:bg-paper sm:flex-row sm:items-center sm:gap-3">
                    <span className="w-full min-w-0 flex-1">
                      <span className="block text-[13px] text-ink sm:truncate">{p.title}</span>
                      <span className="num block text-[11px] text-ink-3">
                        {p.reference} · {p.type}
                      </span>
                    </span>
                    <PaperState p={p} />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
        {j.page && (
          <Link to={j.page} className="tap relative w-fit text-xs font-medium text-ink-2 hover:text-ink">
            The conference page <ArrowRight className="inline size-3" />
          </Link>
        )}
      </div>
    </article>
  );
}

function PaperState({ p }: { p: Paper }) {
  const [label, tone] =
    p.decision === "accepted"
      ? [p.registration?.payment === "paid" ? "Accepted · registered" : "Accepted", "ok"]
      : p.screening === "revision_required" || p.decision.includes("revision")
        ? ["Changes asked", "warn"]
        : p.screening === "failed" || p.decision === "rejected"
          ? ["Not taken", "mute"]
          : p.screening === "passed"
            ? ["With reviewers", "mute"]
            : ["Waiting for screening", "mute"];
  return <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium", tone === "ok" ? "bg-ok-wash text-ok" : tone === "warn" ? "bg-warn-wash text-warn" : "bg-sunken text-ink-2")}>{label}</span>;
}

/** Six stops, the line filling up to where you are. */
function Stepper({ stage }: { stage: number }) {
  return (
    <ol className="relative grid grid-cols-6 gap-1">
      <span aria-hidden className="absolute left-[8.33%] right-[8.33%] top-[7px] h-0.5 rounded-full bg-sunken" />
      <motion.span aria-hidden className="absolute left-[8.33%] top-[7px] h-0.5 rounded-full bg-ink" initial={{ width: 0 }} animate={{ width: `${(Math.max(0, stage) / 5) * 83.33}%` }} transition={{ duration: 0.9, ease: EASE }} />
      {STAGES.map((s, i) => (
        <li key={s} className="relative flex flex-col items-center gap-1.5 text-center" aria-current={i === stage ? "step" : undefined}>
          <span className={cn("relative grid size-4 place-items-center rounded-full border-2 transition-colors", i < stage ? "border-ink bg-ink text-paper" : i === stage ? "border-ink bg-surface" : "border-line-strong bg-surface")}>
            {i < stage && <Check className="size-2.5" strokeWidth={3} />}
            {i === stage && <span className="size-1.5 rounded-full bg-ink" />}
            {i === stage && <span className="absolute inset-[-5px] animate-ping rounded-full border border-ink/30 motion-reduce:hidden" />}
          </span>
          <span className={cn("text-[10px] leading-tight sm:text-[11px]", i <= stage ? "text-ink" : "text-ink-3", i === stage && "font-semibold")}>{s}</span>
        </li>
      ))}
    </ol>
  );
}

function Finished({ j }: { j: Journey }) {
  return (
    <article className="flex h-full flex-col gap-2.5 rounded-2xl border border-line bg-surface p-3.5 shadow-card">
      <div className="flex items-start gap-2.5">
        <Mark text={j.mark} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] font-semibold text-ink">{j.name}</p>
          <p className="truncate text-[11px] text-ink-3">
            {j.dates} · {j.mode}
          </p>
        </div>
        {j.roles.includes("Award") && (
          <span className="grid size-6 place-items-center rounded-full bg-[#b7791f] text-white">
            <Trophy className="size-3" />
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-1">
        {j.roles
          .filter((r) => r !== "Award")
          .map((r) => (
            <span key={r} className="rounded-full bg-sunken px-2 py-0.5 text-[10.5px] text-ink-2">
              {r}
            </span>
          ))}
      </div>
      <Link to="/$space/$page" params={{ space: "research", page: "certificates" }} className="tap relative mt-auto inline-flex items-center gap-1 text-[11.5px] font-medium text-ink-2 hover:text-ink">
        <Award className="size-3" /> {j.certs.length} {j.certs.length === 1 ? "certificate" : "certificates"} <ArrowRight className="size-3" />
      </Link>
    </article>
  );
}

/* ── calls ──────────────────────────────────────────────── */

function SavedCall({ c }: { c: Call }) {
  const token = useTokenGetter();
  const qc = useQueryClient();
  const remove = async () => {
    if (!c.real) return unsaveCall(c.id);
    try {
      await unsaveRealCall(c.real.editionId ? { editionId: c.real.editionId } : { id: c.real.savedId }, await token());
      await qc.invalidateQueries({ queryKey: ["real-researcher", "overview"] });
    } catch (e) {
      toast.error("Not removed", { description: e instanceof Error ? e.message : "Try again in a minute." });
    }
  };
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 shadow-card sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <Mark text={c.name.split(" ")[0]} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[14px] font-semibold text-ink">{c.name}</p>
            <VerdictPill verdict={c.verdict} />
          </div>
          <p className="truncate text-xs text-ink-3">
            {c.series} · {c.dates} · {c.mode}
          </p>
          <p className={cn("mt-1 text-[11.5px]", c.verdict === "risk" ? "text-bad" : "text-ok")}>{c.fit}</p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Countdown at={c.closes} label="to close" />
        {c.real?.slug ? (
          <Button size="sm" variant="outline" className="max-sm:flex-1" render={<Link to="/c/$slug" params={{ slug: c.real.slug }} />}>
            <ArrowRight /> Open the call
          </Button>
        ) : (
          <Button size="sm" variant="outline" className="max-sm:flex-1" render={<Link to="/$space/$page" params={{ space: "research", page: "venue" }} search={c.real?.url ? ({ q: c.real.url } as never) : undefined} />}>
            <ShieldCheck /> See the check
          </Button>
        )}
        <HintGroup>
          <Hint label="Remove it from your saved calls. The reminder goes too.">
            <Button size="icon-sm" variant="ghost" aria-label={`Remove ${c.name}`} onClick={() => void remove()}>
              <X />
            </Button>
          </Hint>
        </HintGroup>
      </div>
    </div>
  );
}

/** Calls that match you: each one has passed (or failed) the conference check before you see it. */
function Suggested({ calls, sample = true }: { calls: Call[]; sample?: boolean }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <div className="flex items-center gap-1.5">
        <h2 className="text-[13px] font-semibold text-ink">Calls that match you</h2>
        <InfoTip>Picked from your keywords and papers. Every call is run through the conference check first; a risky one stays in the list so you know to avoid it, marked red.</InfoTip>
        {sample && <span className="ml-auto rounded bg-sunken px-1.5 py-0.5 text-[10px] text-ink-3">Sample</span>}
      </div>
      {calls.length ? (
        <ul className="mt-3 flex flex-col divide-y divide-line">
          <AnimatePresence initial={false}>
            {calls.map((c) => (
              <motion.li key={c.id} layout exit={{ opacity: 0, x: -12 }} className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
                <span className={cn("grid w-11 shrink-0 place-items-center rounded-lg py-1 text-center leading-none", days(c.closes) <= 3 ? "bg-warn-wash text-warn" : "bg-sunken text-ink-2")}>
                  <span className="num text-[15px] font-semibold">{Math.max(0, days(c.closes))}</span>
                  <span className="text-[10px]">days</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium text-ink">{c.name}</span>
                  <span className="block truncate text-[11px] text-ink-3">
                    {c.dates} · {c.mode}
                  </span>
                  <span className="mt-1 flex items-center gap-1.5">
                    <VerdictPill verdict={c.verdict} />
                  </span>
                </span>
                <SaveButton c={c} />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      ) : (
        <p className="mt-3 text-xs text-ink-3">You've saved every call that matches you. New ones show here as organizers open them.</p>
      )}
    </section>
  );
}

function SaveButton({ c }: { c: Call }) {
  const [done, setDone] = useState(false);
  const token = useTokenGetter();
  const qc = useQueryClient();
  const save = async () => {
    if (!c.real) return saveCall(c.id, c.name, c.closes);
    try {
      await saveRealCall(c.real.editionId ? { editionId: c.real.editionId } : { url: c.real.url ?? "", name: c.name, closes: c.closes }, await token());
      await qc.invalidateQueries({ queryKey: ["real-researcher", "overview"] });
    } catch (e) {
      setDone(false);
      toast.error("Not saved", { description: e instanceof Error ? e.message : "Try again in a minute." });
    }
  };
  const risky = c.verdict === "risk";
  return (
    <HintGroup>
      <Hint label={risky ? "Save it anyway. The check found warning signs; read them before you submit." : "Save it: it joins your open calls, with a reminder three days before it closes."}>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={`Save ${c.name}`}
          onClick={() => {
            setDone(true);
            setTimeout(() => void save(), 350);
          }}
        >
          {done ? <BookmarkCheck className="text-ok" /> : <Bookmark />}
        </Button>
      </Hint>
    </HintGroup>
  );
}

/** "Is this conference real?" from right here; the full check opens with what you typed. */
function CheckBox() {
  const [q, setQ] = useState("");
  const navigate = useNavigate();
  const go = (e: FormEvent) => {
    e.preventDefault();
    try {
      if (q.trim()) sessionStorage.setItem("sv:venue:q", q.trim());
    } catch {
      /* the check page just opens empty */
    }
    navigate({ to: "/$space/$page", params: { space: "research", page: "venue" } });
  };
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <div className="flex items-center gap-2">
        <span className="grid size-8 place-items-center rounded-lg bg-ink text-paper">
          <ShieldCheck className="size-4" />
        </span>
        <div className="min-w-0">
          <h2 className="text-[13px] font-semibold text-ink">Check a conference</h2>
          <p className="text-[11.5px] text-ink-3">Before you pay or submit anywhere new.</p>
        </div>
      </div>
      <form onSubmit={go} className="mt-3 flex gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="A website, or the conference name" aria-label="Conference website or name" className="min-w-0 flex-1" />
        <Button type="submit" size="sm" className="h-9">
          Check
        </Button>
      </form>
    </section>
  );
}
