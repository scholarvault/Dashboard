/**
 * The author's side of a paper, on its page (/p/:reference):
 *
 *   YourPaper     the file the organizers have: a first-page thumbnail, its
 *                 version, size, fingerprint, View and Download. When a
 *                 revised file goes in, it slides in as the current one and
 *                 the old one drops into "Earlier versions", view only.
 *   RevisionTask  what the organizers asked: each note is a checklist item
 *                 the author ticks off (with an optional "how I changed it"),
 *                 a due date counting down, the revised file (fingerprinted
 *                 here, in the browser), and one Send.
 *   RevisionSent  the wait after sending: what went, and what happens next.
 *
 * Components: Hairline DropZoneMembrane, StatusButton, CopyButton,
 * RelativeTime and toast; motion for the check, the progress bar and the
 * version swap. Sample only: files stay in this browser.
 */
import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check, ChevronDown, Download, Eye, FileText, FileUp, History, LockKeyhole, MessageSquarePlus, Send, X } from "lucide-react";
import { CopyButton } from "@/components/hairline/copy-button";
import { DropZoneMembrane } from "@/components/hairline/drop-zone-membrane";
import { RelativeTime } from "@/components/hairline/relative-time";
import { StatusButton, type ActionStatus } from "@/components/hairline/status-button";
import { toast } from "@/components/hairline/toast-stack";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useDemo } from "@/app/demo";
import type { Paper } from "@/app/public/records";
import { bytes, openFile, pdfFromLines, sha256, shortSha, wrap } from "./pdf";
import { cue } from "./sound";
import { replyNote, sendRevision, tickNote, useFlow, type PaperFile, type PaperFlow } from "./store";

const EASE = [0.16, 1, 0.3, 1] as const;
const when = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export function usePaperFlow(reference: string): PaperFlow | undefined {
  return useFlow().papers[reference];
}

/* ── the file ────────────────────────────────────────────── */

function sampleFile(p: Paper, f: PaperFile) {
  return pdfFromLines([p.title, p.authors.map((a) => a.name).join(", "), `${p.edition.name} - ${p.track}`, "", ...wrap(p.abstract), "", `Version ${f.v}, ${f.name}`, "Sample file from the ScholarVault preview."]);
}
function view(p: Paper, f: PaperFile, mode: "view" | "download") {
  openFile(f.url ?? sampleFile(p, f), f.name.endsWith(".pdf") ? f.name : `${f.name}.pdf`, mode);
}

export function YourPaper({ paper: p }: { paper: Paper }) {
  const flow = usePaperFlow(p.reference);
  const reduced = useReducedMotion();
  const [history, setHistory] = useState(false);
  if (!flow?.files.length) return null;
  const current = flow.files[flow.files.length - 1];
  const earlier = flow.files.slice(0, -1).reverse();

  return (
    <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[13px] font-semibold">Your paper</p>
        <span className="inline-flex items-center gap-1 text-[11px] text-ink-3">
          <LockKeyhole className="size-3" /> Only the authors and organizers can open it
        </span>
      </div>

      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={current.v}
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: 14, rotate: -1.5 }}
          animate={{ opacity: 1, y: 0, rotate: 0 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.97 }}
          transition={{ duration: 0.5, ease: EASE }}
          className="mt-3 flex gap-3 sm:gap-4"
        >
          <FirstPage paper={p} file={current} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium text-ink">{current.name}</p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="rounded-full bg-ink px-2 py-0.5 font-medium text-paper">v{current.v} · current</span>
              <span className="text-ink-3">{bytes(current.size)}</span>
              <span className="text-ink-3">·</span>
              <span className="text-ink-3">
                {current.v > 1 ? "sent " : "submitted "}
                <RelativeTime date={current.at} />
              </span>
            </div>
            <p className="num mt-1.5 flex items-center gap-1 text-[11px] text-ink-3" title={current.sha}>
              SHA-256 {shortSha(current.sha)}
              <CopyButton text={current.sha} label="Copy the file's fingerprint" size="xs" variant="ghost" onCopySuccess={() => cue("copied")} />
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button type="button" onClick={() => view(p, current, "view")} className="inline-flex h-7 items-center gap-1 rounded-lg border border-line px-2.5 text-xs text-ink hover:bg-sunken">
                <Eye className="size-3.5" /> View
              </button>
              <button type="button" onClick={() => view(p, current, "download")} className="inline-flex h-7 items-center gap-1 rounded-lg border border-line px-2.5 text-xs text-ink hover:bg-sunken">
                <Download className="size-3.5" /> Download
              </button>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>

      {earlier.length > 0 && (
        <div className="mt-4 border-t border-line pt-3">
          <button type="button" onClick={() => setHistory((h) => !h)} aria-expanded={history} className="flex w-full items-center gap-1.5 text-xs text-ink-2 hover:text-ink">
            <History className="size-3.5 text-ink-3" /> Earlier versions · {earlier.length}
            <ChevronDown className={cn("ml-auto size-3.5 transition-transform", history && "rotate-180")} />
          </button>
          <AnimatePresence initial={false}>
            {history && (
              <motion.ul initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.35, ease: EASE }} className="overflow-hidden">
                {earlier.map((f) => {
                  const by = flow.files.find((x) => x.v === f.v + 1)!;
                  return (
                    <li key={f.v} className="mt-2 flex items-center gap-2 rounded-lg bg-sunken/60 px-2.5 py-2 text-xs">
                      <FileText className="size-3.5 shrink-0 text-ink-3" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-ink-2 line-through decoration-ink-3/50">{f.name}</span>
                        <span className="block text-[11px] text-ink-3">
                          v{f.v} · replaced by v{by.v} on {when(by.at)}
                        </span>
                      </span>
                      <button type="button" onClick={() => view(p, f, "view")} className="rounded-md px-2 py-1 text-[11px] text-ink-2 hover:bg-surface">
                        View
                      </button>
                    </li>
                  );
                })}
              </motion.ul>
            )}
          </AnimatePresence>
        </div>
      )}
    </section>
  );
}

/** A little first page: enough to recognise the paper, not a real render. */
function FirstPage({ paper: p, file }: { paper: Paper; file: PaperFile }) {
  return (
    <div className="relative h-[92px] w-[68px] shrink-0 overflow-hidden rounded-[5px] border border-line bg-[#fffdf8] p-1.5 shadow-[0_1px_0_rgba(0,0,0,0.04),0_6px_14px_-8px_rgba(40,30,10,0.35)]" aria-hidden>
      <p className="line-clamp-3 text-[5.5px] font-semibold leading-[1.25] text-ink">{p.title}</p>
      <p className="mt-0.5 truncate text-[4.5px] text-ink-3">{p.authors.map((a) => a.name).join(", ")}</p>
      <div className="mt-1 flex flex-col gap-[3px]">
        {[92, 100, 96, 100, 84, 100, 90, 70].map((w, i) => (
          <span key={i} className="h-[2px] rounded-full bg-ink/12" style={{ width: `${w}%` }} />
        ))}
      </div>
      <span className="absolute right-0 bottom-0 rounded-tl-[4px] bg-ink px-1 py-px text-[7px] font-semibold text-paper">v{file.v}</span>
    </div>
  );
}

/* ── what to change, and sending it ──────────────────────── */

function daysLeft(due: string) {
  return Math.ceil((new Date(`${due}T23:59:59+05:30`).getTime() - Date.now()) / 86_400_000);
}

export function RevisionTask({ paper: p }: { paper: Paper }) {
  const flow = usePaperFlow(p.reference);
  const [abstract, updateAbstract] = useState(p.abstract??"");
  const [editing, edit] = useState(false);
  const invalid = editing && (abstract.trim().length<50 || abstract.length>10000);
  const [staged, setStaged] = useState<Omit<PaperFile, "v" | "at"> | null>(null);
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<ActionStatus>("idle");
  const [confirm, setConfirm] = useState(false);
  const [dropKey, setDropKey] = useState(0);
  const [demo] = useDemo();
  const ask = flow?.ask;
  if (!flow || !ask) return null;

  const done = ask.notes.filter((n) => n.done).length;
  const left = daysLeft(ask.due);
  const nextV = flow.files.length + 1;

  const send = async () => {
    if (!staged || invalid) return;
    if (done < ask.notes.length && !confirm) return setConfirm(true);
    setStatus("pending");
    // A real paper: the file goes to the server first, and the button only says "Sent" once it is saved.
    if (!demo) {
      try {
        await sendRevision(p.reference, { ...staged, note: note.trim() || undefined }, editing ? abstract.trim() : undefined);
      } catch (e) {
        setStatus("error");
        toast.error("The revised version didn't go", { description: e instanceof Error ? e.message : "The server didn't answer. Try again." });
        return;
      }
      setStatus("success");
      cue("sent");
      toast.success(`Version ${nextV} sent to the organizers`, { description: `${staged.name} replaces v${nextV - 1}. You'll hear back here and by email.` });
      return;
    }
    await new Promise((r) => setTimeout(r, 900));
    setStatus("success");
    cue("sent");
    toast.success(`Version ${nextV} sent to the organizers`, { description: `${staged.name} replaces v${nextV - 1}. You'll hear back here and by email.` });
    setTimeout(() => sendRevision(p.reference, { ...staged, note: note.trim() || undefined }), 650);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface text-warn shadow-card [&_svg]:size-4">
          <FileUp />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold">{ask.due ? `Send your revised version by ${new Date(ask.due).toLocaleDateString("en-IN", { day: "numeric", month: "long" })}` : "Send your revised version"}</p>
          <p className="text-xs leading-relaxed text-ink-2">
            {ask.from} asked for {ask.notes.length === 1 ? "one change" : `${ask.notes.length} changes`}. Tick each one off as you make it; the organizers see your ticks and notes with the new file.
          </p>
        </div>
        {ask.due ? (
          <span className={cn("num shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium", left <= 2 ? "bg-bad-wash text-bad" : "bg-warn-wash text-warn")}>{left < 0 ? "Overdue" : left === 0 ? "Due today" : `${left} day${left === 1 ? "" : "s"} left`}</span>
        ) : (
          <span className="shrink-0 rounded-full bg-sunken px-2 py-0.5 text-[11px] font-medium text-ink-3">No deadline set</span>
        )}
      </div>

      <div className="rounded-xl border border-line bg-surface">
        <div className="flex items-center gap-3 border-b border-line px-3 py-2">
          <p className="text-xs font-medium text-ink">What to change</p>
          <div className="ml-auto flex items-center gap-2">
            <span className="num text-[11px] text-ink-3">
              {done} of {ask.notes.length} done
            </span>
            <span className="h-1 w-16 overflow-hidden rounded-full bg-sunken">
              <motion.span className="block h-full rounded-full bg-ok" initial={false} animate={{ width: `${(done / ask.notes.length) * 100}%` }} transition={{ duration: 0.45, ease: EASE }} />
            </span>
          </div>
        </div>
        <ol className="divide-y divide-line">
          {ask.notes.map((n, i) => (
            <NoteRow key={n.id} index={i + 1} text={n.text} done={n.done} reply={n.reply} onTick={(v) => tickNote(p.reference, n.id, v)} onReply={(v) => replyNote(p.reference, n.id, v)} />
          ))}
        </ol>
      </div>

      {!demo && <div className="space-y-2 text-sm"><label><input type="checkbox" checked={editing} disabled={status==="pending"} onChange={e=>edit(e.target.checked)}/> Update abstract with this revision</label>{editing&&<><textarea aria-label="Revised abstract" rows={7} value={abstract} onChange={e=>updateAbstract(e.target.value)} className="block w-full rounded-xl border border-line bg-paper p-3"/><p className={invalid?"text-bad":"text-ink-3"}>50 to 10,000 characters · {abstract.trim().length} entered</p></>}</div>}
      {staged ? (
        <div className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-sunken text-ink-2">
            <FileText className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium">{staged.name}</p>
            <p className="num text-[11px] text-ink-3">
              Becomes v{nextV} · {bytes(staged.size)} · SHA-256 {shortSha(staged.sha)}
            </p>
          </div>
          <button type="button" aria-label="Remove this file" onClick={() => (setStaged(null), setDropKey((k) => k + 1), setConfirm(false))} className="grid size-7 place-items-center rounded-md text-ink-3 hover:bg-sunken hover:text-ink">
            <X className="size-4" />
          </button>
        </div>
      ) : (
        <DropZoneMembrane
          key={dropKey}
          accept={demo ? ".pdf,application/pdf,.docx" : ".pdf,application/pdf"}
          maxSize={20 * 1024 * 1024}
          multiple={false}
          title={`Drop the revised file (v${nextV})`}
          hint={demo ? "PDF or Word, up to 20 MB. Sample: it stays in this browser." : "PDF, up to 20 MB."}
          onUpload={async (file, { progress, signal }) => {
            const buffer = await file.arrayBuffer();
            for (let i = 1; i <= 8; i++) {
              if (signal.aborted) return;
              await new Promise((r) => setTimeout(r, 90));
              progress(i / 8);
            }
            const sha = await sha256(buffer);
            setStaged({ name: file.name, size: file.size, sha, url: URL.createObjectURL(file) });
          }}
        />
      )}

      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-ink">
          A note to the organizers <span className="font-normal text-ink-3">(optional)</span>
        </span>
        <Textarea rows={2} value={note} onChange={(x) => setNote(x.target.value)} placeholder="e.g. Section 3 is new; the rest only moved." />
      </label>

      {confirm && status === "idle" && (
        <p className="rounded-lg bg-warn-wash/60 px-3 py-2 text-xs text-ink-2">
          {ask.notes.length - done} of the notes {ask.notes.length - done === 1 ? "isn't" : "aren't"} ticked. Send anyway, or tick what you've done first.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <StatusButton status={status} onClick={send} disabled={invalid || !staged || status === "pending"} className="disabled:cursor-not-allowed disabled:opacity-45" icon={<Send className="size-4" />} labels={{ idle: confirm ? "Send anyway" : `Send v${nextV} to the organizers`, pending: "Sending", success: "Sent", error: "Try again" }} />
        {!staged && <span className="text-[11px] text-ink-3">Add the file first.</span>}
      </div>
    </div>
  );
}

export function NoteRow({ index, text, done, reply, onTick, onReply }: { index: number; text: string; done: boolean; reply: string; onTick: (v: boolean) => void; onReply: (v: string) => void }) {
  const [open, setOpen] = useState(Boolean(reply));
  const reduced = useReducedMotion();
  return (
    <li className="flex gap-3 px-3 py-3">
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={`Change ${index} done`}
        onClick={() => {
          onTick(!done);
          if (!done) cue("copied");
        }}
        className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border transition-colors", done ? "border-ok bg-ok text-paper" : "border-line-strong bg-surface hover:border-ink-3")}
      >
        <svg viewBox="0 0 16 16" className="size-3" aria-hidden>
          <motion.path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" initial={false} animate={{ pathLength: done ? 1 : 0, opacity: done ? 1 : 0 }} transition={{ duration: reduced ? 0 : 0.3, ease: EASE }} />
        </svg>
      </button>
      <div className="min-w-0 flex-1">
        <p className={cn("text-[13px] leading-snug transition-colors", done ? "text-ink-3" : "text-ink")}>{text}</p>
        {open ? (
          <Input value={reply} onChange={(x) => onReply(x.target.value)} placeholder="How you changed it, in a line" className="mt-2 h-8 text-xs" autoFocus={!reply} />
        ) : (
          <button type="button" onClick={() => setOpen(true)} className="mt-1 inline-flex items-center gap-1 text-[11px] text-ink-3 hover:text-ink">
            <MessageSquarePlus className="size-3" /> Say how you changed it
          </button>
        )}
      </div>
    </li>
  );
}

export function RevisionSent({ paper: p }: { paper: Paper }) {
  const flow = usePaperFlow(p.reference);
  if (!flow || flow.status !== "revised") return null;
  const current = flow.files[flow.files.length - 1];
  const notes = flow.ask?.notes ?? [];
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface text-ok shadow-card">
          <Send className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="text-[14px] font-semibold">Version {current.v} is with the organizers</p>
          <p className="text-xs leading-relaxed text-ink-2">
            Sent <RelativeTime date={current.at} />. They check it against their notes; you'll get an email and a notification here when they decide.
          </p>
        </div>
      </div>
      {notes.length > 0 && (
        <ul className="flex flex-col gap-1.5 rounded-xl bg-surface p-3">
          {notes.map((n) => (
            <li key={n.id} className="flex items-start gap-2 text-xs">
              <span className={cn("mt-0.5 grid size-4 shrink-0 place-items-center rounded-full", n.done ? "bg-ok text-paper" : "border border-line-strong")}>{n.done && <Check className="size-2.5" />}</span>
              <span className="min-w-0">
                <span className="text-ink-2">{n.text}</span>
                {n.reply && <span className="block text-[11px] text-ink-3">You: {n.reply}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
