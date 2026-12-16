/**
 * Small drawings for an update's highlights, made of the real thing's
 * parts rather than stock art: the source marks the Vault imports from, a
 * week of credit bars, the gold foil of the invite card.
 */
import { Link2, Radio, ShieldCheck, Star } from "lucide-react";
import { SourceTile } from "@/widgets/sources";
import { AiMark } from "@/components/brand/ai-mark";
import { BRAND_ICONS } from "@/widgets/brand-icons.generated";
import { cn } from "@/lib/utils";
import type { Highlight } from "./releases";

const BARS = [[40, 30, 20], [105, 20, 25], [120, 40, 20], [40, 30, 25], [60, 30, 30], [50, 25, 20], [45, 15, 10]];

const BG = "bg-[radial-gradient(120%_90%_at_50%_0%,var(--surface),var(--sunken))]";

export function HighlightArt({ art, className }: { art: Highlight["art"]; className?: string }) {
  if (art === "ask")
    return (
      <div className={cn("relative grid place-items-center overflow-hidden px-6", BG, className)}>
        <div className="sv-float w-full max-w-[230px] rounded-xl border border-line bg-surface p-2.5 shadow-sm">
          <div className="flex items-center gap-2">
            <span className="grid size-9 place-items-center rounded-full border-[3px] border-ok/80 text-ok">
              <ShieldCheck className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="flex items-center gap-1 text-[10.5px] font-semibold text-ink">
                <ShieldCheck className="size-3 text-ok" /> Verified by ScholarVault
              </p>
              <p className="text-[9.5px] text-ink-3">and how its reviewers rate it</p>
            </div>
          </div>
        </div>
        <span className="absolute top-3 left-4 grid size-8 place-items-center rounded-xl bg-surface shadow-sm text-ink-2">
          <AiMark className="size-4" active />
        </span>
      </div>
    );
  if (art === "voice")
    return (
      <div className={cn("flex flex-col items-center justify-center gap-3 overflow-hidden", BG, className)}>
        <div className="flex h-10 items-center gap-[3px]">
          {[10, 22, 34, 18, 40, 26, 14, 30, 20, 36, 16, 24].map((h, i) => (
            <span key={i} className="sv-float w-1.5 rounded-full bg-ink/70" style={{ height: h, animationDelay: `${i * 0.12}s` }} />
          ))}
        </div>
        <div className="flex gap-1.5">
          {["हिन्दी", "தமிழ்", "తెలుగు", "বাংলা"].map((l) => (
            <span key={l} className="rounded-full bg-surface px-2 py-0.5 text-[10.5px] text-ink-2 shadow-sm">
              {l}
            </span>
          ))}
        </div>
      </div>
    );
  if (art === "rate")
    return (
      <div className={cn("flex flex-col items-center justify-center gap-2 overflow-hidden px-6", BG, className)}>
        <p className="text-[10.5px] font-medium text-ink-2">Were the reviews taken seriously?</p>
        <div className="grid w-full max-w-[230px] grid-cols-5 gap-1">
          {["Ignored", "Barely", "Mostly", "Yes", "Rigorously"].map((w, i) => (
            <span key={w} className={cn("rounded-md border px-0.5 py-1 text-center text-[8.5px] leading-tight", i === 3 ? "border-ink bg-ink text-paper" : "border-line bg-surface text-ink-3")}>
              <span className="block text-[10px] font-semibold">{i + 1}</span>
              {w}
            </span>
          ))}
        </div>
        <p className="flex items-center gap-1 text-[10px] text-ink-3">
          <Star className="size-3 fill-current text-brand" /> Shown from 5 ratings
        </p>
      </div>
    );
  if (art === "stage")
    return (
      <div className={cn("grid place-items-center overflow-hidden", BG, className)}>
        <div className="flex gap-2.5">
          {[0, 1, 2].map((i) => (
            <span key={i} className="sv-float grid size-11 place-items-center rounded-xl border border-line bg-white shadow-sm" style={{ animationDelay: `${i * 0.4}s` }}>
              {i === 0 ? <svg aria-hidden viewBox={BRAND_ICONS.realtime.viewBox} className="size-6" dangerouslySetInnerHTML={{ __html: BRAND_ICONS.realtime.body }} /> : i === 1 ? <Radio className="size-5 text-[#1f2430]" /> : <Link2 className="size-5 text-[#1f2430]" />}
            </span>
          ))}
        </div>
      </div>
    );
  if (art === "money")
    return (
      <div className={cn("grid place-items-center overflow-hidden px-6", BG, className)}>
        <div className="sv-float relative grid w-full max-w-[230px] grid-cols-[70px_1fr] overflow-hidden rounded-xl border border-line bg-surface shadow-sm">
          <span className="flex items-center bg-paper px-2 py-2.5 text-[14px] font-semibold text-ink">
            ₹ <span className="ml-1 h-2 w-9 rounded-full bg-ink/15" />
          </span>
          <span className="absolute top-0 bottom-0 left-[70px] border-l border-dashed border-line-strong" />
          <span className="px-2.5 py-2">
            <span className="block text-[10.5px] font-medium text-ink">A payment link</span>
            <span className="mt-1 block h-1 overflow-hidden rounded-full bg-sunken">
              <span className="block h-full w-2/3 rounded-full bg-ok" />
            </span>
          </span>
        </div>
      </div>
    );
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
