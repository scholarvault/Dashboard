/**
 * The paper passport: one link per paper, printed as a QR on every email and
 * letter. Two layers on one page.
 *
 *   public   anyone: title, track, authors and institutions, where it stands,
 *            stamped by the decision. No emails, no feedback, no payments.
 *   author   the corresponding author or any listed author: the timeline
 *            (with each email's delivery), the reviewers' note, what to do
 *            next, registration and the letter. Unlocks in place: signed in
 *            with a listed email, or a 6-digit code sent to a listed email.
 *
 * Signing up is never required. "Keep this on your record" attaches the paper
 * to a ScholarVault account by verified email; skipping it loses nothing.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { BadgeCheck, CalendarPlus, Clock3, Download, FileUp, LockKeyhole, MailCheck, MailWarning, QrCode, Search, ShieldCheck, Sparkles, Ticket, UserRoundCheck } from "lucide-react";
import { AuthCard } from "@/components/hairline/auth-card";
import { ChangelogTimeline, type ChangelogEntry } from "@/components/hairline/changelog-timeline";
import { CopyButton } from "@/components/hairline/copy-button";
import { DropZoneMembrane } from "@/components/hairline/drop-zone-membrane";
import { LiveQR } from "@/components/hairline/live-qr";
import { NotFound } from "@/components/hairline/not-found";
import { Skeleton } from "@/components/hairline/skeleton";
import { Stamp } from "@/components/hairline/stamp";
import { Steps } from "@/components/hairline/steps";
import { VerifyCode } from "@/components/hairline/verify-code";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useOpenAuthed } from "@/app/real/organizer";
import { useDemo } from "@/app/demo";
import { useViewer } from "@/app/conference/viewer";
import { inr, usd } from "@/app/conference/edition";
import { ErrorState, PublicFrame } from "./PublicFrame";
import { useConferenceOrigin, withConferenceOrigin, conferenceSearch } from "@/app/conference/navigation";
import { usePageState } from "./preview";
import { findPaper, paperUrl, SAMPLE_REFERENCES, type Paper, type PaperEvent, type PublicPaper } from "./records";
import { AcceptanceRecord } from "./AcceptanceRecord";
import { useQuery } from "@tanstack/react-query";
import { sendRevision, useFlow } from "@/app/flow/store";
import { RevisionSent, RevisionTask, usePaperFlow, YourPaper } from "@/app/flow/PaperWork";

type View = "auto" | "public" | "author" | "expired" | "loading" | "error";
const STATES = {
  page: "passport",
  label: "Passport state",
  options: [
    { value: "auto", label: "Decided by who is looking" },
    { value: "public", label: "Public record" },
    { value: "author", label: "Author, unlocked" },
    { value: "expired", label: "Author access ended" },
    { value: "loading", label: "Loading" },
    { value: "error", label: "Server error" },
  ],
};

export const maskEmail = (e: string) => {
  const [u, d] = e.split("@");
  return d ? `${u.slice(0, 1)}•••@${d}` : e;
};
const when = (iso: string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) => new Date(iso).toLocaleDateString("en-IN", opts);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function PaperPassport() {
  const from = useConferenceOrigin();
  const { reference } = useParams({ strict: false }) as { reference: string };
  const [demo] = useDemo();
  useFlow(); // the sample round trip changes the record: re-read it on every step
  const [view] = usePageState<View>("passport", "auto");
  const [booting, setBooting] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setBooting(false), 450);
    return () => clearTimeout(t);
  }, [reference]);

  const paper = findPaper(reference ?? "", demo);
  // Anyone else's real paper (a university scanning the letter's QR): the public record from Supabase.
  const ref = (reference ?? "").trim();
  const pub = useQuery({
    queryKey: ["public-paper", ref],
    enabled: !demo && !paper && ref.length > 5 && ref !== "find",
    staleTime: 60_000,
    queryFn: async () => {
      const r = await fetch(`/api/public/paper/${encodeURIComponent(ref)}`);
      if (r.status === 404 || r.status === 400) return null;
      if (!r.ok) throw new Error(String(r.status));
      return (await r.json()) as PublicPaper;
    },
  });
  const mark = paper
    ? { text: paper.edition.mark, name: paper.edition.name, to: withConferenceOrigin(`/c/${paper.edition.slug}`, from) }
    : pub.data
      ? { text: pub.data.edition.short.replace(/\s*\d{4}$/, "").slice(0, 3), name: pub.data.edition.short, to: withConferenceOrigin(`/c/${pub.data.edition.slug}`, from) }
      : undefined;

  let body: ReactNode;
  if (view === "loading" || booting || (!paper && pub.isLoading)) body = <PassportSkeleton />;
  else if (view === "error" || (!paper && pub.error)) body = <ErrorState reference="ERR-PASS01" onRetry={() => location.reload()} title="We couldn't load this paper" line="The record is safe. This is a problem on our side; try again in a moment." />;
  else if (!paper && pub.data) body = <AcceptanceRecord paper={pub.data} />;
  else if (!paper) body = <FindPaper reference={reference} demo={demo} />;
  else if(paper.linkedReference&&!demo) body = <LinkedAuthorRecord paper={paper}/>;
  else body = <Passport paper={paper} view={view} />;

  return (
    <PublicFrame mark={mark} states={STATES} conferenceNavigation width={!paper && pub.data ? "lg" : "md"}>
      {body}
    </PublicFrame>
  );
}

/* ── not found, and the "find a paper" page ─────────────── */


function LinkedAuthorRecord({paper}:{paper:Paper}){
 const open=useOpenAuthed(),[error,setError]=useState("");
 return <div className="space-y-4 rounded-2xl border border-line bg-surface p-5">
  <span className="inline-flex rounded-full bg-ok-wash px-3 py-1 text-xs font-semibold text-ok">Linked co-author</span>
  <h1 className="text-xl font-semibold">{paper.title}</h1>
  <p className="text-sm text-ink-3">Original submission {paper.reference}. This record is retained and linked to accepted paper {paper.linkedReference}. You are acknowledged as a co-author; no separate presenter registration is required.</p>
  <div className="flex flex-wrap gap-2"><Button onClick={()=>void open("/conferences/"+encodeURIComponent(paper.edition.slug)+"/submissions/"+encodeURIComponent(paper.reference)+"/acceptance-letter").catch(e=>setError(e.message))}><Download/>Download your acceptance letter</Button><Button variant="outline" render={<a href={"/p/"+encodeURIComponent(paper.linkedReference!)} />}>View public accepted paper</Button><Button variant="outline" render={<a href={"/c/"+encodeURIComponent(paper.edition.slug)+"/register"}/>}>Separate optional co-author registration</Button></div>
  {error&&<p role="alert" className="text-bad text-sm">{error}</p>}
 </div>
}

function FindPaper({ reference, demo }: { reference: string; demo: boolean }) {
  const navigate = useNavigate();
  const asked = reference && reference !== "find";
  const [q, setQ] = useState("");
  const go = (r: string) => navigate({ to: "/p/$reference", params: { reference: r.trim().toUpperCase() } });
  return (
    <div className="flex flex-col items-center gap-6">
      {asked ? (
        <NotFound
          path={`Paper ${reference}`}
          name="Fetch"
          homeHref="/p/find"
          search={async (query, signal) => {
            await wait(300);
            if (signal.aborted) return [];
            const hits = demo ? SAMPLE_REFERENCES.filter((r) => r.toLowerCase().includes(query.toLowerCase())) : [];
            return hits.map((r) => ({ title: r, href: paperUrl(r), hint: findPaper(r, demo)?.title }));
          }}
          links={demo ? SAMPLE_REFERENCES.slice(0, 3).map((r) => ({ title: r, href: paperUrl(r), hint: "Sample paper" })) : []}
        />
      ) : (
        <div className="w-full max-w-md text-center">
          <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-sunken text-ink-2">
            <Search className="size-5" />
          </span>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight">Find a paper</h1>
          <p className="mt-1 text-[13px] text-ink-2">Every paper submitted through ScholarVault has a reference like SV-ICDS-261128-4C2. It's in the confirmation email and on the acceptance letter.</p>
          <form
            className="mt-5 flex gap-2"
            onSubmit={(x) => {
              x.preventDefault();
              if (q.trim()) go(q);
            }}
          >
            <Input value={q} onChange={(x) => setQ(x.target.value)} placeholder="SV-…" className="num uppercase" aria-label="Paper reference" />
            <Button type="submit">Find</Button>
          </form>
          {demo && (
            <div className="mt-4 flex flex-wrap justify-center gap-1.5">
              {SAMPLE_REFERENCES.map((r) => (
                <button key={r} type="button" onClick={() => go(r)} className="num rounded-full border border-line px-2.5 py-1 text-[11px] text-ink-2 hover:bg-sunken">
                  {r}
                </button>
              ))}
            </div>
          )}
          {!demo && <p className="mt-4 text-[11px] text-ink-3">No papers are listed for this address yet.</p>}
        </div>
      )}
    </div>
  );
}

function PassportSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading the paper">
      <Skeleton className="h-4 w-40" />
      <div className="rounded-2xl border border-line bg-surface p-5">
        <Skeleton className="h-6 w-3/4" />
        <Skeleton className="mt-2 h-4 w-1/2" />
        <Skeleton className="mt-5 h-10 w-full" />
      </div>
      <Skeleton className="h-32 w-full rounded-2xl" />
    </div>
  );
}

/* ── the passport ────────────────────────────────────────── */

function usePassportAccess(paper: Paper, view: View) {
  const v = useViewer();
  const listed = v.signedIn && paper.authors.some((a) => a.email.toLowerCase() === v.email.toLowerCase());
  // An email link or code opened it on this device (see AccessLink).
  const [unlocked, setUnlocked] = useState(() => typeof sessionStorage !== "undefined" && sessionStorage.getItem(`sv:unlocked:${paper.reference}`) === "1");
  const mode: "public" | "author" | "expired" =
    view === "public" ? "public" : view === "author" ? "author" : view === "expired" ? (unlocked ? "author" : "expired") : listed || unlocked ? "author" : "public";
  return { mode, listed, signedIn: v.signedIn, unlock: () => (sessionStorage.setItem(`sv:unlocked:${paper.reference}`, "1"), setUnlocked(true)) };
}

function stage(p: Paper): number {
  if (p.registration?.payment === "paid") return 5;
  if (p.decision === "accepted") return 4;
  if (p.decision !== "pending") return 3;
  if (p.screening === "passed") return 3;
  const verified = p.events.some((e) => e.kind === "email_verified") || p.origin === "account";
  return verified ? 2 : 1;
}

const STAMP: Record<string, { mark: string; tone: "success" | "warning" | "neutral" | "danger" } | undefined> = {
  accepted: { mark: "Accepted", tone: "success" },
  minor_revision: { mark: "Changes asked", tone: "warning" },
  major_revision: { mark: "Changes asked", tone: "warning" },
  rejected: { mark: "Not accepted", tone: "neutral" },
};

function statusLine(p: Paper): string {
  if (p.decision === "accepted") return p.registration?.payment === "paid" ? "Accepted and registered" : "Accepted for presentation";
  if (p.decision === "minor_revision" || p.decision === "major_revision") return "The committee asked for changes";
  if (p.decision === "rejected") return "Not accepted this time";
  if (p.screening === "failed") return "Did not pass screening";
  if (p.screening === "revision_required") return "Screening asked for changes";
  if (p.screening === "passed") return "With reviewers";
  return "Waiting for screening";
}

function Passport({ paper: p, view }: { paper: Paper; view: View }) {
  const access = usePassportAccess(p, view);
  const author = access.mode === "author";
  const stamp = STAMP[p.decision];
  const url = typeof window === "undefined" ? paperUrl(p.reference) : `${window.location.origin}${paperUrl(p.reference)}`;
  const [stamped, setStamped] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setStamped(true), 350);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-3">
        <span className="font-medium text-ink-2">{p.edition.name}</span>·<span>{p.edition.dates}</span>·<span>{p.edition.mode}</span>
        <span className="ml-auto inline-flex items-center gap-1">
          <ShieldCheck className="size-3.5 text-ok" /> Record kept by ScholarVault
        </span>
      </div>

      <Stamp on={!!stamp && stamped} mark={stamp?.mark ?? ""} detail={p.reference} tone={stamp?.tone ?? "neutral"} shape="seal" position="top-right" size={0.62} rotate={-12}>
        <section className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-6">
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-3">
            {p.type} · {p.track}
          </p>
          <h1 className="mt-1.5 pr-16 text-xl font-semibold leading-snug tracking-tight sm:pr-24 sm:text-2xl">{p.title}</h1>
          <ul className="mt-3 flex flex-col gap-1">
            {p.authors.map((a) => (
              <li key={a.email} className="text-[13px] text-ink-2">
                <span className="font-medium text-ink">{a.name}</span>
                {a.presenting && <span className="ml-1.5 text-[11px] text-ink-3">presenting</span>}
                <span className="block text-xs text-ink-3">
                  {a.institution}, {a.country}
                  {author && ` · ${maskEmail(a.email)}`}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3">
            <span className={cn("inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium", p.decision === "accepted" ? "bg-ok-wash text-ok" : p.decision.includes("revision") || p.screening === "revision_required" ? "bg-warn-wash text-warn" : "bg-sunken text-ink-2")}>
              <span className={cn("size-1.5 rounded-full", p.decision === "accepted" ? "bg-ok" : p.decision.includes("revision") || p.screening === "revision_required" ? "bg-warn" : "bg-ink-3")} />
              {statusLine(p)}
            </span>
            <span className="num ml-auto inline-flex items-center gap-1 text-xs text-ink-3">
              {p.reference}
              <CopyButton text={p.reference} label="Copy reference" size="xs" variant="ghost" />
            </span>
          </div>
        </section>
      </Stamp>

      <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <Steps
          current={stage(p)}
          orientation="horizontal"
          steps={[
            { label: "Received", description: when(p.submittedAt, { day: "numeric", month: "short" }) },
            { label: "Email confirmed" },
            { label: "Screening" },
            { label: "Decision" },
            { label: "Registered" },
          ]}
        />
      </section>

      {access.mode === "expired" && <ExpiredAccess paper={p} onUnlock={access.unlock} />}
      {access.mode === "public" && <Unlock paper={p} signedIn={access.signedIn} onUnlock={access.unlock} />}
      {author && <AuthorLayer paper={p} listed={access.listed} signedIn={access.signedIn} />}

      <section className="grid gap-4 rounded-2xl border border-line bg-surface p-4 sm:grid-cols-[1fr_auto] sm:p-5">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[13px] font-semibold">
            <QrCode className="size-4 text-ink-3" /> Check it anywhere
          </p>
          <p className="mt-1 text-xs leading-relaxed text-ink-2">This page is the paper's record. The QR on the acceptance letter opens it, so anyone (a visa officer, a department, a funder) can see that it was submitted and where it stands.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <CopyButton text={url} label="Copy link" showLabel size="sm" variant="outline" />
          </div>
        </div>
        <LiveQR value={url} size={112} label={`QR code for ${p.reference}`} className="justify-self-center" />
      </section>
    </div>
  );
}

/* ── public layer: how an author gets in ─────────────────── */

function Unlock({ paper, signedIn, onUnlock }: { paper: Paper; signedIn: boolean; onUnlock: () => void }) {
  const [demo] = useDemo();
  const [step, setStep] = useState<"ask" | "email" | "code">("ask");
  const [email, setEmail] = useState("");
  const listed = paper.authors.some((a) => a.email.toLowerCase() === email.trim().toLowerCase());
  return (
    <section className="rounded-2xl border border-dashed border-line-strong bg-paper p-4 sm:p-5">
      {step === "ask" && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface text-ink-2 shadow-card">
            <LockKeyhole className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold">Are you an author of this paper?</p>
            <p className="text-xs text-ink-2">{signedIn ? "Your account email isn't on this paper. Use the email you submitted with." : "See the full tracker: reviewers' notes, what to do next, registration and your letter."}</p>
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => setStep("email")}>
              <MailCheck /> Email me a code
            </Button>
            {!signedIn && (
              <Button size="sm" variant="ghost" render={<Link to="/sign-in" onClick={() => sessionStorage.setItem("sv:after", location.pathname + location.search)} />}>
                Sign in
              </Button>
            )}
          </div>
        </div>
      )}
      {step === "email" && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(x) => {
            x.preventDefault();
            if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) setStep("code");
          }}
        >
          <p className="text-[13px] font-semibold">Which email did you submit with?</p>
          <p className="text-xs text-ink-2">If it's on this paper, a 6-digit code is on its way. We don't say whether it is, so nobody can test addresses here.</p>
          <div className="flex gap-2">
            <Input type="email" autoFocus value={email} onChange={(x) => setEmail(x.target.value)} placeholder="you@university.edu" autoComplete="email" />
            <Button type="submit">Send code</Button>
          </div>
          <button type="button" onClick={() => setStep("ask")} className="tap relative self-start text-[11px] text-ink-3 hover:text-ink">
            Back
          </button>
        </form>
      )}
      {step === "code" && (
        <div className="flex flex-col items-center gap-2">
          <VerifyCode
            destination={email}
            channel="email"
            name="Coo"
            autoFocus
            onChangeDestination={() => setStep("email")}
            onVerify={async () => {
              await wait(700);
              if (!listed) return false;
              onUnlock();
              return true;
            }}
            onResend={async () => {
              await wait(500);
              return { retryAfter: 30 };
            }}
          />
          {demo && <p className="text-[11px] text-ink-3">Sample: no email is sent. Any 6 digits work when the email is on the paper ({maskEmail(paper.authors[0].email)} or {maskEmail(paper.authors[paper.authors.length - 1].email)}).</p>}
        </div>
      )}
    </section>
  );
}

function ExpiredAccess({ paper, onUnlock }: { paper: Paper; onUnlock: () => void }) {
  const [asking, setAsking] = useState(false);
  if (asking) return <Unlock paper={paper} signedIn={false} onUnlock={onUnlock} />;
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-warn/40 bg-warn-wash/50 p-4 sm:flex-row sm:items-center">
      <Clock3 className="size-5 shrink-0 text-warn" />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold">Your access from the email has ended</p>
        <p className="text-xs text-ink-2">For safety, author access lasts a day on a shared device. You're seeing the public record; get a new code to see everything again.</p>
      </div>
      <Button size="sm" onClick={() => setAsking(true)}>
        Get a new code
      </Button>
    </section>
  );
}

/* ── author layer ────────────────────────────────────────── */

function AuthorLayer({ paper: p, listed, signedIn }: { paper: Paper; listed: boolean; signedIn: boolean }) {
  return (
    <>
      {p.paidEditionSeat && <section className="rounded-2xl border border-line bg-surface p-4">
        <h3 className="font-semibold">Conference registration paid</h3>
        <p className="mt-1 text-sm text-ink-2">Your seat is confirmed. This paper has no registration linked to it. Check with the organizer before paying again.</p>
        <a className="mt-2 inline-block text-sm underline" href="/research/conferences">View My conferences</a>
      </section>}
      {!(p.paidEditionSeat && p.decision==="accepted") && <NextStep paper={p} />}
      <YourPaper paper={p} />
      {p.registration && <RegistrationCard paper={p} />}
      <KeepOnRecord paper={p} listed={listed} signedIn={signedIn} />
      <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <p className="mb-3 text-[13px] font-semibold">What happened, and every email we sent</p>
        <Timeline events={p.events} />
      </section>
      <details className="group rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <summary className="cursor-pointer list-none text-[13px] font-semibold">
          Abstract and keywords <span className="text-ink-3 group-open:hidden">· show</span>
        </summary>
        <p className="mt-3 text-[13px] leading-relaxed text-ink-2">{p.abstract}</p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {p.keywords.map((k) => (
            <span key={k} className="rounded-md bg-sunken px-2 py-0.5 text-[11px] text-ink-2">
              {k}
            </span>
          ))}
        </div>
      </details>
    </>
  );
}

function Timeline({ events }: { events: PaperEvent[] }) {
  const entries: ChangelogEntry[] = useMemo(
    () =>
      [...events].reverse().map((e) => ({
        id: e.id,
        date: e.at,
        title: e.title,
        tags: [e.kind === "decision" || e.kind === "screening" ? "Decision" : e.kind === "payment" || e.kind === "registration" ? "Registration" : "You", ...(e.email ? ["Email"] : [])],
        body: (
          <div className="flex flex-col gap-1.5">
            {e.body && <p>{e.body}</p>}
            {e.email && <EmailTick email={e.email} />}
          </div>
        ),
      })),
    [events],
  );
  return <ChangelogTimeline entries={entries} initialCount={4} />;
}

function EmailTick({ email }: { email: NonNullable<PaperEvent["email"]> }) {
  const bounced = email.status === "bounced";
  return (
    <span className={cn("inline-flex w-fit items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px]", bounced ? "bg-bad-wash text-bad" : "bg-sunken text-ink-2")}>
      {bounced ? <MailWarning className="size-3" /> : <MailCheck className="size-3" />}
      {email.template} · {bounced ? "bounced, it didn't arrive at" : email.status === "delivered" ? "delivered to" : "sent to"} {maskEmail(email.to)}
    </span>
  );
}

function NextStep({ paper: p }: { paper: Paper }) {
  const from = useConferenceOrigin();
  const [claimed, setClaimed] = useState(false);
  const [demo] = useDemo();
  const openAuthed = useOpenAuthed();
  const openLetter = () => demo ? downloadLetter(p) : void openAuthed(`/conferences/${encodeURIComponent(p.edition.slug)}/submissions/${encodeURIComponent(p.reference)}/acceptance-letter`);
  const flow = usePaperFlow(p.reference);
  const bounced = p.events.find((e) => e.email?.status === "bounced");

  let content: ReactNode;
  if (flow?.status === "changes" && flow.ask) {
    content = <RevisionTask paper={p} />;
  } else if (flow?.status === "revised") {
    content = <RevisionSent paper={p} />;
  } else if (p.screening === "failed") {
    content = <Head icon={<Clock3 />} title="Not taken to review" line={flow?.reason ?? "The organizers explained why in their email. You can submit elsewhere; this record stays."} />;
  } else if (p.decision === "minor_revision" || p.decision === "major_revision") {
    content = (
      <>
        <Head icon={<FileUp />} title={p.revisionDue ? `Send your revision by ${when(p.revisionDue, { day: "numeric", month: "long" })}` : "Send your revision"} line="Change what the reviewers asked, then upload the new PDF. The old one stays on the record." />
        {p.feedback && <blockquote className="rounded-xl border-l-2 border-warn bg-warn-wash/40 px-3 py-2 text-[13px] leading-relaxed text-ink-2">“{p.feedback}”</blockquote>}
        <DropZoneMembrane
          accept=".pdf,application/pdf"
          maxSize={20 * 1024 * 1024}
          multiple={false}
          title="Drop the revised PDF"
          hint={demo ? "PDF, up to 20 MB. Sample: the file stays on this device." : "PDF, up to 20 MB. It goes to the organizers as your next version."}
          onUpload={async (f, { progress, signal }) => {
            if (!demo) {
              // Real: the next version of this submission (POST /api/conferences/submissions/:id/revision).
              progress(0.3);
              const buf = await f.arrayBuffer();
              const sha = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", buf)), (b) => b.toString(16).padStart(2, "0")).join("");
              await sendRevision(p.reference, { name: f.name, size: f.size, sha, url: URL.createObjectURL(f) });
              progress(1);
              return;
            }
            for (let i = 1; i <= 10; i++) {
              if (signal.aborted) return;
              await wait(120);
              progress(i / 10);
            }
          }}
        />
      </>
    );
  } else if (p.decision === "accepted" && !p.registration) {
    content = p.grant?.kind === "full" && demo ? (
      <>
        <Head icon={<Sparkles />} title={claimed ? "Your seat is confirmed" : "Your registration is free"} line={claimed ? "No payment needed. Your ticket and the stage link come by email." : "A full student grant covers the fee. Confirm your seat in one tap; nothing to pay."} />
        {!claimed ? (
          <Button
            className="self-start"
            onClick={async () => {
              await wait(800);
              setClaimed(true);
            }}
          >
            <Ticket /> Confirm my free seat
          </Button>
        ) : (
          <p className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ok">
            <BadgeCheck className="size-4" /> Seat confirmed · sample
          </p>
        )}
      </>
    ) : (
      <>
        <Head icon={<Ticket />} title="Register to present" line="Accepted papers present after one author registers. You can register here without an account." />
        <Button className="self-start" render={<Link to="/p/$reference/register" params={{ reference: p.reference }} search={conferenceSearch(from) as never} />}>
          Register now
        </Button>
      </>
    );
  } else if (p.decision === "accepted") {
    content = (
      <>
        <Head icon={<BadgeCheck />} title="You're on the programme" line={`${p.edition.name}, ${p.edition.dates}. The stage link arrives the day before.`} />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={openLetter}>
            <Download /> Acceptance letter
          </Button>
          <Button size="sm" variant="outline" onClick={() => downloadIcs(p)}>
            <CalendarPlus /> Add to calendar
          </Button>
        </div>
      </>
    );
  } else if (p.screening === "pending") {
    content = <Head icon={<Clock3 />} title="Nothing to do right now" line="The committee checks every new abstract for scope and completeness, usually within three days. We'll email you, and this page changes the moment they decide." />;
  } else {
    content = <Head icon={<Clock3 />} title="With the reviewers" line="Decisions go out by the date on the conference page. This page updates by itself." />;
  }

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-brand/30 bg-brand-wash/30 p-4 sm:p-5">
      {bounced && (
        <p className="flex items-start gap-2 rounded-lg bg-bad-wash px-3 py-2 text-xs text-bad">
          <MailWarning className="mt-0.5 size-3.5 shrink-0" /> Our “{bounced.email!.template}” email to {maskEmail(bounced.email!.to)} bounced. Everything it said is on this page; ask the organizer to correct the address.
        </p>
      )}
      {content}
      {p.decision === "accepted" && !p.registration && <Button size="sm" variant="outline" className="self-start" onClick={openLetter}><Download /> Acceptance letter</Button>}
    </section>
  );
}

function Head({ icon, title, line }: { icon: ReactNode; title: string; line: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface text-brand-ink shadow-card [&_svg]:size-4">{icon}</span>
      <div className="min-w-0">
        <p className="text-[14px] font-semibold">{title}</p>
        <p className="text-xs leading-relaxed text-ink-2">{line}</p>
      </div>
    </div>
  );
}

function RegistrationCard({ paper: p }: { paper: Paper }) {
  const r = p.registration!;
  const money = r.currency === "INR" ? inr(r.amount) : usd(r.amount);
  const tone = { paid: "bg-ok-wash text-ok", verifying: "bg-warn-wash text-warn", pending: "bg-sunken text-ink-2", failed: "bg-bad-wash text-bad" }[r.payment];
  const label = { paid: "Paid", verifying: "Checking your transfer", pending: "Waiting for payment", failed: "Payment failed" }[r.payment];
  return (
    <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <Ticket className="size-5 text-ink-3" />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold">{r.category}</p>
        <p className="num text-xs text-ink-3">
          {r.number} · {money} · {r.method}
        </p>
      </div>
      <span className={cn("rounded-full px-2.5 py-1 text-xs font-medium", tone)}>{label}</span>
    </section>
  );
}

function KeepOnRecord({ paper, listed, signedIn }: { paper: Paper; listed: boolean; signedIn: boolean }) {
  const [demo] = useDemo();
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  if (signedIn && listed)
    return (
      <p className="flex items-center gap-2 rounded-xl bg-ok-wash/60 px-3 py-2 text-xs text-ok">
        <UserRoundCheck className="size-4" /> On your ScholarVault record. It's under Papers in your workspace.
        <Link to="/$space/$page" params={{ space: "research", page: "papers" }} className="ml-auto font-medium underline-offset-2 hover:underline">
          Open Papers
        </Link>
      </p>
    );
  if (done)
    return (
      <p className="flex items-center gap-2 rounded-xl bg-ok-wash/60 px-3 py-2 text-xs text-ok">
        <UserRoundCheck className="size-4" /> Added to your record (sample). Every paper with this email comes with it.
      </p>
    );
  const email = paper.authors.find((a) => a.corresponding)?.email ?? paper.authors[0].email;
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
      {!open ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold">Keep this on your ScholarVault record</p>
            <p className="text-xs leading-relaxed text-ink-2">Free. Your papers, certificates and invitations stay in one place, and the next submission fills itself in. Skip it and nothing is lost: this page keeps working.</p>
          </div>
          <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
            Keep it
          </Button>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2">
          <AuthCard
            mode="sign-up"
            defaultEmail={email}
            copy={{ email: { title: "Keep it on your record", description: "Sign up or sign in with the email on the paper. New or returning, it's the same step." } }}
            onEmail={async () => {
              await wait(600);
              return "code" as const;
            }}
            onCode={async () => {
              await wait(700);
            }}
            onResend={async () => {
              await wait(400);
            }}
            onSuccess={() => setDone(true)}
            codeLength={6}
            resendAfter={30}
            footer={demo ? <p className="text-center text-[11px] text-ink-3">Sample: no account is made and no email is sent.</p> : undefined}
          />
          <button type="button" onClick={() => setOpen(false)} className="text-[11px] text-ink-3 hover:text-ink">
            Not now
          </button>
        </div>
      )}
    </section>
  );
}

/* ── files made on this device ───────────────────────────── */

function save(name: string, type: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function downloadIcs(p: Paper) {
  const start = "20270220T033000Z";
  const end = "20270221T123000Z";
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ScholarVault//Paper passport//EN",
    "BEGIN:VEVENT",
    `UID:${p.reference}@scholarvault`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `SUMMARY:${p.edition.name}: presenting ${p.reference}`,
    `DESCRIPTION:${p.title}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  save(`${p.reference}.ics`, "text/calendar", ics);
}

function downloadLetter(p: Paper) {
  const lines = [`${p.edition.name} · Acceptance letter (SAMPLE, not valid)`, "", `Reference: ${p.reference}`, `Title: ${p.title}`, `Authors: ${p.authors.map((a) => a.name).join(", ")}`, `Status: Accepted for presentation`, "", `Verify: ${location.origin}${paperUrl(p.reference)}`];
  save(`${p.reference}-acceptance-sample.txt`, "text/plain", lines.join("\n"));
}
