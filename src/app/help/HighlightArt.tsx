/**
 * Small drawings for an update's highlights, made of the real thing's
 * parts rather than stock art: the source marks the Vault imports from, a
 * week of credit bars, the gold foil of the invite card.
 */
import { SourceTile } from "@/widgets/sources";
import { cn } from "@/lib/utils";
import type { Highlight } from "./releases";

const BARS = [[40, 30, 20], [105, 20, 25], [120, 40, 20], [40, 30, 25], [60, 30, 30], [50, 25, 20], [45, 15, 10]];

export function HighlightArt({ art, className }: { art: Highlight["art"]; className?: string }) {
  if (art === "sources")
    return (
      <div className={cn("relative grid place-items-center overflow-hidden bg-[radial-gradient(120%_90%_at_50%_0%,var(--surface),var(--sunken))]", className)}>
        <div className="grid grid-cols-3 gap-2.5">
          {(["orcid", "scholar", "arxiv", "researchgate", "zotero", "crossref"] as const).map((id, i) => (
            <span key={id} className="sv-float" style={{ animationDelay: `${i * 0.35}s` }}>
              <SourceTile id={id} size="lg" className="shadow-sm" />
            </span>
          ))}
        </div>
      </div>
    );
  if (art === "credits") {
    const max = Math.max(...BARS.map((b) => b[0] + b[1] + b[2]));
    return (
      <div className={cn("flex items-end justify-center gap-2 overflow-hidden bg-[radial-gradient(120%_90%_at_50%_0%,var(--surface),var(--sunken))] px-8 pb-5 pt-6", className)}>
        {BARS.map((b, i) => (
          <span key={i} className="flex w-5 flex-col-reverse gap-[2px]" style={{ height: `${((b[0] + b[1] + b[2]) / max) * 100}%` }}>
            {b.map((v, k) => (
              <span key={k} className={cn("rounded-[3px]", k === 0 ? "bg-ink" : k === 1 ? "bg-ink/55" : "bg-ink/25")} style={{ flexGrow: v }} />
            ))}
          </span>
        ))}
      </div>
    );
  }
  return (
    <div className={cn("grid place-items-center overflow-hidden bg-[#1b1a17] px-6", className)}>
      <div className="relative w-full max-w-[230px] overflow-hidden rounded-xl bg-[linear-gradient(135deg,#b8892d,#f1d27a_40%,#c99a3b_60%,#f6e3a1)] px-4 py-3 text-center shadow-[0_10px_24px_-12px_rgba(0,0,0,.6)]">
        <span className="sv-foil-shine absolute inset-0" aria-hidden />
        <p className="relative text-[9px] font-medium uppercase tracking-[.18em] text-[#5b4413]/70">Scratch for your code</p>
        <p className="relative mt-1 font-mono text-[17px] font-semibold tracking-[.1em] text-[#3d2d0b]">SV-••••••••</p>
      </div>
    </div>
  );
}
