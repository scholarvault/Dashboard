import { useReducedMotion } from "motion/react";
import "./tool-film.css";
import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowUp,
  BookOpenCheck,
  ChartColumn,
  CircleCheck,
  CircleAlert,
  FilePenLine,
  FileText,
  Network,
  Quote,
  ScanLine,
  ShieldCheck,
  Sparkles,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Info,
  CirclePlay,
  LockKeyhole,
  Search,
  CheckCircle2,
} from "lucide-react";
import { Dialog, DialogDescription, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetDescription, SheetHeader, SheetPopup, SheetTitle } from "@/components/ui/sheet";
import { Input } from "@/components/hairline/input";
import { GUIDE_GROUPS, GUIDES, guideFor, searchGuides, type Guide } from "./guide-catalog";

const examples = {
  venue: [
    "Conference check",
    "Paste the official conference address",
    "https://forum.example",
    "Inspect the evidence",
    "Programme found|Organizer named|Indexing unconfirmed",
  ],
  cite: [
    "Citation audit",
    "Paste one reference per line",
    "Sen, R. (2023). Solar microgrids.\nRao, V. (2024). Battery storage.",
    "Compare the records",
    "Sen · Title matches|Rao · Year differs",
  ],
  integrity: [
    "Integrity check",
    "Choose a manuscript",
    "Solar microgrids · Draft 03.pdf",
    "Review the flags",
    "12 references checked|1 repeated passage|2 unresolved references",
  ],
  studio: [
    "Manuscript Studio",
    "Start with a research question",
    "How does shading affect rooftop solar output?",
    "Build a working outline",
    "Introduction · Research gap|Methods · Paired sites|Results · Output by hour",
  ],
  map: [
    "Citation map",
    "Start from a paper",
    "Solar microgrids · 2023",
    "Follow the connections",
    "Earlier work · Battery lifetime|Selected paper · Microgrids|Later work · Grid reliability",
  ],
  polish: [
    "Abstract polish",
    "Paste your abstract",
    "It was found that the panels showed a reduction in output in shade.",
    "Review the suggested edit",
    "Shading reduced panel output.",
  ],
  cv: [
    "Academic CV",
    "Start with your profile",
    "Asha Rao · Energy Systems",
    "Review the sections",
    "Education · PhD in Engineering|Research · Solar microgrids|Presentations · Energy Forum",
  ],
  numbers: [
    "Research in numbers",
    "Check your ORCID iD",
    "Asha Rao · Energy Systems",
    "Confirm the author match",
    "8 publications|42 citations|h-index 4",
  ],
  ask: [
    "Ask AI",
    "Ask a focused question",
    "Compare two studies of rooftop solar shading.",
    "Inspect the sources",
    "Study A · Controlled shade|Study B · Field observations",
  ],
} as const;

type DemoPage = keyof typeof examples;
const tools = {
  venue: [ShieldCheck, "Check conference", "Indexing needs confirmation. Ask for the publisher’s proceedings link before paying."],
  cite: [Quote, "Check references", "Rao’s record lists 2023. Verify the publication version before changing the year."],
  integrity: [ScanLine, "Check draft", "Open the repeated passage to see its context. Repetition alone does not prove plagiarism."],
  studio: [FilePenLine, "Create outline", "Add your measurements under Results and check each claim against your data."],
  map: [Network, "Map citations", "Read Grid reliability to see whether the later study supports the original finding."],
  polish: [Sparkles, "Polish abstract", "The revision removes unnecessary words. Check that the original meaning still holds."],
  cv: [FileText, "Preview CV", "Verify the dates and author order before sharing your CV."],
  numbers: [ChartColumn, "View metrics", "Check your publication list for missing papers before interpreting these counts."],
  ask: [Sparkles, "Ask AI", "Study A isolates shade. Study B also captures weather changes. Compare their methods before citing."],
} as const;

// A sample runs entirely in the dialog. No tool calls, uploads or media requests.
function ExamplePlayer({ page }: { page: DemoPage }) {
  const [title, instruction, input, result, rows] = examples[page];
  const [Icon, action, conclusion] = tools[page];
  const reduced = useReducedMotion();
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (reduced) return;
    const start = performance.now();
    let timer: number;
    function advance() {
      const elapsed = (performance.now() - start) % 15000;
      setTick(elapsed);
      const next = [450, 3600, 4200, 5200, 8500, 14400, 15000].find((t) => t > elapsed)!;
      timer = window.setTimeout(advance, elapsed >= 450 && elapsed < 3600 ? 45 : Math.ceil(next - elapsed));
    }
    advance();
    return () => window.clearTimeout(timer);
  }, [reduced]);
  const time = reduced ? 11000 : tick;
  const sent = time >= 4200;
  const ready = time >= 5200;
  const typing = page !== "integrity" && page !== "cv" && page !== "numbers";
  const text = typing ? input.slice(0, Math.floor((Math.max(0, time - 450) / 3150) * input.length)) : time >= 450 ? input : "";
  return (
    <div className="sv-film" aria-hidden="true" data-tool={page}>
      <div className="sv-scene" data-reset={time >= 14400}>
        <div className="sv-film-title">
          <Icon size={21} />
          {title}
        </div>
        <div className="sv-entry">
          <div className="sv-instruction">{instruction}</div>
          <div className="sv-typing">
            <span>{input}</span>
            <span>
              {text}
              {time < 3600 && <i />}
            </span>
          </div>
          <div className="sv-submit" data-pressed={time >= 3900 && time < 4300}>
            {sent ? <CircleCheck size={16} /> : <ArrowUp size={16} />}
            {action}
          </div>
        </div>
        <div className="sv-output">
          {!ready && (
            <div className="sv-wait" data-active={sent}>
              <Icon size={37} />
              {sent ? "Working…" : null}
            </div>
          )}
          <div className="sv-response" data-ready={ready}>
            <div className="sv-result">
              <BookOpenCheck size={16} />
              {result}
            </div>
            <div className="sv-results">
              {rows.split("|").map((line, i) => {
                const alert = /unconfirmed|differs|repeated|unresolved/.test(line);
                const [label, detail] = line.split(" · ");
                return (
                  <div key={line} className="sv-finding" data-alert={alert} style={{ animationDelay: i * 0.48 + "s" }}>
                    {alert ? (
                      <CircleAlert size={17} />
                    ) : page === "map" || page === "ask" || page === "studio" ? (
                      <b>{i + 1}</b>
                    ) : (
                      <CircleCheck size={17} />
                    )}
                    <span>
                      {label}
                      {detail && <strong>{detail}</strong>}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="sv-takeaway" data-shown={time >= 8500}>
              {conclusion}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ToolExample({ page, label = "See example" }: { page: string; label?: string }) {
  const [open, setOpen] = useState(false);
  if (!Object.hasOwn(examples, page)) return null;
  const id = page as DemoPage;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 text-xs font-medium hover:bg-sunken"
      >
        <CirclePlay className="size-4 text-brand-ink" />
        {label}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogPopup bottomStickOnMobile={false} className="sv-film-popup" closeProps={{ className: "sv-film-close" }}>
          <DialogTitle className="sr-only">{examples[id][0]} example</DialogTitle>
          <DialogDescription className="sr-only">
            Sample data. {examples[id][1]}. {examples[id][2]}. {examples[id][4].replaceAll("|", ". ")}. {tools[id][2]}
          </DialogDescription>
          {open && <ExamplePlayer page={id} />}
        </DialogPopup>
      </Dialog>
    </>
  );
}

/** One guide renderer, used both by Help and the contextual tool header. */
function GuideSheet({ guide, onClose, contextual=false }: { guide: Guide | null; onClose: () => void; contextual?: boolean }) {
  const titleRef=useRef<HTMLHeadingElement>(null);
  const [mobile,setMobile]=useState(()=>typeof window!=="undefined"&&window.matchMedia("(max-width: 639px)").matches);
  useEffect(()=>{const media=window.matchMedia("(max-width: 639px)");const change=()=>setMobile(media.matches);media.addEventListener("change",change);return()=>media.removeEventListener("change",change)},[]);
  return <Sheet open={!!guide} onOpenChange={open=>{if(!open)onClose()}}>
    {guide&&<SheetPopup side={mobile?"bottom":"right"} initialFocus={titleRef} className="h-[92dvh] max-sm:rounded-t-3xl sm:h-full sm:max-w-[500px]">
      <SheetHeader className="shrink-0 border-b border-line pr-12">
        <span className="text-xs font-semibold text-brand-ink">Research Guides · {guide.group}</span>
        <SheetTitle ref={titleRef} tabIndex={-1} className="text-xl leading-tight focus:outline-none">{guide.title}</SheetTitle>
        <SheetDescription>{guide.summary}</SheetDescription>
      </SheetHeader>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <h3 className="mb-3 text-sm font-semibold">Try it in {guide.tool}</h3>
        <ol className="space-y-4">
          {guide.steps.map((step,i)=><li key={step} className="flex min-w-0 gap-3 text-[14px] leading-relaxed text-ink-2"><span className="num grid size-7 shrink-0 place-items-center rounded-lg border border-line bg-sunken text-xs font-semibold text-ink">0{i+1}</span><span className="min-w-0 flex-1 break-words">{step}</span></li>)}
        </ol>
        <section className="mt-5 rounded-xl border border-line bg-sunken p-3.5">
          <h3 className="mb-1 flex items-center gap-1.5 text-sm font-semibold"><CheckCircle2 className="size-4 text-ok"/> Check your result</h3>
          <p className="text-[13px] leading-relaxed text-ink-2">{guide.result}</p>
        </section>
        <p className="mt-3 flex items-start gap-2 rounded-xl border border-line p-3.5 text-[13px] leading-relaxed text-ink-2"><CircleAlert className="mt-0.5 size-4 shrink-0 text-brand-ink"/><span className="min-w-0"><strong className="text-ink">Keep in mind.</strong> {guide.caution}</span></p>
        {Object.hasOwn(examples,guide.page)&&<div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3">
          <div><p className="text-sm font-medium">Practice first</p><p className="text-xs text-ink-3">Simulated example · no credits used</p></div>
          <ToolExample page={guide.page} label="See example"/>
        </div>}
        {!!guide.related?.length&&<section className="mt-5 border-t border-line pt-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-3">Further reading</h3>
          <ul className="mt-1.5 space-y-1">{guide.related.map(item=><li key={item.href}><a className="flex min-h-11 items-center justify-between gap-2 py-2 text-[13px] text-ink underline underline-offset-4 decoration-line-strong hover:decoration-ink" href={item.href} target="_blank" rel="noopener noreferrer">{item.label}<ArrowUpRight className="size-4 shrink-0"/></a></li>)}</ul>
        </section>}
      </div>
      <div className="shrink-0 border-t border-line bg-surface px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {contextual ? <button type="button" onClick={onClose} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-ink px-3 text-sm font-semibold text-paper">Back to {guide.tool}<ArrowRight className="size-4"/></button> :
          <Link onClick={onClose} to="/$space/$page" params={{space:"research",page:guide.page}} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-ink px-3 text-sm font-semibold text-paper">Open {guide.tool}<ArrowRight className="size-4"/></Link>}
      </div>
    </SheetPopup>}
  </Sheet>;
}

export function ToolGuide({page}:{page:string}) {
  const [open,setOpen]=useState(false);
  const guide=guideFor(page);
  if(!guide)return null;
  return <>
    <button type="button" aria-label={`Read guide: ${guide.tool}`} aria-haspopup="dialog" aria-expanded={open} title={`Read guide: ${guide.tool}`} onClick={()=>setOpen(true)} className="inline-flex size-11 shrink-0 items-center justify-center gap-1.5 rounded-xl text-ink-2 hover:bg-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:h-8 sm:w-auto sm:rounded-full sm:border sm:border-line sm:bg-surface sm:px-2.5 sm:pointer-coarse:h-11"><Info aria-hidden className="size-[18px] shrink-0 sm:size-4 sm:text-brand-ink"/><span className="hidden whitespace-nowrap text-xs font-medium sm:inline">Read guide</span></button>
    <GuideSheet contextual guide={open?guide:null} onClose={()=>setOpen(false)}/>
  </>;
}

export function GuideLibrary() {
  const [query,setQuery]=useState("");
  const [selected,setSelected]=useState<Guide|null>(null);
  const shown=searchGuides(query);
  return <>
    <details className="group rounded-2xl border border-line bg-surface shadow-card">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 p-4">
        <BookOpen className="size-5 shrink-0 text-brand-ink" />
        <span className="min-w-0 flex-1 text-sm font-semibold">Research Guides<span className="block text-xs font-normal text-ink-2">{GUIDES.length} step-by-step tasks · 9 simulated examples</span></span>
        <ArrowRight className="size-4 shrink-0 group-open:rotate-90" />
      </summary>
      <div className="border-t border-line px-4 pt-4 pb-3">
        <p className="mb-3 text-[13px] leading-relaxed text-ink-2">Choose what you want to do in ScholarVault. Each guide shows a practical task, what a result means, and where to continue.</p>
        <Input aria-label="Search research guides" leading={<Search className="size-4"/>} placeholder="Find a task or tool" value={query} onValueChange={setQuery} clearable inputClassName="pointer-coarse:text-base"/>
        {GUIDE_GROUPS.map(group=>{
          const pieces=shown.filter(g=>g.group===group);
          if(!pieces.length)return null;
          return <section key={group} className="mt-4" aria-label={group}>
            <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-3">{group}</h3>
            <div className="divide-y divide-line">{pieces.map(guide=><button key={guide.page} type="button" onClick={()=>setSelected(guide)} aria-label={`Read guide: ${guide.tool}`} className="flex min-h-14 w-full min-w-0 items-center gap-2 py-2 text-left hover:bg-sunken focus-visible:outline-ring">
              <span className="min-w-0 flex-1"><span className="block text-[13px] font-semibold leading-snug text-ink">{guide.title}</span><span className="mt-0.5 block text-xs text-ink-3">{guide.tool}{Object.hasOwn(examples,guide.page)?" · Example available":""}</span></span>
              <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-ink-2">Read guide<ArrowRight className="size-3.5"/></span>
            </button>)}</div>
          </section>;
        })}
        {!shown.length&&<p className="mt-4 text-sm text-ink-3" role="status">No matching guides. Try another task or tool.</p>}
        {!query&&<section className="mt-4 border-t border-line pt-3" aria-label="Planned tools">
          {["Literature evidence matrix","Research funding radar"].map(title=><div key={title} className="flex min-h-11 items-center justify-between gap-2 text-[13px] text-ink-2"><span>{title}</span><span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-sunken px-2 py-1 text-xs"><LockKeyhole className="size-3"/> Coming soon</span></div>)}
        </section>}
      </div>
    </details>
    <GuideSheet guide={selected} onClose={()=>setSelected(null)}/>
  </>;
}
