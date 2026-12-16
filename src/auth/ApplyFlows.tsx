/**
 * Applying to review and applying to organize.
 *
 * The job (from the live application form): the editors need to know who
 * you are, what you can judge or what you want to run, and how to reach you.
 * The live app asks for it as two pages of fields. These flows ask for as
 * little as possible:
 *  - Reviewers start from their ORCID record. We read the public works,
 *    group them into topics and let the person untick what they no longer
 *    review. The only real question is how many papers a month.
 *  - Organizers describe the event in one sentence. We read the kind, the
 *    format, the size and the month out of it, show what we understood, and
 *    ask two short questions after. One question on screen at a time.
 * Preview only: nothing is read from ORCID and nothing is sent.
 */
import { useEffect, useMemo, useState } from "react";
import { useDemo } from "@/app/demo";
import { keepApplication } from "./apply-store";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Check, CornerDownLeft, FileText, Globe, Loader2, Plus, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SourceTile } from "@/widgets/sources";

const EASE = [0.2, 0, 0, 1] as const;
const slide = { initial: { opacity: 0, x: 16 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -16 }, transition: { duration: 0.24, ease: EASE } };

function Back({ onClick, label = "Back", dark }: { onClick: () => void; label?: string; dark?: boolean }) {
  return (
    <button type="button" onClick={onClick} className={cn("mb-3 inline-flex items-center gap-1 text-[11px]", dark ? "text-white/50 hover:text-white" : "text-ink-3 hover:text-ink")}>
      <ArrowLeft className="size-3.5" /> {label}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Reviewer                                                            */
/* ------------------------------------------------------------------ */

/** What OpenAlex knows about a public ORCID record: read live, nothing invented. */
type OrcidProfile = { name: string; institution: string | null; works: number; topics: { name: string; works: number }[] };

const FETCH = ["Looking up your ORCID iD", "Reading your public works", "Grouping them into topics", "Reading your affiliation"];

async function readOrcid(orcid: string): Promise<OrcidProfile | null> {
  const id = orcid.trim().replace(/^https?:\/\/orcid\.org\//, "").toUpperCase();
  const url = `https://api.openalex.org/authors/orcid:${encodeURIComponent(id)}?select=display_name,works_count,last_known_institutions,topics&mailto=support@scholarvault.org`;
  const res = await fetch(url).catch(() => null);
  if (!res || !res.ok) return null;
  const j = (await res.json().catch(() => null)) as { display_name?: string; works_count?: number; last_known_institutions?: { display_name?: string }[]; topics?: { display_name?: string; count?: number }[] } | null;
  if (!j?.display_name) return null;
  return {
    name: j.display_name,
    institution: j.last_known_institutions?.[0]?.display_name ?? null,
    works: j.works_count ?? 0,
    topics: (j.topics ?? []).slice(0, 6).map((t) => ({ name: String(t.display_name ?? ""), works: t.count ?? 0 })).filter((t) => t.name),
  };
}

export function ReviewerApply({ onBack }: { onBack: () => void }) {
  const [stage, setStage] = useState<"start" | "fetch" | "found" | "sent">("start");
  const [orcid, setOrcid] = useState("");
  const [profile, setProfile] = useState<OrcidProfile | null>(null);
  const [demo] = useDemo();
  const ok = /^\d{4}-?\d{4}-?\d{4}-?\d{3}[\dX]$/i.test(orcid.trim());
  return (
    <AnimatePresence mode="wait" initial={false}>
      {stage === "start" && (
        <motion.div key="start" {...slide}>
          <Back onClick={onBack} label="Sign in instead" />
          <h2 className="text-[19px] font-semibold leading-snug tracking-tight">Let your record apply for you</h2>
          <p className="mt-1 text-[13px] text-ink-2">We read your public ORCID works and suggest what you could review. You only confirm.</p>
          {/* Reading the ORCID of whoever signs in needs ORCID sign-in wired to this step; until then, the iD itself. */}
          {demo && (
            <button type="button" onClick={() => setStage("fetch")} className="mt-5 flex h-12 w-full items-center gap-3 rounded-2xl bg-[#a6ce39]/15 px-3 text-left text-sm font-semibold text-ink ring-1 ring-[#a6ce39]/50 transition hover:bg-[#a6ce39]/25">
              <SourceTile id="orcid" size="md" className="border-0 bg-transparent" />
              <span className="flex-1">Use my ORCID sign-in</span>
              <ArrowRight className="size-4" />
            </button>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (ok) setStage("fetch");
            }}
            className={cn("flex h-11 items-center gap-2 rounded-2xl border border-line-strong px-3 focus-within:ring-2 focus-within:ring-brand/20", demo ? "mt-2" : "mt-5")}
          >
            <input value={orcid} onChange={(e) => setOrcid(e.target.value)} placeholder={demo ? "Or paste an ORCID iD" : "Your ORCID iD, e.g. 0000-0002-1825-0097"} className="num h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-ink-3" />
            <button type="submit" disabled={!ok} className="grid size-7 place-items-center rounded-full bg-ink text-primary-foreground transition disabled:opacity-25">
              <CornerDownLeft className="size-3.5" />
            </button>
          </form>
          <button type="button" onClick={() => (setProfile(null), setStage("found"))} className="mt-4 inline-flex items-center gap-1.5 text-[11px] text-ink-3 hover:text-ink">
            <FileText className="size-3.5" /> No ORCID? Start from a CV instead
          </button>
        </motion.div>
      )}

      {stage === "fetch" && (
        <motion.div key="fetch" {...slide}>
          <Fetching orcid={orcid} onDone={(p) => (setProfile(p), setStage("found"))} />
        </motion.div>
      )}

      {stage === "found" && (
        <motion.div key="found" {...slide}>
          <Found
            profile={profile}
            onBack={() => setStage("start")}
            onSend={(details) => {
              keepApplication({ role: "reviewer", fullName: profile?.name, affiliation: profile?.institution ?? undefined, details: { orcid: orcid.trim() || null, ...details } });
              setStage("sent");
            }}
          />
        </motion.div>
      )}

      {stage === "sent" && (
        <motion.div key="sent" {...slide}>
          <Sent
            title="Sign in to send it"
            steps={["Your answers are kept on this device", "Sign in, or create your account", "We file it with the editors, and email you either way"]}
            note="Same sign-in as your researcher account. Your researcher workspace works as usual meanwhile."
            onBack={onBack}
            backLabel="Sign in to send"
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Fetching({ orcid, onDone }: { orcid: string; onDone: (p: OrcidProfile | null) => void }) {
  const [at, setAt] = useState(0);
  const [result, setResult] = useState<OrcidProfile | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void readOrcid(orcid).then((p) => live && setResult(p));
    return () => {
      live = false;
    };
  }, [orcid]);
  useEffect(() => {
    // The steps move with the real lookup: the last one waits for OpenAlex's answer.
    if (at >= FETCH.length - 1 && result === undefined) return;
    if (at >= FETCH.length) {
      const id = setTimeout(() => onDone(result ?? null), 350);
      return () => clearTimeout(id);
    }
    const id = setTimeout(() => setAt(at + 1), 380);
    return () => clearTimeout(id);
  }, [at, onDone, result]);
  return (
    <div className="py-2">
      <div className="flex items-center gap-3">
        <span className="relative grid size-11 place-items-center">
          <motion.span animate={{ rotate: 360 }} transition={{ duration: 2.4, repeat: Infinity, ease: "linear" }} className="absolute inset-0 rounded-full border-2 border-dashed border-[#a6ce39]/70" />
          <SourceTile id="orcid" size="md" className="border-0 bg-transparent" />
        </span>
        <div>
          <p className="text-[15px] font-semibold">Reading your record</p>
          <p className="text-[11px] text-ink-3">Public data only, from OpenAlex</p>
        </div>
      </div>
      <ol className="mt-5 flex flex-col gap-2.5">
        {FETCH.map((l, i) => (
          <motion.li key={l} initial={{ opacity: 0, y: 4 }} animate={{ opacity: i <= at ? 1 : 0.3, y: 0 }} transition={{ delay: i * 0.05 }} className="flex items-center gap-2.5 text-[13px]">
            <span className={cn("grid size-5 place-items-center rounded-full", i < at ? "bg-ok-wash text-ok" : "bg-sunken")}>{i < at ? <Check className="size-3" /> : i === at ? <Loader2 className="size-3 animate-spin" /> : null}</span>
            {l}
          </motion.li>
        ))}
      </ol>
    </div>
  );
}

function Found({ profile, onBack, onSend }: { profile: OrcidProfile | null; onBack: () => void; onSend: (details: { topics: string[]; monthlyCap: number }) => void }) {
  const TOPICS = profile?.topics ?? [];
  const [on, setOn] = useState<string[]>(TOPICS.slice(0, 4).map((t) => t.name));
  const [extra, setExtra] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [cap, setCap] = useState(2);
  const toggle = (n: string) => setOn((o) => (o.includes(n) ? o.filter((x) => x !== n) : [...o, n]));
  return (
    <div>
      <Back onClick={onBack} />
      {profile ? (
        <div className="flex items-start gap-3 rounded-2xl border border-line bg-paper p-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-wash text-sm font-semibold text-brand-ink">
            {profile.name
              .split(" ")
              .map((p) => p[0])
              .slice(0, 2)
              .join("")}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold">{profile.name}</p>
            {profile.institution && <p className="truncate text-[11px] text-ink-3">{profile.institution}</p>}
            <p className="num mt-0.5 text-[11px] text-ink-3">{profile.works.toLocaleString("en-IN")} works on OpenAlex</p>
          </div>
        </div>
      ) : (
        <p className="rounded-2xl border border-dashed border-line-strong p-3 text-[12px] leading-relaxed text-ink-2">We couldn't read a public record for that, so add the topics you can review below. Editors check your record either way.</p>
      )}

      <p className="mt-4 text-[13px] font-semibold">What you could review</p>
      <p className="text-[11px] text-ink-3">From your works. Untick anything you've moved on from.</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {TOPICS.map((t) => {
          const a = on.includes(t.name);
          return (
            <motion.button key={t.name} type="button" layout onClick={() => toggle(t.name)} className={cn("inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs transition", a ? "border-ink bg-ink text-primary-foreground" : "border-line-strong text-ink-3 line-through decoration-ink-3/50")}>
              {a && <Check className="size-3" />}
              {t.name}
              <span className={cn("num text-[10px]", a ? "text-white/60" : "text-ink-3")}>{t.works}</span>
            </motion.button>
          );
        })}
        {extra.map((x) => (
          <span key={x} className="inline-flex h-7 items-center gap-1.5 rounded-full border border-ink bg-ink px-2.5 text-xs text-primary-foreground">
            <Check className="size-3" /> {x}
          </span>
        ))}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (draft.trim()) setExtra((x) => [...x, draft.trim()]);
            setDraft("");
          }}
          className="inline-flex h-7 items-center gap-1 rounded-full border border-dashed border-line-strong px-2"
        >
          <Plus className="size-3 text-ink-3" />
          <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add a topic" className="w-20 bg-transparent text-xs outline-none placeholder:text-ink-3" />
        </form>
      </div>

      <p className="mt-4 text-[13px] font-semibold">Papers a month, at most</p>
      <div className="mt-2 grid grid-cols-4 gap-1 rounded-2xl bg-sunken p-1">
        {[1, 2, 3, 5].map((n) => (
          <button key={n} type="button" onClick={() => setCap(n)} className="relative h-9 rounded-xl text-sm font-semibold">
            {cap === n && <motion.span layoutId="cap" className="absolute inset-0 rounded-xl bg-surface shadow-sm" transition={{ type: "spring", stiffness: 400, damping: 32 }} />}
            <span className={cn("num relative", cap === n ? "text-ink" : "text-ink-3")}>{n}</span>
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-[11px] text-ink-3">Editors never send more than this. You can change it any time.</p>

      <p className="mt-4 flex items-start gap-2 rounded-xl bg-ok-wash/60 px-3 py-2 text-[11px] text-ink-2">
        <ShieldCheck className="mt-px size-3.5 shrink-0 text-ok" /> Papers by your co-authors from the last three years are kept away from you automatically.
      </p>
      <Button onClick={() => onSend({ topics: [...on, ...extra], monthlyCap: cap })} disabled={on.length + extra.length === 0} className="mt-4 h-11 w-full rounded-2xl">
        Send to the editors <ArrowRight />
      </Button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Organizer                                                           */
/* ------------------------------------------------------------------ */

const KINDS = ["Conference", "Workshop", "Symposium", "Seminar series", "Summer school"];
const FORMATS = ["In person", "Hybrid", "Online"];
const SIZES = ["Under 100", "About 100–300", "About 300–1,000", "Over 1,000"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const EXAMPLES = [
  "A hybrid conference on edge AI in March 2027, about 300 people",
  "A two-day workshop on research ethics for PhD students, online",
  "An international symposium on materials science in Chennai, Sept 2027",
];

type Plan = { kind?: string; format?: string; size?: string; when?: string; topic?: string; place?: string };

function parsePlan(s: string): Plan {
  const t = s.toLowerCase();
  const p: Plan = {};
  const kind = t.match(/conference|workshop|symposium|seminar|summer school|school|summit|colloquium/)?.[0];
  if (kind) p.kind = kind === "seminar" ? "Seminar series" : kind === "school" || kind === "summer school" ? "Summer school" : kind === "summit" || kind === "colloquium" ? "Conference" : kind[0].toUpperCase() + kind.slice(1);
  if (/hybrid/.test(t)) p.format = "Hybrid";
  else if (/online|virtual|remote/.test(t)) p.format = "Online";
  else if (/in person|in-person|on campus|venue| in [a-z]+,? (india|\w+ 20\d\d)/.test(t)) p.format = "In person";
  const n = t.match(/(\d[\d,]*)\s*\+?\s*(people|attendees|delegates|participants|guests|students)/);
  if (n) {
    const v = parseInt(n[1].replace(/,/g, ""), 10);
    p.size = v < 100 ? "Under 100" : v <= 300 ? "About 100–300" : v <= 1000 ? "About 300–1,000" : "Over 1,000";
  }
  const m = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*(20\d\d)?/);
  if (m) p.when = `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2] ?? "2027"}`;
  const topic = s.match(/\bon ([^,.]+?)(?=\s+(?:in|for|with|at|online|hybrid)\b|,|\.|$)/i)?.[1];
  if (topic) p.topic = topic.trim();
  const place = s.match(/\bin ([A-Z][a-zA-Z]+)(?=,|\s|$)/)?.[1];
  if (place && !MONTHS.some((x) => place.startsWith(x))) p.place = place;
  return p;
}

export function OrganizerApply({ onBack, dark }: { onBack: () => void; dark?: boolean }) {
  const [q, setQ] = useState(0);
  const [text, setText] = useState("");
  const [plan, setPlan] = useState<Plan>({});
  const [site, setSite] = useState("");
  const [ex, setEx] = useState(0);
  const live = useMemo(() => parsePlan(text), [text]);
  useEffect(() => {
    if (text) return;
    const id = setInterval(() => setEx((e) => (e + 1) % EXAMPLES.length), 3200);
    return () => clearInterval(id);
  }, [text]);

  const muted = dark ? "text-white/55" : "text-ink-3";
  const field = dark ? "border-white/15 bg-white/[0.05] focus-within:ring-white/15" : "border-line-strong bg-surface focus-within:ring-brand/20";
  const primary = cn("h-11 w-full rounded-2xl", dark && "bg-[#f1ede5] text-[#1b1a17] hover:bg-white disabled:bg-white/15 disabled:text-white/50");
  const chipOn = dark ? "border-white/30 bg-white/10" : "border-ink/30 bg-paper";

  const head = (n: number, title: string, back: () => void, backLabel = "Back") => (
    <>
      <div className="mb-4 flex items-center gap-3">
        <button type="button" onClick={back} aria-label={backLabel} className={cn("grid size-7 place-items-center rounded-full", dark ? "hover:bg-white/10" : "hover:bg-sunken")}>
          <ArrowLeft className="size-3.5" />
        </button>
        <div className={cn("h-1 flex-1 overflow-hidden rounded-full", dark ? "bg-white/10" : "bg-sunken")}>
          <motion.div className={cn("h-full rounded-full", dark ? "bg-[#f1ede5]" : "bg-ink")} initial={false} animate={{ width: `${(n / 3) * 100}%` }} />
        </div>
        <span className={cn("num text-[11px]", muted)}>{n} / 3</span>
      </div>
      <h2 className="text-[19px] font-semibold leading-snug tracking-tight">{title}</h2>
    </>
  );

  return (
    <AnimatePresence mode="wait" initial={false}>
      {q === 0 && (
        <motion.div key="q0" {...slide}>
          {head(1, "What are you organizing?", onBack, "Sign in instead")}
          <p className={cn("mt-1 text-[13px]", muted)}>One sentence, the way you'd tell a colleague.</p>
          <div className={cn("relative mt-4 rounded-2xl border p-3 focus-within:ring-2", field)}>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && text.trim()) {
                  e.preventDefault();
                  setPlan(live);
                  setQ(1);
                }
              }}
              rows={3}
              className="w-full resize-none bg-transparent text-[14px] leading-relaxed outline-none"
              aria-label="Describe your event"
            />
            {!text && (
              <AnimatePresence mode="wait">
                <motion.span key={ex} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} className={cn("pointer-events-none absolute left-3 right-3 top-3 text-[14px] leading-relaxed", dark ? "text-white/35" : "text-ink-3/80")}>
                  {EXAMPLES[ex]}
                </motion.span>
              </AnimatePresence>
            )}
          </div>
          <div className="mt-2 flex min-h-7 flex-wrap gap-1.5">
            <AnimatePresence>
              {(["kind", "format", "size", "when", "topic", "place"] as const).map((k) =>
                live[k] ? (
                  <motion.span key={k} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} className={cn("inline-flex h-6 items-center gap-1 rounded-full border px-2 text-[11px]", chipOn)}>
                    <span className={muted}>{k === "when" ? "when" : k}</span> {live[k]}
                  </motion.span>
                ) : null,
              )}
            </AnimatePresence>
          </div>
          <Button
            className={cn(primary, "mt-3")}
            disabled={!text.trim()}
            onClick={() => {
              setPlan(live);
              setQ(1);
            }}
          >
            Next <span className={cn("ml-1 text-[11px] font-normal", dark ? "text-[#1b1a17]/50" : "text-white/60")}>Enter ↵</span>
          </Button>
        </motion.div>
      )}

      {q === 1 && (
        <motion.div key="q1" {...slide}>
          {head(2, "Did we get that right?", () => setQ(0))}
          <p className={cn("mt-1 text-[13px]", muted)}>Tap anything we guessed wrong.</p>
          <div className="mt-4 flex flex-col gap-1.5">
            <Cycle dark={dark} label="Kind" value={plan.kind} options={KINDS} onChange={(v) => setPlan({ ...plan, kind: v })} />
            <Cycle dark={dark} label="Format" value={plan.format} options={FORMATS} onChange={(v) => setPlan({ ...plan, format: v })} />
            <Cycle dark={dark} label="Expected" value={plan.size} options={SIZES} onChange={(v) => setPlan({ ...plan, size: v })} />
            <Cycle dark={dark} label="When" value={plan.when} options={["Not decided", ...MONTHS.map((m) => `${m} 2027`)]} onChange={(v) => setPlan({ ...plan, when: v })} />
            {plan.topic && <Static dark={dark} label="Topic" value={plan.topic} />}
            {plan.place && <Static dark={dark} label="Where" value={plan.place} />}
          </div>
          <Button className={cn(primary, "mt-4")} onClick={() => setQ(2)}>
            Looks right <ArrowRight />
          </Button>
        </motion.div>
      )}

      {q === 2 && (
        <motion.div key="q2" {...slide}>
          {head(3, "Where can we see it today?", () => setQ(1))}
          <p className={cn("mt-1 text-[13px]", muted)}>A website, a call for papers, last year's edition. It helps the editors say yes faster.</p>
          <label className={cn("mt-4 flex h-11 items-center gap-2 rounded-2xl border px-3 focus-within:ring-2", field)}>
            <Globe className="size-4 opacity-50" />
            <input value={site} onChange={(e) => setSite(e.target.value)} placeholder="https://" className={cn("h-full min-w-0 flex-1 bg-transparent text-sm outline-none", dark ? "placeholder:text-white/35" : "placeholder:text-ink-3")} />
          </label>
          <Button
            className={cn(primary, "mt-3")}
            onClick={() => {
              keepApplication({ role: "organizer", details: { sentence: text.trim(), plan, site: site.trim() || null } });
              setQ(3);
            }}
          >
            {site.trim() ? "Send to the editors" : "Send without a link"} <ArrowRight />
          </Button>
        </motion.div>
      )}

      {q === 3 && (
        <motion.div key="q3" {...slide}>
          <Sent
            dark={dark}
            title="Sign in to send it"
            summary={[plan.kind, plan.format, plan.size, plan.when].filter(Boolean).join(" · ")}
            steps={["Your answers are kept on this device", "Sign in, or create your account", "We file it, an editor checks the event and you, and organizer access appears in your sign-in"]}
            note="Same sign-in as your researcher account. Nothing new to remember."
            onBack={onBack}
            backLabel="Sign in to send"
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Cycle({ label, value, options, onChange, dark }: { label: string; value?: string; options: string[]; onChange: (v: string) => void; dark?: boolean }) {
  const i = value ? options.indexOf(value) : -1;
  return (
    <button
      type="button"
      onClick={() => onChange(options[(i + 1) % options.length])}
      className={cn("group flex h-11 items-center gap-3 rounded-xl border px-3 text-left text-[13px] transition", dark ? "border-white/12 hover:bg-white/[0.06]" : "border-line hover:bg-paper")}
    >
      <span className={cn("w-16 text-[11px]", dark ? "text-white/50" : "text-ink-3")}>{label}</span>
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={value ?? "none"} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.14 }} className={cn("flex-1 font-medium", !value && (dark ? "text-white/40" : "text-ink-3"))}>
          {value ?? "Tap to choose"}
        </motion.span>
      </AnimatePresence>
      {value && <Check className={cn("size-3.5", dark ? "text-[#7bd88f]" : "text-ok")} />}
      <span className={cn("text-[10px] opacity-0 transition group-hover:opacity-100", dark ? "text-white/40" : "text-ink-3")}>change</span>
    </button>
  );
}

function Static({ label, value, dark }: { label: string; value: string; dark?: boolean }) {
  return (
    <div className={cn("flex h-11 items-center gap-3 rounded-xl border px-3 text-[13px]", dark ? "border-white/12" : "border-line")}>
      <span className={cn("w-16 text-[11px]", dark ? "text-white/50" : "text-ink-3")}>{label}</span>
      <span className="flex-1 truncate font-medium">{value}</span>
      <Check className={cn("size-3.5", dark ? "text-[#7bd88f]" : "text-ok")} />
    </div>
  );
}

function Sent({ title, summary, steps, note, onBack, dark, backLabel = "Back to sign in" }: { title: string; summary?: string; steps: string[]; note: string; onBack: () => void; dark?: boolean; backLabel?: string }) {
  return (
    <div className="py-1">
      <motion.span initial={{ scale: 0.5, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 320, damping: 16 }} className={cn("grid size-12 place-items-center rounded-2xl", dark ? "bg-[#7bd88f]/15 text-[#7bd88f]" : "bg-ok-wash text-ok")}>
        <Check className="size-6" />
      </motion.span>
      <h2 className="mt-4 text-[19px] font-semibold tracking-tight">{title}</h2>
      {summary && <p className={cn("mt-1 text-[13px]", dark ? "text-white/60" : "text-ink-2")}>{summary}</p>}
      <ol className="relative mt-5 flex flex-col gap-3 pl-1">
        <span className={cn("absolute bottom-2 left-[10px] top-2 w-px", dark ? "bg-white/15" : "bg-line-strong")} />
        {steps.map((s, i) => (
          <motion.li key={s} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15 + i * 0.12 }} className="relative flex items-center gap-3 text-[13px]">
            <span className={cn("grid size-[18px] place-items-center rounded-full ring-4", i === 0 ? (dark ? "bg-[#7bd88f] text-[#1c1b18] ring-[#1c1b18]" : "bg-ok text-white ring-surface") : dark ? "bg-[#2a2925] ring-[#1c1b18]" : "bg-sunken ring-surface")}>
              {i === 0 && <Check className="size-2.5" />}
            </span>
            <span className={cn(i > 0 && (dark ? "text-white/60" : "text-ink-2"))}>{s}</span>
          </motion.li>
        ))}
      </ol>
      <p className={cn("mt-5 text-[11px]", dark ? "text-white/45" : "text-ink-3")}>{note}</p>
      <Button onClick={onBack} className="mt-4 h-11 w-full rounded-2xl">
        {backLabel} <ArrowRight />
      </Button>
    </div>
  );
}
