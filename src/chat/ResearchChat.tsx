/**
 * The research chat. Messages are lists of parts; each part has a renderer:
 * reasoning → ThinkingTrace, search → WebResearch, tool → its own
 * component (see parts.tsx), text → StreamingText with citation chips.
 * In the preview a script plays the parts; in production `useChat` streams
 * them from the Worker. The renderer does not change.
 */
import { useEffect, useRef, useState } from "react";
import { BookOpenCheck, FileSearch, Quote, ScanSearch, ShieldCheck, Sparkles } from "lucide-react";
import { ModeSwitcher } from "@/components/hairline/mode-switcher";
import { PromptComposer, type ComposerStatus } from "@/components/hairline/prompt-composer";
import { AnswerActions, FollowUps, StreamingText, type AnswerSegment } from "@/components/hairline/streaming-answer";
import { ThinkingTrace } from "@/components/hairline/thinking-trace";
import { ToolCall } from "@/components/hairline/tool-call";
import { WebResearch } from "@/components/hairline/web-research";
import { cn } from "@/lib/utils";
import { renderToolOutput, TOOL_LABEL } from "./parts";
import { RUNS, type Run, type ScriptStep } from "./script";

export const MODES = [
  { value: "ask", label: "Ask", icon: <Sparkles className="size-3.5" />, description: "Answers from papers, every claim cited" },
  { value: "review", label: "Literature review", icon: <BookOpenCheck className="size-3.5" />, description: "Search, screen and synthesise a topic" },
  { value: "cite", label: "Check citations", icon: <Quote className="size-3.5" />, description: "Resolve every reference, flag retractions" },
  { value: "venue", label: "Verify venue", icon: <ShieldCheck className="size-3.5" />, description: "11 checks on a conference or journal" },
  { value: "integrity", label: "Integrity", icon: <ScanSearch className="size-3.5" />, description: "References, retracted work and repeated phrasing before you submit" },
];

type Turn = { id: number; prompt: string; run: Run; shown: number; streaming: boolean; text: AnswerSegment[]; started: number };

function textLength(content: AnswerSegment[]) {
  return content.reduce<number>((n, s) => n + (typeof s === "string" ? s.length : 1), 0);
}

/** The first `chars` characters of the content, keeping citations whole. */
function sliceContent(content: AnswerSegment[], chars: number): AnswerSegment[] {
  const out: AnswerSegment[] = [];
  let left = chars;
  for (const s of content) {
    if (left <= 0) break;
    if (typeof s === "string") {
      out.push(s.slice(0, left));
      left -= s.length;
    } else {
      out.push(s);
      left -= 1;
    }
  }
  return out;
}

function StepView({ step, live, started }: { step: ScriptStep; live: boolean; started: number }) {
  if (step.kind === "reasoning") {
    return <ThinkingTrace steps={step.steps} status={live ? "running" : "done"} startedAt={started} defaultOpen={live} variant="steps" />;
  }
  if (step.kind === "search") {
    return <WebResearch status={live ? "reading" : "done"} queries={step.queries} sources={step.sources} />;
  }
  if (step.kind === "tool") {
    if (live) return <ToolCall name={step.part.type.replace("tool-", "")} title={TOOL_LABEL[step.part.type]} status="running" input={step.part.input} />;
    return (
      <div className="flex flex-col gap-1.5">
        <p className="flex items-center gap-1.5 font-mono text-[11px] text-ink-3">
          <FileSearch className="size-3" />
          {step.part.type.replace("tool-", "")} · {(step.ms / 1000).toFixed(1)}s
        </p>
        {renderToolOutput(step.part)}
      </div>
    );
  }
  return null;
}

export function ResearchChat({ className, compact = false }: { className?: string; compact?: boolean }) {
  const [mode, setMode] = useState("ask");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [value, setValue] = useState("");
  const timers = useRef<number[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [turns]);

  const busy = turns.some((t) => t.streaming);
  const status: ComposerStatus = busy ? "streaming" : "ready";

  function play(prompt: string, run: Run) {
    const id = Date.now();
    setTurns((ts) => [...ts, { id, prompt, run, shown: 0, streaming: true, text: [], started: Date.now() }]);
    let at = 600;
    run.steps.forEach((step, i) => {
      const reveal = window.setTimeout(() => setTurns((ts) => ts.map((t) => (t.id === id ? { ...t, shown: i + 1 } : t))), at);
      timers.current.push(reveal);
      if (step.kind === "text") {
        const total = textLength(step.content);
        for (let c = 0; c <= total; c += 6) {
          const tick = window.setTimeout(() => setTurns((ts) => ts.map((t) => (t.id === id ? { ...t, text: sliceContent(step.content, c) } : t))), at + 40 + c * 6);
          timers.current.push(tick);
        }
        at += total * 6 + 200;
      } else {
        at += step.kind === "tool" ? step.ms : 1700;
      }
    });
    const done = window.setTimeout(() => setTurns((ts) => ts.map((t) => (t.id === id ? { ...t, streaming: false, text: (run.steps.at(-1) as Extract<ScriptStep, { kind: "text" }>).content } : t))), at + 300);
    timers.current.push(done);
  }

  function submit(prompt: string) {
    if (!prompt.trim() || busy) return;
    const run = RUNS.find((r) => r.prompt === prompt) ?? RUNS.find((r) => r.mode === mode) ?? RUNS[0];
    setValue("");
    play(prompt, run);
  }

  function stop() {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setTurns((ts) => ts.map((t) => ({ ...t, streaming: false })));
  }

  const suggestions = RUNS.filter((r) => mode === "ask" || r.mode === mode);

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <div ref={scrollRef} className={cn("min-h-0 flex-1 overflow-y-auto", compact ? "px-4" : "px-1")}>
        {turns.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-5 py-10 text-center">
            <span className="grid size-11 place-items-center rounded-2xl bg-brand-wash text-brand">
              <Sparkles className="size-5" />
            </span>
            <div>
              <p className="text-lg font-semibold tracking-tight text-ink">What are you working on?</p>
              <p className="mt-1 text-sm text-ink-3">Answers come back as papers, checks and verdicts you can act on.</p>
            </div>
            <div className="flex max-w-xl flex-wrap justify-center gap-2">
              {(suggestions.length ? suggestions : RUNS).map((r) => (
                <button key={r.id} type="button" onClick={() => submit(r.prompt)} className="tap relative rounded-full border border-line bg-surface px-3 py-1.5 text-left text-xs text-ink-2 shadow-card transition-colors hover:border-line-strong hover:text-ink pointer-coarse:min-h-9">
                  {r.prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto flex max-w-3xl flex-col gap-8 py-6">
            {turns.map((t) => {
              const steps = t.run.steps.slice(0, t.shown);
              const textStep = steps.find((s) => s.kind === "text") as Extract<ScriptStep, { kind: "text" }> | undefined;
              const working = steps.filter((s) => s.kind !== "text");
              return (
                <div key={t.id} className="flex flex-col gap-4">
                  <div className="flex justify-end">
                    <p className="max-w-[80%] rounded-2xl rounded-tr-md bg-ink px-4 py-2.5 text-sm text-primary-foreground">{t.prompt}</p>
                  </div>
                  <div className="flex flex-col gap-3">
                    {working.map((s, i) => (
                      <StepView key={i} step={s} live={t.streaming && i === working.length - 1 && !textStep} started={t.started} />
                    ))}
                    {textStep && (
                      <div className="flex flex-col gap-3">
                        <StreamingText content={t.text} status={t.streaming ? "streaming" : "done"} className="text-[14px] leading-relaxed text-ink" />
                        {!t.streaming && (
                          <>
                            <AnswerActions copyText={textStep.content.map((s) => (typeof s === "string" ? s : `[${s.label}]`)).join("")} sources={[{ name: "OpenAlex" }, { name: "Crossref" }, { name: "Semantic Scholar" }]} />
                            {textStep.followUps && <FollowUps items={textStep.followUps} onSelect={(f) => setValue(f)} />}
                          </>
                        )}
                      </div>
                    )}
                    {t.streaming && steps.length === 0 && <ThinkingTrace steps={[]} status="running" startedAt={t.started} />}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      <div className={cn("shrink-0 pb-3 pt-2", compact ? "px-3" : "")}>
        <div className="mx-auto max-w-3xl">
          <PromptComposer
            value={value}
            onValueChange={setValue}
            onSubmit={submit}
            onStop={stop}
            status={status}
            placeholder={MODES.find((m) => m.value === mode)?.description ?? "Ask anything"}
            onFilesSelected={() => {}}
            accept=".pdf,.docx,.tex,.bib"
            toolbar={<ModeSwitcher modes={MODES} value={mode} onValueChange={setMode} label="Mode" />}
          />
          <p className="mt-2 text-center text-[11px] text-ink-3">Preview: scripted answers. Papers in the first answer are real; other figures are samples.</p>
        </div>
      </div>
    </div>
  );
}
