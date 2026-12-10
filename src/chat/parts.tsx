/**
 * Generative UI: one component per tool result. The model calls a tool, the
 * Worker runs it, and the client renders its output with the component
 * registered for that tool, not as a paragraph. The part shapes follow
 * the AI SDK's UIMessage parts (type "tool-<name>", state, input, output),
 * so the live model can replace the scripted preview without new components.
 */
import { useState } from "react";
import { AlertTriangle, BookmarkPlus, Check, CircleDashed, Copy, ExternalLink, FileText, Quote, ShieldCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Ring, STANCE, Source, SplitBar, VerdictPill, type Stance, type Verdict } from "@/widgets/kit";

/* ── Types: what each tool returns ────────────────────────── */

export interface Paper {
  title: string;
  authors: string;
  venue: string;
  year: number;
  doi?: string;
  stance?: Stance;
  finding: string;
  openAccess?: boolean;
}

export interface ClaimResult {
  claim: string;
  counts: Record<Exclude<Stance, "mentioning">, number>;
  summary: string;
}

export interface CitationRow {
  n: number;
  text: string;
  state: "ok" | "mismatch" | "retracted" | "missing";
  note?: string;
}

export interface VenueResult {
  name: string;
  domain: string;
  verdict: Verdict;
  score: number;
  checks: { id: string; label: string; state: "pass" | "warn" | "fail" | "skip"; evidence: string }[];
}

export type ToolPart =
  | { type: "tool-searchPapers"; state: ToolState; input: { query: string }; output?: { papers: Paper[]; total: number } }
  | { type: "tool-checkClaim"; state: ToolState; input: { claim: string }; output?: ClaimResult }
  | { type: "tool-verifyCitations"; state: ToolState; input: { document: string }; output?: { rows: CitationRow[] } }
  | { type: "tool-verifyConference"; state: ToolState; input: { url: string }; output?: VenueResult };

export type ToolState = "input-streaming" | "input-available" | "output-available" | "output-error";

/* ── Paper results ────────────────────────────────────────── */

export function PaperResults({ papers, total, query }: { papers: Paper[]; total: number; query: string }) {
  const [saved, setSaved] = useState<Record<string, boolean>>({});
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
        <FileText className="size-4 text-ink-3" />
        <p className="text-[13px] font-semibold text-ink">Papers</p>
        <p className="truncate text-xs text-ink-3">
          {papers.length} of {total} for “{query}”
        </p>
        <Button size="xs" variant="ghost" className="ml-auto">
          Open as table
        </Button>
      </div>
      <ul className="divide-y divide-line">
        {papers.map((p, i) => {
          const s = p.stance ? STANCE[p.stance] : null;
          return (
            <li key={p.title} className="group flex gap-3 px-4 py-3">
              <span className="num mt-0.5 w-4 shrink-0 text-xs font-medium text-ink-3">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-medium leading-snug text-ink">{p.title}</p>
                <p className="mt-0.5 text-xs text-ink-3">
                  {p.authors} · {p.venue} · {p.year}
                  {p.openAccess && <span className="text-ok"> · open access</span>}
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-2">{p.finding}</p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {s && <span className={cn("inline-flex h-5 items-center rounded-md px-1.5 text-[11px] font-medium", s.wash, s.text)}>{s.label}</span>}
                  {p.doi && <Source>doi:{p.doi}</Source>}
                </div>
              </div>
              <div className="flex shrink-0 flex-col gap-1 opacity-60 transition-opacity group-hover:opacity-100">
                <button
                  type="button"
                  onClick={() => setSaved((v) => ({ ...v, [p.title]: !v[p.title] }))}
                  aria-label="Save to library"
                  className={cn("grid size-7 place-items-center rounded-md hover:bg-sunken", saved[p.title] ? "text-brand" : "text-ink-3")}
                >
                  {saved[p.title] ? <Check className="size-4" /> : <BookmarkPlus className="size-4" />}
                </button>
                <button type="button" aria-label="Copy citation" className="grid size-7 place-items-center rounded-md text-ink-3 hover:bg-sunken">
                  <Quote className="size-4" />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ── Claim meter (Consensus-style, with honest counts) ────── */

export function ClaimMeter({ result }: { result: ClaimResult }) {
  const total = result.counts.supporting + result.counts.mixed + result.counts.contrasting;
  const rows: Exclude<Stance, "mentioning">[] = ["supporting", "mixed", "contrasting"];
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <p className="text-[11px] font-medium uppercase tracking-wider text-ink-3">Claim check</p>
      <p className="mt-1 text-[15px] font-semibold leading-snug text-ink">“{result.claim}”</p>
      <SplitBar className="mt-4 h-2.5" parts={rows.map((r) => ({ value: result.counts[r], className: STANCE[r].bar, label: STANCE[r].label }))} />
      <div className="mt-3 grid grid-cols-3 gap-2">
        {rows.map((r) => (
          <div key={r} className="rounded-lg bg-sunken/70 px-3 py-2">
            <p className={cn("num text-lg font-semibold", STANCE[r].text)}>{result.counts[r]}</p>
            <p className="text-[11px] text-ink-3">{STANCE[r].label}</p>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs leading-relaxed text-ink-2">{result.summary}</p>
      <p className="mt-2">
        <Source>{total} papers read in full or by abstract · stance by citation context</Source>
      </p>
    </div>
  );
}

/* ── Citation audit ───────────────────────────────────────── */

const CITE_STATE = {
  ok: { icon: Check, cls: "text-ok bg-ok-wash", label: "Resolved" },
  mismatch: { icon: AlertTriangle, cls: "text-warn bg-warn-wash", label: "Mismatch" },
  retracted: { icon: X, cls: "text-bad bg-bad-wash", label: "Retracted" },
  missing: { icon: CircleDashed, cls: "text-ink-2 bg-sunken", label: "Not found" },
};

export function CitationAudit({ rows }: { rows: CitationRow[] }) {
  const [filter, setFilter] = useState<"all" | "issues">("issues");
  const shown = filter === "all" ? rows : rows.filter((r) => r.state !== "ok");
  const count = (s: CitationRow["state"]) => rows.filter((r) => r.state === s).length;
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
        <div>
          <p className="text-[13px] font-semibold text-ink">Citation audit</p>
          <p className="text-xs text-ink-3">{rows.length} references · Crossref, OpenAlex, Retraction Watch</p>
        </div>
        <div className="ml-auto flex rounded-lg bg-sunken p-0.5 text-xs">
          {(["issues", "all"] as const).map((f) => (
            <button key={f} type="button" onClick={() => setFilter(f)} className={cn("rounded-md px-2.5 py-1 font-medium", filter === f ? "bg-surface text-ink shadow-card" : "text-ink-3")}>
              {f === "issues" ? `Issues ${rows.length - count("ok")}` : `All ${rows.length}`}
            </button>
          ))}
        </div>
      </div>
      <SplitBar
        className="h-1 rounded-none"
        parts={[
          { value: count("ok"), className: "bg-ok", label: "Resolved" },
          { value: count("mismatch"), className: "bg-warn", label: "Mismatch" },
          { value: count("retracted"), className: "bg-bad", label: "Retracted" },
          { value: count("missing"), className: "bg-ink-3", label: "Not found" },
        ]}
      />
      <ul className="divide-y divide-line">
        {shown.map((r) => {
          const s = CITE_STATE[r.state];
          const Icon = s.icon;
          return (
            <li key={r.n} className="flex gap-3 px-4 py-2.5">
              <span className="num mt-0.5 w-6 shrink-0 font-mono text-xs text-ink-3">[{r.n}]</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] text-ink">{r.text}</p>
                {r.note && <p className="text-xs text-ink-3">{r.note}</p>}
              </div>
              <span className={cn("inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-[11px] font-medium", s.cls)}>
                <Icon className="size-3" />
                {s.label}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="flex gap-2 border-t border-line px-4 py-2.5">
        <Button size="sm">Fix with suggestions</Button>
        <Button size="sm" variant="ghost">
          <Copy /> Copy report
        </Button>
      </div>
    </div>
  );
}

/* ── Conference verdict ───────────────────────────────────── */

const CHECK_STATE = {
  pass: { cls: "text-ok", icon: Check },
  warn: { cls: "text-warn", icon: AlertTriangle },
  fail: { cls: "text-bad", icon: X },
  skip: { cls: "text-ink-3", icon: CircleDashed },
};

export function ConferenceVerdict({ result }: { result: VenueResult }) {
  const [open, setOpen] = useState(false);
  const issues = result.checks.filter((c) => c.state === "warn" || c.state === "fail");
  const shown = open ? result.checks : issues;
  const tone = result.verdict === "verified" ? "ok" : result.verdict === "risk" ? "bad" : "warn";
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className="flex items-center gap-4 p-4">
        <Ring value={Math.round(result.score * 100)} tone={tone} size={60}>
          <span className="num text-[13px] font-semibold text-ink">{result.score.toFixed(2)}</span>
        </Ring>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-ink-3" />
            <p className="truncate text-[15px] font-semibold text-ink">{result.name}</p>
          </div>
          <p className="truncate font-mono text-xs text-ink-3">{result.domain}</p>
          <div className="mt-1.5 flex items-center gap-2">
            <VerdictPill verdict={result.verdict} />
            <span className="text-xs text-ink-3">weighted risk, 0 safe to 1 high</span>
          </div>
        </div>
      </div>
      <div className="flex gap-1 px-4">
        {result.checks.map((c) => (
          <span key={c.id} title={`${c.id} ${c.label}`} className={cn("h-1.5 flex-1 rounded-full", { pass: "bg-ok", warn: "bg-warn", fail: "bg-bad", skip: "bg-line-strong" }[c.state])} />
        ))}
      </div>
      <ul className="mt-3 divide-y divide-line border-t border-line">
        {shown.map((c) => {
          const s = CHECK_STATE[c.state];
          const Icon = s.icon;
          return (
            <li key={c.id} className="flex gap-3 px-4 py-2.5">
              <Icon className={cn("mt-0.5 size-4 shrink-0", s.cls)} />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-medium text-ink">
                  <span className="font-mono text-ink-3">{c.id}</span> {c.label}
                </p>
                <p className="text-xs text-ink-3">{c.evidence}</p>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="flex gap-2 border-t border-line px-4 py-2.5">
        <Button size="sm" variant="outline" onClick={() => setOpen((v) => !v)}>
          {open ? "Show issues only" : `Show all ${result.checks.length} checks`}
        </Button>
        <Button size="sm" variant="ghost">
          <ExternalLink /> Verification seal
        </Button>
      </div>
    </div>
  );
}

/* ── Registry: tool name → component ──────────────────────── */

export function renderToolOutput(part: ToolPart) {
  if (part.state !== "output-available" || !part.output) return null;
  switch (part.type) {
    case "tool-searchPapers":
      return <PaperResults papers={part.output.papers} total={part.output.total} query={part.input.query} />;
    case "tool-checkClaim":
      return <ClaimMeter result={part.output} />;
    case "tool-verifyCitations":
      return <CitationAudit rows={part.output.rows} />;
    case "tool-verifyConference":
      return <ConferenceVerdict result={part.output} />;
  }
}

export const TOOL_LABEL: Record<ToolPart["type"], string> = {
  "tool-searchPapers": "Search papers",
  "tool-checkClaim": "Check claim",
  "tool-verifyCitations": "Verify citations",
  "tool-verifyConference": "Verify conference",
};
