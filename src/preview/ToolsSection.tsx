/**
 * The tools, each as the entry card it will have in the app: what it does,
 * what changes from the current version, and what it runs on.
 */
import type { ReactNode } from "react";
import { GraduationCap, Layers, MessagesSquare, Network, PenLine, Quote, ScanSearch, ShieldCheck, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tag } from "@/widgets/kit";

const TOOLS: { name: string; icon: ReactNode; does: string; change: string; runs: string; status: "new" | "rebuilt" | "kept" }[] = [
  { name: "Research chat", icon: <MessagesSquare />, does: "Answers from papers, with tool results shown as cards, meters and verdicts.", change: "Generative UI. Every claim carries a citation chip; claim checks count supporting, mixed and contrasting papers.", runs: "AI SDK · OpenAlex · Semantic Scholar", status: "rebuilt" },
  { name: "Citation Audit", icon: <Quote />, does: "Checks that every reference exists, matches, and is not retracted.", change: "Was citation stance only. Now resolves each reference and flags retractions, mismatches and missing records.", runs: "Crossref · OpenAlex · Retraction Watch", status: "rebuilt" },
  { name: "Integrity Check", icon: <ScanSearch />, does: "References, retracted work, cited sites and phrasing repeated inside the draft, before you submit.", change: "Findings marked on the draft itself. Reads your draft only; it does not compare your text with other people's work.", runs: "Crossref · OpenAlex · the risk list", status: "rebuilt" },
  { name: "Venue Check", icon: <ShieldCheck />, does: "Eleven checks on a conference or journal, with the evidence for each.", change: "Evidence rows and a weighted score in place of a bare label; shareable seal.", runs: "SCVS engine v4 · RDAP · Scopus · UGC-CARE", status: "kept" },
  { name: "Manuscript Studio", icon: <Layers />, does: "Outline, literature, sections, refinement and verification, to a LaTeX paper.", change: "The pipeline stays. Adds a live stage view and an editable draft.", runs: "Existing pipeline · OpenAlex", status: "kept" },
  { name: "Citation Map", icon: <Network />, does: "Who cites what around a paper or a topic.", change: "Co-citation and coupling strength, not raw links only.", runs: "OpenAlex graph", status: "rebuilt" },
  { name: "Abstract Polish", icon: <PenLine />, does: "Tightens an abstract to the venue's limit and tone.", change: "Edits shown as a diff you accept line by line.", runs: "AI SDK", status: "rebuilt" },
  { name: "PBAS Tracker", icon: <GraduationCap />, does: "API score by category, and the gap to the next stage.", change: "Built from your records instead of typed-in numbers.", runs: "UGC Regulations · OpenAlex · ORCID", status: "rebuilt" },
  { name: "Academic CV", icon: <UserRound />, does: "A CV from your verified record.", change: "Pulls from ORCID and OpenAlex; exports to PDF and LaTeX.", runs: "ORCID · OpenAlex", status: "kept" },
];

const STATUS = { new: "bg-info-wash text-info", rebuilt: "bg-brand-wash text-brand-ink", kept: "bg-ok-wash text-ok" };

export function ToolsSection() {
  return (
    <section>
      <div className="mb-6 max-w-2xl">
        <h2 className="text-xl font-semibold tracking-tight text-ink">Tools</h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-2">The existing tools, kept where they are strong and rebuilt where the method was thin. Each card is the tool's entry point in the app.</p>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {TOOLS.map((t) => (
          <article key={t.name} className="group flex flex-col rounded-xl border border-line bg-surface p-5 shadow-card transition-colors hover:border-line-strong">
            <div className="flex items-center gap-3">
              <span className="grid size-9 place-items-center rounded-lg bg-sunken text-ink-2 transition-colors group-hover:bg-brand-wash group-hover:text-brand [&_svg]:size-[18px]">{t.icon}</span>
              <p className="text-[15px] font-semibold text-ink">{t.name}</p>
              <Tag className={`ml-auto ${STATUS[t.status]}`}>{t.status}</Tag>
            </div>
            <p className="mt-3 text-sm text-ink-2">{t.does}</p>
            <p className="mt-3 border-l-2 border-brand pl-3 text-xs leading-relaxed text-ink-2">{t.change}</p>
            <p className="mt-auto pt-4 font-mono text-[11px] text-ink-3">{t.runs}</p>
            <Button size="sm" variant="outline" className="mt-3 self-start">
              Open
            </Button>
          </article>
        ))}
      </div>
    </section>
  );
}
