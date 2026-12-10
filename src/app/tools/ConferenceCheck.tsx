/**
 * Conference check (/research/venue): "is this conference real?" before you
 * pay or submit. Designed fresh from what production's SCVS workspace does
 * (find the official site, run the checks, show a verdict with its evidence,
 * keep a history, ask a person to look), not its layout.
 *
 *   ask        one box: a website or a name. My conferences hands over what
 *              you typed there (sessionStorage "sv:venue:q").
 *   working    four honest steps while it runs.
 *   report     the verdict and trust score; eleven checks in four groups as
 *              a strip of cells; press a cell for what was found and the
 *              evidence. Red flags quote the clause that worried us. Then
 *              what to do, save the call, share the report, or ask the
 *              ScholarVault team for an expert review (a request to us that
 *              answers back to your inbox).
 *   history    your earlier checks and expert reviews, beside it.
 *
 * Demo: three sample conferences can be checked. With real data on this is
 * production's /api/audit (the SCVS engine) and its history table, and expert
 * reviews go through /api/submit-doubt.
 */
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, ArrowRight, Bookmark, BookmarkCheck, Check, CircleDashed, Globe, Loader2, Quote, RotateCcw, Search, ShieldCheck, UserRoundCheck } from "lucide-react";
import { CopyButton } from "@/components/hairline/copy-button";
import { EmptyState } from "@/components/hairline/empty-state";
import { NumberRoll } from "@/components/hairline/number-roll";
import { RelativeTime } from "@/components/hairline/relative-time";
import { toast } from "@/components/hairline/toast-stack";
import { Hint, HintGroup, InfoTip } from "@/components/hint";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useDemo } from "@/app/demo";
import { askTeam, saveCall, savedCalls, teamRequests, useFlow } from "@/app/flow/store";
import { Ring, VerdictPill, type Verdict } from "@/widgets/kit";
import { findReport as find, GROUP, REPORTS, SAMPLE_INPUTS, type CheckState, type Group, type Report } from "@/app/research/venues";

const EASE = [0.16, 1, 0.3, 1] as const;

const STATE_CELL: Record<CheckState, string> = { pass: "bg-ok", warn: "bg-warn", fail: "bg-bad", skip: "bg-line-strong" };
const STATE_WORD: Record<CheckState, string> = { pass: "Passed", warn: "Needs a look", fail: "Failed", skip: "Not checked" };

const STEPS = ["Finding the official website", "Reading its pages and terms", "Running 11 checks", "Weighing the evidence"];
type Run = { q: string; report?: Report; at: string };

export function ConferenceCheck() {
  const [demo] = useDemo();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<number | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [history, setHistory] = useState<Run[]>(() => [
    { q: "globalsummit-eng.example", report: REPORTS[1], at: "2026-11-20T09:40:00+05:30" },
    { q: "scholarvault.in/c/icds-2027", report: REPORTS[0], at: "2026-11-18T12:05:00+05:30" },
  ]);

  const go = (text: string) => {
    const t = text.trim();
    if (!t || busy !== null) return;
    setQ(t);
    setRun(null);
    setBusy(0);
    STEPS.forEach((_, i) => setTimeout(() => setBusy(i + 1), 550 * (i + 1)));
    setTimeout(() => {
      const r: Run = { q: t, report: find(t), at: new Date().toISOString() };
      setBusy(null);
      setRun(r);
      if (r.report) setHistory((h) => [r, ...h.filter((x) => x.report?.id !== r.report?.id)]);
    }, 550 * (STEPS.length + 1));
  };

  // A shared report link opens that report; My conferences hands over what you typed. Once, even in StrictMode.
  const handled = useRef(false);
  useEffect(() => {
    if (handled.current) return;
    handled.current = true;
    const shared = new URLSearchParams(location.search).get("report");
    const r = REPORTS.find((x) => x.id === shared);
    if (r) {
      setQ(r.domain);
      setRun({ q: r.domain, report: r, at: new Date().toISOString() });
      return;
    }
    try {
      const handed = sessionStorage.getItem("sv:venue:q");
      if (handed) {
        sessionStorage.removeItem("sv:venue:q");
        go(handed);
      }
    } catch {
      /* nothing handed over */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    go(q);
  };

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex min-w-0 flex-col gap-4">
        <section className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-xl bg-ink text-paper">
              <ShieldCheck className="size-4.5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold tracking-tight text-ink">Is this conference real?</h2>
              <p className="text-xs text-ink-3">Before you pay or submit anywhere new. Eleven checks, with the evidence for each.</p>
            </div>
          </div>
          <form onSubmit={submit} className="mt-4 flex flex-col gap-2 sm:flex-row">
            <div className="relative min-w-0 flex-1">
              <Globe className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Paste its website, or type its name" aria-label="Conference website or name" className="h-10 pl-9" disabled={!demo} />
            </div>
            <Button type="submit" className="h-10" disabled={!demo || busy !== null || !q.trim()}>
              {busy !== null ? <Loader2 className="animate-spin" /> : <Search />} Check it
            </Button>
          </form>
          {demo && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 pointer-coarse:gap-2">
              <span className="text-[11px] text-ink-3">Try a sample:</span>
              {SAMPLE_INPUTS.map((s) => (
                <button key={s} type="button" onClick={() => go(s)} disabled={busy !== null} className="tap relative num rounded-full border border-line px-2 py-0.5 text-[11px] pointer-coarse:min-h-9 text-ink-2 transition-colors hover:border-line-strong hover:text-ink disabled:opacity-50">
                  {s}
                </button>
              ))}
            </div>
          )}
        </section>

        {!demo ? (
          <div className="rounded-2xl border border-line bg-surface py-6 shadow-card">
            <EmptyState scene="inbox" title="Check a conference" description="Paste a conference's website and the check reads it: who runs it, what it promises, where the money goes. Demo data is off." />
          </div>
        ) : (
          <AnimatePresence mode="wait">
            {busy !== null ? (
              <Working key="working" step={busy} q={q} />
            ) : run ? (
              run.report ? (
                <ReportView key={run.report.id + run.at} r={run.report} at={run.at} />
              ) : (
                <motion.section key="none" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="rounded-2xl border border-line bg-surface p-5 shadow-card">
                  <p className="text-[14px] font-semibold text-ink">Not one of the samples</p>
                  <p className="mt-1 text-[13px] leading-relaxed text-ink-2">
                    In the demo the check runs on three sample conferences. With real data on, it reads <span className="num text-ink">{run.q}</span> itself, in about thirty seconds, and keeps the report in your history.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {SAMPLE_INPUTS.map((s) => (
                      <Button key={s} size="sm" variant="outline" onClick={() => go(s)}>
                        {s}
                      </Button>
                    ))}
                  </div>
                </motion.section>
              )
            ) : (
              <Explainer key="explain" />
            )}
          </AnimatePresence>
        )}
      </div>
      {demo && (
        <aside className="flex min-w-0 flex-col gap-4 xl:sticky xl:top-4 xl:self-start">
          <History runs={history} onOpen={(r) => (setQ(r.q), setRun(r))} />
          <ExpertReviews />
        </aside>
      )}
    </div>
  );
}

/* ── before anything is checked ─────────────────────────── */

function Explainer() {
  const groups: { g: Group; what: string }[] = [
    { g: "site", what: "How old the site is, whether its text is copied, and who else shares its server." },
    { g: "people", what: "Whether the committee are real people at real universities who say they're on it." },
    { g: "indexing", what: "Whether its Scopus, Web of Science or UGC-CARE claims match those lists." },
    { g: "money", what: "Where the fee goes, how fast it decides, and whether it refunds." },
  ];
  return (
    <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.35, ease: EASE }} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {groups.map(({ g, what }, i) => (
        <motion.div key={g} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 * i, duration: 0.35, ease: EASE }} className="rounded-2xl border border-line bg-surface p-4 shadow-card">
          <p className="text-[13px] font-semibold text-ink">{GROUP[g]}</p>
          <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">{what}</p>
        </motion.div>
      ))}
    </motion.section>
  );
}

/* ── while it runs ─────────────────────────────────────── */

function Working({ step, q }: { step: number; q: string }) {
  return (
    <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.3, ease: EASE }} className="rounded-2xl border border-line bg-surface p-5 shadow-card" aria-live="polite">
      <p className="text-xs text-ink-3">
        Checking <span className="num text-ink">{q}</span>
      </p>
      <ol className="mt-3 flex flex-col gap-2.5">
        {STEPS.map((s, i) => (
          <li key={s} className={cn("flex items-center gap-2.5 text-[13px] transition-colors", i < step ? "text-ink" : i === step ? "text-ink" : "text-ink-3")}>
            <span className="grid size-5 place-items-center">
              {i < step ? (
                <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className="grid size-5 place-items-center rounded-full bg-ink text-paper">
                  <Check className="size-3" strokeWidth={3} />
                </motion.span>
              ) : i === step ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <CircleDashed className="size-4" />
              )}
            </span>
            {s}
          </li>
        ))}
      </ol>
    </motion.section>
  );
}

/* ── the report ─────────────────────────────────────────── */

const TONE: Record<Verdict, { band: string; ring: "ok" | "warn" | "bad" | "brand"; word: string }> = {
  verified: { band: "from-ok/15", ring: "ok", word: "Looks genuine" },
  caution: { band: "from-warn/15", ring: "warn", word: "Look closer before you pay" },
  risk: { band: "from-bad/15", ring: "bad", word: "Avoid it" },
  pending: { band: "from-sunken", ring: "brand", word: "Still checking" },
};

function ReportView({ r, at }: { r: Report; at: string }) {
  const flow = useFlow();
  const [pick, setPick] = useState<string | null>(() => r.checks.find((c) => c.state === "fail" || c.state === "warn")?.id ?? null);
  const picked = r.checks.find((c) => c.id === pick);
  const counts = useMemo(() => ({ pass: r.checks.filter((c) => c.state === "pass").length, look: r.checks.filter((c) => c.state === "warn" || c.state === "fail").length }), [r]);
  const saved = r.call ? savedCalls(flow).includes(r.call.id) : false;
  const link = `${location.origin}/research/venue?report=${r.id}`;
  return (
    <motion.article initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.4, ease: EASE }} className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
      <header className={cn("flex flex-col gap-4 bg-gradient-to-b to-transparent p-4 sm:flex-row sm:items-center sm:p-5", TONE[r.verdict].band)}>
        <Ring value={r.score} size={84} stroke={7} tone={TONE[r.verdict].ring}>
          <span className="flex flex-col items-center leading-none">
            <NumberRoll value={r.score} from={0} className="num text-2xl font-semibold text-ink" />
            <span className="mt-0.5 text-[9.5px] text-ink-3">of 100</span>
          </span>
        </Ring>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <VerdictPill verdict={r.verdict} />
            <span className="rounded bg-sunken px-1.5 py-0.5 text-[10px] text-ink-3">Sample report</span>
          </div>
          <h2 className="mt-1.5 text-lg font-semibold tracking-tight text-ink">{TONE[r.verdict].word}</h2>
          <p className="text-[13px] font-medium text-ink-2">{r.name}</p>
          <p className="num truncate text-[11.5px] text-ink-3">
            {r.domain} · {r.id} · checked <RelativeTime date={at} />
          </p>
        </div>
      </header>
      <p className="px-4 pb-1 text-[13px] leading-relaxed text-ink-2 sm:px-5">{r.summary}</p>

      <section className="px-4 py-4 sm:px-5">
        <div className="mb-2 flex items-center gap-1.5">
          <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">The checks</h3>
          <InfoTip>Each cell is one check: green passed, amber needs a look, red failed, grey didn't apply. Ringed cells weigh most in the score. Press one for what we found.</InfoTip>
          <span className="ml-auto text-[11px] text-ink-3">
            {counts.pass} passed · {counts.look} to look at
          </span>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {(Object.keys(GROUP) as Group[]).map((g) => (
            <div key={g} className="rounded-xl border border-line p-2.5">
              <p className="text-[11.5px] font-medium text-ink-2">{GROUP[g]}</p>
              <HintGroup>
                <div className="mt-2 flex gap-1.5">
                  {r.checks
                    .filter((c) => c.group === g)
                    .map((c, i) => (
                      <Hint key={c.id} label={`${c.label}: ${STATE_WORD[c.state]}`}>
                        <motion.button
                          type="button"
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: 0.15 + i * 0.05, duration: 0.3, ease: EASE }}
                          onClick={() => setPick(c.id)}
                          aria-pressed={pick === c.id}
                          aria-label={`${c.label}: ${STATE_WORD[c.state]}`}
                          className={cn(
                            "h-8 flex-1 rounded-md outline-none transition-transform hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring/50",
                            STATE_CELL[c.state],
                            c.heavy && "ring-2 ring-ink/15 ring-offset-1 ring-offset-surface",
                            pick === c.id && "outline-2 outline-offset-2 outline-ink",
                          )}
                        />
                      </Hint>
                    ))}
                </div>
              </HintGroup>
            </div>
          ))}
        </div>
        <AnimatePresence mode="wait">
          {picked && (
            <motion.div key={picked.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25, ease: EASE }} className="mt-3 rounded-xl bg-paper p-3">
              <div className="flex items-center gap-2">
                <span className={cn("size-2.5 rounded-full", STATE_CELL[picked.state])} />
                <p className="text-[13px] font-semibold text-ink">{picked.label}</p>
                <span className="text-[11px] text-ink-3">
                  {STATE_WORD[picked.state]}
                  {picked.heavy && " · weighs most"}
                </span>
              </div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">{picked.found}</p>
              {picked.evidence && <p className="num mt-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11.5px] text-ink-2">{picked.evidence}</p>}
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {r.flags.length > 0 && (
        <section className="border-t border-line px-4 py-4 sm:px-5">
          <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-bad">Red flags</h3>
          <ul className="flex flex-col gap-2.5">
            {r.flags.map((f) => (
              <li key={f.text} className="flex gap-2.5">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-bad" />
                <div className="min-w-0">
                  <p className="text-[13px] text-ink">{f.text}</p>
                  {f.quote && (
                    <p className="mt-1 flex gap-1.5 text-[12px] text-ink-2">
                      <Quote className="mt-0.5 size-3 shrink-0 text-ink-3" />
                      <mark className="rounded bg-bad-wash px-1 text-ink-2">{f.quote}</mark>
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="border-t border-line px-4 py-4 sm:px-5">
        <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-3">What to do</h3>
        <ol className="flex flex-col gap-1.5">
          {r.todo.map((t, i) => (
            <li key={t} className="flex gap-2 text-[13px] text-ink-2">
              <span className="num grid size-5 shrink-0 place-items-center rounded-full bg-sunken text-[10.5px] font-semibold text-ink">{i + 1}</span>
              {t}
            </li>
          ))}
        </ol>
      </section>

      <footer className="flex flex-col gap-3 border-t border-line bg-paper/60 px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex min-w-0 basis-full items-center gap-1 rounded-lg bg-sunken py-1 pl-2.5 pr-1 sm:basis-0 sm:flex-1">
            <span className="num min-w-0 flex-1 truncate text-[11.5px] text-ink-2">{link}</span>
            <CopyButton text={link} label="Copy report link" size="xs" variant="ghost" showLabel />
          </div>
          {r.call && (
            <Button size="sm" variant="ghost" disabled={saved} onClick={() => r.call && saveCall(r.call.id, r.call.name, r.call.closes)}>
              {saved ? <BookmarkCheck /> : <Bookmark />} {saved ? "Saved" : "Save it anyway"}
            </Button>
          )}
        </div>
        <ExpertAsk r={r} />
      </footer>
    </motion.article>
  );
}

/** Ask a person: a request to the ScholarVault team, answered to your inbox. */
function ExpertAsk({ r }: { r: Report }) {
  const flow = useFlow();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const asked = teamRequests(flow).find((x) => x.topic === "expert_review" && x.ref === r.domain);
  if (asked)
    return (
      <p className="flex items-center gap-1.5 text-[12px] text-ink-2">
        <UserRoundCheck className="size-3.5 text-ok" />
        {asked.status === "answered" ? "Our team reviewed this one. Their answer is beside the report, under Expert reviews." : "Our team has your request for an expert review. The answer comes to your inbox."}
      </p>
    );
  return (
    <div>
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ink-2 hover:text-ink">
          <UserRoundCheck className="size-3.5" /> Not sure? Ask our team for an expert review <ArrowRight className="size-3" />
        </button>
      ) : (
        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} className="flex flex-col gap-2 overflow-hidden">
          <p className="text-[12px] text-ink-2">A person on the ScholarVault team checks it by hand and writes back within two working days.</p>
          <Textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="What worries you, or what they told you (optional)" aria-label="What to tell the team" className="text-[12.5px]" />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => {
                askTeam({ topic: "expert_review", subject: r.name, body: text.trim() || `Please check ${r.domain}.`, ref: r.domain });
                toast.success("Sent to the ScholarVault team", { description: "Their answer comes to your inbox." });
              }}
            >
              Ask for an expert review
            </Button>
          </div>
        </motion.div>
      )}
    </div>
  );
}

/* ── beside it ──────────────────────────────────────────── */

function History({ runs, onOpen }: { runs: Run[]; onOpen: (r: Run) => void }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <div className="flex items-center gap-1.5">
        <h2 className="text-[13px] font-semibold text-ink">Your checks</h2>
        <span className="ml-auto rounded bg-sunken px-1.5 py-0.5 text-[10px] text-ink-3">Sample</span>
      </div>
      <ul className="mt-2.5 flex flex-col">
        <AnimatePresence initial={false}>
          {runs.map((h) => (
            <motion.li key={h.report?.id ?? h.q} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }}>
              <button type="button" onClick={() => onOpen(h)} className="flex w-full items-center gap-2.5 rounded-lg px-1.5 py-2 text-left transition-colors hover:bg-paper">
                <span className={cn("size-2 shrink-0 rounded-full", h.report?.verdict === "verified" ? "bg-ok" : h.report?.verdict === "caution" ? "bg-warn" : "bg-bad")} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] text-ink">{h.report?.name ?? h.q}</span>
                  <span className="block text-[10.5px] text-ink-3">
                    <RelativeTime date={h.at} />
                  </span>
                </span>
                <span className="num text-[12px] font-semibold text-ink-2">{h.report?.score}</span>
                <RotateCcw className="size-3 text-ink-3" />
              </button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </section>
  );
}

function ExpertReviews() {
  const flow = useFlow();
  const reviews = teamRequests(flow).filter((r) => r.topic === "expert_review");
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <div className="flex items-center gap-1.5">
        <h2 className="text-[13px] font-semibold text-ink">Expert reviews</h2>
        <InfoTip>When the automated check isn't enough, a person on our team checks the conference by hand. Their answer lands here and in your inbox.</InfoTip>
      </div>
      {reviews.length === 0 ? (
        <p className="mt-2 text-xs text-ink-3">None yet. Ask from any report.</p>
      ) : (
        <ul className="mt-2.5 flex flex-col gap-2.5">
          {reviews.map((r) => (
            <li key={r.id} className="rounded-xl border border-line p-2.5">
              <div className="flex items-center gap-2">
                <p className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-ink">{r.subject}</p>
                <span className={cn("shrink-0 rounded-full px-1.5 py-px text-[10px] font-medium", r.status === "answered" ? "bg-ok-wash text-ok" : "bg-sunken text-ink-2")}>{r.status === "answered" ? "Answered" : "With the team"}</span>
              </div>
              {r.answer ? (
                <p className="mt-1.5 text-[12px] leading-relaxed text-ink-2">{r.answer}</p>
              ) : (
                <p className="mt-1 text-[11px] text-ink-3">
                  Asked <RelativeTime date={r.at} />. Answers come within two working days.
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

