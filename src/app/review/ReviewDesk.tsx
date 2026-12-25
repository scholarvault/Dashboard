/**
 * The review desk: where a reviewer reads one paper and writes the review.
 *
 * The job (learned from the beta's conference_reviews table): scores per
 * criterion (originality, methodology, relevance, clarity, 1 to 5), a
 * recommendation (accept, minor revision, major revision, reject), comments
 * to the authors, confidential comments to the chair, and a conflict check
 * before reading.
 *
 * The interaction is new:
 *   1. A fairness gate before the paper opens, with the automatic check's result.
 *   2. Notes pinned to the section they are about, each marked as a strength,
 *      a fix or a question, and each either for the authors or the chair only.
 *   3. A dock at the bottom where each score is chosen by what it means, not by
 *      a number, and the verdict shows what your scores suggest.
 *   4. A preview of exactly what the authors and the chair receive, built from
 *      the notes, before you hold to send.
 *
 * Demo data on: the paper is a sample, the draft is kept in this browser, and
 * sending saves nothing anywhere else.
 *
 * Demo data off (12 Dec 2026): the same desk on a real assignment
 * (src/app/real/reviewer.ts useLiveDesk). The gate answers production's
 * conflict PATCH; the paper opens only through the tracked document route,
 * and sending is refused (here and by the server) until it was opened; a
 * verdict autosaves a draft; Hold to send submits to the chair. Notes become
 * the comments to the authors and the confidential comments production keeps.
 * Author names never reach this page.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Check, ChevronDown, CircleHelp, ClipboardCheck, EyeOff, FileText, Loader2, Lock, MessageSquarePlus, PenLine, Scale, ShieldCheck, ShieldQuestion, Sparkles, ThumbsUp, Trash2, TriangleAlert, Wrench, X } from "lucide-react";
import { HoldToConfirm } from "@/components/hairline/hold-to-confirm";
import { SidebarTrigger } from "@/components/hairline/sidebar";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetPopup } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { toast } from "@/components/hairline/toast-stack";
import { Tag } from "@/widgets/kit";
import { useDemo } from "@/app/demo";
import { useMe } from "@/app/api";
import { reviewDraftKey,chooseReviewDraft } from "@/app/convenience/drafts";
import { notesToText, paragraphs, reviewOf, shortDate, textToNotes, useAutosave, useLiveDesk, useReviewerLive } from "@/app/real/reviewer";
import { PAPERS, type Paper } from "./papers";

/* ── the review's shape ──────────────────────────────────── */

type Crit = "originality" | "methodology" | "relevance" | "clarity";
type Verdict = "reject" | "major_revision" | "minor_revision" | "accept";
type Kind = "strength" | "fix" | "question";
type Note = { id: string; section: string; kind: Kind; text: string; chairOnly: boolean };
type Draft = { fair: "yes" | "conflict" | null; notes: Note[]; scores: Partial<Record<Crit, number>>; verdict: Verdict | null; sentAt: string | null };

const BLANK: Draft = { fair: null, notes: [], scores: {}, verdict: null, sentAt: null };

/** What each score means, per criterion. The reviewer picks the sentence. */
const CRITERIA: { id: Crit; label: string; anchors: [string, string, string, string, string] }[] = [
  {
    id: "originality",
    label: "Originality",
    anchors: ["Repeats known work without saying what is new", "A small variation on known work", "A useful extension of known work", "A clear new contribution", "Opens a direction others will build on"],
  },
  {
    id: "methodology",
    label: "Method",
    anchors: ["The method cannot support the claims", "Major gaps: missing baselines, data or controls", "Sound, with gaps the authors can fix", "Sound and well justified", "Rigorous; someone else could reproduce it"],
  },
  {
    id: "relevance",
    label: "Relevance",
    anchors: ["Outside the track's scope", "Touches the track loosely", "Fits the track", "Squarely on the track's questions", "Central to the track; its audience needs this"],
  },
  {
    id: "clarity",
    label: "Clarity",
    anchors: ["Hard to follow throughout", "Key parts are unclear", "Readable with some effort", "Clear and well organised", "Easy to read; the figures carry the argument"],
  },
];

const VERDICTS: { id: Verdict; label: string; then: string; tone: string }[] = [
  { id: "reject", label: "Reject", then: "Declined for this edition. Your notes tell the authors why.", tone: "border-bad bg-bad-wash text-bad" },
  { id: "major_revision", label: "Major revision", then: "The authors revise, and the paper comes back for another review.", tone: "border-warn bg-warn-wash text-warn" },
  { id: "minor_revision", label: "Minor revision", then: "The authors fix the points you list; the chair checks the changes.", tone: "border-ink bg-sunken text-ink" },
  { id: "accept", label: "Accept", then: "The paper goes to the programme as it is.", tone: "border-ok bg-ok-wash text-ok" },
];

const KINDS: Record<Kind, { label: string; icon: typeof ThumbsUp; cls: string }> = {
  strength: { label: "Strength", icon: ThumbsUp, cls: "text-ok" },
  fix: { label: "Needs a fix", icon: Wrench, cls: "text-warn" },
  question: { label: "Question", icon: CircleHelp, cls: "text-info" },
};

/** What the four scores point to. Weak method caps the verdict at major revision. */
function suggest(scores: Draft["scores"]): Verdict | null {
  const vals = CRITERIA.map((c) => scores[c.id]);
  if (vals.some((v) => !v)) return null;
  const mean = (vals as number[]).reduce((a, b) => a + b, 0) / vals.length;
  let v: Verdict = mean >= 4.25 ? "accept" : mean >= 3.25 ? "minor_revision" : mean >= 2.25 ? "major_revision" : "reject";
  if ((scores.methodology ?? 5) <= 2 && (v === "accept" || v === "minor_revision")) v = "major_revision";
  return v;
}

const step = (v: Verdict) => VERDICTS.findIndex((x) => x.id === v);
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

/** The draft for one paper, kept in this browser. A real review already on the server starts from `initial`. */
function useDraft(id:string,initial:Draft|null|undefined,account:string|null,submitted:boolean,revision:string|null|undefined){
  const key=account?reviewDraftKey(account,id):"sv:review:sample:v2:"+encodeURIComponent(id);
  const storage=()=>account?localStorage:sessionStorage;
  const [loaded]=useState(()=>{
    try{return chooseReviewDraft<Draft>(JSON.parse(storage().getItem(key)??"null"),initial??BLANK,revision)}
    catch{return {draft:initial??BLANK,conflict:false}}
  });
  const [draft,setDraft]=useState(loaded.draft);
  useEffect(()=>{
    try{
      // Preserve an older local version if the authoritative server revision differs.
      if(loaded.conflict)return;
      if(submitted||draft.sentAt||!(draft.notes.length||Object.keys(draft.scores).length||draft.verdict))storage().removeItem(key);
      // No copying a server draft into browser storage just by viewing it.
      else if(draft!==loaded.draft)storage().setItem(key,JSON.stringify({draft,revision}));
    }catch{/* browser storage unavailable */}
  },[key,draft,submitted,revision,loaded]);
  return [draft,setDraft,loaded.conflict] as const;
}
/* ── the desk ────────────────────────────────────────────── */

export function ReviewDesk({ id, onBack }: { id: string; onBack: () => void }) {
  const [demo] = useDemo();
  const live = useReviewerLive();
  const me=useMe();
  const account=me.live&&!me.error&&me.data?.workspaces.reviewer?me.data.userId:null;
  if(!demo)return live&&me.isLoading?<DeskLoading onBack={onBack}/>:account?<LiveDesk key={account+":"+id} id={id} account={account} onBack={onBack}/>:<NoPaper onBack={onBack}/>;
  const paper = PAPERS[id];
  if (!paper) return <NoPaper onBack={onBack} />;
  return <Desk key={id} paper={paper} onBack={onBack} />;
}

/** What the desk needs from a real assignment. Absent with Demo data on. */
type LiveApi = {
  /** The gate's answer, from the assignment: null until they answer. */
  fair: Draft["fair"];
  sentAt: string | null;
  opened: string | null;
  initial: Draft | null;
  revision: string | null | undefined;
  declare: (conflict: boolean) => Promise<void>;
  save: (d: Draft, submit: boolean) => Promise<void>;
};

const CRIT_IDS = CRITERIA.map((c) => c.id);

/** A real assignment in the designed desk (production's routes; see src/app/real/reviewer.ts). */
function LiveDesk({ id, account, onBack }: { id: string; account:string; onBack: () => void }) {
  const { asg, checks, conference, declare, openPaper, save } = useLiveDesk(id, true);
  const [opening, setOpening] = useState(false);
  const a = asg.data?.assignment;
  const r = reviewOf(a);
  const sectionTitle = (s: string) => (s === "abstract" ? "Abstract" : "The full paper");
  const sectionOf = (t: string) => (t.toLowerCase().startsWith("abstract") ? "abstract" : "paper");

  if (asg.isLoading) return <DeskLoading onBack={onBack} />;
  if (asg.error || !a) return <NoPaper onBack={onBack} reason={(asg.error as Error | null)?.message} onRetry={asg.error ? () => void asg.refetch() : undefined} />;

  const open = async () => {
    setOpening(true);
    try {
      await openPaper();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The paper couldn't be opened");
    } finally {
      setOpening(false);
    }
  };
  const days = a.due_at ? Math.ceil((Date.parse(a.due_at) - Date.now()) / 86_400_000) : null;
  const type = String(a.submission.submission_type ?? "paper").replace(/_/g, " ");
  const paper: Paper = {
    id: a.submission.submission_number,
    title: a.submission.title,
    conference,
    track: a.submission.track?.name ?? "No track",
    type: type[0].toUpperCase() + type.slice(1),
    dueDays: days,
    keywords: a.submission.keywords ?? [],
    checks: checks.data?.checks ?? [{ label: checks.error ? "The automatic check didn't answer. Judge from what you know." : "Checking authors and affiliations…", ok: !checks.error }],
    overlap: checks.data?.overlap ?? null,
    sections: [
      { id: "abstract", title: "Abstract", body: paragraphs(a.submission.abstract) },
      { id: "paper", title: "The full paper", body: [], node: <PaperFile opened={a.manuscript_downloaded_at} busy={opening} onOpen={() => void open()} /> },
    ],
  };
  const initial: Draft | null = r
    ? {
        fair: "yes",
        notes: [...textToNotes(r.comments_to_author, false, sectionOf, "paper"), ...textToNotes(r.confidential_comments, true, sectionOf, "paper")],
        scores: Object.fromEntries(Object.entries(r.scores ?? {}).filter(([k, v]) => CRIT_IDS.includes(k as Crit) && typeof v === "number")) as Draft["scores"],
        verdict: (VERDICTS.some((v) => v.id === r.recommendation) ? r.recommendation : null) as Verdict | null,
        sentAt: null,
      }
    : null;
  const sentAt = r?.status === "submitted" ? (r.submitted_at ?? r.updated_at ?? new Date().toISOString()) : null;
  const fair: Draft["fair"] = a.conflict_status === "declared" || a.status === "declined" ? "conflict" : a.status === "assigned" && !r ? null : "yes";
  const live: LiveApi = {
    fair,
    sentAt,
    opened: a.manuscript_downloaded_at,
    initial,
    revision:r?.updated_at??(r?undefined:null),
    declare,
    save: (d, submit) =>
      save({
        scores: d.scores as Record<string, number>,
        recommendation: d.verdict ?? "",
        comments_to_author: notesToText(d.notes.filter((n) => !n.chairOnly), sectionTitle),
        confidential_comments: notesToText(d.notes.filter((n) => n.chairOnly), sectionTitle),
        submit,
      }),
  };
  return <Desk key={a.id} paper={paper} onBack={onBack} live={live} storeKey={a.id} account={account}/>;
}

/** The real paper's panel under "The full paper": open it through the tracked route. */
function PaperFile({ opened, busy, onOpen }: { opened: string | null; busy: boolean; onOpen: () => void }) {
  return (
    <div className={cn("mt-2 flex flex-wrap items-center gap-3 rounded-xl border p-3.5", opened ? "border-line bg-surface" : "border-warn/40 bg-warn-wash/50")}>
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", opened ? "bg-ok-wash text-ok" : "bg-warn-wash text-warn")}>{opened ? <Check className="size-4" /> : <FileText className="size-4" />}</span>
      <div className="min-w-0 flex-1 text-[13px]">
        <p className="font-medium text-ink">{opened ? `You opened the paper ${new Date(opened).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}` : "Open the paper before you score it"}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-ink-3">{opened ? "It downloads again from here. The chair sees when it was opened." : "Your review can't be sent until you have opened the paper. The chair sees when it was opened."}</p>
      </div>
      <Button size="sm" variant={opened ? "outline" : "default"} disabled={busy} onClick={onOpen}>
        {busy ? <Loader2 className="animate-spin" /> : <FileText />} {opened ? "Open again" : "Open the paper"}
      </Button>
    </div>
  );
}

function DeskLoading({ onBack }: { onBack: () => void }) {
  return (
    <div className="flex h-full min-h-0 flex-col" aria-busy="true">
      <header className="flex max-h-[32dvh] shrink-0 items-center gap-2 overflow-y-auto border-b border-line bg-paper/90 px-3 py-2.5 sm:gap-3 sm:px-5">
        <SidebarTrigger className="-ml-1 shrink-0 md:hidden" />
        <Button size="icon-sm" variant="ghost" onClick={onBack} aria-label="Back to assignments">
          <ArrowLeft />
        </Button>
        <div className="flex flex-1 flex-col gap-1.5">
          <div className="h-2.5 w-40 animate-pulse rounded bg-sunken" />
          <div className="h-3.5 w-72 max-w-full animate-pulse rounded bg-sunken" />
        </div>
      </header>
      <div className="mx-auto w-full max-w-5xl px-4 pt-6 sm:px-6">
        <div className="h-6 w-2/3 animate-pulse rounded bg-sunken" />
        <div className="mt-6 h-40 max-w-[640px] animate-pulse rounded-xl bg-sunken" />
      </div>
    </div>
  );
}

function Desk({ paper, onBack, live, storeKey,account=null }: { paper: Paper; onBack: () => void; live?: LiveApi; storeKey?: string;account?:string|null }) {
  const [draft, setDraft, localConflict] = useDraft(storeKey ?? paper.id, live?.initial,account,!!live?.sentAt,live?live.revision:null);
  const [sendOpen, setSendOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const fair = live ? live.fair : draft.fair;
  const sentAt = live ? live.sentAt : draft.sentAt;
  const locked = sentAt !== null;
  const answer = (conflict: boolean) => {
    if (!live) return set({ fair: conflict ? "conflict" : "yes" });
    setBusy(true);
    live
      .declare(conflict)
      .catch((e: unknown) => toast.error(e instanceof Error ? e.message : "That didn't go through"))
      .finally(() => setBusy(false));
  };
  // A real draft saves itself once there is a verdict; nothing is written until the reviewer changes something.
  const saved = useAutosave(JSON.stringify({ n: draft.notes.map((n) => [n.section, n.kind, n.text, n.chairOnly]), s: draft.scores, v: draft.verdict }), Boolean(live) && fair === "yes" && !locked && draft.verdict !== null, () => live!.save(draft, false));

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex shrink-0 items-center gap-2 border-b border-line bg-paper/90 px-3 py-2.5 backdrop-blur sm:gap-3 sm:px-5">
        <SidebarTrigger className="-ml-1 shrink-0 md:hidden" />
        <Button size="icon-sm" variant="ghost" onClick={onBack} aria-label="Back to assignments">
          <ArrowLeft />
        </Button>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] text-ink-3 [overflow-wrap:anywhere]">
            {paper.conference} · {paper.track} · <span className="font-mono">#{paper.id}</span>
          </p>
          <h1 className="text-pretty text-sm font-semibold text-ink [overflow-wrap:anywhere]">{paper.title}</h1>
        </div>
        <div className="hidden flex-wrap items-center gap-1.5 lg:flex">
          <Tag className="gap-1">
            <EyeOff className="size-3" /> Authors hidden
          </Tag>
          {!live && <Tag className="bg-warn-wash text-warn">Sample paper</Tag>}
          {fair === null && <Tag className="bg-brand-wash text-brand-ink">Conflict check needed</Tag>}
          {live && fair === "yes" && (live.opened ? <Tag className="bg-ok-wash text-ok">Paper opened</Tag> : <Tag className="bg-warn-wash text-warn">Paper not opened</Tag>)}
        </div>
        {paper.dueDays !== null && !locked && (
          <span className={cn("num shrink-0 text-xs font-medium", paper.dueDays <= 3 ? "text-bad" : "text-ink-2")}>{paper.dueDays === 0 ? "Due today" : paper.dueDays < 0 ? `${-paper.dueDays} ${paper.dueDays === -1 ? "day" : "days"} late` : `Due in ${paper.dueDays} ${paper.dueDays === 1 ? "day" : "days"}`}</span>
        )}
      </header>
      <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-line bg-surface px-4 py-1.5 text-[11px] text-ink-2 lg:hidden">
        <span className="inline-flex items-center gap-1 font-medium"><EyeOff className="size-3.5" /> Authors hidden</span>
        <span>·</span>
        <span>{fair === null ? "Conflict check needed" : fair === "conflict" ? "Conflict declared" : locked ? "Review submitted" : "Conflict check complete"}</span>
        {!live && <span className="ml-auto">Sample paper</span>}
        {live && fair === "yes" && !locked && <SaveState state={saved} verdict={draft.verdict !== null} />}
      </div>

      {localConflict && !locked && <p role="status" className="mx-3 mt-2 rounded-xl border border-warn/40 bg-warn-wash px-3 py-2 text-xs text-warn">A different saved review version exists. The server version is open; earlier browser edits are kept on this device. New browser draft saving is paused for this review, but server saving still works.</p>}
      {fair === null ? (
        <FairnessGate paper={paper} busy={busy} onFair={() => answer(false)} onConflict={() => answer(true)} />
      ) : fair === "conflict" ? (
        <Returned live={Boolean(live)} onUndo={() => set({ fair: null })} onBack={onBack} />
      ) : (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {locked && <SentBanner live={Boolean(live)} at={sentAt!} onReopen={() => set({ sentAt: null })} />}
            <PaperView paper={paper} notes={draft.notes} locked={locked} onNotes={(notes) => set({ notes })} />
          </div>
          <Dock
            draft={draft}
            locked={locked}
            status={live && !locked ? <span className="hidden lg:inline"><SaveState state={saved} verdict={draft.verdict !== null} /></span> : null}
            onScore={(c, n) => setDraft((d) => ({ ...d, scores: { ...d.scores, [c]: n } }))}
            onVerdict={(verdict) => set({ verdict })}
            onSend={() => setSendOpen(true)}
          />
          <SendSheet open={sendOpen} onOpenChange={setSendOpen} paper={paper} draft={draft} opened={live ? live.opened : undefined} onSend={live ? () => live.save(draft, true) : undefined} onSent={() => set({ sentAt: new Date().toISOString() })} />
        </>
      )}
    </div>
  );
}

/** The dock's quiet line about the real draft. */
function SaveState({ state, verdict }: { state: ReturnType<typeof useAutosave>; verdict: boolean }) {
  const text = state.kind === "saving" ? "Saving draft…" : state.kind === "saved" ? `Draft saved ${new Date(state.at!).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}` : state.kind === "error" ? state.error : verdict ? "Draft saves as you go" : "Pick a verdict to save a draft";
  return <span role="status" className={cn("text-[11px] [overflow-wrap:anywhere]", state.kind === "error" ? "text-bad" : "text-ink-3")}>{text}</span>;
}

/* ── 1. fairness gate ────────────────────────────────────── */

function FairnessGate({ paper, busy = false, onFair, onConflict }: { paper: Paper; busy?: boolean; onFair: () => void; onConflict: () => void }) {
  const clear = paper.overlap === null;
  return (
    <div className="grid min-h-0 flex-1 place-items-center overflow-y-auto px-5 py-4 sm:py-10">
      <div className="w-full max-w-md">
        <span className={cn("grid size-11 place-items-center rounded-xl", clear ? "bg-ok-wash text-ok" : "bg-warn-wash text-warn")}>{clear ? <ShieldCheck className="size-5" /> : <ShieldQuestion className="size-5" />}</span>
        <h2 className="mt-4 text-lg font-semibold tracking-tight text-ink">Can you judge this paper fairly?</h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-2">The paper stays closed until you answer. Saying no is normal: the chair finds another reviewer and nothing counts against you.</p>

        <div className={cn("mt-5 rounded-xl border p-3.5", clear ? "border-line bg-surface" : "border-warn/40 bg-warn-wash/50")}>
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-3">What we checked</p>
          <ul className="mt-2 flex flex-col gap-1.5 text-[13px]">
            {paper.checks.map((c) => (
              <li key={c.label} className="flex items-start gap-2">
                {c.ok ? <Check className="mt-0.5 size-3.5 shrink-0 text-ok" /> : <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-warn" />}
                <span className={c.ok ? "text-ink-2" : "text-ink"}>{c.label}</span>
              </li>
            ))}
          </ul>
          {!clear && <p className="mt-2.5 border-t border-warn/30 pt-2.5 text-xs leading-relaxed text-ink-2">{paper.overlap} A shared institution is not a conflict by itself. A shared lab, a recent co-author or a supervisor is.</p>}
        </div>

        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          <button type="button" disabled={busy} onClick={onFair} className="group rounded-xl border border-ink bg-ink p-3.5 text-left text-primary-foreground transition-transform active:scale-[.98] disabled:opacity-60">
            <span className="text-sm font-semibold">Yes, open the paper</span>
            <span className="mt-0.5 block text-xs opacity-75">I have no tie to the authors or this work.</span>
          </button>
          <button type="button" disabled={busy} onClick={onConflict} className="rounded-xl border border-line bg-surface p-3.5 text-left transition-colors hover:border-line-strong active:scale-[.98] disabled:opacity-60">
            <span className="text-sm font-semibold text-ink">No, I have a conflict</span>
            <span className="mt-0.5 block text-xs text-ink-3">Send it back to the chair.</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function Returned({ live = false, onUndo, onBack }: { live?: boolean; onUndo: () => void; onBack: () => void }) {
  return (
    <div className="grid flex-1 place-items-center px-5 py-10 text-center">
      <div className="max-w-sm">
        <span className="mx-auto grid size-11 place-items-center rounded-xl bg-sunken text-ink-2">
          <ShieldCheck className="size-5" />
        </span>
        <h2 className="mt-4 text-lg font-semibold text-ink">Returned to the chair</h2>
        <p className="mt-1 text-sm text-ink-2">{live ? "You declared a conflict. The chair will assign someone else; nothing counts against you. If you answered by mistake, write to the chair." : "You did not open the paper. The chair will assign someone else. (Demo: kept in this browser only.)"}</p>
        <div className="mt-5 flex justify-center gap-2">
          {!live && (
            <Button variant="outline" onClick={onUndo}>
              I answered by mistake
            </Button>
          )}
          <Button onClick={onBack}>Back to assignments</Button>
        </div>
      </div>
    </div>
  );
}

/* ── 2. the paper, with notes pinned to sections ─────────── */

function PaperView({ paper, notes, locked, onNotes }: { paper: Paper; notes: Note[]; locked: boolean; onNotes: (n: Note[]) => void }) {
  const [composing, setComposing] = useState<string | null>(null);
  return (
    <article className="mx-auto w-full max-w-5xl px-4 pb-10 pt-6 sm:px-6">
      <div className="max-w-[640px]">
        <p className="text-xs text-ink-3">
          {paper.type}
          {paper.pages ? ` · ${paper.pages} pages` : ""}
          {paper.keywords.length ? ` · keywords: ${paper.keywords.join(", ")}` : ""}
        </p>
        <h2 className="mt-1.5 text-xl font-semibold leading-snug tracking-tight text-ink sm:text-2xl">{paper.title}</h2>
        <p className="mt-2 text-xs text-ink-3">Author names and affiliations are hidden from you, and yours from them.</p>
      </div>

      <div className="mt-6 flex flex-col gap-8">
        {paper.sections.map((s) => {
          const mine = notes.filter((n) => n.section === s.id);
          return (
            <section key={s.id} className="grid gap-4 xl:grid-cols-[minmax(0,640px)_minmax(0,1fr)]">
              <div className="min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[13px] font-semibold uppercase tracking-wide text-ink-3">{s.title}</h3>
                  {!locked && (
                    <button type="button" onClick={() => setComposing(s.id)} className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-ink-3 hover:bg-sunken hover:text-ink">
                      <MessageSquarePlus className="size-3.5" /> Note
                    </button>
                  )}
                </div>
                <div className="mt-2 flex flex-col gap-3 text-[15px] leading-7 text-ink-2">
                  {s.body.map((p, i) => (
                    <p key={i}>{p}</p>
                  ))}
                </div>
                {s.node}
              </div>
              <div className="flex min-w-0 flex-col gap-2 xl:pt-7">
                {mine.map((n) => (
                  <NoteCard key={n.id} note={n} locked={locked} onChange={(next) => onNotes(notes.map((x) => (x.id === n.id ? next : x)))} onDelete={() => onNotes(notes.filter((x) => x.id !== n.id))} />
                ))}
                <AnimatePresence>
                  {composing === s.id && (
                    <Composer
                      section={s.title}
                      onCancel={() => setComposing(null)}
                      onAdd={(n) => {
                        onNotes([...notes, { ...n, id: crypto.randomUUID(), section: s.id }]);
                        setComposing(null);
                      }}
                    />
                  )}
                </AnimatePresence>
              </div>
            </section>
          );
        })}
      </div>
    </article>
  );
}

function Composer({ section, onAdd, onCancel }: { section: string; onAdd: (n: Omit<Note, "id" | "section">) => void; onCancel: () => void }) {
  const [kind, setKind] = useState<Kind>("fix");
  const [text, setText] = useState("");
  const [chairOnly, setChairOnly] = useState(false);
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }} className="rounded-xl border border-line-strong bg-surface p-3 shadow-sm">
      <p className="text-[11px] text-ink-3">Note on {section}</p>
      <div className="mt-2 flex gap-1" role="radiogroup" aria-label="Kind of note">
        {(Object.keys(KINDS) as Kind[]).map((k) => {
          const K = KINDS[k];
          return (
            <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={cn("inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs font-medium transition-colors", kind === k ? "border-ink bg-ink text-primary-foreground" : "border-line text-ink-2 hover:border-line-strong")}>
              <K.icon className="size-3.5" /> {K.label}
            </button>
          );
        })}
      </div>
      <Textarea autoFocus rows={3} className="mt-2" value={text} onChange={(e) => setText(e.target.value)} placeholder={kind === "strength" ? "What works, and why it matters" : kind === "fix" ? "What to change, and how the authors could do it" : "What you need the authors to explain"} />
      <div className="mt-2 flex items-center gap-2">
        <label className="flex items-center gap-2 text-xs text-ink-2">
          <Switch checked={chairOnly} onCheckedChange={setChairOnly} aria-label="Only the chair sees this" />
          Only the chair sees this
        </label>
        <Button size="sm" variant="ghost" className="ml-auto" onClick={onCancel}>
          Cancel
        </Button>
        <Button size="sm" disabled={!text.trim()} onClick={() => onAdd({ kind, text: text.trim(), chairOnly })}>
          Pin note
        </Button>
      </div>
    </motion.div>
  );
}

function NoteCard({ note, locked, onChange, onDelete }: { note: Note; locked: boolean; onChange: (n: Note) => void; onDelete: () => void }) {
  const K = KINDS[note.kind];
  const thin = !note.chairOnly && note.kind !== "strength" && words(note.text) < 8;
  return (
    <div className={cn("group rounded-xl border bg-surface p-3", note.chairOnly ? "border-dashed border-line-strong" : "border-line")}>
      <div className="flex items-center gap-1.5 text-[11px]">
        <K.icon className={cn("size-3.5", K.cls)} />
        <span className="font-medium text-ink-2">{K.label}</span>
        <span className="text-ink-3">· {note.chairOnly ? "chair only" : "to authors"}</span>
        {!locked && (
          <span className="ml-auto flex opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
            <button type="button" onClick={() => onChange({ ...note, chairOnly: !note.chairOnly })} className="rounded px-1 py-0.5 text-ink-3 hover:bg-sunken hover:text-ink" aria-label={note.chairOnly ? "Show to authors" : "Make chair only"}>
              {note.chairOnly ? <PenLine className="size-3.5" /> : <Lock className="size-3.5" />}
            </button>
            <button type="button" onClick={onDelete} className="rounded px-1 py-0.5 text-ink-3 hover:bg-bad-wash hover:text-bad" aria-label="Delete note">
              <Trash2 className="size-3.5" />
            </button>
          </span>
        )}
      </div>
      <p className="mt-1.5 text-[13px] leading-relaxed text-ink">{note.text}</p>
      {thin && <p className="mt-1.5 text-[11px] text-warn">Short for the authors: say what to change, and how.</p>}
    </div>
  );
}

function SentBanner({ live = false, at, onReopen }: { live?: boolean; at: string; onReopen: () => void }) {
  return (
    <div className="mx-auto mt-4 flex w-full max-w-5xl items-center gap-2 px-4 sm:px-6">
      <div className="flex flex-1 items-center gap-2 rounded-lg bg-ok-wash px-3 py-2 text-xs text-ok">
        <Check className="size-3.5" />
        <span className="flex-1">
          Review sent {new Date(at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}. {live ? "The chair has it." : "Demo: kept in this browser, nothing left it."}
        </span>
        {!live && (
          <button type="button" onClick={onReopen} className="tap relative font-medium hover:underline">
            Reopen
          </button>
        )}
      </div>
      {/* After a review, the reviewer can tell researchers how this conference treats its reviewers (anonymous). */}
      <a href="/review/recognition" className="tap relative inline-flex shrink-0 items-center gap-1 rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium text-ink hover:bg-sunken">
        Rate this conference
      </a>
    </div>
  );
}

/* ── 3. the dock: scores by meaning, and the verdict ─────── */

function Dock({ draft, locked, status, onScore, onVerdict, onSend }: { draft: Draft; locked: boolean; status?: ReactNode; onScore: (c: Crit, n: number) => void; onVerdict: (v: Verdict) => void; onSend: () => void }) {
  // Open on wide screens; on phones it starts folded so the paper has room.
  const [open, setOpen] = useState(() => window.matchMedia("(min-width: 768px)").matches);
  const scored = CRITERIA.filter((c) => draft.scores[c.id]).length;
  const hint = suggest(draft.scores);
  const ready = scored === CRITERIA.length && draft.verdict !== null;
  return (
    <div className="shrink-0 border-t border-line bg-surface/95 backdrop-blur">
      <div className="flex items-center gap-2 px-4 py-2 sm:px-5">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <Scale className="size-4 shrink-0 text-ink-3" />
          <span className="flex min-w-0 items-center gap-2 overflow-hidden text-xs">
            {CRITERIA.map((c) => (
              <span key={c.id} className="hidden shrink-0 items-center gap-1 sm:inline-flex">
                <span className="text-ink-3">{c.label}</span>
                <span className="num font-semibold text-ink">{draft.scores[c.id] ?? "–"}</span>
              </span>
            ))}
            <span className="shrink-0 text-ink-3 sm:hidden">{scored}/4 scored</span>
            <span className="shrink-0 text-ink-3">·</span>
            <span className="truncate font-medium text-ink">{draft.verdict ? VERDICTS[step(draft.verdict)].label : "No verdict yet"}</span>
          </span>
          <ChevronDown className={cn("ml-auto size-4 shrink-0 text-ink-3 transition-transform", open && "rotate-180")} />
        </button>
        {status}
        <Button size="sm" onClick={onSend} disabled={locked} variant={ready ? "default" : "outline"}>
          {locked ? "Sent" : <><span className="sm:hidden">Send</span><span className="hidden sm:inline">Preview and send</span></>}
        </Button>
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }} className="overflow-hidden">
            <div className="grid max-h-[42dvh] gap-x-6 gap-y-4 overflow-y-auto px-4 pb-4 pt-1 sm:px-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
              <div className="grid gap-x-5 gap-y-3 sm:grid-cols-2">
                {CRITERIA.map((c) => (
                  <Ladder key={c.id} crit={c} value={draft.scores[c.id]} locked={locked} onPick={(n) => onScore(c.id, n)} />
                ))}
              </div>
              <VerdictTrack value={draft.verdict} hint={hint} locked={locked} onPick={onVerdict} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Five rising bars; the sentence under them says what the score means. */
function Ladder({ crit, value, locked, onPick }: { crit: (typeof CRITERIA)[number]; value?: number; locked: boolean; onPick: (n: number) => void }) {
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? value ?? null;
  return (
    <div className="min-w-0">
      <div className="flex items-end gap-3">
        <span className="w-[78px] shrink-0 pb-0.5 text-xs font-medium text-ink">{crit.label}</span>
        <div className="flex h-7 flex-1 items-end gap-1" role="radiogroup" aria-label={crit.label} onMouseLeave={() => setHover(null)}>
          {crit.anchors.map((a, i) => {
            const n = i + 1;
            const on = (shown ?? 0) >= n;
            return (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={value === n}
                aria-label={`${n}: ${a}`}
                disabled={locked}
                onMouseEnter={() => setHover(n)}
                onFocus={() => setHover(n)}
                onBlur={() => setHover(null)}
                onClick={() => onPick(n)}
                className={cn("flex-1 rounded-sm transition-colors disabled:cursor-default", on ? (hover !== null && hover !== value ? "bg-ink-3" : "bg-ink") : "bg-sunken hover:bg-line-strong")}
                style={{ height: `${36 + i * 16}%` }}
              />
            );
          })}
        </div>
        <span className="num w-4 shrink-0 pb-0.5 text-right text-xs font-semibold text-ink">{shown ?? ""}</span>
      </div>
      <p className={cn("mt-1 truncate pl-[90px] text-[11px]", shown ? "text-ink-2" : "text-ink-3")}>{shown ? crit.anchors[shown - 1] : "Point at a bar to read what it means"}</p>
    </div>
  );
}

function VerdictTrack({ value, hint, locked, onPick }: { value: Verdict | null; hint: Verdict | null; locked: boolean; onPick: (v: Verdict) => void }) {
  const far = value && hint && Math.abs(step(value) - step(hint)) >= 2;
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-1.5 text-xs font-medium text-ink">
        Your verdict
        {hint && (
          <span className="inline-flex items-center gap-1 font-normal text-ink-3">
            · <Sparkles className="size-3 text-brand" /> scores suggest {VERDICTS[step(hint)].label.toLowerCase()}
          </span>
        )}
      </p>
      <div className="relative mt-2 grid grid-cols-4 gap-1" role="radiogroup" aria-label="Verdict">
        {VERDICTS.map((v) => (
          <button
            key={v.id}
            type="button"
            role="radio"
            aria-checked={value === v.id}
            disabled={locked}
            onClick={() => onPick(v.id)}
            className={cn("relative h-9 rounded-md border px-1 text-[11px] font-medium leading-tight transition-colors", value === v.id ? v.tone : "border-line text-ink-2 hover:border-line-strong", hint === v.id && value !== v.id && "border-dashed border-brand/60")}
          >
            {v.label}
          </button>
        ))}
      </div>
      <p className="mt-1.5 min-h-8 text-[11px] leading-relaxed text-ink-3">
        {value ? VERDICTS[step(value)].then : "Pick one. The chair decides; your verdict is one voice."}
        {far && <span className="mt-1 block text-warn">This is two steps from your scores. Add a chair-only note saying why.</span>}
      </p>
    </div>
  );
}

/* ── 4. preview what each side receives, then send ───────── */

/**
 * `onSend` and `opened` come with a real assignment: Hold to send submits it, and stays off until the paper was
 * opened (the server refuses it too).
 */
function SendSheet({ open, onOpenChange, paper, draft, opened, onSend, onSent }: { open: boolean; onOpenChange: (o: boolean) => void; paper: Paper; draft: Draft; opened?: string | null; onSend?: () => Promise<void>; onSent: () => void }) {
  const [side, setSide] = useState<"authors" | "chair">("authors");
  const toAuthors = draft.notes.filter((n) => !n.chairOnly);
  const toChair = draft.notes.filter((n) => n.chairOnly);
  const scored = CRITERIA.filter((c) => draft.scores[c.id]).length;
  const hint = suggest(draft.scores);
  const far = draft.verdict && hint && Math.abs(step(draft.verdict) - step(hint)) >= 2;
  const titleOf = (id: string) => paper.sections.find((s) => s.id === id)?.title ?? "";

  const checks = useMemo(
    () => [
      { ok: scored === CRITERIA.length, label: scored === CRITERIA.length ? "All four criteria scored" : `${CRITERIA.length - scored} of 4 criteria not scored yet` },
      { ok: draft.verdict !== null, label: draft.verdict ? "Verdict chosen" : "No verdict yet" },
      { ok: toAuthors.length > 0, label: toAuthors.length ? `${toAuthors.length} ${toAuthors.length === 1 ? "note" : "notes"} for the authors` : "Nothing for the authors yet: add at least one note" },
      { ok: !far || toChair.length > 0, label: far && !toChair.length ? "Verdict is far from your scores: tell the chair why" : "Verdict and scores agree, or you explained why" },
      ...(opened === undefined ? [] : [{ ok: Boolean(opened), label: opened ? `You opened the paper ${shortDate(opened)}` : "Open the paper first: a review can't be sent before" }]),
    ],
    [scored, draft.verdict, toAuthors.length, toChair.length, far, opened],
  );
  const ready = checks.every((c) => c.ok);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetPopup showCloseButton={false} className="max-w-[560px] bg-surface">
        <div className="flex h-full flex-col">
          <div className="flex items-start gap-3 border-b border-line px-5 py-4">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] text-ink-3">#{paper.id} · {paper.conference}</p>
              <h2 className="text-base font-semibold text-ink">Before you send</h2>
            </div>
            <SheetClose render={<button type="button" aria-label="Close" className="grid size-8 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-sunken" />}>
              <X className="size-4" />
            </SheetClose>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <ul className="flex flex-col gap-1.5">
              {checks.map((c) => (
                <li key={c.label} className="flex items-center gap-2 text-[13px]">
                  {c.ok ? <Check className="size-3.5 text-ok" /> : <span className="size-3.5 rounded-full border-2 border-warn" />}
                  <span className={c.ok ? "text-ink-2" : "text-ink"}>{c.label}</span>
                </li>
              ))}
            </ul>

            <div className="mt-5 grid grid-cols-2 gap-1 rounded-lg bg-sunken p-1" role="tablist">
              {(["authors", "chair"] as const).map((s) => (
                <button key={s} type="button" role="tab" aria-selected={side === s} onClick={() => setSide(s)} className={cn("h-8 rounded-md text-xs font-medium transition-colors", side === s ? "bg-surface text-ink shadow-sm" : "text-ink-3 hover:text-ink")}>
                  {s === "authors" ? "What the authors receive" : "What the chair sees"}
                </button>
              ))}
            </div>

            {side === "authors" ? (
              <div className="mt-3 rounded-xl border border-line bg-paper p-4 text-[13px] leading-relaxed text-ink-2">
                <p className="text-ink">Review of submission #{paper.id}</p>
                <p className="mt-1 text-xs text-ink-3">From an anonymous reviewer. Scores and the verdict go to the chair, not to you.</p>
                {(["strength", "fix", "question"] as Kind[]).map((k) => {
                  const list = toAuthors.filter((n) => n.kind === k);
                  if (!list.length) return null;
                  return (
                    <div key={k} className="mt-3">
                      <p className="text-xs font-semibold text-ink">{k === "strength" ? "What works" : k === "fix" ? "What to change" : "Questions for you"}</p>
                      <ol className="mt-1 list-decimal space-y-1 pl-4">
                        {list.map((n) => (
                          <li key={n.id}>
                            <span className="text-ink-3">{titleOf(n.section)}: </span>
                            {n.text}
                          </li>
                        ))}
                      </ol>
                    </div>
                  );
                })}
                {!toAuthors.length && <p className="mt-3 text-ink-3">Nothing yet. Pin notes to the paper and they gather here.</p>}
              </div>
            ) : (
              <div className="mt-3 rounded-xl border border-line bg-paper p-4 text-[13px]">
                <dl className="grid grid-cols-2 gap-2">
                  {CRITERIA.map((c) => (
                    <div key={c.id} className="rounded-lg border border-line bg-surface px-2.5 py-2">
                      <dt className="text-[11px] text-ink-3">{c.label}</dt>
                      <dd className="num text-base font-semibold text-ink">{draft.scores[c.id] ?? "–"} <span className="text-xs font-normal text-ink-3">/ 5</span></dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-3 text-xs text-ink-3">Verdict</p>
                <p className="font-medium text-ink">{draft.verdict ? VERDICTS[step(draft.verdict)].label : "Not chosen"}</p>
                <p className="mt-3 text-xs text-ink-3">For the chair only</p>
                {toChair.length ? (
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-ink-2">
                    {toChair.map((n) => (
                      <li key={n.id}>{n.text}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-ink-3">No chair-only notes.</p>
                )}
                <p className="mt-3 text-xs text-ink-3">Plus everything the authors receive.</p>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3 border-t border-line px-5 py-3">
            <p className="flex-1 text-[11px] text-ink-3">{onSend ? "The chair gets it at once, with your scores and verdict. After sending, it can't be changed here." : "Demo: sending keeps it in this browser. You can reopen it until the chair decides."}</p>
            <HoldToConfirm
              disabled={!ready}
              onConfirm={() =>
                onSend
                  ? onSend().then(
                      () => {
                        onSent();
                        setTimeout(() => onOpenChange(false), 900);
                      },
                      (e: unknown) => {
                        toast.error(e instanceof Error ? e.message : "The review wasn't sent");
                        throw e;
                      },
                    )
                  : new Promise<void>((r) =>
                      setTimeout(() => {
                        onSent();
                        r();
                        setTimeout(() => onOpenChange(false), 900);
                      }, 600),
                    )
              }
              labels={{ idle: "Hold to send", success: "Sent to the chair" }}
            />
          </div>
        </div>
      </SheetPopup>
    </Sheet>
  );
}

/* ── empty ───────────────────────────────────────────────── */

export function NoPaper({ onBack, reason, onRetry }: { onBack: () => void; reason?: string; onRetry?: () => void }) {
  return (
    <div className="grid h-full place-items-center px-5 text-center">
      <div className="max-w-sm">
        <span className="mx-auto grid size-11 place-items-center rounded-xl bg-sunken text-ink-3">
          <ClipboardCheck className="size-5" />
        </span>
        <h2 className="mt-4 text-base font-semibold text-ink">{onRetry ? "Couldn’t load this paper" : "No paper open"}</h2>
        <p className="mt-1 text-sm text-ink-2">{onRetry ? "Check your connection and try again." : reason || "Papers a chair assigns to you appear in Assigned to you."}</p>
        {onRetry && <Button className="mt-5 mr-2" onClick={onRetry}>Try again</Button>}
        <Button className="mt-5" variant="outline" onClick={onBack}>
          Back to assignments
        </Button>
      </div>
    </div>
  );
}
