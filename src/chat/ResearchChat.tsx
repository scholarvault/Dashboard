import { trackResearchCompletion } from "@/lib/analytics";
import { takeCvSource } from "./handoff";
import { useCvOwner } from "@/app/cv/cv";
import {creditQuote,prepareFiles} from "./price";
import {useMe} from "@/app/api";
import { PlanDialog, ResearchProgress } from "./research-plan";
import type { Audit } from "./audit-card";
import { takeAbstract } from "./handoff";
/**
 * The research chat. Messages are lists of parts; each part has a renderer:
 * reasoning → ThinkingTrace, search → WebResearch, tool → its own
 * component (see parts.tsx), text → StreamingText with citation chips.
 * In the preview a script plays the parts; in production `useChat` streams
 * them from the Worker. The renderer does not change.
 */
import { useKeptText } from "@/lib/kept-text";
import { AuditWorking } from "./audit-card";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
const ChatIntake=lazy(()=>import("@/app/cv/Studio").then(m=>({default:m.ChatIntake})));
import { useAuth } from "@clerk/react";
import { BookOpenCheck, CalendarSearch, Check, ChevronDown, ChevronRight, FileSearch, Quote, ScanSearch, ShieldCheck } from "lucide-react";
import { DropdownMenu } from "@/components/hairline/dropdown-menu";
import { PromptComposer, type ComposerStatus } from "@/components/hairline/prompt-composer";
import { TopUpDialog, useCredits, type Pack, type Wallet } from "@/chat/credits";
import { AnswerActions, FollowUps, StreamingText, type AnswerSegment } from "@/components/hairline/streaming-answer";
import { AnswerFeedback, guessKind, saysNothingFound, TellUs, type MissingKind } from "./learn";
import { TopUpInline } from "./topup-inline";
import { AnswerWithDrafts, hasDraft, wordLimit } from "./draft-blocks";
import { CreditRing } from "./credit-ring";
import { ChatBar, fetchThread, HistorySheet, localThread, newThreadId, openThreadId, saveLocalThread, setOpenThread, type LocalThread } from "./history";
import { useTokenGetter } from "@/app/api";
import { toast } from "@/components/hairline/toast-stack";
import { ThinkingTrace } from "@/components/hairline/thinking-trace";
import { ToolCall } from "@/components/hairline/tool-call";
import { WebResearch } from "@/components/hairline/web-research";
import { CLERK_ON } from "@/app/clerk";
import { cn } from "@/lib/utils";
import { renderToolOutput, TOOL_LABEL } from "./parts";
import { LiveCardsView, type LiveCards } from "./live-cards";
import { AiMark } from "@/components/brand/ai-mark";
import { ATTACH_ACCEPT, readAttachment, type Attached } from "./attachments";
import { aboutQuestion, takeAskAbout, type AskAbout } from "./ask-about";
import { VoiceButton } from "./voice";
import { FileText, Loader2, X } from "lucide-react";
import { RUNS, type Run, type ScriptStep } from "./script";

export const MODES = [
  { value: "ask", label: "Ask", icon: <AiMark className="size-3.5" />, description: "Answers from papers, every claim cited" },
  { value: "advanced", label: "Advanced", icon: <BookOpenCheck className="size-3.5" />, description: "Extended reasoning for complex questions" },
  { value: "deep", label: "Deep Research", icon: <BookOpenCheck className="size-3.5" />, description: "Gold · Search across multiple sources" },
  { value: "review", label: "Literature review", icon: <BookOpenCheck className="size-3.5" />, description: "Compare papers and identify gaps" },
  { value: "cite", label: "Check citations", icon: <Quote className="size-3.5" />, description: "Resolve every reference, flag retractions" },
  { value: "venue", label: "Verify venue", icon: <ShieldCheck className="size-3.5" />, description: "11 checks on a conference or journal" },
  { value: "integrity", label: "Integrity", icon: <ScanSearch className="size-3.5" />, description: "References, retracted work and repeated phrasing before you submit" },
];

/**
 * The chat answers from the Worker in a deployed build, and on this computer
 * when VITE_CHAT_LIVE=on. Otherwise the script plays.
 */
const LIVE = import.meta.env.VITE_CHAT_LIVE === "on" || (import.meta.env.PROD && import.meta.env.VITE_CHAT_LIVE !== "off");

type Live = {
  text: string;
  reasoning: string;
  tools: { name: string; status: "start" | "done"; failed?: boolean; empty?:boolean; detail?: string }[];
  error?: string;
  paise?: number;
  model?: string;
  /** Structured results the Worker sent with the answer, drawn as cards. */
  cards?: LiveCards[];
  /** Credits left after this turn. */
  left?: number;
  /** What the turn cost: the server-confirmed quote. */
  cost?: number;
  charged?:number;
  /** The saved turn (ai_chat_turns), for feedback; null when the user turned saving off. */
  turnId?: string | null;
  /** A tool came back with nothing: what kind of thing was missing. */
  empty?: MissingKind | null;
  /** 402: no credits. The top-up card stands where the answer would be. */
  out?: boolean;
  /** The top-up landed and the question went again (below). */
  resent?: boolean;
};

type Turn = { id: number; prompt: string; run?: Run; shown: number; streaming: boolean; text: AnswerSegment[]; started: number; live?: Live; files?: string[]; free?: boolean };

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

/** A turn answered by the Worker: reasoning, tool calls, then streamed text. */
const LIVE_TOOL_LABEL: Record<string, string> = {
  search_papers: "Search papers",
  search_conferences: "Search conferences",
  search_web_conferences: "Search the web",
  lookup_venue: "Verify venue",
  resolve_doi: "Resolve DOI",
  audit_venue: "ScholarVault audit engine",
  run_audit: "Conference audit",
  audit_references: "Citation audit",
  check_similarity: "Similarity check",
  read_website: "Read the website",
  prepare_handoff: "Prepare the hand-over",
};

type CreditsView = { wallet: Wallet | null; packs: Pack[]; paymentsReady: boolean; refresh: () => Promise<Wallet | null> };

function LiveTurn({ turn, credits, onResend, onAsk, history, retry }: { history:Audit[]; retry?:()=>void; turn: Turn; credits: CreditsView; onResend: (turn: Turn) => void; onAsk?: (text: string) => void }) {
  const live = turn.live!;
  // "Can't find it?": a tool came back empty, or the answer says nothing was found. Not for widget explanations.
  const missing: MissingKind | null = !turn.streaming && live.text && !live.cards?.some((c) => c.kind === "audit") && !turn.files?.some((f) => f.endsWith("(on your board)")) ? (live.empty ?? (saysNothingFound(live.text) ? guessKind(turn.prompt) : null)) : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col items-end gap-1.5">
        {turn.files?.map((f) => (
          <span key={f} className="inline-flex max-w-[80%] items-center gap-1.5 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-[11.5px] text-ink-2">
            <FileText className="size-3.5 shrink-0" /> <span className="truncate">{f}</span>
          </span>
        ))}
        <p className="max-w-[80%] whitespace-pre-wrap [overflow-wrap:anywhere] rounded-2xl rounded-tr-md bg-ink px-4 py-2.5 text-sm text-primary-foreground">{turn.prompt}</p>
      </div>
      <div className="flex flex-col gap-3">
        {live.out ? (
          live.resent ? (
            <p className="flex items-center gap-1.5 text-[12px] text-ink-3">
              <Check className="size-3.5 text-ok" /> Request reviewed again.
            </p>
          ) : (
            <TopUpInline
              wallet={credits.wallet}
              packs={credits.packs}
              paymentsReady={credits.paymentsReady}
              cost={live.cost ?? (turn.files?.length ? 2 : 1)}
              refresh={credits.refresh}
              onCredits={() => onResend(turn)}
            />
          )
        ) : (
          <>
            <ResearchProgress steps={live.tools} labels={LIVE_TOOL_LABEL} streaming={!!turn.streaming} retry={retry}/>
            {live.text &&
              (hasDraft(live.text) ? (
                <AnswerWithDrafts text={live.text} streaming={Boolean(turn.streaming)} limit={wordLimit(turn.prompt)} />
              ) : (
                <StreamingText content={[live.text]} status={turn.streaming ? "streaming" : "done"} className="text-[14px] leading-relaxed text-ink" />
              ))}
            {/* Nothing found: the way to tell us sits right under the words that said so, before any leads. */}
            {missing && <TellUs query={turn.prompt} kind={missing} turnId={live.turnId ?? null} />}
            {/* The audit's working state, until its card arrives (generative UI: the tool draws itself). */}
            {turn.streaming && live.tools.some((t) => t.name === "run_audit" && t.status !== "done") && !live.cards?.some((c) => c.kind === "audit") && <AuditWorking />}
            {live.cards && live.cards.length > 0 && <LiveCardsView history={history} cards={live.cards} answer={turn.streaming ? "" : live.text} onAsk={turn.streaming ? undefined : onAsk} />}
            {live.error && <p className="text-[13px] text-destructive">{live.error}</p>}
            {!turn.streaming && live.text && (
              <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                <AnswerFeedback
                  turnId={live.turnId ?? null}
                  copyText={live.text}
                  sources={[...new Set(live.tools.map((t) => LIVE_TOOL_LABEL[t.name] ?? t.name))].map((name) => ({ name }))}
                />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** The empty state's starting points: what each does, with a real example. */
const STARTS: { icon: typeof ShieldCheck; label: string; ask: string; hint?: string; mode: string; send: boolean }[] = [
  { icon: ShieldCheck, label: "Check a conference", ask: "Is msec.edu.in/internationalconference a genuine conference?", mode: "ask", send: true },
  { icon: Quote, label: "Audit references", ask: "Audit these references:\n", hint: "Paste a list; retracted and wrong ones are flagged", mode: "cite", send: false },
  { icon: BookOpenCheck, label: "Find papers", ask: "Recent papers on retrieval-augmented generation for clinical notes", mode: "ask", send: true },
  { icon: CalendarSearch, label: "Find a conference", ask: "An AI conference in Chennai I can still submit to", mode: "ask", send: true },
];

/**
 * One muted line under the composer. Normally where answers come from; when credits run low it becomes a gentle
 * warning ("3 credits left this month · Add credits"), amber from ten left, before the wallet is empty.
 */
function ComposerNote({ live, wallet, out, onTopUp }: { live: boolean; wallet: Wallet | null; out: boolean; onTopUp: () => void }) {
  if (!live) return <p className="mt-2 truncate text-center text-[11px] leading-4 text-ink-3">Preview: scripted answers, with sample figures.</p>;
  // No credit text here (the owner's rule, 13 Dec 2026): the ring by the send button is the only credit indicator,
  // amber when low, with Top up in its popover; running out shows the top-up card where the answer would be.
  void wallet;
  void out;
  void onTopUp;
  return <p className="mt-2 truncate text-center text-[11px] leading-4 text-ink-3">Checked against ScholarVault's index and open sources.</p>;
}

const Examples=import.meta.env.DEV ? lazy(()=>import("./examples")) : null;
export function ResearchChat(props:{className?:string;compact?:boolean;about?:AskAbout|null}){
  const owner=useCvOwner();
  if(Examples&&!props.compact && new URLSearchParams(window.location.search).has("examples"))
    return <Suspense fallback={<p className="p-4">Loading examples…</p>}><Examples/></Suspense>
  return <ChatWorkspace key={owner??"signed-out"} {...props}/>;
}
function ChatWorkspace({ className, compact = false, about }: { className?: string; compact?: boolean; about?: AskAbout | null }) {
  const [mode, setMode] = useState("ask");
  const [turns, setTurns] = useState<Turn[]>([]);
  // What you were typing survives leaving the page or a reload (kept-text.ts); sending clears it.
  const [value, setValue] = useKeptText(compact ? "ask-compact" : "ask");
  const [plan,setPlan]=useState<{initial:string;planning:boolean;retryId?:Turn["id"]}|null>(null);
  const [topUp, setTopUp] = useState(false);
  const [out, setOut] = useState(false);
  const [files, setFiles] = useState<(Attached & {source?:File})[]>([]);
  const [scan,setScan]=useState<{initial?:File;cv:boolean}|null>(null);
  const capacity=Math.max(0,30000-files.reduce((n,f)=>n+(f.source&&f.source===scan?.initial?0:f.text.length),0));
  const attachmentEpoch = useRef(0);
  const [restoredThread, setRestoredThread] = useState(false);
  const [reading, setReading] = useState(false);
  const credits = useCredits(LIVE);
  const me=useMe();
  const cvOwner=useCvOwner();
  // One id per conversation on this screen, so saved turns group into threads.
  const threadId = useRef(openThreadId() ?? newThreadId());
  const [historyOpen, setHistoryOpen] = useState(false);
  const getToken = useTokenGetter();

  /** Draw a stored conversation (this device's copy, else the account's). */
  async function loadThread(id: string): Promise<boolean> {
    const t: LocalThread | null = localThread(id) ?? (await fetchThread(id, await getToken()));
    if (!t || !t.turns.length) return false;
    aboutRef.current = null;
    attachmentEpoch.current++;
    setReading(false);
    setFiles([]);
    setRestoredThread(true);
    setScan(null);
    threadId.current = t.id;
    setPlan(null);
    setOpenThread(t.id);
    setTurns(t.turns.map((x) => ({ id: x.id, prompt: x.prompt, started: x.started, files: x.files, free: x.free, shown: 0, streaming: false, text: [], live: x.live as unknown as Live })));
    if (MODES.some((m) => m.value === t.mode)) setMode(t.mode);
    return true;
  }

  function newChat() {
    aboutRef.current = null;
    setPlan(null);
    stop();
    setTurns([]);
    attachmentEpoch.current++;
    setReading(false);
    setFiles([]);
    setScan(null);
    setRestoredThread(false);
    setOut(false);
    setValue("");
    threadId.current = newThreadId();
    setOpenThread(threadId.current);
  }

  // Keep the conversation on this device once each answer settles, so leaving and coming back resumes it.
  useEffect(() => {
    if (!LIVE) return;
    // A turn still waiting on a top-up is not part of the record.
    const lives = turns.filter((t) => t.live && !(t.live.out && !t.live.resent));
    if (!lives.length || turns.some((t) => t.streaming)) return;
    setOpenThread(threadId.current);
    saveLocalThread({
      id: threadId.current,
      title: lives[0].prompt.replace(/\s+/g, " ").slice(0, 120),
      mode,
      updatedAt: new Date().toISOString(),
      turns: lives.map((t) => ({ id: t.id, prompt: t.prompt, started: t.started, files: t.files, free: t.free, live: { ...t.live } as Record<string, unknown> })),
    });
  }, [turns]); // eslint-disable-line react-hooks/exhaustive-deps
  const timers = useRef<number[]>([]);
  const abort = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  // CLERK_ON is fixed for the life of the app, so the hook order is stable.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const auth = CLERK_ON ? useAuth() : null;

  useEffect(() => () => { timers.current.forEach(clearTimeout); abort.current?.abort(); }, []);

  // "Ask AI about this": the widget's text rides along as an attachment and the question is filled in, not sent.
  const aboutRef = useRef<AskAbout | null>(null);
  const attachAbout = (a: AskAbout | null) => {
    if (!a) return;
    aboutRef.current = a;
    if (!a.context) return;
    const file: Attached = { id: `about-${a.at}`, name: `${a.title} (on your board)`, size: a.context.length, kind: "txt", text: a.context };
    setFiles((fs) => [file, ...fs.filter((f) => !f.id.startsWith("about-"))].slice(0, 3));
  };
  useEffect(() => {
    if (!about) return;
    attachAbout(about);
    setValue(aboutQuestion(about.title));
  }, [about?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  // A question handed over from elsewhere (the phone's Ask sheet, a widget): /research/ask?q=…&mode=…. Once.
  const handed = useRef(false);
  useEffect(() => {
    if (handed.current) return;
    handed.current = true;
    const cvSource = !compact && takeCvSource(cvOwner);
    if(cvSource) { threadId.current=newThreadId();setOpenThread(threadId.current);setTurns([]);setFiles([{id:crypto.randomUUID(),name:"Selected CV sources",size:cvSource.length,kind:"txt",text:cvSource}]);setValue("Draft an academic CV using only the attached factual sources. Do not infer qualifications, employers, roles, publications, metrics or dates. Keep uncertain details blank. Prepare a CV handoff as JSON with summary and entries (section, title, sub, year); use only recognised CV sections. I will review it before applying.");return; }
    const abstract = !compact && takeAbstract();
    if (abstract) {
      threadId.current = newThreadId();
      setOpenThread(threadId.current);
      setValue("Suggest edits to this abstract. Preserve the data and limitations, then offer to continue in Abstract polish.\n\n"+abstract);
      return;
    }
    const p = new URLSearchParams(window.location.search);
    // The router may write a string search value as JSON ("…"); read either.
    const unq = (v: string | null) => {
      if (!v) return v;
      try {
        const j = JSON.parse(v);
        return typeof j === "string" ? j : v;
      } catch {
        return v;
      }
    };
    const shared = p.get("shared");
    if (shared) {
      setValue((draft) => draft ? draft + "\n\n" + shared : shared);
      window.history.replaceState(null, "", window.location.pathname);
      return;
    }
    const q = unq(p.get("q"));
    const m = unq(p.get("mode"));
    // From the phone's Ask sheet about a widget: its text comes along as an attachment.
    if (q) {
      const a = takeAskAbout();
      if (a?.target === "dock") attachAbout(a);
    }
    if (m && MODES.some((x) => x.value === m)) setMode(m);
    if (q) {
      // A question handed over starts its own conversation.
      threadId.current = newThreadId();
      setOpenThread(threadId.current);
      window.history.replaceState(null, "", window.location.pathname);
      window.setTimeout(() => submitRef.current?.(q), 50);
    } else if (LIVE) {
      // Back on Ask: the conversation that was open carries on.
      const open = openThreadId();
      if (open) void loadThread(open);
    }
  }, []);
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

  function patch(id: number, fn: (live: Live) => Live) {
    setTurns((ts) => ts.map((t) => (t.id === id && t.live ? { ...t, live: fn(t.live) } : t)));
  }

  /** Stream one answer from the Worker. The thread so far travels with it. */
  async function submitLive(prompt: string) {
    const id = Date.now();
    const history = turns.filter((t) => !t.live?.out).flatMap((t) => {
      const answer = t.live ? t.live.text : t.text.map((s) => (typeof s === "string" ? s : `[${s.label}]`)).join("");
      return [{ role: "user", content: t.prompt }, ...(answer ? [{ role: "assistant", content: answer }] : [])];
    });
    history.push({ role: "user", content: prompt });
    const sending = prepareFiles(files);
    // Keep readable text in this conversation’s mounted composer, never in history or storage.
    // Follow-ups resend it only while the visible attachment remains, with the same tariff.
    setRestoredThread(false);
    setTurns((ts) => [...ts, { id, prompt, shown: 0, streaming: true, text: [], started: Date.now(), files: sending.map((f) => f.name), live: { text: "", reasoning: "", tools: [] } }]);

    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      const token = auth ? await auth.getToken() : null;
      const res = await fetch("/api/chat", {
        method: "POST",
        signal: ctrl.signal,
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ acceptedCredits:quote(prompt), mode, threadId: threadId.current, messages: history, attachments: sending.map((f) => ({ name: f.name, text: f.text })) }),
      });
      if (!res.ok || !res.body) {
        const body = (await res.json().catch(() => null)) as { error?: string; wallet?: Wallet } | null;
        if (res.status === 402 || body?.error === "no_credits") {
          setOut(true);
          if (body?.wallet) credits.setWallet(body.wallet);
          patch(id, (l) => ({ ...l, out: true, cost: quote(prompt) }));
          return;
        }
        setValue(prompt);
        patch(id, (l) => ({ ...l, error: body?.error ?? `The answer failed (${res.status}).` }));
        return;
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value: chunk } = await reader.read();
        if (done) break;
        buf += dec.decode(chunk, { stream: true }).replace(/\r\n/g, "\n");
        let i: number;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const frame = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const line = frame.split("\n").find((l) => l.startsWith("data:"));
          if (!line) continue;
          let ev: { type?: string; delta?: string; name?: string; status?: string; detail?: string; message?: string; paise?: number; model?: string; wallet?: Wallet; kind?: string; data?: unknown; credits?: number; id?: string | null; empty?: MissingKind | boolean | null; failed?:boolean };
          try {
            ev = JSON.parse(line.slice(5).trim()) as typeof ev;
          } catch {
            continue;
          }
          if (ev.type === "text") patch(id, (l) => ({ ...l, text: l.text + (ev.delta ?? "") }));
          else if (ev.type === "reset") patch(id, (l) => ({ ...l, text: "" }));
          else if (ev.type === "reasoning") patch(id, (l) => ({ ...l, reasoning: l.reasoning + (ev.delta ?? "") }));
          else if (ev.type === "tool")
            patch(id, (l) => {
              const tools = [...l.tools];
              const at = tools.findIndex((x) => x.name === ev.name && x.status === "start");
              if (ev.status === "start") tools.push({ name: ev.name ?? "tool", status: "start" });
              else if (at >= 0) tools[at] = { ...tools[at], status: "done", failed:ev.failed,empty:ev.empty===true, detail: ev.detail };
              else tools.push({ name: ev.name ?? "tool", status: "done", failed:ev.failed,empty:ev.empty===true, detail: ev.detail });
              return { ...l, tools };
            });
          else if (ev.type === "usage") patch(id, (l) => ({ ...l, paise: ev.paise, model: ev.model }));
          else if (ev.type === "receipt") patch(id,l=>({...l,charged:ev.credits}));
          else if (ev.type === "cost") patch(id, (l) => ({ ...l, cost: ev.credits }));
          else if (ev.type === "turn") {
            trackResearchCompletion("ask_ai");
            patch(id, (l) => ({ ...l, turnId: ev.id ?? null, empty: typeof ev.empty==="string"?ev.empty:null }));
          }
          else if (ev.type === "cards" && ev.kind) patch(id, (l) => ({ ...l, cards: [...(l.cards ?? []), { kind: ev.kind as LiveCards["kind"], data: ev.data }] }));
          else if (ev.type === "wallet" && ev.wallet) {
            const left = ev.wallet.remaining;
            patch(id, (l) => ({ ...l, left }));
            credits.setWallet(ev.wallet);
            if (ev.wallet.remaining <= 0) setOut(true);
          }
          else if (ev.type === "error") patch(id, (l) => ({ ...l, error: ev.message }));
        }
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) patch(id, (l) => ({ ...l, error: e instanceof Error ? e.message : "The answer stopped." }));
    } finally {
      abort.current = null;
      setTurns((ts) => ts.map((t) => (t.id === id ? { ...t, streaming: false } : t)));
    }
  }

  /** Read up to three files on this device; only their text goes with the question. */
  async function attach(list: File[]) {
    if(reading||busy)return;
    if(list.length>3-files.length)toast.error("Attach up to three files at a time.");
    const epoch=++attachmentEpoch.current;
    setReading(true);
    const read = await Promise.all(list.slice(0, 3-files.length).map(async source => ({...await readAttachment(source,{preserveLines:true}),source})));
    if(epoch!==attachmentEpoch.current)return;
    setFiles((fs) => [...fs, ...read].filter((f, i, all) => all.findIndex((x) => x.id === f.id) === i).slice(0, 3));
    setReading(false);
  }

  const submitRef = useRef<((p: string) => void) | null>(null);
  /** The widget's own starter question: a free, short explanation from what the widget shows (POST /api/chat/about). */
  async function submitAbout(prompt: string, a: AskAbout) {
    const id = Date.now();
    setFiles((fs) => fs.filter((f) => !f.id.startsWith("about-")));
    setTurns((ts) => [...ts, { id, prompt, shown: 0, streaming: true, text: [], started: Date.now(), files: [`${a.title} (on your board)`], free: true, live: { text: "", reasoning: "", tools: [], cost: 0 } }]);
    try {
      const t = auth ? await auth.getToken() : null;
      const res = await fetch("/api/chat/about", { method: "POST", headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: JSON.stringify({ title: a.title, context: a.context, threadId: threadId.current }) });
      const j = (await res.json().catch(() => ({}))) as { answer?: string; error?: string };
      const text = j.answer ?? j.error ?? "The explanation didn't come back. Try again.";
      patch(id, (l) => ({ ...l, text }));
    } catch {
      patch(id, (l) => ({ ...l, text: "The explanation didn't come back. Try again." }));
    }
    setTurns((ts) => ts.map((x) => (x.id === id ? { ...x, streaming: false } : x)));
    aboutRef.current = null;
  }

  function quote(prompt:string){
    const docs=prepareFiles(files.filter(f=>!f.error&&f.text));
    return creditQuote(mode,prompt,docs.length,docs.reduce((n,f)=>n+f.text.length,0));
  }
  function submit(prompt: string, confirmed=false) {
    if (!prompt.trim() || busy || reading) return;
    if(files.some(f=>f.error||!f.text.trim())){toast.error("A file could not be read. Replace, scan or remove it before sending.");return;}
    if(files.reduce((n,f)=>n+f.text.length,0)>30000){toast.error("Files exceed the 30,000-character limit. Remove a file or attach a shorter extract.");return;}
    const aboutOnly=aboutRef.current&&prompt.trim()===aboutQuestion(aboutRef.current.title)&&files.every(f=>f.id.startsWith("about-"));
    if(LIVE&&!aboutOnly&&mode==="deep"&&!["gold","institution"].includes(me.data?.plan??"")){setValue(prompt);setTopUp(true);return;}
    if(!confirmed&&LIVE&&quote(prompt)>1&&!aboutOnly){setPlan({initial:prompt,planning:false});return;}
    setValue("");
    const a = aboutRef.current;
    if (LIVE && a && aboutOnly) {
      void submitAbout(prompt, a);
      return;
    }
    if (LIVE) {
      void submitLive(prompt);
      return;
    }
    const run = RUNS.find((r) => r.prompt === prompt) ?? RUNS.find((r) => r.mode === mode) ?? RUNS[0];
    play(prompt, run);
  }

  submitRef.current = submit;

  function resend(t: Turn) {
    if (busy || reading) return;
    if(t.files?.some(name=>!files.some(f=>f.name===name&&f.text&&!f.error))){
      toast.error("Attach the original files again to review this request.");
      return;
    }
    setOut(false);
    setPlan({initial:t.prompt,planning:false,retryId:t.id});
  }

  function stop() {
    abort.current?.abort();
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setTurns((ts) => ts.map((t) => ({ ...t, streaming: false })));
  }

  const current = MODES.find((m) => m.value === mode) ?? MODES[0];

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      {LIVE && <ChatBar hasTurns={turns.length > 0} onNew={newChat} onHistory={() => setHistoryOpen(true)} compact={compact} />}
      <div ref={scrollRef} className={cn("min-h-0 flex-1 overflow-y-auto", compact ? "px-4" : "px-1")}>
        {turns.length === 0 ? (
          // Calm and personal, like the briefing card on Home: the Scholar bot, one question, four ways in.
          <div className={cn("mx-auto flex min-h-full w-full max-w-md flex-col justify-end gap-5 pb-4 pt-8 sm:justify-center sm:py-10 [@media(max-height:700px)]:gap-3 [@media(max-height:700px)]:pt-3", compact && "max-sm:gap-3 max-sm:pb-2 max-sm:pt-3")}>
            <div className="flex items-center gap-3 px-1">
              <AiMark tile className={cn("size-11 shrink-0", compact && "max-sm:size-9")} />
              <div className="min-w-0">
                <p className="text-[17px] font-semibold leading-tight tracking-tight text-ink">What are you working on?</p>
                <p className="mt-0.5 text-[12.5px] leading-snug text-ink-3">Papers, checks and verdicts you can act on.</p>
              </div>
            </div>
            <ul className="shrink-0 overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
              {STARTS.map((r) => (
                <li key={r.label} className="border-t border-line first:border-t-0">
                  <button
                    type="button"
                    onClick={() => {
                      setMode(r.mode);
                      if (r.send && LIVE) submitRef.current?.(r.ask);
                      else if (r.send) submit(r.ask);
                      else setValue(r.ask);
                    }}
                    className={cn("group flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors hover:bg-sunken/50 pointer-coarse:min-h-14", compact && "max-sm:py-2 max-sm:pointer-coarse:min-h-12")}
                  >
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-sunken max-sm:size-7 text-ink-2 transition-colors group-hover:bg-brand-wash group-hover:text-brand-ink">
                      <r.icon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[12.5px] font-medium text-ink">{r.label}</span>
                      <span className="block truncate text-[12px] text-ink-3">{r.hint ?? r.ask}</span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="mx-auto flex max-w-3xl flex-col gap-8 py-6">
            {turns.map((t,idx) => {
              if (t.live) return <LiveTurn history={turns.slice(0,idx).flatMap(x=>x.live?.cards?.flatMap(c=>c.kind==="audit"?[c.data as Audit]:[])??[])} retry={t.files?.length?undefined:()=>setPlan({initial:t.prompt,planning:false})} key={t.id} turn={t} credits={credits} onResend={resend} onAsk={(q) => submitRef.current?.(q)} />;
              const steps = (t.run as Run).steps.slice(0, t.shown);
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
        <div className="@container mx-auto max-w-3xl">
          {!compact && <div className="mb-1 flex justify-end gap-2"><button className="min-h-8 rounded-full border border-line bg-surface px-3 text-xs font-medium disabled:opacity-50" disabled={busy||reading||files.length>=3||!capacity} onClick={()=>setScan({cv:false})}>Scan document</button><button disabled={busy||reading} onClick={()=>setPlan({initial:value,planning:true})} className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs font-medium disabled:opacity-50"><FileText className="size-3.5"/>Plan research</button></div>}
          {restoredThread && !files.length && <p role="status" className="mb-2 text-[11px] text-ink-3">Reattach any original documents to continue discussing their contents. Document text is not restored with chat history.</p>}
          <PromptComposer
            key={threadId.current}
            value={value}
            onValueChange={setValue}
            onSubmit={submit}
            onStop={stop}
            status={status}
            disabled={reading}
            placeholder="Ask, check or draft"
            onFilesSelected={(fs) => void attach(fs)}
            accept={ATTACH_ACCEPT+",.jpg,.jpeg,.png,.webp"}
            attachments={
              files.length > 0 || reading ? (
                <div className="flex flex-wrap items-center gap-1.5 px-1 pb-1">
                  {files.map((f) => (
                    <span
                      key={f.id}
                      className={cn("inline-flex max-w-[260px] items-center gap-1.5 rounded-xl border px-2 py-1 text-[11.5px]", f.error ? "border-warn/40 bg-warn-wash/50 text-warn" : "border-line bg-surface text-ink-2")}
                      title={f.error ?? undefined}
                    >
                      <FileText className="size-3.5 shrink-0" />
                      <span className="truncate">{f.name}</span>
                      <span className="shrink-0 text-ink-3">{f.error ? "can't read" : f.pages ? `${f.pages} pp · Ready` : "Ready"}</span>
                      {f.error && f.source && /\.(pdf|png|jpe?g|webp)$/i.test(f.name) && <button type="button" className="underline" onClick={()=>setScan({initial:f.source,cv:false})}>Scan</button>}
                      <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles((fs) => fs.filter((x) => x.id !== f.id))} className="tap relative -mr-0.5 grid size-4 place-items-center rounded-full hover:bg-sunken">
                        <X className="size-3" />
                      </button>
                    </span>
                  ))}
                  {reading && (
                    <span className="inline-flex items-center gap-1.5 text-[11.5px] text-ink-3">
                      <Loader2 className="size-3.5 animate-spin" /> Reading on this device
                    </span>
                  )}
                  {files.find((f) => f.error) && <span role="alert" className="basis-full text-[11.5px] text-warn">{files.find((f) => f.error)?.error} Remove unreadable files before sending.</span>}
                  {files.some(f=>f.truncated) && <span className="basis-full text-[11.5px] text-warn">Only the first 30,000 characters of a long document are available.</span>}
                  {files.some(f=>!f.error&&!f.id.startsWith("about-")) && <span className="basis-full text-[11px] text-ink-3">Files stay attached for follow-ups until you remove them. Each send uses the quoted credits.</span>}
                </div>
              ) : undefined
            }
            // The only credit indicator in the chat (13 Dec 2026): a small ring right beside the send button.
            beforeSend={LIVE ? <CreditRing wallet={credits.wallet} onTopUp={() => setTopUp(true)} /> : undefined}
            toolbar={
              <>
                {LIVE && <VoiceButton onText={(t) => setValue((v) => (v ? `${v} ${t}` : t))} />}
                {/* The mode (16 Dec 2026: one pill at every width; five labelled chips in a row crowded the composer
                    and wrapped "Literature review" onto two lines). The pill shows the current mode and opens a
                    menu above the composer, each mode with the line that says what it does. Portalled, so the
                    composer's toolbar strip cannot clip it. */}
                <div>
                  <DropdownMenu
                    label="Mode"
                    side="top"
                    minWidth={250}
                    maxWidth={290}
                    trigger={
                      <button
                        type="button"
                        aria-label={`Mode: ${current.label}`}
                        className="tap relative inline-flex h-8 max-w-full items-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-medium text-foreground transition-colors hover:bg-accent [&_svg]:size-3.5 [&_svg]:shrink-0"
                      >
                        <span className="text-muted-foreground">{current.icon}</span>
                        <span className="truncate">{current.label}</span>
                        <ChevronDown className="text-muted-foreground" />
                      </button>
                    }
                    items={[
                      { type: "label", label: "What the answer does" },
                      ...MODES.map((m) => ({
                        id: m.value,
                        label: m.label,
                        description: m.description,
                        icon: m.value === mode ? <Check /> : <span />,
                        onSelect: () => setMode(m.value),
                      })),
                    ]}
                  />
                </div>
              </>
            }
          />
          <ComposerNote live={LIVE} wallet={credits.wallet} out={out} onTopUp={() => setTopUp(true)} />
        </div>
      </div>
      {scan&&<Suspense fallback={<span role="status">Opening document tools…</span>}><ChatIntake {...scan} capacity={capacity} close={()=>setScan(null)} attach={text=>setFiles(fs=>[...fs.filter(f=>!scan.initial||f.source!==scan.initial),{id:crypto.randomUUID(),name:scan.initial?.name??"Document.txt",size:text.length,kind:"txt",text}])}/></Suspense>}
      {plan&&<PlanDialog quote={quote} initial={plan.initial} planning={plan.planning} live={LIVE} files={files.filter(f=>!f.error&&f.text).map(f=>f.name)} remaining={credits.wallet?.remaining} topUp={request=>{setValue(request);setPlan(null);setTopUp(true)}} close={()=>setPlan(null)} send={p=>{if(plan.retryId!==undefined)setTurns(ts=>ts.map(x=>x.id===plan.retryId&&x.live?{...x,live:{...x.live,resent:true}}:x));setPlan(null);if(LIVE)submit(p,true);else setValue(p)}}/>}
      {LIVE && (
        <HistorySheet
          open={historyOpen}
          onOpenChange={setHistoryOpen}
          current={turns.length ? threadId.current : null}
          onPick={(id) => {
            if (id === threadId.current && turns.length) return;
            stop();
            void loadThread(id).then((ok) => ok || toast.error("That conversation couldn't be opened"));
          }}
          onDeleted={(id) => id === threadId.current && newChat()}
        />
      )}
      <TopUpDialog
        open={topUp}
        onOpenChange={setTopUp}
        packs={credits.packs}
        paymentsReady={credits.paymentsReady}
        onCheckoutOpened={()=>toast("Checkout opened. Return here after payment.")}
      />
    </div>
  );
}
