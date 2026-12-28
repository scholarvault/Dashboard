/**
 * Small drawings for an update's highlights, made of the real thing's
 * parts rather than stock art: the source marks the Vault imports from, a
 * week of credit bars, the gold foil of the invite card.
 */
import { Bookmark, CheckCircle2, FileText, Link2, Mail, PlayCircle, Radio, ShieldCheck, Star } from "lucide-react";
import { SourceTile } from "@/widgets/sources";
import { AiMark } from "@/components/brand/ai-mark";
import { BRAND_ICONS } from "@/widgets/brand-icons.generated";
import { cn } from "@/lib/utils";
import type { Highlight } from "./releases";

const BARS = [[40, 30, 20], [105, 20, 25], [120, 40, 20], [40, 30, 25], [60, 30, 30], [50, 25, 20], [45, 15, 10]];

const BG = "bg-[radial-gradient(120%_90%_at_50%_0%,var(--surface),var(--sunken))]";

export function HighlightArt({ art, className }: { art: Highlight["art"]; className?: string }) {
  if (art === "abstract") return <div aria-hidden className={cn("grid place-items-center",BG,className)}>
    <div className="w-56 max-w-full rounded-xl border border-line bg-surface p-3 text-xs shadow-sm">
      <div className="flex items-center gap-2 font-medium"><FileText className="size-4"/> Abstract.docx <CheckCircle2 className="ml-auto size-4 text-green-600"/></div>
      <div className="mt-3 flex items-center gap-2 border-t border-line pt-2"><Mail className="size-4"/>Email for decisions</div>
      <div className="mt-2 text-ink-2">+ Add another contact (optional)</div>
    </div>
  </div>;
  if (art === "cv") return <div aria-hidden className={cn("flex items-center justify-center overflow-hidden", BG, className)}>
    {["#745329","#195350","#445486"].map((color,i)=><div key={color} style={{color,rotate:(i-1)*9+"deg",zIndex:i===1?1:0}} className="-mx-1 h-28 w-20 rounded border border-black/10 bg-white p-2 shadow-lg">
      <div className="mb-2 h-4 w-4 rounded-full" style={{background:color}}/>
      <p className="text-[8px] font-bold">A. Rao</p>
      {["Education","Publications"].map(s=><div key={s} className="mt-1 border-t border-current text-[6px]">{s}<div className="my-1 h-0.5 bg-stone-300"/><div className="h-0.5 w-2/3 bg-stone-300"/></div>)}
    </div>)}
  </div>;
  if (art === "display") return <div aria-hidden className={cn("grid place-items-center",BG,className)}>
    <div className="rounded-2xl border border-white/20 bg-black p-4 text-white"><p className="mb-3 text-xs font-medium">OLED black</p>
      <div className="flex gap-2">{["#e0a145","#00f2f5","#5ee4b6","#80baff","#bf9fff","#ff92b4"].map(color=><span key={color} style={{background:color}} className="size-5 rounded-full"/>)}</div>
    </div>
  </div>;
  if (art === "explorer" || art === "stories") {
    const explore = art === "explorer";
    return (
      <div aria-hidden className={cn("grid place-items-center overflow-hidden px-4", BG, className)}>
        <div className="w-full max-w-64 rounded-xl border border-line bg-surface p-2 shadow-card">
          <div className="mb-2 flex items-center gap-2 text-[10px] font-medium">
            <span className="rounded-full bg-ink px-2 py-1 text-paper">{explore ? "Explore" : "For you"}</span>
            {explore ? "India　 Online　 Closing soon" : "Research　 AI　 Funding"}
          </div>
          <div className="relative overflow-hidden rounded-lg bg-black">
            <img alt="" src={explore ? "/stories/compute.webp" : "/stories/research.webp"} className="h-20 w-full object-cover opacity-75" />
            <Bookmark className="absolute right-2 top-2 size-4 fill-white text-white" />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black to-transparent px-2 pb-2 pt-4 text-xs font-semibold text-white">
              {explore ? "SVACS 2027 · Online" : "From preprint to published paper"}
            </div>
          </div>
        </div>
      </div>
    );
  }
  if (art === "guide" || art === "checks" || art === "individuals" || art === "desk") {
    const [Icon, title, line, status] = ({
      guide: [PlayCircle, "ScholarVault Docs", "Ask AI examples", "Research guides"],
      checks: [ShieldCheck, "Saved check", "Indexing claim", "Needs review"],
      individuals: [Mail, "Individuals", "Selected recipients", "2 people"],
      desk: [FileText, "Assigned paper", "Conflict declaration", "Complete"],
    } as const)[art];
    return (
      <div aria-hidden className={cn("grid place-items-center px-4", BG, className)}>
        <div className="w-full max-w-64 rounded-xl border border-line bg-surface p-3 shadow-card">
          <div className="flex items-center gap-2 text-sm font-semibold"><Icon className="size-5 text-brand" />{title}</div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-1 border-t border-line pt-2 text-[11px]">
            {line}<span className="inline-flex items-center gap-1 rounded-full bg-sunken px-2 py-1">{art === "desk" && <CheckCircle2 className="size-3 text-ok" />}{status}</span>
          </div>
          {art === "guide" && <div className="mt-2 h-1 rounded-full bg-sunken"><div className="h-full w-[53%] rounded-full bg-brand" /></div>}
        </div>
      </div>
    );
  }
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
            <span className="block text-[10.5px] font-medium text-ink">Checkout attempts</span>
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
