import { validateAbstractAttachment } from "./abstract-attachment";
/**
 * Submit an abstract to a hosted conference, signed in or not.
 *
 *   signed in   name and email come from the account (the email is locked),
 *               and a paper here that already lists them is offered to link.
 *   guest       no account: the email proves itself with a 6-digit code
 *               before anything is sent. The paper gets its own page (the
 *               passport) and the author can keep it on a record later.
 *
 * Fields follow production's guest and account forms. The draft is kept on
 * this device until it is sent. ?embed=1 drops the frame, for the kit that
 * puts this form on a conference's own website.
 */
import { trackCompleted } from "@/lib/analytics";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, CalendarX2, Check, Plus, RotateCcw, Star, UserRoundCheck } from "lucide-react";
import type { ComboboxOption } from "@/components/hairline/combobox";
import { DropZoneMembrane } from "@/components/hairline/drop-zone-membrane";
import { StepsForm, type FormStep } from "@/components/hairline/steps-form";
import { TagInput, type TagInputTag } from "@/components/hairline/tag-input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useDemo } from "@/app/demo";
import { useAccountScope, useMe, useTokenGetter } from "@/app/api";
import { CLERK_ON } from "@/app/clerk";
import {readAbstractDraft,saveAbstractDraft,clearAbstractDraft,type AbstractDraft,type DraftScope} from "@/app/convenience/drafts";
import { useQueryClient } from "@tanstack/react-query";
import type { PublicConference } from "./real-edition";
import { Tag } from "@/widgets/kit";
import { countryOption } from "@/app/countries";
import { CountryField, EmailWithCode, guessCountry, InstitutionField, PhoneField, phoneProblem, type PhoneState } from "@/app/public/fields";
import { PublicFrame, type PreviewStates } from "@/app/public/PublicFrame";
import { conferenceSearch, useConferenceOrigin, withConferenceOrigin } from "./navigation";
import { usePageState } from "@/app/public/preview";
import { day, type Edition } from "./edition";
import { useEdition } from "./ConferencePage";
import { useAuthorMatch, useViewer } from "./viewer";

type Author = { id: number; name: string; email: string; affiliation: string; presenting: boolean };
type Availability = "open" | "closed" | "off";

const words = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STATES: PreviewStates = {
  page: "submit",
  label: "Submissions",
  options: [
    { value: "open", label: "Open" },
    { value: "closed", label: "Closed (deadline passed)" },
    { value: "off", label: "Guest submission turned off" },
  ],
};

/** A provider session must resolve to the same account before its private draft can be edited. */
export function submitDraftScope(signedIn:boolean,sample:boolean,me:{live:boolean;isLoading:boolean;error:unknown;data?:{userId:string}},provider:string,clerkOn:boolean):DraftScope|"loading"|"unavailable"{
  if(sample)return {user:null,sample:true};
  const accountExpected=signedIn||(clerkOn&&provider!=="signed-out");
  if(!accountExpected)return {user:null,sample:false};
  const user=me.live?me.data?.userId:null;
  // A background refresh failure must not tear down an already resolved form.
  if(user&&(!clerkOn||provider===user))return {user,sample:false};
  return me.isLoading||me.live&&!me.data&&!me.error?"loading":"unavailable";
}

/** Re-mount on identity/edition changes: old account state never gets written into a new account key. */
export function SubmitFlow(){
  const e=useEdition(),v=useViewer(),me=useMe(),[demo]=useDemo(),provider=useAccountScope();
  const scope=submitDraftScope(v.signedIn,demo||v.sample,me,provider,CLERK_ON);
  if(typeof scope==="string")return <FlowFrame edition={e} title="Submit an abstract" states={STATES}>
    <div role="status" aria-busy={scope==="loading"} className="mx-auto my-6 max-w-md rounded-xl border border-line bg-surface p-4 text-sm text-ink-2">
      {scope==="loading"?"Loading your draft…":"Your account could not be verified. Refresh the page or sign in again to continue."}
    </div>
  </FlowFrame>;
  return <SubmitFlowInner key={JSON.stringify([scope.user,scope.sample,e.slug])} scope={scope}/>;
}
function SubmitFlowInner({scope}:{scope:DraftScope}) {
  const e = useEdition();
  const v = useViewer();
  const [demo] = useDemo();
  const match = useAuthorMatch(demo);
  const [previewAvailability] = usePageState<Availability>("submit", "open");
  // Real edition (demo off): open or closed as the edition says; the preview switch is for samples only.
  const live = !demo && "live" in e ? (e as Edition & { live: PublicConference }).live : null;
  const availability: Availability = live ? (live.open.abstracts ? "open" : "closed") : previewAvailability;
  const token = useTokenGetter();
  const qc = useQueryClient();
  const [claim, setClaim] = useState<"ask" | "yes" | "no">("ask");

  // You
  const [isYou, setIsYou] = useState<"ask" | "yes" | "no">(v.signedIn ? "ask" : "no");
  const [name, setName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [emailOk, setEmailOk] = useState(false);
  const email = v.signedIn ? v.email : guestEmail;
  const [country, setCountry] = useState<ComboboxOption | null>(() => guessCountry());
  const [phone, setPhone] = useState<PhoneState | null>(null);
  const [institution, setInstitution] = useState<ComboboxOption | null>(null);
  const [department, setDepartment] = useState("");
  // Paper (restored from this device's draft)
  const saved = useMemo<Partial<AbstractDraft>>(()=>readAbstractDraft(scope,e.slug),[scope.user,scope.sample,e.slug]);
  const [restored, setRestored] = useState(Boolean(saved.title || saved.abstract));
  const [type, setType] = useState(saved.type ?? "abstract");
  const [track, setTrack] = useState(saved.track ?? "");
  const [title, setTitle] = useState(saved.title ?? "");
  const [abstract, setAbstract] = useState(saved.abstract ?? "");
  const [keywords, setKeywords] = useState<TagInputTag[]>(() => (saved.keywords ?? []).map((k) => ({ id: k, value: k })));
  // Authors
  const [coauthors, setCoauthors] = useState<Author[]>([]);
  const [youPresent, setYouPresent] = useState(true);
  // Disclosures, file and consent
  const [early, setEarly] = useState<"no" | "yes">("no");
  const [mentor, setMentor] = useState({ name: "", email: "" });
  const [ai, setAi] = useState<"none" | "disclosed">("none");
  const [aiNote, setAiNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [original, setOriginal] = useState(false);
  const [ref, setRef] = useState("");

  useEffect(() => {
    if (ref) return;
    const draft: AbstractDraft = { title, abstract, keywords: keywords.map((k) => k.value), track, type };
    saveAbstractDraft(scope,e.slug,draft);
  }, [title, abstract, keywords, track, type, e.slug, ref, scope.user, scope.sample]);

  const clearDraft = () => {
    clearAbstractDraft(scope,e.slug);
    setTitle("");
    setAbstract("");
    setKeywords([]);
    setTrack("");
    setRestored(false);
  };

  const n = words(abstract);
  const { min, max } = e.abstractWords;

  if (availability !== "open")
    return (
      <FlowFrame edition={e} title="Submit an abstract" states={STATES}>
        <Closed edition={e} why={availability} />
      </FlowFrame>
    );

  const steps: FormStep[] = [
    {
      id: "you",
      label: "You",
      title: v.signedIn ? `Hello ${v.first}, check your details` : "Who is submitting",
      description: v.signedIn ? "Filled in from your ScholarVault account." : "No account needed. Confirm your email and you'll get a page to follow the paper.",
      content: (
        <div className="flex flex-col gap-3">
          {match && claim === "ask" && <ClaimCard match={match} name={v.name} onYes={() => setClaim("yes")} onNo={() => setClaim("no")} />}
          {match && claim === "yes" && (
            <p className="flex items-start gap-2 rounded-lg bg-ok-wash px-3 py-2 text-xs text-ok">
              <UserRoundCheck className="mt-0.5 size-4 shrink-0" /> Linked. “{match.title}” is now on your record. You can still submit a new abstract below.
            </p>
          )}
          {v.signedIn ? (
            <Field label="Account email" hint="You are the corresponding author. Decisions are sent here.">
              <div className="flex items-center gap-2 rounded-xl border border-line bg-sunken/60 px-3 py-2.5">
                <span className="min-w-0 flex-1 truncate text-[13px] text-ink-2">{v.email}</span>
                <span className="text-[11px] text-ink-3">From your account</span>
              </div>
            </Field>
          ) : (
            <Field label="Your email">
              <EmailWithCode email={guestEmail} onEmail={setGuestEmail} verified={emailOk} onVerified={setEmailOk} />
            </Field>
          )}
          {v.signedIn && isYou === "ask" ? (
            <div className="rounded-xl border border-line bg-surface p-3">
              <p className="text-[13px] font-semibold text-ink">Are you the author, {v.name}?</p>
              <p className="mt-0.5 text-xs text-ink-3">Your name goes on the programme and the certificate exactly as written.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button type="button" size="xs" onClick={() => (setName(v.name), setIsYou("yes"))}>
                  <UserRoundCheck /> Yes, {v.first}
                </Button>
                <Button type="button" size="xs" variant="ghost" onClick={() => setIsYou("no")}>
                  Enter a different name
                </Button>
              </div>
            </div>
          ) : (
            <Field label="Author name" hint="As it should appear in the programme and on certificates.">
              <Input value={name} onChange={(x) => setName(x.target.value)} autoComplete="name" placeholder="Full name" />
            </Field>
          )}
          <Field label="Country" hint={country?.value === "IN" && guessCountry()?.value === "IN" ? "It looks like you're in India. Change it if not." : undefined}>
            <CountryField value={country} onChange={setCountry} />
          </Field>
          <Field label="WhatsApp" hint="Only for conference-day updates. Never shared.">
            <PhoneField key={country?.value ?? "x"} value={phone} onChange={setPhone} country={country?.value ?? "IN"} />
          </Field>
          <Field label="Institution" hint="Searches universities and companies. Not listed? Add it as you type it.">
            <InstitutionField value={institution} onChange={setInstitution} />
          </Field>
          <Field label="Department" hint="Optional">
            <Input value={department} onChange={(x) => setDepartment(x.target.value)} placeholder="e.g. Computer Science" />
          </Field>
        </div>
      ),
      validate: () => {
        if (!v.signedIn && !EMAIL.test(guestEmail)) return "Add your email, then confirm it with the code.";
        if (!v.signedIn && !emailOk) return "Confirm your email with the 6-digit code first.";
        if (v.signedIn && isYou === "ask") return `Tell us if you are ${v.name}.`;
        if (name.trim().length < 2) return "Add the author's full name.";
        if (!countryOption(country?.value)) return "Choose your country from the list.";
        const bad = phoneProblem(phone);
        if (bad) return bad;
        if (!institution) return "Add your institution.";
      },
    },
    {
      id: "paper",
      label: "Paper",
      title: "Your abstract",
      description: `${min} to ${max} words. Plain text; reviewers see it without your name.`,
      content: (
        <div className="flex flex-col gap-3">
          {restored && (
            <p className="flex items-center gap-2 rounded-lg bg-sunken px-3 py-2 text-xs text-ink-2">
              <RotateCcw className="size-3.5 shrink-0" /> We kept your draft on this device.
              <button type="button" onClick={clearDraft} className="ml-auto font-medium text-ink hover:underline">
                Start over
              </button>
            </p>
          )}
          <Field label="Submission type">
            <Choice value={type} options={e.types.map((t) => t.id)} onChange={setType} labels={Object.fromEntries(e.types.map((t) => [t.id, t.label]))} />
            <span className="text-[11px] text-ink-3">{e.types.find((t) => t.id === type)?.line}</span>
          </Field>
          <Field label="Track">
            <div role="radiogroup" aria-label="Track" className="grid gap-1.5 sm:grid-cols-2">
              {e.tracks.map((t) => (
                <button key={t.id} type="button" role="radio" aria-checked={track === t.id} onClick={() => setTrack(t.id)} className={cn("rounded-lg border px-3 py-2 text-left text-[13px]", track === t.id ? "border-brand bg-brand-wash/50 font-medium text-ink" : "border-line text-ink-2 hover:bg-sunken")}>
                  {t.name}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Title">
            <Input value={title} onChange={(x) => setTitle(x.target.value)} placeholder="A clear, specific title" maxLength={500} />
          </Field>
          <Field
            label="Abstract"
            aside={
              <span className={cn("num text-[11px]", n === 0 ? "text-ink-3" : n < min || n > max ? "text-warn" : "text-ok")}>
                {n} / {min} to {max} words
              </span>
            }
          >
            <Textarea rows={7} value={abstract} onChange={(x) => setAbstract(x.target.value)} placeholder="What you did, how, what you found, and why it matters." />
            <div className="mt-1 h-1 overflow-hidden rounded-full bg-line">
              <div className={cn("h-full rounded-full transition-all", n > max ? "bg-warn" : n >= min ? "bg-ok" : "bg-ink-3")} style={{ width: `${Math.min(100, (n / max) * 100)}%` }} />
            </div>
          </Field>
          <TagInput
            label="Keywords"
            value={keywords}
            onValueChange={setKeywords}
            max={e.keywordsMax}
            limitMessage={`Up to ${e.keywordsMax} keywords.`}
            placeholder="e.g. caching, provenance"
            hint={`${e.keywordsMin} to ${e.keywordsMax}. Press Enter or comma after each; paste a list to add them all.`}
            normalize={(x) => x.trim().toLowerCase()}
            validate={(x) => (x.length > 40 ? "Keep each keyword short." : null)}
            suggestions={(q) => KEYWORDS.filter((k) => k.includes(q.toLowerCase())).map((k) => ({ value: k }))}
          />
        </div>
      ),
      validate: () => {
        if (!track) return "Pick a track.";
        if (title.trim().length < 5) return "Give the paper a fuller title.";
        if (n < min) return `The abstract needs at least ${min} words. It has ${n}.`;
        if (n > max) return `The abstract is ${n - max} words over the limit.`;
        if (keywords.length < e.keywordsMin) return `Add at least ${e.keywordsMin} keywords.`;
      },
    },
    {
      id: "authors",
      label: "Authors",
      title: "Who wrote it",
      description: "You are first and the corresponding author. Co-authors can open the paper's page with their own email.",
      content: (
        <div className="flex flex-col gap-2">
          <AuthorRow index={0} name={name || "You"} sub={`${institution?.label || "Your institution"} · you`} presenting={youPresent} onPresenting={setYouPresent} />
          {coauthors.map((a) => (
            <div key={a.id} className="rounded-xl border border-line p-3">
              <div className="grid gap-2 sm:grid-cols-3">
                <Input aria-label="Co-author name" placeholder="Name" value={a.name} onChange={(x) => setCoauthors((l) => l.map((c) => (c.id === a.id ? { ...c, name: x.target.value } : c)))} />
                <Input aria-label="Co-author email" placeholder="Email" type="email" value={a.email} onChange={(x) => setCoauthors((l) => l.map((c) => (c.id === a.id ? { ...c, email: x.target.value } : c)))} />
                <Input aria-label="Co-author institution" placeholder="Institution" value={a.affiliation} onChange={(x) => setCoauthors((l) => l.map((c) => (c.id === a.id ? { ...c, affiliation: x.target.value } : c)))} />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-ink-2">
                <label className="inline-flex items-center gap-1.5">
                  <Checkbox checked={a.presenting} onCheckedChange={(c) => setCoauthors((l) => l.map((x) => (x.id === a.id ? { ...x, presenting: Boolean(c) } : x)))} /> Presenting
                </label>
                <button type="button" onClick={() => setCoauthors((l) => l.filter((x) => x.id !== a.id))} className="ml-auto text-ink-3 hover:text-bad">
                  Remove
                </button>
              </div>
            </div>
          ))}
          {coauthors.length < 8 && (
            <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => setCoauthors((l) => [...l, { id: Date.now(), name: "", email: "", affiliation: "", presenting: false }])}>
              <Plus /> Add a co-author
            </Button>
          )}
        </div>
      ),
      validate: () => {
        const bad = coauthors.find((a) => a.name.trim().length < 2 || !EMAIL.test(a.email));
        if (bad) return "Each co-author needs a name and an email.";
        const emails = [email, ...coauthors.map((a) => a.email)].map((x) => x.toLowerCase());
        if (new Set(emails).size !== emails.length) return "The same email is listed twice.";
        if (!youPresent && !coauthors.some((a) => a.presenting)) return "Choose who will present.";
      },
    },
    {
      id: "file",
      label: "Send",
      title: "Review and send",
      description: "Add an optional file, answer two questions, and send your abstract.",
      content: (
        <div className="flex flex-col gap-3">
          <DropZoneMembrane
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            maxSize={20 * 1024 * 1024}
            multiple={false}
            title="Attach your abstract (optional)"
            hint="PDF or DOCX, up to 20 MB. If you skip this, your written abstract will be saved as a document."
            onFilesChange={(f) => setFile(f[0] ?? null)}
          />
          <Field label="Are you a student or early-career researcher?" hint="Students can be considered for a full or half fee waiver.">
            <Choice value={early} options={["no", "yes"]} onChange={(x) => setEarly(x as "no" | "yes")} labels={{ no: "No", yes: "Yes" }} />
          </Field>
          {early === "yes" && (
            <div className="grid gap-2 sm:grid-cols-2">
              <Input aria-label="Mentor name" placeholder="Mentor or guide's name" value={mentor.name} onChange={(x) => setMentor((m) => ({ ...m, name: x.target.value }))} />
              <Input aria-label="Mentor email" placeholder="Mentor's email" type="email" value={mentor.email} onChange={(x) => setMentor((m) => ({ ...m, email: x.target.value }))} />
            </div>
          )}
          <Field label="Did you use AI tools in writing this?">
            <Choice value={ai} options={["none", "disclosed"]} onChange={(x) => setAi(x as "none" | "disclosed")} labels={{ none: "No", disclosed: "Yes, I'll say how" }} />
          </Field>
          {ai === "disclosed" && <Textarea rows={2} value={aiNote} onChange={(x) => setAiNote(x.target.value)} placeholder="e.g. Grammar suggestions on the introduction; no text generated." />}
          <Summary edition={e} rows={[["From", email || "-"], ["Type", e.types.find((t) => t.id === type)?.label ?? "-"], ["Track", e.tracks.find((t) => t.id === track)?.name ?? "-"], ["Title", title || "-"], ["Abstract", `${n} words · ${keywords.length} keywords`], ["Authors", [name, ...coauthors.map((a) => a.name)].filter(Boolean).join(", ")]]} />
          <label className="flex items-start gap-2 text-xs leading-relaxed text-ink-2">
            <Checkbox checked={original} onCheckedChange={(c) => setOriginal(Boolean(c))} className="mt-0.5" />
            This is our original work, every author agreed to submit it, and it is not under review elsewhere.
          </label>
        </div>
      ),
      validate: () => {
        const attachmentError = validateAbstractAttachment(file);
        if (attachmentError) return attachmentError;
        if (early === "yes" && (mentor.name.trim().length < 2 || !EMAIL.test(mentor.email))) return "Add your mentor's name and email.";
        if (ai === "disclosed" && aiNote.trim().length < 10) return "Say briefly how AI was used.";
        if (!original) return "Confirm the work is original before you send it.";
      },
    },
  ];

  return (
    <FlowFrame edition={e} title="Submit an abstract" states={STATES}>
      <StepsForm
        steps={steps}
        submitLabels={{ idle: "Send abstract", pending: "Sending", success: "Sent" }}
        onSubmit={async () => {
          if (!live) {
            await new Promise((r) => setTimeout(r, 900));
            clearAbstractDraft(scope,e.slug);
            setRef(`SV-${e.mark}-${new Date().toISOString().slice(2, 10).replaceAll("-", "")}-${Math.random().toString(16).slice(2, 5).toUpperCase()}`);
            return;
          }
          // Real: production's abstract route (POST /api/conferences/:slug/abstracts), same fields as its form.
          const trackId = live.tracks.find((t) => (t.code ?? t.name) === track)?.id;
          if (!trackId) throw new Error("Pick a track.");
          const form = new FormData();
          form.set("title", title.trim());
          form.set("abstract", abstract.trim());
          form.set("track_id", trackId);
          form.set("submission_type", type);
          form.set("keywords", keywords.map((k) => k.value).join(", "));
          form.set("coauthors", JSON.stringify(coauthors.map((a) => ({ name: a.name.trim(), email: a.email.trim(), institution: a.affiliation.trim(), presenting: a.presenting }))));
          form.set(
            "custom_answers",
            JSON.stringify({ ethics_confirmed: original, ai_use: ai, ai_note: ai === "disclosed" ? aiNote.trim() : null, early_career: early === "yes" ? { mentor_name: mentor.name.trim(), mentor_email: mentor.email.trim() } : null, presenting_author: youPresent ? "submitter" : "co-author", institution: institution?.label ?? null, department: department || null, country: countryOption(country?.value)?.label ?? null, phone: phone?.e164 ?? null, submitted_from: "dashboard" }),
          );
          if (file) form.set("paper", file);
          const t = await token();
          const res = await fetch(`/api/conferences/${encodeURIComponent(e.slug)}/abstracts`, { method: "POST", body: form, headers: t ? { Authorization: `Bearer ${t}` } : {} });
          const j = (await res.json().catch(() => ({}))) as { error?: string; submission?: { submission_number: string } };
          if (!res.ok || !j.submission) throw new Error(j.error ?? `The server answered ${res.status}`);
          clearAbstractDraft(scope,e.slug);
          if(j.submission.submission_number)void trackCompleted("abstract_submission_completed",j.submission.submission_number);
          setRef(j.submission.submission_number);
          void qc.invalidateQueries({ queryKey: ["research"] });
          void qc.invalidateQueries({ queryKey: ["me-papers"] });
        }}
        done={<Done reference={ref} email={email} edition={e} guest={!v.signedIn} real={Boolean(live)} />}
      />
    </FlowFrame>
  );
}

const KEYWORDS = ["research data", "caching", "provenance", "reproducibility", "retractions", "citation analysis", "peer review", "ai disclosure", "search", "multilingual", "open access", "metadata", "data integrity", "digital libraries"];

function Closed({ edition, why }: { edition: Edition; why: Availability }) {
  const from = useConferenceOrigin();
  const close = edition.dates.find((d) => d.id === "abs");
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-surface p-6 text-center">
      <span className="grid size-12 place-items-center rounded-2xl bg-sunken text-ink-2">
        <CalendarX2 className="size-5" />
      </span>
      <p className="text-lg font-semibold">{why === "closed" ? "Submissions are closed" : "Submit through your account"}</p>
      <p className="max-w-sm text-[13px] leading-relaxed text-ink-2">
        {why === "closed"
          ? `Abstracts for ${edition.name} closed on ${close ? day(close.date) : "the deadline"}. Registration for listeners is still open.`
          : `${edition.name} takes submissions from ScholarVault accounts only. Sign in or create a free account; it takes a minute.`}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {why === "closed" ? (
          <Button size="sm" render={<Link to="/c/$slug/register" params={{ slug: edition.slug }} search={conferenceSearch(from) as never} />}>
            Register to attend
          </Button>
        ) : (
          <Button size="sm" render={<Link to="/sign-in" onClick={() => sessionStorage.setItem("sv:after", location.pathname + location.search)} />}>
            Sign in to submit
          </Button>
        )}
        <Button size="sm" variant="ghost" render={<Link to="/c/$slug" params={{ slug: edition.slug }} search={conferenceSearch(from) as never} />}>
          Back to {edition.name}
        </Button>
      </div>
    </div>
  );
}

/* ── pieces shared with the registration flow ─────────────── */

export function FlowFrame({ edition, title, states, children }: { edition: Edition; title: string; states?: PreviewStates; children: ReactNode }) {
  const from = useConferenceOrigin();
  const embed = typeof location !== "undefined" && new URLSearchParams(location.search).get("embed") === "1";
  const head = (
    <>
      {!embed && (
        <Link to="/c/$slug" params={{ slug: edition.slug }} search={conferenceSearch(from) as never} className="mb-4 inline-flex items-center gap-1 text-xs text-ink-3 hover:text-ink">
          <ArrowLeft className="size-3.5" /> {edition.name}
        </Link>
      )}
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mb-5 flex items-center gap-2 text-xs text-ink-3">
        {edition.series} {!("live" in edition && (edition as { live?: unknown }).live) && <Tag className="bg-sunken text-ink-3">Sample</Tag>}
      </p>
    </>
  );
  if (embed)
    return (
      <div className="min-h-dvh bg-paper px-4 py-5 text-ink">
        {head}
        {children}
        <p className="mt-6 text-center text-[11px] text-ink-3">Secured by ScholarVault</p>
      </div>
    );
  return (
    <PublicFrame mark={{ text: edition.mark, name: edition.name, to: withConferenceOrigin(`/c/${edition.slug}`, from) }} conferenceNavigation states={states}>
      <div className="mx-auto max-w-xl">
        {head}
        {children}
      </div>
    </PublicFrame>
  );
}

export function Field({ label, hint, aside, children }: { label: string; hint?: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="flex items-baseline justify-between gap-2">
        <span className="text-[13px] font-medium text-ink">{label}</span>
        {aside}
      </span>
      {children}
      {hint && <span className="text-[11px] text-ink-3">{hint}</span>}
    </div>
  );
}

export function Choice({ value, options, onChange, labels }: { value: string; options: string[]; onChange: (v: string) => void; labels?: Record<string, string> }) {
  return (
    <div role="radiogroup" className="flex rounded-lg bg-sunken p-0.5">
      {options.map((o) => (
        <button key={o} type="button" role="radio" aria-checked={value === o} onClick={() => onChange(o)} className={cn("h-8 flex-1 rounded-md px-2 text-xs font-medium", value === o ? "bg-surface text-ink shadow-card" : "text-ink-3")}>
          {labels?.[o] ?? o}
        </button>
      ))}
    </div>
  );
}

export function Summary({ rows }: { edition: Edition; rows: [string, string][] }) {
  return (
    <dl className="divide-y divide-line rounded-xl border border-line bg-surface text-[13px]">
      {rows.map(([k, val]) => (
        <div key={k} className="flex gap-3 px-3 py-2">
          <dt className="w-24 shrink-0 text-ink-3">{k}</dt>
          <dd className="min-w-0 flex-1 truncate text-ink">{val}</dd>
        </div>
      ))}
    </dl>
  );
}

function ClaimCard({ match, name, onYes, onNo }: { match: { submission: string; title: string; role: string }; name: string; onYes: () => void; onNo: () => void }) {
  return (
    <div className="rounded-xl border border-brand/40 bg-brand-wash/40 p-3">
      <p className="text-[13px] font-semibold text-ink">A paper here already lists you</p>
      <p className="mt-0.5 text-xs text-ink-2">
        “{match.title}” ({match.submission}) names {name.split(" ")[0]} as {match.role.toLowerCase()} with your email. Is it yours? Linking adds it to your record; it doesn't submit anything.
      </p>
      <div className="mt-2 flex gap-2">
        <Button type="button" size="xs" onClick={onYes}>
          <UserRoundCheck /> Yes, link it
        </Button>
        <Button type="button" size="xs" variant="ghost" onClick={onNo}>
          Not mine
        </Button>
      </div>
    </div>
  );
}

function AuthorRow({ index, name, sub, presenting, onPresenting }: { index: number; name: string; sub: string; presenting: boolean; onPresenting: (v: boolean) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-3">
      <span className="num grid size-7 shrink-0 place-items-center rounded-full bg-brand-wash text-xs font-semibold text-brand-ink">{index + 1}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium text-ink">{name}</span>
        <span className="block truncate text-xs text-ink-3">{sub}</span>
      </span>
      <label className="inline-flex items-center gap-1.5 text-xs text-ink-2">
        <Checkbox checked={presenting} onCheckedChange={(c) => onPresenting(Boolean(c))} /> Presenting
      </label>
      <span className="inline-flex items-center gap-1 text-[11px] text-ink-3">
        <Star className="size-3" /> Corresponding
      </span>
    </div>
  );
}

/** Sample: a new reference has no record yet, so "Open its page" shows the sample paper that is waiting for screening. */
const WAITING_SAMPLE = "SV-ICDS-261205-7A1";

function Done({ reference, email, edition, guest, real = false }: { reference: string; email: string; edition: Edition; guest: boolean; real?: boolean }) {
  const from = useConferenceOrigin();
  const next = useMemo(() => edition.dates.find((d) => d.id === "dec"), [edition]);
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-surface p-6 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-ok-wash text-ok">
        <Check className="size-6" />
      </span>
      <p className="text-lg font-semibold">Abstract received</p>
      <p className="num rounded-md bg-sunken px-2 py-1 text-xs text-ink-2">{reference || "SV-…"}{real ? "" : " · sample"}</p>
      <p className="max-w-sm text-xs leading-relaxed text-ink-3">
        A copy went to {email || "your email"}. The committee screens new abstracts first; decisions go out by {next ? day(next.date, { day: "numeric", month: "long" }) : "the decision date"}.{" "}
        {guest ? "Everything shows on the paper's own page; the link is in the email." : "You can follow it under Papers in your workspace."}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button render={<Link to="/p/$reference" params={{ reference: real && reference ? reference : WAITING_SAMPLE }} search={conferenceSearch(from) as never} />} size="sm">
          Open the paper's page
        </Button>
        {!guest && (
          <Button render={<Link to="/$space/$page" params={{ space: "research", page: "papers" }} />} size="sm" variant="outline">
            Open Papers
          </Button>
        )}
        <Button render={<Link to="/c/$slug" params={{ slug: edition.slug }} search={conferenceSearch(from) as never} />} size="sm" variant="ghost">
          Back to {edition.name}
        </Button>
      </div>
      {!real && <p className="text-[11px] text-ink-3">Sample: the page that opens is a sample paper, since this one isn't saved.</p>}
    </div>
  );
}
