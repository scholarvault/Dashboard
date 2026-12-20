import { useResearchJob } from "../research-jobs";
/**
 * Integrity check (/research/integrity): read your draft the way a careful
 * screener would, before you send it. Same job as production's submission
 * pre-check (references resolved, retracted work caught, cited sites against
 * the risk list, phrasing repeated inside the draft, sentence statistics),
 * designed fresh: the findings sit on the draft itself.
 *
 *   pick       a file from your Research Vault, or the sample draft.
 *   reader     the draft with every finding marked in place: references by
 *              their state, repeated phrases, sentences too long to follow,
 *              a cited site on the risk list. Press a mark for the note.
 *   margin     what needs attention, most serious first; the text in
 *              numbers; and where to fix the references (Citation audit).
 *   done       a finished check leaves a notice in your inbox, so you can
 *              go elsewhere while a long one runs.
 *
 * It doesn't compare your text with other people's work, and says so.
 * Demo: one sample draft. With real data on (16 Dec 2026): your own Vault files, read in this browser and checked
 * by integrity-run.ts (references on the Worker, sites against your conference checks, wording here). Production
 * never had an integrity route; this is the first real one.
 */
import { openGold } from "@/app/billing/gold";
import { useAccount } from "@/app/account-state";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Check, FileText, Info, Loader2, Repeat2, ShieldAlert, X } from "lucide-react";
import { EmptyState } from "@/components/hairline/empty-state";
import { NumberRoll } from "@/components/hairline/number-roll";
import { RelativeTime } from "@/components/hairline/relative-time";
import { InfoTip } from "@/components/hint";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useDemo } from "@/app/demo";
import { checkFinished } from "@/app/flow/store";

const EASE = [0.16, 1, 0.3, 1] as const;

import { runIntegrity, type Finding, type IntegrityResult, type MarkKind, type Piece } from "./integrity-run";
import { useRealVault } from "@/app/real/researcher";
import { useTokenGetter } from "@/app/api";
import { toast } from "@/components/hairline/toast-stack";
const MARK: Record<MarkKind, string> = {
  "ref-ok": "decoration-ok/70 underline decoration-2 underline-offset-[3px]",
  "ref-retracted": "bg-bad-wash text-bad decoration-bad underline decoration-2 underline-offset-[3px]",
  "ref-missing": "decoration-ink-3 underline decoration-dashed decoration-2 underline-offset-[3px]",
  repeat: "bg-warn-wash/80",
  long: "border-b-2 border-dotted border-brand/60",
  risk: "bg-bad-wash/70",
};
const SEVERITY = { high: "bg-bad", medium: "bg-warn", low: "bg-brand", fine: "bg-ok" };

/** The sample draft: an abstract and introduction, its findings marked as [text]{id}. */
const DRAFT = `Retraction signals in citation graphs of early-career researchers

Early-career researchers often cite work without knowing it was later withdrawn [1]{r1}. We follow 412 doctoral students across eleven Indian universities and trace every reference in their first three papers. {We find that one in nine reference lists contains at least one retracted paper, that most of these citations were added after the retraction notice was public, and that supervisors rarely catch them during internal review, which suggests the problem is one of tools rather than care.}{long}

Earlier studies looked only at senior authors [2]{r2}. {Retraction notices are hard to find}{rep1} on publisher pages, and reference managers seldom warn about them [3]{r3}. Some students took their references from a {conference flyer at worldcongress-everything.example}{risk}, which the risk list already flags. {Retraction notices are hard to find}{rep2}, so we built a simple check and offer it as a public tool [4]{r4}.`;

const FINDINGS: Record<string, Finding> = {
  r1: { id: "r1", kind: "ref-ok", severity: "fine", title: "Reference [1] resolved", note: "Found in Crossref; the title and year match." },
  r2: { id: "r2", kind: "ref-retracted", severity: "high", title: "Reference [2] is retracted", note: "Retracted 2 Aug 2019 for duplicate publication. Remove it, or cite the retraction notice if you discuss it." },
  r3: { id: "r3", kind: "ref-ok", severity: "fine", title: "Reference [3] resolved", note: "Found in OpenAlex; matches." },
  r4: { id: "r4", kind: "ref-missing", severity: "medium", title: "Reference [4] wasn't found", note: "No DOI, and nothing matching its title. Add a DOI or a URL, or check it exists." },
  long: { id: "long", kind: "long", severity: "low", title: "A 47-word sentence", note: "Hard to follow in one breath. Splitting it after 'public' keeps every claim." },
  rep1: { id: "rep1", kind: "repeat", severity: "low", title: "Repeated phrase", note: "'Retraction notices are hard to find' appears twice in four lines. Reword one." },
  rep2: { id: "rep2", kind: "repeat", severity: "low", title: "Repeated phrase", note: "'Retraction notices are hard to find' appears twice in four lines. Reword one." },
  risk: { id: "risk", kind: "risk", severity: "medium", title: "A cited site is on the risk list", note: "worldcongress-everything.example failed the conference check: guaranteed indexing, fees to a personal account." },
};

const STATS = [
  { label: "Words", value: 135 },
  { label: "Sentences", value: 7 },
  { label: "Words a sentence", value: 19 },
  { label: "Over 40 words", value: 1 },
];

const VAULT = [
  { name: "retraction-signals.pdf", size: "1.4 MB", sample: true },
  { name: "ai-disclosure-rubric.pdf", size: "1.1 MB", sample: false },
  { name: "edge-caching-portals.pdf", size: "2.2 MB", sample: false },
];

function parse(src: string): Piece[][] {
  return src.split("\n\n").map((para) => {
    const out: Piece[] = [];
    const re = /\{([^}]+)\}\{(\w+)\}|\[(\d)\]\{(\w+)\}/g;
    let last = 0;
    for (const m of para.matchAll(re)) {
      if (m.index! > last) out.push(para.slice(last, m.index));
      out.push(m[1] ? { text: m[1], id: m[2] } : { text: `[${m[3]}]`, id: m[4] });
      last = m.index! + m[0].length;
    }
    if (last < para.length) out.push(para.slice(last));
    return out;
  });
}

export function IntegrityCheck() {
  const [demo] = useDemo();
  const [file, setFile] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [pick, setPick] = useState<string | null>("r2");

  const run = (name: string) => {
    setFile(name);
    setDone(null);
    setBusy(true);
    setTimeout(() => {
      setBusy(false);
      setDone(new Date().toISOString());
      if (VAULT.find((v) => v.name === name)?.sample) checkFinished("Integrity check finished", `${name}: 1 retracted reference, 1 not found, a cited site on the risk list.`, "/research/integrity");
    }, 1800);
  };

  if (!demo) return <RealIntegrity />;

  const sample = VAULT.find((v) => v.name === file)?.sample;
  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-[15px] font-semibold tracking-tight text-ink">Check a draft</h2>
          <InfoTip>It checks your references, the sites you cite and your own wording. It doesn't compare your text with other people's work.</InfoTip>
          <span className="ml-auto text-[11px] text-ink-3">From your Research Vault</span>
        </div>
        <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {VAULT.map((v) => (
            <li key={v.name}>
              <button
                type="button"
                disabled={busy}
                onClick={() => run(v.name)}
                aria-pressed={file === v.name}
                className={cn("flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors hover:border-line-strong disabled:opacity-60", file === v.name ? "border-ink bg-paper" : "border-line")}
              >
                <FileText className="size-4 shrink-0 text-ink-3" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-medium text-ink">{v.name}</span>
                  <span className="block text-[10.5px] text-ink-3">
                    {v.size}
                    {v.sample && " · sample draft"}
                  </span>
                </span>
                {file === v.name && busy ? <Loader2 className="size-4 animate-spin text-ink-3" /> : file === v.name && done ? <Check className="size-4 text-ok" /> : null}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <AnimatePresence mode="wait">
        {busy && (
          <motion.p key="busy" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-2.5 rounded-2xl border border-line bg-surface p-4 text-[13px] text-ink-2 shadow-card" aria-live="polite">
            <Loader2 className="size-4 animate-spin" /> Reading {file}. You can leave; your inbox tells you when it's done.
          </motion.p>
        )}
        {done && !busy && !sample && (
          <motion.div key="other" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="rounded-2xl border border-line bg-surface p-4 shadow-card">
            <p className="text-[13px] font-semibold text-ink">The demo reads the sample draft only</p>
            <p className="mt-1 text-[12.5px] text-ink-2">With real data on, {file} is read from your Vault and checked the same way.</p>
            <Button size="sm" variant="outline" className="mt-2.5" onClick={() => run("retraction-signals.pdf")}>
              Check the sample draft
            </Button>
          </motion.div>
        )}
        {done && !busy && sample && <Result key="result" data={{ name: "retraction-signals.pdf", at: done, paras: parse(DRAFT), findings: FINDINGS, stats: STATS, refsChecked: 4, refsTotal: 4 }} sample pick={pick} onPick={setPick} />}
        {!done && !busy && <Idle key="idle" />}
      </AnimatePresence>
    </div>
  );
}

function Result({ data, sample = false, pick, onPick }: { data: IntegrityResult; sample?: boolean; pick: string | null; onPick: (id: string | null) => void }) {
  const { at, paras, stats } = data;
  const FINDINGS = data.findings;
  // A repeated phrase is one thing to look at, however many times it appears.
  const issues = useMemo(() => {
    const notes = new Set<string>();
    return Object.values(FINDINGS)
      .filter((f) => f.severity !== "fine" && !(f.kind === "repeat" && (notes.has(f.note) || !notes.add(f.note))))
      .sort((a, b) => ["high", "medium", "low"].indexOf(a.severity) - ["high", "medium", "low"].indexOf(b.severity));
  }, [FINDINGS]);
  const picked = pick ? FINDINGS[pick] : null;
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.4, ease: EASE }} className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <article className="min-w-0 rounded-2xl border border-line bg-surface shadow-card">
        <header className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
          <FileText className="size-4 text-ink-3" />
          <span className="min-w-0 truncate text-[12.5px] font-medium text-ink">{data.name}</span>
          <span className="text-[11px] text-ink-3">
            checked <RelativeTime date={at} />
          </span>
          {sample ? <span className="rounded bg-sunken px-1.5 py-0.5 text-[10px] text-ink-3">Sample</span> : <span className="text-[11px] text-ink-3">· {data.refsChecked} of {data.refsTotal} references checked</span>}
        </header>
        <div className="px-4 py-4 sm:px-6 sm:py-5">
          {paras.map((pieces, i) => {
            const Tag = i === 0 ? "h3" : "p";
            return (
              <Tag key={i} className={cn(i === 0 ? "mb-3 text-[16px] font-semibold tracking-tight text-ink" : "mb-3 text-[13.5px] leading-[1.85] text-ink-2")}>
                {pieces.map((p, j) =>
                  typeof p === "string" ? (
                    <Fragment key={j}>{p}</Fragment>
                  ) : (
                    // A span, not a button: a button can't wrap across lines inside a paragraph.
                    <span
                      key={j}
                      role="button"
                      tabIndex={0}
                      onClick={() => onPick(pick === p.id ? null : p.id)}
                      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onPick(pick === p.id ? null : p.id))}
                      aria-pressed={pick === p.id}
                      title={FINDINGS[p.id].title}
                      className={cn("cursor-pointer rounded-sm px-0.5 outline-none transition-[box-shadow] [box-decoration-break:clone] hover:ring-1 hover:ring-ink/20 focus-visible:ring-2 focus-visible:ring-ring/50", MARK[FINDINGS[p.id].kind], pick === p.id && "ring-2 ring-ink/40")}
                    >
                      {p.text}
                    </span>
                  ),
                )}
              </Tag>
            );
          })}
        </div>
        <AnimatePresence mode="wait">
          {picked && (
            <motion.div key={picked.id} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.25, ease: EASE }} className="overflow-hidden border-t border-line">
              <div className="flex items-start gap-2.5 bg-paper px-4 py-3 sm:px-5">
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", SEVERITY[picked.severity])} />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-ink">{picked.title}</p>
                  <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-2">{picked.note}</p>
                </div>
                <Button size="icon-xs" variant="ghost" aria-label="Close the note" onClick={() => onPick(null)}>
                  <X />
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <footer className="flex flex-wrap gap-x-4 gap-y-1.5 border-t border-line px-4 py-2.5 text-[11px] text-ink-3 sm:px-5">
          <Legend cls={MARK["ref-ok"]}>reference fine</Legend>
          <Legend cls={MARK["ref-retracted"]}>retracted</Legend>
          <Legend cls={MARK["ref-missing"]}>not found</Legend>
          <Legend cls={MARK.repeat}>repeated</Legend>
          <Legend cls={MARK.long}>long sentence</Legend>
          <Legend cls={MARK.risk}>risky site</Legend>
        </footer>
      </article>

      <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-4 lg:self-start">
        <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
          <p className="flex items-baseline gap-1.5">
            <NumberRoll value={issues.length} from={0} className="num text-3xl font-semibold tracking-tight text-ink" />
            <span className="text-[13px] text-ink-2">{issues.length === 1 ? "thing" : "things"} to look at</span>
          </p>
          {issues.length === 0 && <p className="mt-1 text-[12.5px] text-ok">Nothing stands out. Every reference resolved and the wording reads cleanly.</p>}
          <ul className="mt-3 flex max-h-[50vh] flex-col gap-1 overflow-y-auto">
            {issues.map((f) => (
              <li key={f.id}>
                <button type="button" onClick={() => onPick(f.id)} className={cn("flex w-full items-start gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-paper", pick === f.id && "bg-paper")}>
                  <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", SEVERITY[f.severity])} />
                  <span className="min-w-0 flex-1 text-[12.5px] text-ink">{f.title}</span>
                  {f.kind === "repeat" ? <Repeat2 className="mt-0.5 size-3.5 text-ink-3" /> : f.kind === "risk" ? <ShieldAlert className="mt-0.5 size-3.5 text-ink-3" /> : null}
                </button>
              </li>
            ))}
          </ul>
          <Button size="sm" variant="outline" className="mt-3 w-full" render={<Link to="/$space/$page" params={{ space: "research", page: "cite" }} />}>
            Fix the references in Citation audit <ArrowRight />
          </Button>
        </section>
        <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
          <h3 className="text-[13px] font-semibold text-ink">The text in numbers</h3>
          <dl className="mt-2.5 grid grid-cols-2 gap-2">
            {stats.map((s) => (
              <div key={s.label} className="rounded-lg bg-paper px-2.5 py-2">
                <dt className="text-[10.5px] text-ink-3">{s.label}</dt>
                <dd className="num text-[17px] font-semibold text-ink">{s.value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2.5 flex gap-1.5 text-[11px] leading-snug text-ink-3">
            <Info className="mt-px size-3 shrink-0" /> Not a similarity score: this check never sends your text to compare with other people's.
          </p>
        </section>
      </aside>
    </motion.div>
  );
}

/** With real data: your Vault's drafts, a live progress line while it runs, then the same reader. */
function RealIntegrity() {
  const vault = useRealVault();
  const account = useAccount();
  const token = useTokenGetter();
  const [running, setRunning] = useState<string | null>(null);
  const [step, setStep] = useState("");
  const job = useResearchJob("integrity");
  const [result, setResult] = useState<IntegrityResult | null>(job.result ?? null);
  const [pick, setPick] = useState<string | null>(null);
  const docs = (vault.data?.documents ?? []).filter((d) => /\.(pdf|docx|txt|md|tex)$/i.test(d.name));
  const run = async (d: { id: string; name: string }) => {
    setRunning(d.id);
    setResult(null);
    setPick(null);
    const task = job.start(d.name,"Opening document");
    try {
      const r = await runIntegrity(d, await token(), (stage,progress)=>{setStep(stage);task.stage(stage,progress)}, account.gold);
      task.finish(r, "Review findings");
      setResult(r);
      const n = Object.values(r.findings).filter((f) => f.severity !== "fine").length;
      toast.success("Integrity check finished", { description: `${d.name}: ${n ? `${n} things to look at` : "nothing stands out"}.` });
    } catch (e) {
      task.fail();
      toast.error("The check didn't finish", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setRunning(null);
    }
  };
  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-[15px] font-semibold tracking-tight text-ink">Check a draft</h2>
          <InfoTip>It checks your references, the sites you cite and your own wording. It doesn't compare your text with other people's work.</InfoTip>
          <span className="ml-auto text-[11px] text-ink-3">From your Research Vault</span>
        </div>
        {vault.isLoading ? (
          <div className="mt-3 h-16 animate-pulse rounded-xl bg-sunken" />
        ) : docs.length === 0 ? (
          <div className="mt-3">
            <EmptyState scene="inbox" title="No drafts in your Vault yet" description="Add the draft you are about to send (PDF, Word or text). The check reads its references, the sites it cites and its own wording." />
            <Button size="sm" variant="outline" className="mx-auto mt-2 flex" render={<Link to="/$space/$page" params={{ space: "research", page: "vault" }} />}>
              Open your Vault <ArrowRight />
            </Button>
          </div>
        ) : (
          <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {docs.slice(0, 12).map((d) => (
              <li key={d.id}>
                <button type="button" disabled={Boolean(running)} onClick={() => void run(d)} aria-pressed={result?.name === d.name} className={cn("flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors hover:border-line-strong disabled:opacity-60", result?.name === d.name || running === d.id ? "border-ink bg-paper" : "border-line")}>
                  <FileText className="size-4 shrink-0 text-ink-3" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] font-medium text-ink">{d.name}</span>
                    <span className="block text-[10.5px] text-ink-3">{d.size > 1048576 ? `${(d.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(d.size / 1024))} KB`}</span>
                  </span>
                  {running === d.id ? <Loader2 className="size-4 animate-spin text-ink-3" /> : result?.name === d.name ? <Check className="size-4 text-ok" /> : null}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <AnimatePresence mode="wait">
        {running && (
          <motion.p key="busy" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-2.5 rounded-2xl border border-line bg-surface p-4 text-[13px] text-ink-2 shadow-card" aria-live="polite">
            <Loader2 className="size-4 animate-spin" /> {step || "Starting"}…
          </motion.p>
        )}
        {result && !running && (
          <motion.div key="result" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col gap-4">
            {result.partial && (
              <p className="rounded-2xl bg-brand-wash/70 px-4 py-3 text-[12.5px] leading-relaxed text-ink">
                On Free, the check reads the first part of a paper. <b>Gold</b> checks the whole paper and every reference.{" "}
                <button type="button" onClick={() => openGold("The full-paper check")} className="font-medium underline underline-offset-2">
                  Get Gold
                </button>
              </p>
            )}
            <Result data={result} pick={pick} onPick={setPick} />
          </motion.div>
        )}
        {!result && !running && <Idle key="idle" />}
      </AnimatePresence>
    </div>
  );
}

function Legend({ cls, children }: { cls: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn("rounded-sm px-1 text-ink-2", cls)}>Aa</span>
      {children}
    </span>
  );
}

/** Before a draft is picked: what the check looks at, and what it doesn't. */
function Idle() {
  const items = [
    { t: "Every reference", d: "Looked up in Crossref and OpenAlex, and against Retraction Watch." },
    { t: "Sites you cite", d: "Matched against the risk list the conference check keeps." },
    { t: "Your own wording", d: "Phrases you repeat, and sentences too long to follow." },
    { t: "What it doesn't do", d: "Compare your text with other people's. Nothing leaves for that." },
  ];
  return (
    <motion.ul initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {items.map((x, i) => (
        <motion.li key={x.t} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05, duration: 0.35, ease: EASE }} className={cn("rounded-2xl border bg-surface p-4 shadow-card", i === 3 ? "border-dashed border-line-strong" : "border-line")}>
          <p className="text-[13px] font-semibold text-ink">{x.t}</p>
          <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">{x.d}</p>
        </motion.li>
      ))}
    </motion.ul>
  );
}
