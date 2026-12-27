/**
 * The public acceptance record (16 Dec 2026): what a university, employer or visa desk sees when they scan the QR on
 * an acceptance letter (/conference/:slug/submission/:reference → /p/:reference). Real papers only; the signed-in
 * author's own view stays in PaperPassport.
 *
 * Reads GET /api/public/paper/:reference (worker/records.ts): title, track, every author with institution (form
 * co-authors included), the decision, its certificates and the edition's record facts from Supabase. Never emails,
 * payments or reviewers' notes.
 *
 * Parts: RecordProof (ProofBanner, EventFacts, ProceedingsCard, ProofChain, ShareProof), Hairline copy-button.
 */
import { Link } from "@tanstack/react-router";
import { ArrowRight, ArrowUpRight, Award, CalendarDays, FileDown, LockKeyhole, Mic2, PenLine, Ticket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { EventFacts, ProceedingsCard, ProofBanner, ProofChain, ShareProof } from "./RecordProof";
import type { PublicPaper } from "./records";
import { usePublicConference } from "@/app/conference/real-edition";
import { presenterRegistrationAvailable } from "./presenter-registration";

const day = (d: string | null | undefined) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : "");
const span = (a: string | null, b: string | null) => (!a ? "" : !b || a === b ? day(a) : `${day(a)} – ${day(b)}`);
const initials = (n: string) =>
  n
    .replace(/^(dr|prof|mr|ms|mrs)\.?\s+/i, "")
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

const VERDICT: Record<string, { tone: "valid" | "warn" | "bad"; title: string }> = {
  accepted: { tone: "valid", title: "Accepted for presentation" },
  minor_revision: { tone: "warn", title: "Changes were asked for this paper" },
  major_revision: { tone: "warn", title: "Changes were asked for this paper" },
  rejected: { tone: "bad", title: "This paper was not accepted" },
};

export function AcceptanceRecord({ paper: p }: { paper: PublicPaper }) {
  const e = p.edition;
  const v = VERDICT[p.decision] ?? { tone: "warn" as const, title: "This paper is under review" };
  const accepted = p.decision === "accepted";
  const presented = p.certificates.some((c) => /present/i.test(c.kind));
  const authorAccess = `/conference/${encodeURIComponent(e.slug)}/submission/${encodeURIComponent(p.reference)}?author=1`;
  const url = typeof window === "undefined" ? `/p/${p.reference}` : `${location.origin}/p/${p.reference}`;
  const kind = p.type ? p.type.charAt(0).toUpperCase() + p.type.slice(1) : "Paper";

  const steps = [
    { label: "Submitted", description: day(p.submittedAt) },
    { label: "Screening", description: p.screening === "passed" ? "Checked by the organizers" : "Waiting" },
    { label: accepted ? "Accepted after review" : "Decision", description: accepted ? `For presentation at ${e.short}` : p.decision === "rejected" ? "Not accepted" : p.decision.includes("revision") ? "Revision requested" : "Pending" },
    ...(accepted ? [{ label: presented ? "Presentation recorded" : "Conference presentation", description: presented ? `At ${e.short}, ${span(e.startsAt, e.endsAt)}` : e.over ? "No presentation certificate on record" : `Scheduled for ${span(e.startsAt, e.endsAt)}` }] : []),
    ...(p.certificates.length ? [{ label: "Certificate issued", description: p.certificates.map((c) => c.recipient).join(", ") }] : []),
  ];
  const current = !accepted ? (p.screening === "passed" ? 2 : 1) : presented ? steps.length : 3;

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
      <div className="flex min-w-0 flex-col gap-5">
        <ProofBanner
          tone={v.tone}
          eyebrow="Editorial status"
          title={v.title}
          refLabel="Paper"
          reference={p.reference}
          line={
            accepted ? (
              <>
                Accepted after review for presentation at <b className="font-semibold text-ink">{e.short}</b>
                {e.record.descriptor ? `, an ${e.record.descriptor.toLowerCase()},` : ""} {e.over ? "held" : "scheduled for"} {span(e.startsAt, e.endsAt)}.
              </>
            ) : (
              <>Submitted to {e.short}. {p.decision==="rejected"?"The editorial decision is recorded above.":p.decision.includes("revision")?"Check your author account for revision instructions.":"This page updates as the organizers decide."}</>
            )
          }
        />

        {accepted && !presented && !e.over && <PresenterRegistration paper={p} authorAccess={authorAccess} />}

        <article className="relative min-w-0 overflow-hidden rounded-3xl border border-line bg-surface p-5 shadow-card sm:p-6">
          <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-24 size-64 rounded-full bg-brand/10 blur-3xl" />
          <div className="flex flex-wrap items-center gap-2">
            <span className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-semibold", accepted ? "bg-ok-wash text-ok" : "bg-sunken text-ink-2")}>{accepted ? `Accepted ${kind.toLowerCase()}` : kind}</span>
            {p.track && <span className="rounded-full border border-line px-2.5 py-0.5 text-[11px] text-ink-2">{p.track}</span>}
          </div>
          <h2 className="mt-3 text-xl font-semibold leading-snug tracking-tight text-ink sm:text-[22px]">{p.title}</h2>
          {p.keywords.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {p.keywords.map((k) => (
                <span key={k} className="rounded-md bg-sunken px-1.5 py-0.5 text-[11px] text-ink-3">
                  {k}
                </span>
              ))}
            </div>
          )}
          <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-3">Authors</p>
          <ul className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {p.authors.filter(a=>a.presenting||a.corresponding||!/^(none|n\/a|nil|no co-?authors?)$/i.test(a.name.trim())).map((a, i) => (
              <li key={`${a.name}-${i}`} className="flex min-w-0 items-center gap-2.5 rounded-2xl border border-line bg-paper/60 px-3 py-2">
                <span className={cn("grid size-8 shrink-0 place-items-center rounded-full text-[11px] font-semibold", i === 0 ? "bg-ink text-paper" : "bg-sunken text-ink-2")}>{initials(a.name)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block [overflow-wrap:anywhere] text-[13px] font-medium text-ink">{a.name}</span>
                  <span className="block [overflow-wrap:anywhere] text-[11px] text-ink-3">{[a.institution, a.country].filter(Boolean).join(", ") || "Co-author"}</span>
                </span>
                {a.presenting && (
                  <span title="Presenting author" className="inline-flex items-center gap-1 rounded-full bg-brand-wash px-1.5 py-0.5 text-[10px] font-semibold text-brand-ink">
                    <Mic2 className="size-3" /> Presenter
                  </span>
                )}
                {!a.presenting && a.corresponding && (
                  <span title="Corresponding author" className="inline-flex items-center gap-1 rounded-full bg-sunken px-1.5 py-0.5 text-[10px] font-semibold text-ink-2">
                    <PenLine className="size-3" /> Corresponding
                  </span>
                )}
              </li>
            ))}
          </ul>
        </article>

        <EventFacts name={e.name} short={e.short} record={e.record} dates={span(e.startsAt, e.endsAt)} place={e.place} organizer={e.organizer} over={e.over} endsAt={e.endsAt} />
        {e.record.proceedings && <ProceedingsCard proceedings={e.record.proceedings} />}
      </div>

      <aside className="flex min-w-0 flex-col gap-5 lg:sticky lg:top-20">
        <ProofChain title="How this paper got here" steps={steps} current={current} />

        {p.certificates.length > 0 && (
          <section className="rounded-3xl border border-line bg-surface p-5">
            <p className="text-[13px] font-semibold text-ink">Certificates on record</p>
            <ul className="mt-3 flex flex-col gap-2">
              {p.certificates.map((c) => (
                <li key={c.number}>
                  <Link to="/v/$number" params={{ number: c.number }} className="group flex items-center gap-3 rounded-2xl border border-line px-3 py-2.5 hover:bg-sunken/60">
                    <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-ok-wash text-ok">
                      <Award className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12px] font-medium text-ink">{c.kind}</span>
                      <span className="num block truncate text-[11px] text-ink-3">
                        {c.recipient} · {c.number}
                      </span>
                    </span>
                    <ArrowUpRight className="size-4 text-ink-3 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <Button variant="outline" render={<a href={authorAccess} />}>Manage submission <LockKeyhole className="size-3.5" /></Button>
        <ShareProof stacked url={url} label={`Link to paper ${p.reference}`}>
          {accepted && (
            <Button size="sm" variant="outline" render={<a href={`/api/conferences/${encodeURIComponent(e.slug)}/submissions/${encodeURIComponent(p.reference)}/acceptance-letter`} target="_blank" rel="noreferrer" />}>
              <FileDown /> Acceptance letter
            </Button>
          )}
        </ShareProof>
      </aside>
    </div>
  );
}

/** Action for authors, deliberately separate from the public editorial proof.
 * Availability is conference-level only. Never expose an author's balance,
 * registration status or email to a visitor checking an acceptance letter.
 */
function PresenterRegistration({ paper, authorAccess }: { paper: PublicPaper; authorAccess: string }) {
  const { edition } = paper;
  const conference = usePublicConference(edition.slug);
  if (!presenterRegistrationAvailable(conference.data, paper, Date.now())) return null;
  const deadline = conference.data?.registrationCloses;
  let due = "";
  if (deadline) {
    try {
      due = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: conference.data?.timezone ?? "UTC" }).format(new Date(deadline));
    } catch { /* Do not invent a closing date when the edition data is invalid. */ }
  }
  const registration = `/c/${encodeURIComponent(edition.slug)}/register?paper=${encodeURIComponent(paper.reference)}`;
  return (
    <section aria-labelledby="presenter-registration-title" className="rounded-3xl border border-brand/25 bg-surface p-5 shadow-card sm:p-6 print:hidden">
      <div className="flex items-start gap-3.5">
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-brand-wash text-brand-ink"><Ticket className="size-5" aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-ink">For accepted authors</p>
          <h2 id="presenter-registration-title" className="mt-1 text-lg font-semibold tracking-tight text-ink">Presenter registration</h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">Accepted authors may complete presenter registration to confirm their participation in {edition.short}. Editorial acceptance does not constitute registration.</p>
          {due && <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-ink-2"><CalendarDays className="size-3.5 text-brand-ink" aria-hidden="true" /> Registration closes {due}</p>}
        </div>
      </div>
      <div className="mt-4 flex flex-col gap-2.5 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
        <Button size="lg" className="min-h-11 w-full sm:w-auto" render={<a href={registration} />}><Ticket className="size-4" aria-hidden="true" /> Register as presenter <ArrowRight className="size-4" aria-hidden="true" /></Button>
        <a href={authorAccess} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium text-ink-2 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"><LockKeyhole className="size-3.5" aria-hidden="true" /> Already registered? Author access</a>
      </div>
      <p className="mt-2 flex items-center gap-1.5 text-[11px] leading-relaxed text-ink-3">Author access is verified using the email associated with this submission.</p>
    </section>
  );
}
