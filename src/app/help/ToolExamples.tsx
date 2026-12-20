import { useReducedMotion } from "motion/react";
import "./tool-film.css";
import { useEffect, useState } from "react";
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
  CirclePlay,
  LockKeyhole,
} from "lucide-react";
import { Dialog, DialogDescription, DialogPopup, DialogTitle } from "@/components/ui/dialog";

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

export function GuideLibrary() {
  return (
    <details className="group rounded-2xl border border-line bg-surface shadow-card">
      <summary className="flex cursor-pointer list-none items-center gap-3 p-4">
        <BookOpen className="size-5 shrink-0 text-brand-ink" />
        <span className="flex-1 text-sm font-semibold">
          Research tool guides<span className="block text-xs font-normal text-ink-2">Try nine examples without using credits</span>
        </span>
        <ArrowRight className="size-4 group-open:rotate-90" />
      </summary>
      <div className="divide-y divide-line px-4 pb-2">
        {Object.entries(examples).map(([page, [title]]) => (
          <div key={page} className="flex items-center justify-between gap-2 py-2 text-[13px]">
            <Link className="inline-flex items-center gap-1 hover:underline" to="/$space/$page" params={{ space: "research", page }}>
              {title}
              <ArrowUpRight className="size-3 shrink-0" />
            </Link>
            <ToolExample page={page} label="See example" />
          </div>
        ))}
        {["Literature evidence matrix", "Research funding radar"].map((title) => (
          <div key={title} className="flex items-center justify-between gap-2 py-3 text-[13px] text-ink-2">
            <span>{title}</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-sunken px-2 py-1 text-xs">
              <LockKeyhole className="size-3" /> Coming soon
            </span>
          </div>
        ))}
      </div>
    </details>
  );
}
