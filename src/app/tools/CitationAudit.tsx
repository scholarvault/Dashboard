import { trackResearchCompletion } from "@/lib/analytics";
import { useResearchJob } from "../research-jobs";
/**
 * Citation audit (/research/cite): check a whole reference list before you
 * submit. Production's citation studio turns one DOI into BibTeX and the
 * usual styles; this page does the job a reviewer would: every reference
 * resolved, the retracted ones caught, the ones whose details don't match the
 * record fixed in one press, then the clean list out in your style.
 *
 *   paste      a reference list (or the sample).
 *   summary    one split bar: resolved, details differ, retracted, not found.
 *              Each part is a filter.
 *   list       numbered like your paper; press one for what you wrote next
 *              to what the record says, field by field, and the fix.
 *   export     BibTeX, APA 7 or IEEE of the fixed list; copy or download.
 *   wrong?     "This match is wrong" is a note to the ScholarVault team.
 *
 * Demo: a sample list on Crossref's test prefix (10.5555), so no real paper
 * is called retracted. With real data on, the Worker resolves each reference
 * against Crossref and OpenAlex and checks Retraction Watch.
 */
import { useKeptText } from "@/lib/kept-text";
import { useEffect, useMemo, useState } from "react";
import { takeHandoff } from "@/chat/handoff";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, Check, CircleDashed, Download, FileWarning, Flag, Loader2, Wand2, X } from "lucide-react";
import { CopyButton } from "@/components/hairline/copy-button";
import { NumberRoll } from "@/components/hairline/number-roll";
import { toast } from "@/components/hairline/toast-stack";
import { Hint, HintGroup, InfoTip } from "@/components/hint";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { usePost } from "@/app/api";
import { useDemo } from "@/app/demo";
import { askTeam } from "@/app/flow/store";

const EASE = [0.16, 1, 0.3, 1] as const;

type Status = "ok" | "differs" | "retracted" | "missing";
const STATUS: Record<Status, { label: string; bar: string; chip: string; note: string }> = {
  ok: { label: "Resolved", bar: "bg-ok", chip: "bg-ok-wash text-ok", note: "A Crossref record was found. Check the details before citing it." },
  differs: { label: "Details differ", bar: "bg-warn", chip: "bg-warn-wash text-warn", note: "Found, but the year, title or venue you wrote isn't what the record says." },
  retracted: { label: "Retracted", bar: "bg-bad", chip: "bg-bad-wash text-bad", note: "The paper was retracted. Remove it, or cite the retraction notice if you discuss it." },
  missing: { label: "Unresolved", bar: "bg-ink-3", chip: "bg-sunken text-ink-2", note: "No matching Crossref record was returned. Check the title or add a DOI." },
};

export type CitationRun = { refs: Ref[]; coverage: ReturnType<typeof referenceCoverage> };
type Ref = {
  n: number;
  wrote: string;
  status: Status;
  /** What the record says, when it differs: field → [you wrote, record]. */
  fields?: { field: string; wrote: string; record: string }[];
  record?: { authors: string; year: number; title: string; venue: string; doi: string };
  retraction?: string;
};

/** Sample references on Crossref's test prefix; invented, and marked as sample on the page. */
const SAMPLE: Ref[] = [
  { n: 1, wrote: "Rao, P. & Iyer, K. (2021). Measuring peer-review delay in Indian conferences. Journal of Research Practice, 14(2), 33–51.", status: "ok", record: { authors: "Rao, P.; Iyer, K.", year: 2021, title: "Measuring peer-review delay in Indian conferences", venue: "Journal of Research Practice", doi: "10.5555/sample.1021" } },
  { n: 2, wrote: "Menon, A. (2019). Predatory venues and early-career researchers. Scholarly Practice Review, 8, 101–118.", status: "differs", fields: [{ field: "Year", wrote: "2019", record: "2020" }], record: { authors: "Menon, A.", year: 2020, title: "Predatory venues and early-career researchers", venue: "Scholarly Practice Review", doi: "10.5555/sample.2020" } },
  { n: 3, wrote: "Kulkarni, S. et al. (2018). Citation cartels in regional journals. Data and Scholarship, 3(1), 1–19.", status: "retracted", retraction: "Retracted 14 Mar 2022: the citation data could not be reproduced.", record: { authors: "Kulkarni, S.; Bose, T.; Nair, R.", year: 2018, title: "Citation cartels in regional journals", venue: "Data and Scholarship", doi: "10.5555/sample.1803" } },
  { n: 4, wrote: "Das, K. & Pillai, M. (2022). Edge caching for research data portals. Proc. Systems in Practice, 211–220.", status: "ok", record: { authors: "Das, K.; Pillai, M.", year: 2022, title: "Edge caching for research data portals", venue: "Proceedings of Systems in Practice", doi: "10.5555/sample.2204" } },
  { n: 5, wrote: "Sen, R. (2020). Open review at scale. Review Studies, 5, 44–60.", status: "differs", fields: [{ field: "Title", wrote: "Open review at scale", record: "Open peer review at scale: a field study" }, { field: "Pages", wrote: "44–60", record: "44–61" }], record: { authors: "Sen, R.", year: 2020, title: "Open peer review at scale: a field study", venue: "Review Studies", doi: "10.5555/sample.2005" } },
  { n: 6, wrote: "Global Research Foundation (2023). The future of everything. International Journal of All Sciences, 1, 1–3.", status: "missing" },
  { n: 7, wrote: "Thomas, J. (2017). A rubric for reproducible abstracts. Methods in Writing, 2(4), 12–29.", status: "ok", record: { authors: "Thomas, J.", year: 2017, title: "A rubric for reproducible abstracts", venue: "Methods in Writing", doi: "10.5555/sample.1704" } },
  { n: 8, wrote: "Banerjee, L. & Ghosh, D. (2021). Disclosure of AI assistance. Journal of Research Practice, 14(4), 201–219.", status: "ok", record: { authors: "Banerjee, L.; Ghosh, D.", year: 2021, title: "Disclosure of AI assistance", venue: "Journal of Research Practice", doi: "10.5555/sample.1404" } },
  { n: 9, wrote: "Fernandes, V. (2016). Retraction signals in citation graphs. Scientometrics Letters, 9, 77–90.", status: "retracted", retraction: "Retracted 2 Aug 2019: duplicate publication.", record: { authors: "Fernandes, V.", year: 2016, title: "Retraction signals in citation graphs", venue: "Scientometrics Letters", doi: "10.5555/sample.1609" } },
  { n: 10, wrote: "Iyer, K. (2023). Conference fees and who pays them. Higher Education Today, 30(1), 5–22.", status: "ok", record: { authors: "Iyer, K.", year: 2023, title: "Conference fees and who pays them", venue: "Higher Education Today", doi: "10.5555/sample.3001" } },
];
const SAMPLE_TEXT = SAMPLE.map((r) => r.wrote).join("\n");

type Style = "bibtex" | "apa" | "ieee";
function format(refs: Ref[], style: Style) {
  return refs
    .filter((r) => r.record && r.status !== "retracted")
    .map((r, i) => {
      const x = r.record!;
      const first = x.authors.split(";")[0].trim().split(",")[0].toLowerCase();
      if (style === "bibtex") return `@article{${first}${x.year},\n  author  = {${x.authors.replace(/;/g, " and")}},\n  title   = {${x.title}},\n  journal = {${x.venue}},\n  year    = {${x.year}},\n  doi     = {${x.doi}}\n}`;
      if (style === "apa") return `${x.authors.replace(/;/g, ",")} (${x.year}). ${x.title}. ${x.venue}. https://doi.org/${x.doi}`;
      return `[${i + 1}] ${x.authors.replace(/;/g, ",")}, "${x.title}," ${x.venue}, ${x.year}, doi: ${x.doi}.`;
    })
    .join(style === "bibtex" ? "\n\n" : "\n");
}

// Mirrors the existing Worker limit and line eligibility in worker/tools.ts.
const MAX_REFERENCES = 30;
function referenceCoverage(text: string) {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const eligible = lines.filter(line => line.length > 12);
  return {
    total: lines.length,
    count: Math.min(MAX_REFERENCES, eligible.length),
    short: lines.length - eligible.length,
    excess: Math.max(0, eligible.length - MAX_REFERENCES),
  };
}

export function CitationAudit() {
  const [demo] = useDemo();
  const post = usePost();
  const [text, setText] = useKeptText("citation-audit");
  // References carried over from Ask AI land in the box, ready to check.
  useEffect(() => {
    const h = takeHandoff("cite");
    if (h?.text) { setText(h.text); setRefs(null); setReturned(null); setPreviousCoverage(null); }
  }, []);
  const [busy, setBusy] = useState(false);
  const job = useResearchJob("cite");
  // A completed check belongs to its original list, even if a newer draft is in the editor.
  const [previousCoverage, setPreviousCoverage] = useState(job.result?.coverage ?? null);
  const coverage = previousCoverage ?? referenceCoverage(text);
  const [refs, setRefs] = useState<Ref[] | null>(job.result?.refs ?? null);
  const [only, setOnly] = useState<Status | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [sampleResult, setSampleResult] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const [returned, setReturned] = useState<number | null>(job.result?.refs.length ?? null);

  /** The sample list is a design reference: it never leaves this page. */
  const runSample = (t: string) => {
    setSampleResult(true);
    setOnly(null);
    setText(t);
    setBusy(true);
    setRefs(null);
    setUnknown(false);
    setTimeout(() => {
      setBusy(false);
      setRefs(SAMPLE.map((r) => ({ ...r })));
      setOpen(SAMPLE.find((r) => r.status === "retracted")?.n ?? null);
    }, 900);
  };

  /** A real list: each line is looked up in Crossref by the Worker. */
  const run = async (t: string) => {
    if (busy || demo || !coverage.count) return;
    setReturned(null);
    setSampleResult(false);
    setOnly(null);
    setText(t);
    setBusy(true);
    setRefs(null);
    setUnknown(false);
    const task = job.start("Citation audit","Checking references");
    try {
      const answer = await post<{ refs: Ref[] }>("/tools/citations", { text: t });
      if (!Array.isArray(answer.refs) || answer.refs.length === 0) {
        task.fail();
        setUnknown(true);
        return;
      }
      trackResearchCompletion("citation_audit");
      setReturned(answer.refs.length);
      setRefs(answer.refs);
      task.finish({ refs: answer.refs, coverage }, answer.refs.length + (answer.refs.length === 1 ? " result returned" : " results returned"));
      setOpen(answer.refs.find((r) => r.status === "retracted")?.n ?? null);
    } catch {
      task.fail();
      setUnknown(true);
    } finally {
      setBusy(false);
    }
  };

  const fix = (n: number) => {
    setRefs((rs) => rs && rs.map((r) => (r.n === n && r.record ? { ...r, status: "ok", wrote: `${r.record.authors.replace(/;/g, ",")} (${r.record.year}). ${r.record.title}. ${r.record.venue}.`, fields: undefined } : r)));
    toast.success(`Reference ${n} now matches the record`);
  };
  const drop = (n: number) => {
    setRefs((rs) => rs && rs.filter((r) => r.n !== n));
    setOpen(null);
    toast(`Reference ${n} removed from the list`);
  };

  const shown = refs?.filter((r) => !only || r.status === only) ?? [];
  const current = refs?.find((r) => r.n === open) ?? null;

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-[15px] font-semibold tracking-tight text-ink">{previousCoverage ? "Previous citation check" : "Check your reference list"}</h2>
          <InfoTip>The checker uses Crossref metadata and available retraction notices. A DOI match alone does not verify every detail. Some publications have no Crossref record.</InfoTip>
        </div>
        {!previousCoverage && <Textarea rows={refs ? 3 : 6} value={text} readOnly={busy} onChange={(e) => {
          setText(e.target.value);
          setRefs(null);
          setOpen(null);
          setUnknown(false);
          setReturned(null);
          setOnly(null);
          setSampleResult(false);
        }} placeholder="Paste your references, one per line, in any style" aria-label="Your reference list" className={cn("mt-3 font-mono text-[12px]", refs && "max-h-24 overflow-y-auto")} />}
        <div className="mt-2 text-xs leading-relaxed text-ink-2" role="status">
          {demo ? <p>Demo mode uses a sample list. Turn off Demo data to check your own references.</p>
            : !coverage.total ? <p>One reference per line. Up to {MAX_REFERENCES} lines per check, at least 13 characters each.</p>
            : <>
              <p>{coverage.count} of {coverage.total} non-empty {coverage.total === 1 ? "line" : "lines"} eligible for Crossref lookup.</p>
              {!!coverage.short && <p className="font-medium text-brand-ink">{coverage.short} too short. Each reference needs at least 13 characters.</p>}
              {!!coverage.excess && <p className="font-medium text-brand-ink">Only the first {MAX_REFERENCES} eligible lines {returned === null ? "will be" : "were"} submitted. Check the remaining {coverage.excess} separately.</p>}
              {returned !== null && returned !== coverage.count && <p className="font-medium text-brand-ink">Partial results. Crossref returned {returned} of {coverage.count} requested references.</p>}
            </>}
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          {previousCoverage ? (
            <Button size="sm" variant="outline" onClick={() => {
              setPreviousCoverage(null);
              setRefs(null);
              setReturned(null);
              setOnly(null);
              setOpen(null);
            }}>Return to editor</Button>
          ) : !demo ? (
            <Button size="sm" onClick={() => run(text)} disabled={busy || !coverage.count}>
              {busy ? <Loader2 className="animate-spin" /> : <Check />} Check {coverage.count || ""} {coverage.count === 1 ? "reference" : "references"}
            </Button>
          ) : (
            <Button size="sm" variant="outline" onClick={() => runSample(SAMPLE_TEXT)} disabled={busy || (!!text.trim() && text !== SAMPLE_TEXT)}>
              Use the sample list
            </Button>
          )}
          {!previousCoverage && (refs || (demo && !!text && !busy)) && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setRefs(null);
                setText("");
                setReturned(null);
                setOnly(null);
              }}
            >
              <X /> Start over
            </Button>
          )}
        </div>
      </section>

      <AnimatePresence mode="wait">
        {busy && (
          <motion.div key="busy" data-sv-activity="Checking references" tabIndex={-1} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-2.5 rounded-2xl border border-line bg-surface p-4 text-[13px] text-ink-2 shadow-card" aria-live="polite">
            <Loader2 className="size-4 animate-spin" /> {sampleResult ? "Loading sample references" : "Looking up references in Crossref"}
          </motion.div>
        )}
        {unknown && !busy && (
          <motion.div key="unknown" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="rounded-2xl border border-line bg-surface p-4 shadow-card">
            <p className="text-[13px] font-semibold text-ink">The lookup didn't answer</p>
            <p className="mt-1 text-[12.5px] text-ink-2">No usable result was returned. Your list is still here. Check the entries or try again.</p>
            <Button size="sm" variant="outline" className="mt-2.5" onClick={() => run(text)}>
              Try again
            </Button>
          </motion.div>
        )}
      </AnimatePresence>

      {refs && refs.length > 0 && !busy && (
        <>
          <Summary sample={sampleResult} refs={refs} only={only} onOnly={setOnly} />
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(320px,400px)]">
            <section className="flex min-w-0 flex-col gap-1.5">
              {shown.map((r, i) => (
                <div key={r.n} className="flex flex-col gap-1.5">
                <motion.button
                  key={r.n}
                  type="button"
                  layout
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.03, duration: 0.3, ease: EASE }}
                  onClick={() => setOpen(open === r.n ? null : r.n)}
                  aria-current={open === r.n || undefined}
                  className={cn("flex w-full items-start gap-3 rounded-xl border bg-surface px-3 py-2.5 text-left transition-colors hover:border-line-strong", open === r.n ? "border-ink" : "border-line")}
                >
                  <span className="num mt-0.5 w-5 shrink-0 text-right text-[11px] text-ink-3">{r.n}</span>
                  <span className="min-w-0 flex-1 text-[12.5px] leading-snug text-ink-2">{r.wrote}</span>
                  <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium", STATUS[r.status].chip)}>{STATUS[r.status].label}</span>
                </motion.button>
                {/* Narrow screens: the detail opens under the reference you pressed. */}
                <AnimatePresence initial={false}>
                  {open === r.n && (
                    <motion.div key={r.status} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.3, ease: EASE }} className="overflow-hidden lg:hidden">
                      <Detail r={r} onFix={fix} onDrop={drop} />
                    </motion.div>
                  )}
                </AnimatePresence>
                </div>
              ))}
            </section>
            <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-4 lg:self-start">
              <AnimatePresence mode="wait">
                {!current ? null : (
                  <motion.div key={current.n + current.status} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25, ease: EASE }} className="hidden lg:block">
                    <Detail r={current} onFix={fix} onDrop={drop} />
                  </motion.div>
                )}
              </AnimatePresence>
              {refs.some(r => r.record && r.status !== "retracted") && <Export refs={refs} />}
            </aside>
          </div>
        </>
      )}
    </div>
  );
}

function Summary({ refs, only, onOnly, sample }: { sample:boolean; refs: Ref[]; only: Status | null; onOnly: (s: Status | null) => void }) {
  const order: Status[] = ["ok", "differs", "retracted", "missing"];
  const counts = order.map((s) => ({ s, n: refs.filter((r) => r.status === s).length }));
  const ok = counts[0].n;
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="flex items-baseline gap-1.5">
          <NumberRoll value={ok} from={0} className="num text-3xl font-semibold tracking-tight text-ink" />
          <span className="text-[13px] text-ink-2">of {refs.length} resolved without a flag</span>
        </p>
        <span className="rounded bg-sunken px-1.5 py-0.5 text-[10px] text-ink-3">{sample ? "Sample list" : "Your references"}</span>
        {only && (
          <Button size="xs" variant="ghost" className="ml-auto" onClick={() => onOnly(null)}>
            <X /> Show all
          </Button>
        )}
      </div>
      <HintGroup>
        <div className="mt-3 flex h-3 gap-1 overflow-hidden rounded-full">
          {counts
            .filter((c) => c.n)
            .map((c, i) => (
              <Hint key={c.s} label={`${STATUS[c.s].label}: ${c.n}. ${STATUS[c.s].note}`}>
                <motion.button
                  type="button"
                  layout
                  onClick={() => onOnly(only === c.s ? null : c.s)}
                  aria-label={`Show only ${STATUS[c.s].label.toLowerCase()} (${c.n})`}
                  aria-pressed={only === c.s}
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1, opacity: only && only !== c.s ? 0.3 : 1 }}
                  transition={{ delay: i * 0.08, duration: 0.6, ease: EASE }}
                  style={{ flexGrow: c.n, transformOrigin: "left" }}
                  className={cn("h-full basis-0 rounded-full", STATUS[c.s].bar)}
                />
              </Hint>
            ))}
        </div>
      </HintGroup>
      <ul className="mt-3 flex flex-wrap gap-1.5">
        {counts.map((c) => (
          <li key={c.s}>
            <button
              type="button"
              disabled={!c.n}
              onClick={() => onOnly(only === c.s ? null : c.s)}
              className={cn("tap relative inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] transition-colors disabled:opacity-40 pointer-coarse:min-h-9", only === c.s ? "border-ink bg-ink text-paper" : "border-line text-ink-2 hover:border-line-strong")}
            >
              <span className={cn("size-2 rounded-full", STATUS[c.s].bar)} />
              {STATUS[c.s].label}
              <span className="num font-semibold">{c.n}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Detail({ r, onFix, onDrop }: { r: Ref; onFix: (n: number) => void; onDrop: (n: number) => void }) {
  const [reported, setReported] = useState(false);
  const Icon = r.status === "ok" ? Check : r.status === "retracted" ? FileWarning : r.status === "differs" ? AlertTriangle : CircleDashed;
  return (
    <section className="rounded-2xl border border-line bg-surface shadow-card">
      <header className="flex items-start gap-2.5 p-4">
        <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", STATUS[r.status].chip)}>
          <Icon className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="text-[13.5px] font-semibold text-ink">
            Reference {r.n}: {STATUS[r.status].label.toLowerCase()}
          </p>
          <p className="text-[12px] leading-snug text-ink-2">{STATUS[r.status].note}</p>
        </div>
      </header>
      {r.retraction && <p className="mx-4 mb-3 rounded-lg bg-bad-wash/60 px-3 py-2 text-[12px] text-bad">{r.retraction}</p>}
      {r.fields && (
        <div className="mx-4 mb-3 overflow-hidden rounded-lg border border-line">
          <div className="grid grid-cols-[72px_1fr_1fr] bg-sunken px-2.5 py-1.5 text-[10.5px] font-medium text-ink-3">
            <span>Field</span>
            <span>You wrote</span>
            <span>The record</span>
          </div>
          {r.fields.map((f) => (
            <div key={f.field} className="grid grid-cols-[72px_1fr_1fr] gap-2 border-t border-line px-2.5 py-2 text-[12px]">
              <span className="text-ink-3">{f.field}</span>
              <span className="text-bad line-through decoration-bad/50">{f.wrote}</span>
              <span className="text-ok">{f.record}</span>
            </div>
          ))}
        </div>
      )}
      {r.record && (
        <dl className="mx-4 mb-3 grid grid-cols-[64px_1fr] gap-x-2 gap-y-1 text-[12px]">
          <dt className="text-ink-3">Title</dt>
          <dd className="text-ink">{r.record.title}</dd>
          <dt className="text-ink-3">Venue</dt>
          <dd className="text-ink-2">
            {r.record.venue}, {r.record.year}
          </dd>
          <dt className="text-ink-3">DOI</dt>
          <dd className="num text-ink-2">{r.record.doi}</dd>
        </dl>
      )}
      <footer className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3">
        {r.status === "differs" && (
          <Button size="sm" onClick={() => onFix(r.n)}>
            <Wand2 /> Use the record's details
          </Button>
        )}
        {(r.status === "retracted" || r.status === "missing") && (
          <Button size="sm" variant={r.status === "retracted" ? "default" : "outline"} onClick={() => onDrop(r.n)}>
            <X /> Remove it from the list
          </Button>
        )}
        {r.status !== "ok" && (
          <button
            type="button"
            disabled={reported}
            onClick={() => {
              askTeam({ topic: "bug", subject: `Citation audit: reference ${r.n} matched wrongly`, body: r.wrote });
              setReported(true);
              toast("Thanks. The ScholarVault team will look at this match.");
            }}
            className="ml-auto inline-flex items-center gap-1 text-[11.5px] text-ink-3 hover:text-ink disabled:opacity-60"
          >
            <Flag className="size-3" /> {reported ? "Reported" : "This match is wrong"}
          </button>
        )}
      </footer>
    </section>
  );
}

function Export({ refs }: { refs: Ref[] }) {
  const [style, setStyle] = useState<Style>("bibtex");
  const out = useMemo(() => format(refs, style), [refs, style]);
  const left = refs.filter((r) => r.status === "retracted").length;
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([out], { type: "text/plain" }));
    a.download = style === "bibtex" ? "references.bib" : `references-${style}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <div className="flex items-center gap-1.5">
        <h3 className="text-[13px] font-semibold text-ink">Export records</h3>
        <InfoTip>Built from the records, not from what you typed. Retracted papers and ones we couldn't find are left out.</InfoTip>
      </div>
      <div className="mt-2.5 flex gap-1 rounded-lg bg-sunken p-0.5" role="tablist">
        {(["bibtex", "apa", "ieee"] as Style[]).map((s) => (
          <button key={s} type="button" role="tab" aria-selected={style === s} onClick={() => setStyle(s)} className="relative flex-1 rounded-md py-1 text-[11.5px] font-medium text-ink-2 aria-selected:text-ink">
            {style === s && <motion.span layoutId="cite-style" className="absolute inset-0 rounded-md bg-surface shadow-sm" transition={{ type: "spring", stiffness: 500, damping: 36 }} />}
            <span className="relative">{s === "bibtex" ? "BibTeX" : s === "apa" ? "APA 7" : "IEEE"}</span>
          </button>
        ))}
      </div>
      <pre className="mt-2.5 max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-paper p-2.5 font-mono text-[11px] leading-relaxed text-ink-2">{out}</pre>
      {left > 0 && (
        <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-bad">
          <FileWarning className="size-3.5" /> {left} retracted {left === 1 ? "paper is" : "papers are"} left out
        </p>
      )}
      <div className="mt-2.5 flex gap-2">
        <CopyButton text={out} label="Copy" showLabel size="sm" variant="outline" />
        <Button size="sm" variant="outline" onClick={download}>
          <Download /> Download
        </Button>
        <span className="ml-auto self-center text-[10.5px] text-ink-3">
          {refs.filter((r) => r.record && r.status !== "retracted").length} in the list
        </span>
      </div>
    </section>
  );
}
