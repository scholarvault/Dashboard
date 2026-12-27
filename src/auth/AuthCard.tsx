/**
 * The sign-in card shared by every workspace.
 *
 * The job (learned from the live Clerk flow, not copied from it): Google,
 * ORCID and LinkedIn by OAuth, or an emailed six-digit code; the same path
 * signs in or creates the account; after it, the workspace is prepared.
 *
 * The design starts from a different question: what does the person already
 * know? Their email or their ORCID iD. So there is one field, and it reads
 * what is typed:
 *  - every email address gets a code; Gmail also offers Google as an alternative,
 *    an ORCID iD offers ORCID and an institution address is recognised;
 *  - the code is typed in the same card, under the address, with a button
 *    that opens the right inbox;
 *  - someone coming back sees "Continue as" first and nothing else to read.
 * Other providers sit in one row of marks. Reviewer and organizer cards open
 * their application flows from ApplyFlows.tsx. Preview only: nothing is sent.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, AtSign, Building2, Check, Loader2, Mail, PenLine, ShieldCheck, X } from "lucide-react";
import { APP_HOST } from "../production-host";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { CardDecor } from "@/components/fx/festival-looks";
import { useDemo } from "@/app/demo";
import { safeAuthDestination } from "@/app/workspace-preferences";
import { SourceTile, type SourceId } from "@/widgets/sources";
import { OrganizerApply, ReviewerApply } from "./ApplyFlows";
import { useAuthDriver, useSignedInHandler, type Provider } from "./driver";

export type AuthRole = "researcher" | "reviewer" | "organizer" | "guest";
type View = "start" | "ready" | "apply";

const EASE = [0.2, 0, 0, 1] as const;
const fade = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -6 }, transition: { duration: 0.22, ease: EASE } };

/** Who is coming back, per screen. Sample: in the app this is Clerk's last session on this device. */
const RETURNING: Partial<Record<AuthRole, { initials: string; masked: string; via: SourceId }>> = {
  researcher: { initials: "SR", masked: "sh•••@gmail.com", via: "google" },
  reviewer: { initials: "SR", masked: "0000-•••-•••-421X", via: "orcid" },
  organizer: { initials: "SR", masked: "sh•••@gmail.com", via: "google" },
};

const COPY: Record<AuthRole, { eyebrow: string; title: string; order: SourceId[] }> = {
  researcher: { eyebrow: "Researcher", title: "Sign in or create your account", order: ["google", "orcid", "linkedin"] },
  reviewer: { eyebrow: "Reviewer", title: "Sign in to review", order: ["orcid", "google", "linkedin"] },
  organizer: { eyebrow: "Organizer", title: "Sign in to your events", order: ["google", "linkedin", "orcid"] },
  guest: { eyebrow: "Guest", title: "Sign in to join the meeting", order: ["google", "orcid", "linkedin"] },
};

/** Where each sign-in screen lands after Clerk finishes. */
export const AFTER: Record<AuthRole, string> = { researcher: "/", reviewer: "/review", organizer: "/organize", guest: "/research" };

/** Explicit internal destinations take priority; ordinary research sign-in uses neutral landing. */
export function signInDestination(role:AuthRole) {
  if(typeof window==="undefined")return AFTER[role];
  const query=new URLSearchParams(window.location.search);
  const explicit=safeAuthDestination(query.get("returnTo"));
  if(explicit)return explicit;
  if(role==="researcher"&&window.location.pathname==="/sign-in"){
    const slug=query.get("conference");
    if(slug&&/^[a-z0-9_-]+$/i.test(slug))return "/c/"+slug;
    // Older public submission/passport links use a one-time session intent.
    try{const intended=safeAuthDestination(sessionStorage.getItem("sv:after"));if(intended&&intended!=="/")return intended;}catch{}
  }
  return AFTER[role];
}

const NAME: Partial<Record<SourceId, string>> = { google: "Google", orcid: "ORCID", linkedin: "LinkedIn" };

type Read =
  | { kind: "empty" }
  | { kind: "typing" }
  | { kind: "orcid-partial" }
  | { kind: "orcid"; id: string }
  | { kind: "google"; email: string }
  | { kind: "campus"; email: string; domain: string }
  | { kind: "email"; email: string; inbox?: "outlook" | "yahoo" };

function read(raw: string): Read {
  const v = raw.trim().replace(/^https?:\/\/(www\.)?orcid\.org\//i, "");
  if (!v) return { kind: "empty" };
  const digits = v.replace(/-/g, "");
  if (/^\d{15}[\dX]$/i.test(digits)) return { kind: "orcid", id: digits.toUpperCase().replace(/(.{4})(?=.)/g, "$1-") };
  if (/^[\d-]{3,}$/.test(v)) return { kind: "orcid-partial" };
  const m = v.toLowerCase().match(/^[^\s@]+@([a-z0-9-]+(\.[a-z0-9-]+)+)$/);
  if (!m) return { kind: "typing" };
  const domain = m[1];
  if (/^(gmail|googlemail)\.com$/.test(domain)) return { kind: "google", email: v };
  if (/\.(ac|edu)(\.[a-z]{2})?$|\.edu$|\.res\.in$|\.ernet\.in$/.test(domain)) return { kind: "campus", email: v, domain };
  if (/^(outlook|hotmail|live)\./.test(domain)) return { kind: "email", email: v, inbox: "outlook" };
  if (/^yahoo\./.test(domain)) return { kind: "email", email: v, inbox: "yahoo" };
  return { kind: "email", email: v };
}

/** after: where to come back to once signed in (default: the role's workspace), e.g. the meeting room a link opened. */
export function AuthCard({ role, className, tone = "light", after }: { role: AuthRole; className?: string; tone?: "light" | "dark"; after?: string }) {
  const dark = tone === "dark";
  const c = COPY[role];
  const driver = useAuthDriver();
  // The production Clerk instance enables all three. Development enables Google only.
  const fullProviders = !driver.live || (typeof window !== "undefined" && window.location.hostname === APP_HOST);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>("start");
  // "Continue as you" from a sample person shows only with Demo data on (the creator's dev server); with Clerk,
  // it is the real last session on this device.
  const [demo] = useDemo();
  const [google]=useState(()=>{try{return localStorage.getItem("sv:last-method")==="google"}catch{return false}});
  const [back, setBack] = useState(driver.live || !demo ? null : (RETURNING[role] ?? null));
  const [value, setValue] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [isNew, setIsNew] = useState(false);
  const inFlight = useRef(false);
  const r = useMemo(() => {
    const result = read(value);
    return !fullProviders && (result.kind === "orcid" || result.kind === "orcid-partial")
      ? {kind:"typing"} as const : result;
  }, [value, fullProviders]);

  async function oauth(id: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(id);
    setError(null);
    try {
      const res = await driver.oauth(id as Provider, after ?? signInDestination(role));
      // A live sign-in leaves the page for the provider; only errors come back here.
      if (res.error || !driver.live) {
        inFlight.current = false;
        setBusy(null);
      }
      if (res.error) setError(res.error);
      else if (!driver.live) setView("ready");
    } catch {
      inFlight.current = false;
      setBusy(null);
      setError("Could not start sign-in. Please try again.");
    }
  }
  async function submit() {
    if (inFlight.current) return;
    if (r.kind === "orcid") return oauth("orcid");
    if (r.kind === "google" || r.kind === "campus" || r.kind === "email") {
      inFlight.current = true;
      setBusy("email");
      setError(null);
      try {
        const res = await driver.sendCode(r.email);
        if (res.error) return setError(res.error);
        setIsNew(Boolean(res.isNew));
        setSent(r.email);
      } catch {
        setError("Could not send a code. Please try again.");
      } finally {
        inFlight.current = false;
        setBusy(null);
      }
    }
  }
  function editValue(v: string) {
    if (inFlight.current) return;
    setValue(v);
    setError(null);
  }
  const googleInline = r.kind === "google" && !google;
  const otherProviders = c.order.filter(p => p === "google" ? !google && !googleInline : fullProviders);
  function reset() {
    setView("start");
    setSent(null);
    setValue("");
    setError(null);
    setBack(driver.live || !demo ? null : (RETURNING[role] ?? null));
  }

  const muted = dark ? "text-white/70" : "text-ink-3";
  const surface = dark ? "border-white/12 bg-white/[0.04]" : "border-line bg-paper";

  return (
    // Seasonal touch on the card (festival-looks CardDecor): outside its clipped edge, so it sits on top.
    <div className="relative w-full max-w-[400px] has-[>[data-card-decor]]:mt-6">
      <CardDecor />
      <div className={cn("w-full max-w-[400px] overflow-hidden rounded-[22px] border shadow-float", dark ? "border-white/10 bg-[#1c1b18] text-[#f1ede5]" : "border-line bg-surface text-ink", className)}>
        <div className="p-6">
          <AnimatePresence mode="wait" initial={false}>
            {view === "start" && (
              <motion.div key="start" {...fade}>
                <p className={cn("text-[11px] font-semibold uppercase tracking-[0.14em]", muted)}>{c.eyebrow}</p>
                <h2 className="mt-1 text-[19px] font-semibold tracking-tight">{c.title}</h2>

                <AnimatePresence initial={false}>
                  {back && !sent && (
                    <motion.div key="back" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                      <div className={cn("mt-4 flex items-center gap-3 rounded-2xl border p-2 pl-2.5", surface)}>
                        <span className="relative">
                          <span className={cn("grid size-9 place-items-center rounded-full text-xs font-semibold", dark ? "bg-white/10" : "bg-brand-wash text-brand-ink")}>{back.initials}</span>
                          <SourceTile id={back.via} size="sm" className="absolute -bottom-1 -right-1 size-4 rounded-full ring-2 ring-surface" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] font-semibold">Continue as you</span>
                          <span className={cn("num block truncate text-[11px]", muted)}>{back.masked}</span>
                        </span>
                        <button type="button" aria-label="Not you" onClick={() => setBack(null)} className={cn("grid size-7 place-items-center rounded-full", dark ? "hover:bg-white/10" : "hover:bg-sunken")}>
                          <X className="size-3.5 opacity-60" />
                        </button>
                        <Button size="sm" disabled={!!busy} onClick={() => oauth(back.via)} className={cn("rounded-full", dark && "bg-[#f1ede5] text-[#1b1a17] hover:bg-white")}>
                          {busy === back.via ? <Loader2 className="animate-spin" /> : <ArrowRight />}
                        </Button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {google&&!sent&&<Button variant="outline" className="mt-3 w-full" disabled={!!busy} onClick={()=>oauth("google")}><SourceTile id="google" size="sm" className="size-4 rounded border-0"/>Continue with Google <span className="text-xs opacity-75">Last used</span></Button>}
                <SmartField fieldLabel={fullProviders ? "Email or ORCID iD" : "Email address"} dark={dark} value={value} onChange={editValue} r={r} sent={sent} onEdit={() => { setSent(null); setError(null); }} onSubmit={submit} offerGoogle={googleInline} onGoogle={() => oauth("google")} busy={busy} id={`auth-${role}`} />
                <AnimatePresence>
                  {error && (
                    <motion.p initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} role="alert" className={cn("mt-2 rounded-xl px-3 py-2 text-[12px]", dark ? "bg-[#ff8a7a]/10 text-[#ffb4a8]" : "bg-bad-wash text-bad")}>
                      {error}
                    </motion.p>
                  )}
                </AnimatePresence>

                <AnimatePresence initial={false} mode="wait">
                  {sent ? (
                    <motion.div key="code" {...fade}>
                      <CodeStep email={sent} isNew={isNew} dark={dark} onDone={() => setView("ready")} />
                    </motion.div>
                  ) : otherProviders.length > 0 ? (
                    <motion.div key="others" {...fade} className="mt-5">
                      <p className={cn("mb-2 text-[11px]", muted)}>Or continue with</p>
                      <div className="flex gap-2">
                        {otherProviders.map((p) => (
                          <Tooltip key={p}>
                            <TooltipTrigger
                              render={
                                <button
                                  type="button"
                                  aria-label={`Continue with ${NAME[p]}`}
                                  disabled={!!busy}
                                  onClick={() => oauth(p)}
                                  className={cn("relative grid h-11 flex-1 place-items-center rounded-xl border transition active:scale-[0.97]", dark ? "border-white/12 bg-white/[0.04] hover:bg-white/10" : "border-line-strong bg-surface hover:bg-paper")}
                                />
                              }
                            >
                              {busy === p ? <Loader2 className="size-4 animate-spin opacity-60" /> : <SourceTile id={p} size="md" className="border-0 bg-transparent" />}
                            </TooltipTrigger>
                            <TooltipPopup>Continue with {NAME[p]}</TooltipPopup>
                          </Tooltip>
                        ))}
                      </div>
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </motion.div>
            )}

            {view === "ready" && (
              <motion.div key="ready" {...fade}>
                <Ready role={role} isNew={isNew} dark={dark} onReplay={reset} />
              </motion.div>
            )}

            {view === "apply" && (role === "reviewer" || role === "organizer") && (
              <motion.div key="apply" {...fade}>{role === "reviewer" ? <ReviewerApply onBack={reset} /> : <OrganizerApply onBack={reset} dark={dark} />}</motion.div>
            )}
          </AnimatePresence>
        </div>

        {(role === "reviewer" || role === "organizer") && view === "start" && !sent && (
          <button
            type="button"
            disabled={!!busy}
            onClick={() => setView("apply")}
            className={cn("group flex w-full items-center gap-3 border-t px-6 py-3.5 text-left text-[13px] transition", dark ? "border-white/10 hover:bg-white/[0.04]" : "border-line bg-paper/60 hover:bg-paper")}
          >
            <span className="flex-1">
              <span className="block font-semibold">{role === "reviewer" ? "Not reviewing with us yet?" : "Running a conference?"}</span>
              <span className={cn("block text-[11px]", muted)}>{role === "reviewer" ? "Your ORCID record fills in most of it." : "Tell us in one sentence. Three questions in all."}</span>
            </span>
            <ArrowRight className="size-4 transition group-hover:translate-x-0.5" />
          </button>
        )}
        <p className={cn("flex items-center justify-center gap-1.5 pb-3 text-[10px]", view === "start" && (role === "reviewer" || role === "organizer") && !sent ? "pt-0" : "", dark ? "text-white/60" : "text-ink-3")}>
          <ShieldCheck className="size-3" /> Secure passwordless sign-in
        </p>
      </div>
    </div>
  );
}

/** One field for an email address or an ORCID iD. Its button changes with what it reads. */
function SmartField({ fieldLabel, dark, value, onChange, r, sent, onEdit, onSubmit, offerGoogle, onGoogle, busy, id }: { fieldLabel:string; dark: boolean; value: string; onChange: (v: string) => void; r: Read; sent: string | null; onEdit: () => void; onSubmit: () => void; offerGoogle: boolean; onGoogle: () => void; busy: string | null; id: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const ready = r.kind === "orcid" || r.kind === "google" || r.kind === "campus" || r.kind === "email";
  const lead: SourceId | null = r.kind === "orcid" || r.kind === "orcid-partial" ? "orcid" : r.kind === "google" ? "google" : null;
  const label = r.kind === "orcid" ? "Continue with ORCID" : "Email me a code";
  const muted = dark ? "text-white/70" : "text-ink-3";

  if (sent)
    return (
      <motion.div layoutId={`${id}-field`} className={cn("mt-4 flex h-12 items-center gap-2.5 rounded-2xl border px-3", dark ? "border-white/12 bg-white/[0.04]" : "border-line bg-paper")}>
        <Mail className="size-4 opacity-60" />
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{sent}</span>
        <button type="button" onClick={onEdit} className={cn("inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium", dark ? "hover:bg-white/10" : "hover:bg-sunken")}>
          <PenLine className="size-3" /> Change
        </button>
      </motion.div>
    );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (ready && !busy) onSubmit();
      }}
      className="mt-4"
    >
      <motion.label
        layoutId={`${id}-field`}
        htmlFor={id}
        className={cn(
          "flex h-12 items-center gap-2.5 rounded-2xl border px-3 transition focus-within:ring-2",
          dark ? "border-white/15 bg-white/[0.05] focus-within:ring-white/20" : "border-line-strong bg-surface focus-within:border-ink/40 focus-within:ring-brand/20",
        )}
      >
        <span className="grid size-5 place-items-center">
          <AnimatePresence mode="wait" initial={false}>
            <motion.span key={lead ?? (r.kind === "campus" ? "campus" : "at")} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} transition={{ duration: 0.15 }}>
              {lead ? <SourceTile id={lead} size="sm" className="size-5 border-0 bg-transparent" /> : r.kind === "campus" ? <Building2 className="size-4 opacity-70" /> : <AtSign className="size-4 opacity-50" />}
            </motion.span>
          </AnimatePresence>
        </span>
        <input
          ref={ref}
          id={id}
          value={value}
          readOnly={!!busy}
          onChange={(e) => onChange(e.target.value)}
          autoComplete="username"
          spellCheck={false}
          aria-label={fieldLabel}
          placeholder={fieldLabel}
          className={cn("h-full min-w-0 flex-1 bg-transparent text-sm outline-none", dark ? "placeholder:text-white/65" : "placeholder:text-ink-3")}
        />
        {value && (
          <button type="button" aria-label="Clear" disabled={!!busy} onClick={() => (onChange(""), ref.current?.focus())} className="opacity-40 hover:opacity-80">
            <X className="size-3.5" />
          </button>
        )}
      </motion.label>

      <div className="min-h-[22px] px-1 pt-1.5">
        <AnimatePresence mode="wait" initial={false}>
          <motion.p key={r.kind} initial={{ opacity: 0, y: -3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className={cn("text-[11px]", muted)}>
            {r.kind === "empty" && "We'll work out the quickest way in from what you type."}
            {r.kind === "typing" && "Keep going…"}
            {r.kind === "orcid-partial" && "Looks like an ORCID iD: 16 digits, the last may be X."}
            {r.kind === "orcid" && (
              <>
                ORCID iD <span className="num font-medium">{r.id}</span> · we only read your name and iD
              </>
            )}
            {r.kind === "google" && "We’ll email a six-digit code, or you can sign in with Google."}
            {r.kind === "campus" && (
              <>
                Institution address · <span className="font-medium">{r.domain}</span>. We'll suggest your affiliation after.
              </>
            )}
            {r.kind === "email" && "We'll email a six-digit code. New here? The same code creates your account."}
          </motion.p>
        </AnimatePresence>
      </div>

      <Button type="submit" disabled={!ready || !!busy} className={cn("mt-2 h-11 w-full rounded-2xl text-[14px]", dark && "bg-[#f1ede5] text-[#1b1a17] hover:bg-white disabled:bg-white/15 disabled:text-white/50")}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.span key={label + busy} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.16 }} className="inline-flex items-center gap-2">
            {busy === "email" || busy === "orcid" ? <Loader2 className="size-4 animate-spin" /> : r.kind === "orcid" ? <SourceTile id="orcid" size="sm" className="size-4 rounded border-0" /> : <Mail className="size-4" />}
            {label}
          </motion.span>
        </AnimatePresence>
      </Button>
      {offerGoogle && (
        <Button type="button" variant="outline" disabled={!!busy} onClick={onGoogle} className="mt-2 h-11 w-full rounded-2xl">
          {busy === "google" ? <Loader2 className="size-4 animate-spin" /> : <SourceTile id="google" size="sm" className="size-4 rounded border-0" />}
          Continue with Google
        </Button>
      )}
    </form>
  );
}

function CodeStep({ email, isNew, dark, onDone }: { email: string; isNew: boolean; dark: boolean; onDone: () => void }) {
  const driver = useAuthDriver();
  const domain = email.split("@")[1]?.toLowerCase() ?? "";
  const inbox = /gmail|googlemail/.test(domain) ? { name: "Gmail", url: "https://mail.google.com" } : /outlook|hotmail|live/.test(domain) ? { name: "Outlook", url: "https://outlook.live.com/mail" } : null;
  const [state, setState] = useState<"typing" | "checking" | "ok">("typing");
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const muted = dark ? "text-white/70" : "text-ink-3";
  async function check(code: string) {
    setState("checking");
    setError(null);
    const res = await driver.verifyCode(code);
    if (res.error) {
      setError(res.error);
      setState("typing");
      setAttempt((a) => a + 1);
      return;
    }
    setState("ok");
    setTimeout(onDone, 500);
  }
  return (
    <div className="mt-4">
      <div className="flex items-baseline justify-between">
        <p className="text-[13px] font-semibold">Enter the code we just sent</p>
        <Resend dark={dark} email={email} />
      </div>
      {isNew && (
        <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className={cn("mt-2 rounded-xl px-3 py-2 text-[11px]", dark ? "bg-white/[0.06] text-white/75" : "bg-info-wash text-info")}>
          No vault for this address yet. This code creates one.
        </motion.p>
      )}
      <Otp key={attempt} dark={dark} state={state} onDone={check} />
      {error && (
        <p role="alert" className={cn("mt-2 text-[12px]", dark ? "text-[#ffb4a8]" : "text-bad")}>
          {error}
        </p>
      )}
      <div className="mt-3 flex items-center justify-between">
        <span className={cn("text-[11px]", muted)}>{driver.live ? "The code works for 10 minutes." : "Preview: any six digits work"}</span>
        {inbox && (
          <a href={inbox.url} target="_blank" rel="noreferrer" className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium", dark ? "border-white/15 hover:bg-white/10" : "border-line-strong hover:bg-paper")}>
            Open {inbox.name} <ArrowRight className="size-3" />
          </a>
        )}
      </div>
    </div>
  );
}

function Otp({ onDone, dark, state }: { onDone: (code: string) => void; dark: boolean; state: "typing" | "checking" | "ok" }) {
  const [vals, setVals] = useState<string[]>(Array(6).fill(""));
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  useEffect(() => refs.current[0]?.focus(), []);
  function set(i: number, v: string) {
    const d = v.replace(/\D/g, "");
    const next = vals.slice();
    if (d.length > 1) d.slice(0, 6 - i).split("").forEach((ch, k) => (next[i + k] = ch));
    else next[i] = d;
    setVals(next);
    const firstEmpty = next.findIndex((x) => !x);
    if (d) refs.current[firstEmpty === -1 ? 5 : firstEmpty]?.focus();
    if (next.every(Boolean) && state === "typing") onDone(next.join(""));
  }
  return (
    <motion.div className="mt-3 grid grid-cols-6 gap-1.5" role="group" aria-label="Six-digit code" animate={state === "ok" ? { scale: [1, 1.02, 1] } : {}}>
      {vals.map((v, i) => (
        <motion.input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.035 }}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          aria-label={`Digit ${i + 1}`}
          value={v}
          disabled={state !== "typing"}
          onChange={(e) => set(i, e.target.value)}
          onKeyDown={(e) => e.key === "Backspace" && !v && i > 0 && refs.current[i - 1]?.focus()}
          className={cn(
            "num h-12 w-full min-w-0 rounded-xl border text-center text-lg font-semibold outline-none transition focus:ring-2",
            dark ? "border-white/15 bg-white/5 focus:ring-white/20" : "border-line-strong bg-surface focus:ring-brand/30",
            v && (dark ? "border-white/40" : "border-ink/60"),
            state === "checking" && "animate-pulse",
            state === "ok" && (dark ? "border-[#7bd88f] text-[#7bd88f]" : "border-ok bg-ok-wash text-ok"),
          )}
        />
      ))}
    </motion.div>
  );
}

function Resend({ dark, email }: { dark: boolean; email: string }) {
  const driver = useAuthDriver();
  const [t, setT] = useState(30);
  useEffect(() => {
    if (t <= 0) return;
    const id = setTimeout(() => setT(t - 1), 1000);
    return () => clearTimeout(id);
  }, [t]);
  return t > 0 ? (
    <span className={cn("num text-[11px]", dark ? "text-white/70" : "text-ink-3")}>Resend in {t}s</span>
  ) : (
    <button type="button" className="text-[11px] font-semibold underline" onClick={() => (setT(30), void driver.sendCode(email))}>
      Send again
    </button>
  );
}

/** After sign-in: the steps the app takes (sync profile, onboarding or workspace), shown as they happen. */
function Ready({ role, isNew, dark, onReplay }: { role: AuthRole; isNew: boolean; dark: boolean; onReplay: () => void }) {
  const done = useSignedInHandler();
  const lines = [
    "Signed in",
    isNew ? "Creating your vault" : "Syncing your profile",
    role === "guest" ? "Opening the meeting room" : isNew ? "Starting a two-minute setup" : `Opening your ${role} workspace`,
  ];
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (at >= lines.length) {
      if (done) done();
      return;
    }
    const id = setTimeout(() => setAt(at + 1), 650);
    return () => clearTimeout(id);
  }, [at, lines.length, done]);
  return (
    <div className="py-2">
      <motion.span initial={{ scale: 0.5, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 320, damping: 16 }} className={cn("grid size-12 place-items-center rounded-2xl", dark ? "bg-[#7bd88f]/15 text-[#7bd88f]" : "bg-ok-wash text-ok")}>
        <Check className="size-6" />
      </motion.span>
      <h2 className="mt-4 text-[19px] font-semibold tracking-tight">{isNew ? "Welcome to ScholarVault" : "Welcome back"}</h2>
      <ol className="mt-4 flex flex-col gap-2.5">
        {lines.map((l, i) => (
          <motion.li key={l} initial={{ opacity: 0, x: -6 }} animate={{ opacity: i <= at ? 1 : 0.35, x: 0 }} transition={{ delay: i * 0.08 }} className="flex items-center gap-2.5 text-[13px]">
            <span className={cn("grid size-5 place-items-center rounded-full", i < at ? (dark ? "bg-[#7bd88f]/20 text-[#7bd88f]" : "bg-ok-wash text-ok") : dark ? "bg-white/10" : "bg-sunken")}>
              {i < at ? <Check className="size-3" /> : i === at ? <Loader2 className="size-3 animate-spin" /> : null}
            </span>
            {l}
          </motion.li>
        ))}
      </ol>
      {!done && (
        <button type="button" onClick={onReplay} className={cn("mt-5 text-[11px] underline", dark ? "text-white/70" : "text-ink-3")}>
          Replay the preview
        </button>
      )}
    </div>
  );
}
