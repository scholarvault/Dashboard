/**
 * Screening: the first look at every new paper, before reviewers see it.
 * Production screens to pending / passed / revision_required / failed, and
 * each result emails the author a link to the paper's page. Here the email is
 * shown before it goes, sample results can be undone for five seconds, and each
 * sent email shows whether it arrived (Resend's delivery events).
 *
 * Papers from guests, embedded forms and signed-in authors share one queue,
 * tagged by where they came from. A sheet of papers from another system can
 * be brought in with the CSV import.
 *
 * Sample with Demo data on (no email is sent and nothing is saved). With it
 * off, the Abstracts board passes `real`: the conference's own submissions,
 * and each explicitly confirmed result PATCHes production's submissions
 * route immediately (the author notification is queued by that route).
 */
import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { BadgeCheck, CircleSlash, ExternalLink, FileText, FileUp, Globe, MailCheck, MailWarning, MessageSquareWarning, ScrollText, Undo2, UserRound } from "lucide-react";
import { CsvImport } from "@/components/hairline/csv-import";
import { foldAway, unfold } from "@/components/hairline/delete-undo";
import { RelativeTime } from "@/components/hairline/relative-time";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useDemo } from "@/app/demo";
import { findPaper, paperUrl, type Paper } from "@/app/public/records";
import { askChanges, declinePaper, passPaper, useFlow, type ChangeNote, type PaperFile } from "@/app/flow/store";
import { bytes, openFile, pdfFromLines, wrap } from "@/app/flow/pdf";
import { OutlineFrame, SectionHead } from "@/preview/organizer/OutlineFrame";

export type ScreenVerdict = "passed" | "revision_required" | "failed";
type Verdict = ScreenVerdict;
type Delivery = "queued" | "sent" | "delivered" | "bounced" | "failed" | "complained" | "unknown";
type Source = "page" | "embed" | "account" | "import";
type Item = {
  /** conference_submissions.id, on real records. */
  subId?: string;
  reference: string;
  title: string; abstract?: string;
  author: string;
  email: string;
  institution: string;
  track: string;
  source: Source;
  site?: string;
  file: string;
  size: string;
  emailConfirmed: boolean;
  received: number;
  note?: string;
  verdict?: Verdict;
  reason?: string;
  delivery?: Delivery;
  deliveryFailureStage?: "before-provider" | "provider";
  /** Came back from the author with a new file, after changes were asked. */
  revised?: { files: PaperFile[]; notes: ChangeNote[]; afterReview: boolean };
};

export type ScreenItem = Item;
/** The queue on real records: what waits, what was screened, and production's screening action. */
export type ScreeningFeed = {
  waiting: Item[];
  done: Item[];
  loading?: boolean;
  saving?: ReadonlySet<string>;
  decide: (item: Item, verdict: Verdict, reason: string) => Promise<void>;
  openFile: (item: Item) => void;
};

const H = 3600_000;
const SAMPLE: Item[] = [
  { reference: "SV-ICDS-261205-7A1", title: "Retraction signals in citation graphs of early-career researchers", author: "Shyam R", email: "shyam@example.edu", institution: "Sample Institute of Technology", track: "Integrity and provenance", source: "page", file: "retraction-signals.pdf", size: "1.8 MB", emailConfirmed: true, received: Date.now() - 5 * H },
  { reference: "SV-ICDS-261205-3E8", title: "Offline-first data capture for field surveys in low-connectivity districts", author: "Nisha Kulkarni", email: "nisha@example.org", institution: "Sample Institute of Technology", track: "Data engineering", source: "embed", site: "icds-conference.example.org", file: "offline-first.docx", size: "940 KB", emailConfirmed: true, received: Date.now() - 9 * H },
  { reference: "SV-ICDS-261204-5B2", title: "A benchmark of Indic tokenisers for scholarly search", author: "Farhan Qureshi", email: "farhan@example.edu", institution: "Sample College of Engineering", track: "Research systems", source: "account", file: "indic-tokenisers.pdf", size: "2.4 MB", emailConfirmed: true, received: Date.now() - 26 * H, note: "Abstract is 412 words; the call allows 300." },
  { reference: "SV-ICDS-261204-8C6", title: "Untitled", author: "R. Iyer", email: "riyer@example.net", institution: "Not given", track: "Data engineering", source: "page", file: "paper-final-v3.pdf", size: "88 KB", emailConfirmed: false, received: Date.now() - 31 * H, note: "Email not confirmed after 24 hours. File is a single page." },
];
const DONE: Item[] = [
  { reference: "SV-ICDS-261203-2D4", title: "Cost models for edge caches in research data portals", author: "Ananya Rao", email: "ananya@example.edu", institution: "Sample University", track: "Data engineering", source: "account", file: "edge-cache.pdf", size: "1.1 MB", emailConfirmed: true, received: Date.now() - 50 * H, verdict: "passed", delivery: "delivered" },
  { reference: "SV-ICDS-261203-6F1", title: "Citation drift in preprint servers", author: "Vikram Sethi", email: "vikram@example.invalid", institution: "Sample Institute", track: "Research systems", source: "embed", site: "icds-conference.example.org", file: "drift.pdf", size: "1.6 MB", emailConfirmed: true, received: Date.now() - 55 * H, verdict: "revision_required", reason: "Remove author names from the PDF for blind review.", delivery: "bounced" },
];

const SOURCE: Record<Source, { label: string; icon: React.ReactNode }> = {
  page: { label: "Guest, from your page", icon: <Globe /> },
  embed: { label: "Guest, embedded form", icon: <ExternalLink /> },
  account: { label: "Signed-in author", icon: <UserRound /> },
  import: { label: "Imported", icon: <FileUp /> },
};
const VERDICT: Record<Verdict, { label: string; verb: string; icon: React.ReactNode; tone: string }> = {
  passed: { label: "Passed", verb: "Pass to review", icon: <BadgeCheck />, tone: "text-ok" },
  revision_required: { label: "Changes asked", verb: "Ask for changes", icon: <MessageSquareWarning />, tone: "text-warn" },
  failed: { label: "Declined", verb: "Decline", icon: <CircleSlash />, tone: "text-bad" },
};
const UNDO_MS = 5000;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const SECTIONS = [
  { id: "sq-waiting", title: "Waiting" },
  { id: "sq-done", title: "Screened" },
  { id: "sq-import", title: "Bring papers in" },
];

/** A paper the author sent back, as a Screening row. */
function revisedItem(p: Paper, files: PaperFile[], notes: ChangeNote[]): Item {
  const a = p.authors.find((x) => x.corresponding) ?? p.authors[0];
  const current = files[files.length - 1];
  const base = SAMPLE.find((x) => x.reference === p.reference);
  return {
    reference: p.reference,
    title: p.title,
    author: a.name,
    email: a.email,
    institution: a.institution,
    track: p.track,
    source: base?.source ?? (p.origin === "guest" ? "page" : "account"),
    site: base?.site,
    file: current.name,
    size: bytes(current.size),
    emailConfirmed: true,
    received: new Date(current.at).getTime(),
    revised: { files, notes, afterReview: p.decision !== "pending" || (p.screening === "passed" && !base) },
  };
}

export function ScreeningQueue({ real }: { real?: ScreeningFeed } = {}) {
  const [sampleDemo] = useDemo();
  const demo = sampleDemo && !real;
  const flow = useFlow();
  // Where the sample round trip left each paper: asked, passed or declined papers have left the queue; revised ones are back.
  const [waiting, setWaiting] = useState<Item[]>(() => (demo ? SAMPLE.filter((x) => !["changes", "passed", "declined", "revised"].includes(flow.papers[x.reference]?.status ?? "")) : []));
  const [done, setDone] = useState<Item[]>(() => {
    if (!demo) return [];
    const earlier = SAMPLE.flatMap((x): Item[] => {
      const f = flow.papers[x.reference];
      if (f?.status === "changes") return [{ ...x, verdict: "revision_required", reason: f.ask?.notes.map((n) => n.text).join(" "), delivery: "delivered" }];
      if (f?.status === "passed") return [{ ...x, verdict: "passed", delivery: "delivered" }];
      if (f?.status === "declined") return [{ ...x, verdict: "failed", reason: f.reason, delivery: "delivered" }];
      return [];
    });
    return [...earlier, ...DONE];
  });

  // A revised file arriving (from this tab or another) puts the paper back at the top.
  useEffect(() => {
    if (!demo) return;
    for (const [ref, f] of Object.entries(flow.papers)) {
      if (f.status !== "revised") continue;
      const p = findPaper(ref, true);
      if (!p) continue;
      const item = revisedItem(p, f.files, f.ask?.notes ?? []);
      setWaiting((w) => (w.some((x) => x.reference === ref && x.revised?.files.length === f.files.length) ? w : [item, ...w.filter((x) => x.reference !== ref)]));
      setDone((d) => d.filter((x) => x.reference !== ref));
    }
  }, [flow.papers, demo]);
  // Live records are always rendered from the acknowledged query cache. The
  // local lists and undo animation below belong exclusively to demo data.
  const visibleWaiting = real ? real.waiting : waiting;
  const visibleDone = real ? real.done : done;
  const [pending, setPending] = useState<{ item: Item; until: number } | null>(null);
  const rows = useRef(new Map<string, HTMLElement>());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  /** After the undo window: the email goes, and its delivery is followed. */
  const commit = (item: Item) => {
    setPending(null);
    // Papers that have a page tell their author, through the sample's inbox.
    if (findPaper(item.reference, true)) {
      if (item.verdict === "revision_required") {
        const due = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
        askChanges(item.reference, (item.reason ?? "").split(/\n+/).map((l) => l.replace(/^[-•*\d.)\s]+/, "").trim()).filter(Boolean), { to: item.email, due });
      } else if (item.verdict === "passed") passPaper(item.reference, item.email);
      else if (item.verdict === "failed") declinePaper(item.reference, item.reason ?? "", item.email);
    }
    setDone((d) => [{ ...item, delivery: "queued" }, ...d]);
    const bounce = item.email.endsWith(".invalid");
    const step = (delivery: Delivery, ms: number) => setTimeout(() => setDone((d) => d.map((x) => (x.reference === item.reference ? { ...x, delivery } : x))), ms);
    step("sent", 900);
    step(bounce ? "bounced" : "delivered", 2600);
  };

  const decide = async (item: Item, verdict: Verdict, reason: string) => {
    if (real) return real.decide(item, verdict, reason);
    if (pending) {
      clearTimeout(timer.current);
      commit(pending.item);
    }
    const el = rows.current.get(item.reference);
    // The fold is decoration: a hidden tab pauses animation frames, so never wait on it for long.
    await Promise.race([foldAway(el), wait(1600)]);
    setWaiting((w) => w.filter((x) => x.reference !== item.reference));
    const next = { ...item, verdict, reason, revised: undefined };
    setPending({ item: next, until: Date.now() + UNDO_MS });
    timer.current = setTimeout(() => commit(next), UNDO_MS);
  };

  const undo = async () => {
    if (!pending) return;
    clearTimeout(timer.current);
    const back = { ...pending.item, verdict: undefined, reason: undefined };
    setPending(null);
    setWaiting((w) => [back, ...w]);
    await wait(30);
    await Promise.race([unfold(rows.current.get(back.reference)), wait(1600)]);
  };

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <OutlineFrame title="Screening" items={(real ? SECTIONS.slice(0, 2) : SECTIONS).map((s) => ({ ...s, level: 2 }))}>
      <div className="flex flex-col gap-10">
        <section id="sq-waiting" className="scroll-mt-4">
          <SectionHead icon={<ScrollText />} title={`Waiting · ${visibleWaiting.length}`} line="A first look before reviewers: is it complete, in scope, and from a real person? Each result emails the author a link to their paper's page." />
          {!demo && !real ? (
            <Empty line="New papers appear here as they arrive." />
          ) : real?.loading ? (
            <div className="h-40 animate-pulse rounded-2xl border border-line bg-surface" aria-busy="true" />
          ) : visibleWaiting.length === 0 ? (
            <Empty line="Nothing waiting. New papers from your page, embedded forms and signed-in authors land here." />
          ) : (
            <ul className="flex flex-col gap-3">
              {visibleWaiting.map((it) => (
                <li
                  key={it.reference}
                  ref={(el) => {
                    if (el) rows.current.set(it.reference, el);
                    else rows.current.delete(it.reference);
                  }}
                >
                  <Row item={it} onDecide={decide} onFile={real ? () => real.openFile(it) : undefined} live={!!real} saving={!!it.subId && real?.saving?.has(it.subId)} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section id="sq-done" className="scroll-mt-4">
          <SectionHead icon={<MailCheck />} title="Screened" line="What you decided, and whether the email reached the author." />
          {visibleDone.length === 0 ? (
            <Empty line="Papers you screen move here, with their email's delivery." />
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
              {visibleDone.map((it) => (
                <DoneRow key={it.reference} item={it} />
              ))}
            </ul>
          )}
        </section>

        {!real && (
          <section id="sq-import" className="scroll-mt-4">
            <SectionHead icon={<FileUp />} title="Bring papers in" line="Collected papers on a Google Form or a sheet? Import them; each gets a reference and waits here like any other." />
            <ImportPapers onImported={(items) => setWaiting((w) => [...items, ...w])} />
          </section>
        )}
      </div>

      {!real && pending && <UndoBar item={pending.item} until={pending.until} onUndo={undo} />}
    </OutlineFrame>
  );
}

function Empty({ line }: { line: string }) {
  return <p className="rounded-xl border border-dashed border-line-strong px-4 py-8 text-center text-[13px] text-ink-3">{line}</p>;
}

function Row({ item, onDecide, onFile, live, saving }: { item: Item; onDecide: (item: Item, verdict: Verdict, reason: string) => Promise<void>; onFile?: () => void; live?: boolean; saving?: boolean }) {
  const [open, setOpen] = useState<Verdict | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [localSaving, setLocalSaving] = useState(false);
  const savingLock = useRef(false);
  const busy = Boolean(saving || localSaving);
  const submit = async () => {
    if (!open || busy || savingLock.current) return;
    if (open !== "passed" && reason.trim().length < 8) return setError("Say what the author should know, in a sentence.");
    if (!live) { void onDecide(item, open, reason.trim()); return; }
    savingLock.current = true;
    setLocalSaving(true);
    setError("");
    try { await onDecide(item, open, reason.trim()); }
    catch (e) { setError(e instanceof Error ? e.message : "The screening result was not confirmed. Check the queue before retrying."); }
    finally { savingLock.current = false; setLocalSaving(false); }
  };
  const src = SOURCE[item.source];
  return (
    <article aria-busy={busy || undefined} className="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        {item.revised && <span className="rounded-full bg-brand-wash px-2 py-0.5 font-medium text-brand-ink">Revised · v{item.revised.files.length}{item.revised.afterReview ? " · after review" : ""}</span>}
        <span className="num text-ink-3">{item.reference}</span>
        <span className="inline-flex items-center gap-1 rounded-full bg-sunken px-2 py-0.5 text-ink-2 [&_svg]:size-3">
          {src.icon} {src.label}
          {item.site && <span className="text-ink-3">· {item.site}</span>}
        </span>
        <span className="ml-auto text-ink-3">
          <RelativeTime date={item.received} />
        </span>
      </div>
      <h3 className="mt-2 line-clamp-3 break-words text-[15px] font-semibold leading-snug tracking-tight text-ink">{item.title.length>500||(item.abstract&&item.title.trim().replace(/\s+/gu," ").toLowerCase()===item.abstract.trim().replace(/\s+/gu," ").toLowerCase())?"Title needs correction":item.title}</h3>{item.abstract&&<details className="mt-2 rounded-lg bg-sunken/50 p-2 text-xs"><summary className="cursor-pointer font-medium text-ink-2">View abstract</summary><p className="mt-2 whitespace-pre-wrap break-words text-ink-2">{item.abstract}</p></details>}
      <p className="mt-0.5 text-xs text-ink-2">
        {item.author} · {item.institution} · {item.track}
      </p>
      {item.revised ? (
        <Revised item={item} />
      ) : (
        <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
          <Check ok={item.emailConfirmed} yes="Email confirmed" no="Email not confirmed" />
          {onFile && item.file !== "No file yet" ? (
            <button type="button" onClick={onFile} className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-0.5 text-ink-2 hover:bg-sunken">
              <FileText className="size-3 text-ink-3" /> {item.file} · {item.size} <ExternalLink className="size-3 text-ink-3" />
            </button>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-0.5 text-ink-2">
              <FileText className="size-3 text-ink-3" /> {item.file} · {item.size}
            </span>
          )}
        </div>
      )}
      {item.note && <p className="mt-2 rounded-lg bg-warn-wash/50 px-3 py-1.5 text-[11px] text-ink-2">{item.note}</p>}

      {busy && <p role="status" className="mt-3 rounded-lg border border-brand/50 bg-brand-wash px-3 py-2 text-xs font-medium text-brand-ink">Saving screening result… The paper will move when the server confirms it.</p>}
      {open ? (
        <div className="mt-3 flex flex-col gap-2 rounded-xl border border-line bg-paper p-3">
          {open !== "passed" && (
            <>
              <label className="text-[12px] font-medium text-ink" htmlFor={`why-${item.reference}`}>
                {open === "failed" ? "Why it's declined" : item.revised ? "What still needs changing" : "What to change"} <span className="font-normal text-ink-3">(the author sees this{open === "revision_required" ? "; one change per line becomes their checklist" : ""})</span>
              </label>
              <Textarea id={`why-${item.reference}`} rows={open === "revision_required" ? 3 : 2} value={reason} disabled={busy} onChange={(x) => (setReason(x.target.value), setError(""))} placeholder={open === "failed" ? "e.g. Outside the conference's scope." : "e.g. Shorten the abstract to 300 words.\nRemove author names from the PDF."} />
            </>
          )}
          <EmailPreview item={item} verdict={open} reason={reason} live={live} />
          {error && <p role="alert" className="rounded-md border border-bad/50 bg-bad-wash px-2 py-1.5 text-xs text-ink"><span className="font-semibold text-bad">Not confirmed: </span>{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant={open === "failed" ? "destructive" : "default"}
              disabled={busy}
              onClick={() => void submit()}
            >
              {busy ? "Saving…" : `${VERDICT[open].verb} and email`}
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => (setOpen(null), setReason(""), setError(""))}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        // 17 Dec 2026: two tidy rows of two on a phone (they used to fall into a ragged column), one row on a computer.
        <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <Button size="sm" disabled={busy} onClick={() => setOpen("passed")}>
            <BadgeCheck /> Pass
          </Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => setOpen("revision_required")}>
            <MessageSquareWarning /> Ask for changes
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setOpen("failed")}>
            <CircleSlash /> Decline
          </Button>
          <Button size="sm" variant="ghost" className="sm:ml-auto" render={<Link to="/p/$reference" params={{ reference: item.reference }} target="_blank" />}>
            Paper's page <ExternalLink />
          </Button>
        </div>
      )}
    </article>
  );
}

/** A revised paper: which version to look at, and what the author did with each note. */
function Revised({ item }: { item: Item }) {
  const { files, notes } = item.revised!;
  const [v, setV] = useState(files.length);
  const f = files.find((x) => x.v === v)!;
  const open = () => {
    const p = findPaper(item.reference, true);
    openFile(f.url ?? pdfFromLines([item.title, item.author, "", ...(p ? wrap(p.abstract) : []), "", `Version ${f.v}, ${f.name}`, "Sample file from the ScholarVault preview."]), f.name, "view");
  };
  const done = notes.filter((n) => n.done).length;
  return (
    <div className="mt-3 flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <div role="radiogroup" aria-label="Version" className="inline-flex rounded-lg bg-sunken p-0.5">
          {files.map((x) => (
            <button key={x.v} type="button" role="radio" aria-checked={x.v === v} onClick={() => setV(x.v)} className={cn("rounded-md px-2 py-0.5 font-medium", x.v === v ? "bg-surface text-ink shadow-sm" : "text-ink-3 hover:text-ink")}>
              v{x.v}
              {x.v === files.length && " · new"}
            </button>
          ))}
        </div>
        <button type="button" onClick={open} className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-0.5 text-ink-2 hover:bg-sunken">
          <FileText className="size-3 text-ink-3" /> {f.name} · {bytes(f.size)} <ExternalLink className="size-3 text-ink-3" />
        </button>
      </div>
      {f.note && <p className="rounded-lg bg-sunken px-3 py-1.5 text-[11px] text-ink-2">Author's note: “{f.note}”</p>}
      {notes.length > 0 && (
        <div className="rounded-xl border border-line">
          <p className="border-b border-line px-3 py-1.5 text-[11px] text-ink-3">
            Your notes · the author marked {done} of {notes.length} done
          </p>
          <ul className="flex flex-col gap-1.5 p-3">
            {notes.map((n) => (
              <li key={n.id} className="flex items-start gap-2 text-xs">
                <span className={cn("mt-0.5 grid size-4 shrink-0 place-items-center rounded-full", n.done ? "bg-ok text-paper" : "border border-warn/60 bg-warn-wash")}>{n.done && <BadgeCheck className="size-2.5" />}</span>
                <span className="min-w-0">
                  <span className={n.done ? "text-ink-2" : "text-ink"}>{n.text}</span>
                  {n.reply ? <span className="block text-[11px] text-ink-3">Author: {n.reply}</span> : !n.done && <span className="block text-[11px] text-warn">Not marked done</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Check({ ok, yes, no }: { ok: boolean; yes: string; no: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-md px-2 py-0.5", ok ? "bg-ok-wash/60 text-ok" : "bg-warn-wash/60 text-warn")}>
      {ok ? <BadgeCheck className="size-3" /> : <MailWarning className="size-3" />} {ok ? yes : no}
    </span>
  );
}

/** The email as the author will get it. Production's template, rewritten plainly. */
function EmailPreview({ item, verdict, reason, live }: { item: Item; verdict: Verdict; reason: string; live?: boolean }) {
  const first = item.author.split(" ")[0];
  const link = paperUrl(item.reference);
  const body =
    verdict === "passed"
      ? live
        ? "Your paper passed the first check and is now with reviewers. You'll hear the decision after review."
        : `Your paper passed the first check and is now with reviewers. You'll hear the decision by 15 January.`
      : verdict === "revision_required"
        ? (() => {
            const asks = reason.split(/\n+/).map((l) => l.trim()).filter(Boolean);
            return asks.length > 1 ? `Before review, please change:\n${asks.map((x) => `• ${x}`).join("\n")}\nTick each one off and upload the new file on your paper's page.` : `Before review, please change one thing: ${asks[0] || "…"}\nUpload the new file on your paper's page.`;
          })()
        : `We're unable to take your paper to review: ${reason || "…"}`;
  return (
    <div className="rounded-lg border border-line bg-surface p-3 text-xs">
      <p className="text-[11px] text-ink-3">
        To <span className="num text-ink-2">{item.email}</span>
      </p>
      <p className="mt-1 font-medium text-ink">
        {item.reference}: {VERDICT[verdict].label.toLowerCase()}
      </p>
      <p className="mt-2 whitespace-pre-line leading-relaxed text-ink-2">
        Hi {first},{"\n"}
        {body}
      </p>
      <p className="num mt-2 text-brand-ink">{link}</p>
      <p className="mt-2 text-[10px] text-ink-3">{live ? "Confirm to save immediately and queue the email. Delivery is shown separately." : "Not sent from this preview."}</p>
    </div>
  );
}

const DELIVERY: Record<Delivery, { label: string; tone: string }> = {
  queued: { label: "Queued", tone: "bg-sunken text-ink-3" },
  sent: { label: "Sent", tone: "bg-sunken text-ink-2" },
  delivered: { label: "Delivered", tone: "bg-ok-wash/60 text-ok" },
  bounced: { label: "Bounced", tone: "bg-bad-wash/60 text-bad" },
  failed: { label: "Send failed", tone: "bg-bad-wash/60 text-bad" },
  complained: { label: "Complaint reported", tone: "bg-bad-wash/60 text-bad" },
  unknown: { label: "Delivery unknown", tone: "bg-sunken text-ink-3" },
};

function DoneRow({ item }: { item: Item }) {
  const v = VERDICT[item.verdict!];
  const d = DELIVERY[item.delivery ?? "unknown"];
  return (
    <li className="flex flex-col gap-1 px-3 py-2.5 sm:flex-row sm:items-center sm:gap-3">
      <span className={cn("inline-flex w-32 shrink-0 items-center gap-1 text-[12px] font-medium [&_svg]:size-3.5", v.tone)}>
        {v.icon} {v.label}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] text-ink">{item.title}</span>
        <span className="num block truncate text-[11px] text-ink-3">
          {item.reference} · {item.email}
        </span>
      </span>
      <span className={cn("inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium", d.tone)} aria-live="polite">
        {["bounced", "failed", "complained", "unknown"].includes(item.delivery ?? "unknown") ? <MailWarning className="size-3" /> : <MailCheck className="size-3" />} {d.label}
      </span>
      {item.delivery === "bounced" && <span className="text-[11px] text-ink-3">The mail provider reported a bounce. The paper's page still shows the result.</span>}
      {item.delivery === "failed" && <span className="text-[11px] text-ink-3">{item.deliveryFailureStage === "before-provider" ? "The email failed before a provider message was created." : "The email was not sent successfully."} The paper's page still shows the result.</span>}
    </li>
  );
}

function UndoBar({ item, until, onUndo }: { item: Item; until: number; onUndo: () => void }) {
  const [left, setLeft] = useState(Math.ceil((until - Date.now()) / 1000));
  useEffect(() => {
    const t = setInterval(() => setLeft(Math.max(0, Math.ceil((until - Date.now()) / 1000))), 200);
    return () => clearInterval(t);
  }, [until]);
  return (
    <div role="status" className="fixed inset-x-3 bottom-[calc(max(env(safe-area-inset-bottom),14px)+72px)] z-40 lg:bottom-6 [:root[data-dock-hidden]_&]:bottom-[max(env(safe-area-inset-bottom),16px)] mx-auto flex max-w-md items-center gap-3 overflow-hidden rounded-2xl bg-ink px-4 py-3 text-paper shadow-float">
      <span className="min-w-0 flex-1 text-[13px]">
        <span className="font-medium">{VERDICT[item.verdict!].label}.</span> <span className="text-paper/70">The email goes in {left}s.</span>
      </span>
      <Button size="sm" variant="secondary" onClick={onUndo}>
        <Undo2 /> Undo
      </Button>
      <span className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-paper/40" style={{ animation: `ui-progress ${UNDO_MS}ms linear reverse both` }} />
    </div>
  );
}

function ImportPapers({ onImported }: { onImported: (items: Item[]) => void }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <CsvImport
        title="Import papers"
        description="Columns are matched by name; check the match before anything is added. Sample: imported papers stay on this page."
        noun={{ one: "paper", many: "papers" }}
        maxRows={500}
        fields={[
          { key: "title", label: "Title", required: true, match: ["paper title", "paper"] },
          { key: "author", label: "Author", required: true, match: ["name", "author name", "corresponding author"] },
          { key: "email", label: "Email", required: true, match: ["e-mail", "email address"], validate: (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? null : "Not an email address") },
          { key: "institution", label: "Institution", match: ["affiliation", "university", "organisation", "organization"] },
          { key: "track", label: "Track", match: ["topic", "theme"] },
        ]}
        onImport={async (rows, { start }) => {
          await wait(500);
          const stamp = new Date();
          const day = `${String(stamp.getFullYear()).slice(2)}${String(stamp.getMonth() + 1).padStart(2, "0")}${String(stamp.getDate()).padStart(2, "0")}`;
          onImported(
            rows.map((r, i) => ({
              reference: `SV-ICDS-${day}-I${String(start + i + 1).padStart(2, "0")}`,
              title: r.title,
              author: r.author,
              email: r.email,
              institution: r.institution || "Not given",
              track: r.track || "Not given",
              source: "import" as const,
              file: "No file yet",
              size: "author uploads it",
              emailConfirmed: false,
              received: Date.now(),
              note: "Imported: the author gets a link to confirm their email and upload the file once you pass it.",
            })),
          );
        }}
      />
    </div>
  );
}
