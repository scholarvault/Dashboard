/**
 * The middle and last steps of Abstracts, as production runs them:
 *   1 Screening (ScreeningQueue) → 2 Peer review → 3 Decision.
 *
 * Peer review has two lanes, side by side on a wide screen:
 *  - Reviewers: pick an active committee reviewer (their load and any
 *    conflict shown) or type an email to invite someone new, set the review
 *    deadline on a calendar, and assign. Assigned reviewers show their state
 *    (Invited, Reviewing, Reviewed with a recommendation and score), with
 *    Remind and Remove.
 *  - AI committee review: three agents (Methodology auditor, Literature
 *    specialist, Empirical evidence checker) read the paper; each gives a
 *    score and feedback, then a consensus. "Use in decision" copies the
 *    chair comment into the Decision step. AI supports the chair's decision;
 *    it never makes one.
 *
 * Decision: the evidence (each reviewer and the AI, on one score line) beside
 * the verdict and the note to the author. Add any source to the note (the
 * note says where it came from), edit it, then confirm and send.
 *
 * Sample reviewers, scores and text with Demo data on. With it off the board
 * passes `ops` (real records): the committee's reviewers, Assign and Invite
 * through production's routes, the AI committee review from Sarvam (the
 * ai-review route), and Confirm and send posts the decision.
 */
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BellRing, Bot, CalendarClock, Check, ClipboardCheck, FileText, Gavel, Send, Sparkles, Star, Trash2, UserPlus } from "lucide-react";
import { Combobox, type ComboboxOption } from "@/components/hairline/combobox";
import { DatePicker } from "@/components/hairline/date-picker";
import { SegmentedControl } from "@/components/hairline/segmented-control";
import { TaskProgress } from "@/components/hairline/task-progress";
import { Textarea } from "@/components/hairline/textarea";
import { toast } from "@/components/hairline/toast-stack";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AsyncButton, wait } from "../kit";
import { unavailable, type Availability } from "@/app/real/abstracts";

export type Rec = "accept" | "minor" | "major" | "reject";
export type Assignment = { id: string; name: string; email: string; due: string; state: "invited" | "reviewing" | "reviewed"; rec?: Rec; score?: number; comments?: string; note?: string; opened?: string | null; submittedAt?: string | null };
/** A paper's desk on real records: who can review, and production's actions. */
export type PaperOps = {
  pool: (ComboboxOption & { load: number; tracks: string[]; conflict?: string; availability?: Availability })[];
  assign: (pick: ComboboxOption, isNew: boolean, due: string) => Promise<void>;
  runAi: () => Promise<AiReport>;
  aiBlockedReason?: string;
};
export type AiAgent = { name: string; score: number; feedback: string };
export type AiReport = { agents: AiAgent[]; score: number; verdict: string; comment: string };
export type Verdict = "accepted" | "revision" | "rejected";
export type Draft = { verdict: Verdict; text: string; source?: "ai" | "peer" | "manual" | "mixed" };
export type Desk = { reviewers: Assignment[]; ai?: AiReport; draft?: Draft };

export const REC: Record<Rec, { label: string; tone: string }> = {
  accept: { label: "Accept", tone: "bg-ok-wash text-ok" },
  minor: { label: "Minor changes", tone: "bg-info-wash text-info" },
  major: { label: "Major changes", tone: "bg-warn-wash text-warn" },
  reject: { label: "Reject", tone: "bg-bad-wash text-bad" },
};

/** The committee's reviewers, with how many papers each has open. */
const SAMPLE_POOL: (ComboboxOption & { load: number; tracks: string[]; conflict?: string })[] = [
  { value: "rv1", label: "Dr. S. Pillai", description: "Machine learning · 3 open", initials: "SP", load: 3, tracks: ["Applied ML", "Health informatics"] },
  { value: "rv2", label: "Dr. N. Shah", description: "Applied statistics · 1 open", initials: "NS", load: 1, tracks: ["Applied ML", "Data engineering"] },
  { value: "rv3", label: "Dr. P. George", description: "Network security · 4 open", initials: "PG", load: 4, tracks: ["Security and trustworthy AI", "Networks"] },
  { value: "rv4", label: "Dr. J. Mathew", description: "Data systems · 2 open", initials: "JM", load: 2, tracks: ["Data engineering", "Research systems"] },
  { value: "rv5", label: "Dr. F. Rahman", description: "NLP · 0 open · same institution as one author", initials: "FR", load: 0, tracks: ["Research systems"], conflict: "Same institution as an author" },
];

const AGENTS = ["Methodology auditor", "Literature specialist", "Empirical evidence checker"];

function sampleReport(title: string): AiReport {
  const n = title.length % 7;
  const agents: AiAgent[] = [
    { name: AGENTS[0], score: 3.6 + (n % 3) * 0.3, feedback: "The study design fits the question. The evaluation lacks an ablation for the main component, and the train/test split should be described per district to rule out leakage." },
    { name: AGENTS[1], score: 3.9 + (n % 2) * 0.3, feedback: "Related work is current but misses two recent benchmarks in the same area. Position the contribution against them in one paragraph." },
    { name: AGENTS[2], score: 3.4 + (n % 4) * 0.2, feedback: "Results tables match the claims. Confidence intervals are missing for Table 3; with three seeds, report mean and spread." },
  ];
  const score = Math.round((agents.reduce((a, g) => a + g.score, 0) / agents.length) * 10) / 10;
  return {
    agents,
    score,
    verdict: score >= 4 ? "Accept" : score >= 3.5 ? "Minor revision" : "Major revision",
    comment: [
      "Thank you for your submission. The committee found the work relevant and the method sound.",
      "",
      "Before the camera-ready version, please:",
      "1. Add an ablation for the main component.",
      "2. Describe the data split per district.",
      "3. Report confidence intervals for Table 3.",
      "4. Compare against the two recent benchmarks noted by the reviewers.",
    ].join("\n"),
  };
}

const plusDays = (n: number) => {
  const t = new Date();
  t.setDate(t.getDate() + n);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
};
const nice = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

/* ── step 2: peer review ─────────────────────────────────── */

export function PeerReview({ title, track, desk, onChange, onToDecision, ops }: { title: string; track: string; desk: Desk; onChange: (d: Desk) => void; onToDecision: () => void; ops?: PaperOps }) {
  const reviewed = desk.reviewers.filter((r) => r.state === "reviewed").length;
  // Production lets the chair decide on any evidence; we say plainly when it is thin.
  const strong = reviewed >= 2 || (reviewed >= 1 && !!desk.ai);
  const some = reviewed >= 1 || !!desk.ai || Boolean(ops?.aiBlockedReason);
  const note = strong
    ? "Enough to decide."
    : some
      ? ops?.aiBlockedReason ? "Review the revised PDF before deciding, or assign a reviewer." : `You can decide now, or wait: two reviews, or one with the AI review, make a firmer decision.`
      : "Assign reviewers or run the AI review first.";
  return (
    <div className="flex min-w-0 flex-col gap-3 py-1">
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Reviewers track={track} list={desk.reviewers} onChange={(reviewers) => onChange({ ...desk, reviewers })} ops={ops} />
        <AiLane ops={ops} title={title} report={desk.ai} onReport={(ai) => onChange({ ...desk, ai })} onUse={() => (onChange({ ...desk, draft: { verdict: verdictFrom(desk.ai!.verdict), text: desk.ai!.comment, source: "ai" } }), toast.success("AI feedback copied to the decision", { description: "Edit it there before it goes to the author." }))} />
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-paper px-3 py-2">
        <p className="mr-auto text-xs text-ink-2">
          <span className="num font-semibold text-ink">{reviewed}</span> of {desk.reviewers.length} reviews in{desk.ai ? " · AI review done" : ""}. {note}
        </p>
        <Button size="sm" variant={strong ? "default" : "outline"} disabled={!some} onClick={onToDecision}>
          <Gavel /> Go to decision
        </Button>
      </div>
    </div>
  );
}

function Reviewers({ track, list, onChange, ops }: { track: string; list: Assignment[]; onChange: (l: Assignment[]) => void; ops?: PaperOps }) {
  const [pick, setPick] = useState<ComboboxOption | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [due, setDue] = useState<string | null>(plusDays(14));
  const POOL = ops ? ops.pool : SAMPLE_POOL;
  // Their own availability (Reviewer → Availability): someone paused, away on the due date or at their monthly
  // cap goes to the bottom with the reason, and picking them anyway shows a warning.
  const options = POOL.filter((r) => !list.some((a) => a.id === r.value)).map((r) => {
    const off = unavailable((r as { availability?: Availability }).availability, due);
    return { ...r, description: off ? `${off} · ${r.description ?? ""}` : r.description, group: off ? "Not available" : r.tracks.includes(track) ? `Reviews ${track}` : "Other reviewers" };
  }).sort((a, b) => Number(a.group === "Not available") - Number(b.group === "Not available"));
  const chosen = POOL.find((r) => r.value === pick?.value);
  const isNew = !!pick && !chosen;

  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-2xl border border-line bg-surface p-3">
      <header className="flex items-center gap-2">
        <span className="grid size-7 place-items-center rounded-lg bg-sunken text-ink-2 [&_svg]:size-3.5">
          <ClipboardCheck />
        </span>
        <p className="text-[13px] font-semibold text-ink">Reviewers</p>
        <span className="ml-auto text-[11px] text-ink-3">Names stay hidden from the author</span>
      </header>

      <ul className="flex flex-col gap-1.5">
        <AnimatePresence initial={false}>
          {list.map((a) => (
            <motion.li key={a.id} layout initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden rounded-xl border border-line bg-paper px-2.5 py-2">
              <div className="flex items-center gap-2">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-sunken text-[10px] font-semibold text-ink-2">{a.name.replace(/^Dr\.\s*/, "").split(" ").map((w) => w[0]).join("").slice(0, 2)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-medium text-ink">{a.name}</span>
                  <span className="flex items-center gap-1 text-[11px] text-ink-3">
                    <CalendarClock className="size-3" /> Due {nice(a.due)}
                  </span>
                </span>
                {a.state === "reviewed" && a.rec ? (
                  <span className="flex items-center gap-1">
                    <span className={cn("rounded px-1.5 py-px text-[10px] font-medium", REC[a.rec].tone)}>{REC[a.rec].label}</span>
                    <span className="num text-[11px] font-semibold text-ink">{a.score?.toFixed(1)}</span>
                  </span>
                ) : (
                  <span className={cn("rounded px-1.5 py-px text-[10px] font-medium", a.state === "invited" ? "bg-sunken text-ink-3" : "bg-info-wash text-info")}>{a.state === "invited" ? "Invited" : "Reviewing"}</span>
                )}
                {!ops && a.state !== "reviewed" && (
                  <Button size="icon-xs" variant="ghost" aria-label={`Remind ${a.name}`} onClick={() => toast.success(`Reminder for ${a.name} ready`, { description: "Sample: nothing was sent." })}>
                    <BellRing />
                  </Button>
                )}
                {!ops && (
                  <Button size="icon-xs" variant="ghost" aria-label={`Remove ${a.name}`} onClick={() => onChange(list.filter((x) => x.id !== a.id))}>
                    <Trash2 />
                  </Button>
                )}
              </div>
              {ops && !a.id.startsWith("inv:") && <ReadingCheck opened={a.opened ?? null} submitted={a.submittedAt ?? null} />}
              {a.comments && <p className="mt-1.5 line-clamp-2 border-l-2 border-line-strong pl-2 text-[11px] text-ink-2">{a.comments}</p>}
              {a.note && <p className="mt-1 line-clamp-2 border-l-2 border-brand/40 pl-2 text-[11px] text-ink-3"><span className="font-medium text-ink-2">For the chair only:</span> {a.note}</p>}
            </motion.li>
          ))}
        </AnimatePresence>
        {!list.length && <li className="rounded-xl border border-dashed border-line-strong p-3 text-center text-xs text-ink-3">No reviewers yet.</li>}
      </ul>

      <div className="grid gap-2 border-t border-line pt-3 sm:grid-cols-[minmax(0,1fr)_170px]">
        <Combobox
          label="Assign a reviewer"
          placeholder="Pick a reviewer or type an email"
          searchPlaceholder="Name, topic or email"
          options={options}
          value={pick}
          onValueChange={(v) => (setPick(v), setRefusal(null))}
          onCreate={(q) => (/.+@.+\..+/.test(q) ? { value: q, label: q, description: "New: gets an invitation" } : undefined)}
          createLabel={(q) => `Invite ${q}`}
          clearable
        />
        <DatePicker label="Review due" value={due} min={plusDays(1)} onValueChange={setDue} />
      </div>
      {chosen && unavailable((chosen as { availability?: Availability }).availability, due) && (
        <p className="-mt-1 text-[11px] text-warn">{unavailable((chosen as { availability?: Availability }).availability, due)}. They can still be asked; they may say no.</p>
      )}
      {chosen?.conflict && <p className="-mt-1 text-[11px] text-warn">{chosen.conflict}. Pick someone else unless the chair allows it.</p>}
      {refusal && (
        <p role="alert" className="-mt-1 text-[11px] text-bad">
          {refusal}
        </p>
      )}
      <AsyncButton
        className="self-end"
        disabled={!pick || !due}
        icon={isNew ? <Send /> : <UserPlus />}
        labels={{ idle: isNew ? "Send invitation" : "Assign reviewer", pending: isNew ? "Inviting" : "Assigning", success: "Done" }}
        run={async () => {
          if (ops) {
            try {
              await ops.assign(pick!, isNew, due!);
            } catch (e) {
              // The server's reason (e.g. "An author or co-author cannot review this submission") stays under the
              // button after the toast fades, until the pick changes.
              const why = e instanceof Error ? e.message : undefined;
              setRefusal(`${isNew ? "The invitation wasn't sent" : "Not assigned"}${why ? `: ${why}` : "."}`);
              toast.error(isNew ? "The invitation wasn't sent" : "Not assigned", { description: why });
              throw e;
            }
            setRefusal(null);
            toast.success(isNew ? `Invitation sent to ${pick!.label}` : `${pick!.label} assigned`, { description: `Due ${nice(due!)}. They're emailed now.` });
            setPick(null);
            return;
          }
          await wait(700);
          onChange([...list, { id: pick!.value, name: pick!.label, email: isNew ? pick!.value : `${pick!.value}@example.edu`, due: due!, state: isNew ? "invited" : "reviewing" }]);
          toast.success(isNew ? `Invitation for ${pick!.label} ready` : `${pick!.label} assigned`, { description: `Due ${nice(due!)}. Sample: nothing was sent.` });
          setPick(null);
        }}
      />
    </section>
  );
}

function AiLane({ title, report, onReport, onUse, ops }: { title: string; report?: AiReport; onReport: (r: AiReport) => void; onUse: () => void; ops?: PaperOps }) {
  const [phase, setPhase] = useState<number | null>(null);
  const [startedAt, setStartedAt] = useState(0);
  const run = async () => {
    setStartedAt(Date.now());
    if (ops) {
      // The phases move while Sarvam reads; the report lands when the route answers.
      setPhase(0);
      let i = 0;
      const tick = setInterval(() => setPhase(Math.min(AGENTS.length, ++i)), 2500);
      try {
        onReport(await ops.runAi());
      } catch (e) {
        toast.error("The AI review didn't come back", { description: e instanceof Error ? e.message : "Try again in a moment." });
      } finally {
        clearInterval(tick);
        setPhase(null);
      }
      return;
    }
    for (let i = 0; i < AGENTS.length + 1; i++) {
      setPhase(i);
      await wait(900);
    }
    onReport(sampleReport(title));
    setPhase(null);
  };

  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-2xl border border-line bg-surface p-3">
      <header className="flex items-center gap-2">
        <span className="grid size-7 place-items-center rounded-lg bg-brand-wash text-brand-ink [&_svg]:size-3.5">
          <Sparkles />
        </span>
        <p className="text-[13px] font-semibold text-ink">AI committee review</p>
        {!ops && <span className="ml-auto rounded-full border border-dashed border-line-strong px-1.5 text-[10px] text-ink-3">Sample</span>}
      </header>

      {ops?.aiBlockedReason ? <p className="text-sm text-ink-2">{ops.aiBlockedReason}</p> : phase !== null ? (
        <TaskProgress className="min-w-0" title="Reading the paper" status="running" phases={["Method", "Literature", "Evidence", "Consensus"]} phase={phase} startedAt={startedAt} message={phase < AGENTS.length ? `${AGENTS[phase]} is reading` : "Writing the consensus"} />
      ) : report ? (
        <>
          <div className="flex items-center gap-3 rounded-xl bg-paper p-3">
            <span className="num flex items-center gap-1 text-2xl font-semibold text-ink">
              <Star className="size-4 fill-brand text-brand" /> {report.score.toFixed(1)}
            </span>
            <span className="min-w-0 text-xs text-ink-2">
              Consensus: <span className="font-medium text-ink">{report.verdict}</span>
              <span className="block text-ink-3">Out of 5, from three agents</span>
            </span>
          </div>
          <ul className="flex flex-col gap-1.5">
            {report.agents.map((g, i) => (
              <motion.li key={g.name} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08 }} className="rounded-xl border border-line px-2.5 py-2">
                <p className="flex items-center gap-1.5 text-[12px] font-medium text-ink">
                  <Bot className="size-3.5 text-ink-3" /> {g.name}
                  <span className="num ml-auto text-[11px] font-semibold">{g.score.toFixed(1)}</span>
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-ink-2">{g.feedback}</p>
              </motion.li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={onUse}>
              <FileText /> Use in decision
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void run()}>
              Run again
            </Button>
          </div>
        </>
      ) : (
        <div className="flex flex-col items-start gap-2">
          <p className="text-xs leading-relaxed text-ink-2">A second opinion, or a first one when reviewers are slow: three agents check the method, the literature and the evidence, then agree on a score and a note for the author.</p>
          <Button size="sm" variant="outline" onClick={() => void run()}>
            <Sparkles /> Run AI review
          </Button>
        </div>
      )}
      <p className="text-[11px] text-ink-3">AI feedback supports the chair's decision. It never sends one.</p>
    </section>
  );
}

const verdictFrom = (v: string): Verdict => (/reject/i.test(v) ? "rejected" : /^accept/i.test(v) ? "accepted" : "revision");

/* ── step 3: decision ────────────────────────────────────── */

const VERDICTS: Record<Verdict, { label: string; send: string; tone: string; dot: string }> = {
  accepted: { label: "Accept", send: "Confirm and send acceptance", tone: "", dot: "bg-ok" },
  revision: { label: "Ask for revision", send: "Confirm and send revision request", tone: "", dot: "bg-warn" },
  rejected: { label: "Reject", send: "Confirm and send rejection", tone: "bg-bad text-white hover:bg-bad/90", dot: "bg-bad" },
};
const recVerdict = (r: Rec): Verdict => (r === "reject" ? "rejected" : r === "accept" || r === "minor" ? "accepted" : "revision");

/** One piece of evidence the chair can read and add to the note. */
type Source = { id: string; kind: "peer" | "ai"; who: string; label: string; tone: string; score: number; verdict: Verdict; text: string };

/**
 * Decision desk: what the reviewers and the AI said on the left, the verdict
 * and the note to the author on the right (stacked on a phone, evidence
 * first). The suggestion names where it comes from, and adding feedback
 * never changes the verdict behind the chair's back.
 */
export function Decision({ desk, onChange, onSend, flag, live }: { desk: Desk; onChange: (d: Desk) => void; onSend: (v: Verdict, text: string) => void | Promise<void>; flag?: string; live?: boolean }) {
  const sources: Source[] = [
    ...desk.reviewers
      .filter((r) => r.state === "reviewed" && r.rec)
      .map((r) => ({ id: r.id, kind: "peer" as const, who: r.name, label: REC[r.rec!].label, tone: REC[r.rec!].tone, score: r.score ?? 0, verdict: recVerdict(r.rec!), text: r.comments ?? "" })),
    ...(desk.ai ? [{ id: "ai", kind: "ai" as const, who: "AI committee review", label: desk.ai.verdict, tone: "bg-brand-wash text-brand-ink", score: desk.ai.score, verdict: verdictFrom(desk.ai.verdict), text: desk.ai.comment }] : []),
  ];
  const waiting = desk.reviewers.filter((r) => r.state !== "reviewed").length;
  const suggestion = suggest(sources);
  const draft: Draft = desk.draft ?? { verdict: suggestion?.verdict ?? "revision", text: "" };
  const set = (patch: Partial<Draft>) => onChange({ ...desk, draft: { ...draft, ...patch } });
  const used = (s: Source) => !!s.text && draft.text.includes(s.text);
  const add = (s: Source) => {
    const text = draft.text.trim() ? `${draft.text.trim()}\n\n${s.text}` : s.text;
    const source: Draft["source"] = !draft.text.trim() || draft.source === s.kind ? s.kind : "mixed";
    set({ text, source });
    toast.success(`Added ${s.kind === "ai" ? "the AI feedback" : `${s.who}'s comments`} to the note`, { description: "Edit it before it goes to the author." });
  };
  const avgScore = sources.length ? Math.round((sources.reduce((a, s) => a + s.score, 0) / sources.length) * 10) / 10 : null;

  return (
    <div className="flex min-w-0 flex-col gap-3 py-1">
      {flag && <p className="rounded-lg bg-warn-wash px-3 py-2 text-xs text-warn">Integrity: {flag}</p>}
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        {/* Evidence */}
        <section className="flex min-w-0 flex-col gap-3 rounded-2xl border border-line bg-surface p-3">
          <header className="flex items-center gap-2">
            <span className="grid size-7 place-items-center rounded-lg bg-sunken text-ink-2 [&_svg]:size-3.5">
              <ClipboardCheck />
            </span>
            <p className="text-[13px] font-semibold text-ink">Reviews</p>
            {avgScore !== null && (
              <span className="ml-auto flex items-baseline gap-1 whitespace-nowrap text-ink">
                <span className="num text-lg font-semibold">{avgScore.toFixed(1)}</span>
                <span className="text-[11px] text-ink-3">avg of 5</span>
              </span>
            )}
          </header>
          {sources.length > 0 && <ScoreLine sources={sources} />}
          <ul className="flex flex-col gap-2">
            {sources.map((s) => (
              <li key={s.id} className="rounded-xl border border-line bg-paper p-2.5">
                <div className="flex items-center gap-2">
                  <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-[9px] font-semibold", s.kind === "ai" ? "bg-brand-wash text-brand-ink" : "bg-sunken text-ink-2")}>
                    {s.kind === "ai" ? <Sparkles className="size-3" /> : s.who.replace(/^Dr\.\s*/, "").split(" ").map((w) => w[0]).join("").slice(0, 2)}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-ink">{s.who}</span>
                  <span className={cn("shrink-0 rounded px-1.5 py-px text-[10px] font-medium", s.tone)}>{s.label}</span>
                  <span className="num shrink-0 text-[11px] font-semibold text-ink">{s.score.toFixed(1)}</span>
                </div>
                {s.text && <Clamp text={s.text} />}
                {s.text && (
                  <Button size="xs" variant="ghost" className="-ml-1.5 mt-1" disabled={used(s)} onClick={() => add(s)}>
                    {used(s) ? <Check /> : <FileText />} {used(s) ? "In the note" : "Add to note"}
                  </Button>
                )}
              </li>
            ))}
            {!sources.length && <li className="rounded-xl border border-dashed border-line-strong p-3 text-center text-xs text-ink-3">No reviews in yet. You can still decide, or send it back to Peer review.</li>}
          </ul>
          {waiting > 0 && <p className="text-[11px] text-ink-3">{waiting} more {waiting === 1 ? "reviewer hasn't" : "reviewers haven't"} sent a review.</p>}
        </section>

        {/* Decision */}
        <section className="flex min-w-0 flex-col gap-3 rounded-2xl border border-line bg-surface p-3">
          <header className="flex items-center gap-2">
            <span className="grid size-7 place-items-center rounded-lg bg-sunken text-ink-2 [&_svg]:size-3.5">
              <Gavel />
            </span>
            <p className="text-[13px] font-semibold text-ink">Your decision</p>
          </header>
          <SegmentedControl
            label="Verdict"
            block
            radius="rounded"
            size="lg"
            className="sv-editorial-verdict"
            value={draft.verdict}
            onValueChange={(v) => set({ verdict: v as Verdict })}
            options={(["accepted", "revision", "rejected"] as Verdict[]).map((v) => ({ value: v, label: (
              <span className="flex items-center gap-1.5">
                <span className="grid size-3.5 shrink-0 place-items-center" aria-hidden="true">
                  {draft.verdict === v ? <Check className="size-3.5" strokeWidth={3} data-verdict-check="" /> : <span className={cn("size-1.5 rounded-full", VERDICTS[v].dot)} />}
                </span>
                {v === "revision" ? (
                  <>
                    <span className="sm:hidden">Revise</span>
                    <span className="max-sm:hidden">{VERDICTS[v].label}</span>
                  </>
                ) : (
                  VERDICTS[v].label
                )}
              </span>
            ),
            ariaLabel: VERDICTS[v].label,
          }))}
          />
          {suggestion && (
            <p className="-mt-1 text-[11px] leading-relaxed text-ink-3">
              {suggestion.split ? (
                <>
                  Reviews are split. <span className="font-medium text-ink-2">Ask for revision</span> is the usual middle way.
                </>
              ) : (
                <>
                  {suggestion.who} {suggestion.plural ? "lean" : "leans"} towards <span className="font-medium text-ink-2">{VERDICTS[suggestion.verdict].label.toLowerCase()}</span>.
                </>
              )}{" "}
              {draft.verdict !== suggestion.verdict && (
                <button type="button" className="whitespace-nowrap font-medium text-ink underline underline-offset-2" onClick={() => set({ verdict: suggestion.verdict })}>
                  Use that
                </button>
              )}
            </p>
          )}
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-medium text-ink">Note to the author</span>
            {draft.source && draft.text && (
              <span className="rounded-full bg-sunken px-2 py-px text-[10px] font-medium text-ink-2">
                {draft.source === "ai" ? "From the AI review" : draft.source === "peer" ? "From the reviewers" : draft.source === "mixed" ? "Reviewers and AI" : "Written here"}
              </span>
            )}
            {draft.text && (
              <button type="button" className="ml-auto text-[11px] text-ink-3 hover:text-ink" onClick={() => set({ text: "", source: undefined })}>
                Clear
              </button>
            )}
          </div>
          <Textarea
            aria-label="Note to the author"
            minRows={5}
            maxRows={12}
            value={draft.text}
            onValueChange={(text) => set({ text, source: text ? (draft.source ?? "manual") : undefined })}
            placeholder={sources.length ? "Write to the author, or add what the reviewers said from the left…" : "What the author reads in the decision email…"}
          />
          <div className="mt-auto flex flex-col gap-2 border-t border-line pt-3 sm:flex-row sm:items-center">
            <p className="text-[11px] text-ink-3 sm:mr-auto">
              {draft.text.trim() ? (
                <>
                  The decision email is queued{draft.verdict === "accepted" ? " with the official acceptance letter" : draft.verdict === "revision" ? " and a link to upload a revised paper" : ""}. Reviewer names stay hidden.
                </>
              ) : (
                <span className="text-warn">Write the note to the author, or add one from the reviews, to send.</span>
              )}
            </p>
            <AsyncButton
              className={cn("w-full sm:w-auto", VERDICTS[draft.verdict].tone)}
              size="default"
              icon={<Check />}
              disabled={!draft.text.trim()}
              labels={{ idle: VERDICTS[draft.verdict].send, pending: "Sending", success: "Sent" }}
              run={async () => {
                if (!live) await wait(800);
                try {
                  await onSend(draft.verdict, draft.text.trim());
                } catch (e) {
                  toast.error("The decision wasn't sent", { description: e instanceof Error ? e.message : undefined });
                  throw e;
                }
              }}
            />
          </div>
        </section>
      </div>
    </div>
  );
}

/** Where the evidence points, named honestly: reviewers, the AI review, or both. */
function suggest(sources: Source[]): { verdict: Verdict; who: string; plural: boolean; split?: boolean } | null {
  if (!sources.length) return null;
  const count = new Map<Verdict, number>();
  sources.forEach((s) => count.set(s.verdict, (count.get(s.verdict) ?? 0) + 1));
  const [verdict, n] = [...count.entries()].sort((a, b) => b[1] - a[1])[0];
  if ([...count.values()].filter((v) => v === n).length > 1) return { verdict: "revision", who: "", plural: false, split: true };
  const behind = sources.filter((s) => s.verdict === verdict);
  const peers = behind.filter((s) => s.kind === "peer").length;
  const ai = behind.some((s) => s.kind === "ai");
  const who = peers && ai ? `${peers === 1 ? "A reviewer" : `${peers} reviewers`} and the AI review` : peers ? (peers === 1 ? "One reviewer" : `${peers} reviewers`) : "The AI review";
  return { verdict, who, plural: peers > 1 || (peers > 0 && ai) };
}

/** Every score on one 1–5 line: reviewers in ink, the AI in amber. */
function ScoreLine({ sources }: { sources: Source[] }) {
  const x = (v: number) => `${((Math.min(5, Math.max(1, v)) - 1) / 4) * 100}%`;
  return (
    <div className="px-1">
      <div className="relative h-5">
        <span className="absolute inset-x-0 top-1/2 h-px bg-line-strong" />
        {[1, 2, 3, 4, 5].map((t) => (
          <span key={t} className="absolute top-1/2 h-1.5 w-px -translate-y-1/2 bg-line-strong" style={{ left: x(t) }} />
        ))}
        {sources.map((s) => (
          <span key={s.id} title={`${s.who}: ${s.score.toFixed(1)}`} className={cn("absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface", s.kind === "ai" ? "bg-brand" : "bg-ink")} style={{ left: x(s.score) }} />
        ))}
      </div>
      <div className="flex justify-between text-[10px] text-ink-3">
        <span>1 Reject</span>
        <span>3</span>
        <span>5 Accept</span>
      </div>
    </div>
  );
}

/**
 * Did the reviewer read the paper? When they opened it, and how long before they submitted: a review sent without
 * opening the paper, or minutes after, is flagged for the chairs (assignment manuscript_downloaded_at).
 */
function ReadingCheck({ opened, submitted }: { opened: string | null; submitted: string | null }) {
  const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  if (!opened) return <p className={cn("mt-1 text-[11px]", submitted ? "font-medium text-bad" : "text-ink-3")}>{submitted ? "Scored without opening the paper" : "Hasn't opened the paper yet"}</p>;
  const mins = submitted ? Math.round((Date.parse(submitted) - Date.parse(opened)) / 60_000) : null;
  return (
    <p className={cn("mt-1 text-[11px]", mins !== null && mins < 10 ? "font-medium text-warn" : "text-ink-3")}>
      Opened the paper {when(opened)}
      {mins !== null && ` · review sent ${mins < 1 ? "less than a minute" : `${mins} min`} after${mins < 10 ? ". Quick for a full read." : ""}`}
    </p>
  );
}

/** Three lines of a comment, with the rest a tap away. */
function Clamp({ text }: { text: string }) {
  const [all, setAll] = useState(false);
  const long = text.length > 160 || text.split("\n").length > 3;
  return (
    <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-2">
      <span className={cn("whitespace-pre-line", !all && "line-clamp-3")}>{text}</span>
      {long && (
        <button type="button" className="mt-0.5 block text-[11px] font-medium text-ink-3 hover:text-ink" onClick={() => setAll((v) => !v)}>
          {all ? "Show less" : "Show all"}
        </button>
      )}
    </p>
  );
}

/** The average of every review score and the AI score, so the list and the desk agree. */
export function deskScore(desk: Desk): number | undefined {
  const scores = desk.reviewers.filter((r) => r.state === "reviewed" && r.score != null).map((r) => r.score!).concat(desk.ai ? [desk.ai.score] : []);
  return scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : undefined;
}

/** Sample reviewer comments, two per recommendation. */
const NOTE: Record<Rec, [string, string]> = {
  accept: ["Well written and the claims are supported. Minor: cite the two recent benchmarks and fix the Table 3 labels.", "A clear contribution with a sound evaluation. Ready once the figures are readable in print."],
  minor: ["Clear contribution. Add an ablation for the main component and describe the data split; then it is ready.", "Useful work. The related work section should position it against recent benchmarks."],
  major: ["The method is promising but the evaluation is thin; it needs a stronger baseline and a second dataset.", "The research question is good, but the results do not yet support the main claim. Report variance across runs."],
  reject: ["The contribution overlaps heavily with prior work and the evaluation does not test the stated claim.", "Out of scope for this track, and the method is not described well enough to reproduce."],
};

/** A starting desk for a sample paper: reviewers who have and haven't reviewed. */
export function sampleDesk(done: number, of: number, due: string, recs: Rec[] = []): Desk {
  const people = SAMPLE_POOL.slice(0, of);
  const recOf = (i: number): Rec => recs[i] ?? (["minor", "accept", "major"] as Rec[])[i % 3];
  // Sample scores follow the recommendation, so a reject never reads as a 4.
  const SCORE: Record<Rec, number> = { accept: 4.5, minor: 3.9, major: 3.0, reject: 2.1 };
  return {
    reviewers: people.map((r, i) => ({
      id: r.value,
      name: r.label,
      email: `${r.value}@example.edu`,
      due,
      state: i < done ? "reviewed" : i === done ? "reviewing" : "invited",
      rec: i < done ? recOf(i) : undefined,
      score: i < done ? Math.round((SCORE[recOf(i)] - (i % 2) * 0.2) * 10) / 10 : undefined,
      comments: i < done ? NOTE[recOf(i)][i % 2] : undefined,
    })),
  };
}
