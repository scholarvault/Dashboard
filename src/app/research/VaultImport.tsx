/**
 * Bring in your work (Research Vault → Import). One box takes whatever you
 * have: a DOI, an arXiv ID, an ORCID iD, or pasted BibTeX or RIS. It says
 * what it recognised as you type, and the button says what it will do.
 * A file (.bib, .ris, .csv) can be dropped instead. The tiles under it say
 * where to get an export (Google Scholar, ResearchGate, Zotero), fill in your
 * own ORCID iD, or explain Google Drive. Every record found is listed to pick
 * from; ones already in the vault are marked and left out.
 *
 * Rules and lookups: ./records.ts.
 */
import { useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown, FileUp, Loader2, X } from "lucide-react";
import { toast } from "@/components/hairline/toast-stack";
import { Button } from "@/components/ui/button";
import { Sheet, SheetPopup } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { SourceTile, type SourceId } from "@/widgets/sources";
import { useProfile } from "@/app/profile/profile";
import { detect, keepRecords, orcidOk, orcidWorks, parseText, resolveArxiv, resolveDoi, sameRecord, SOURCE_LABEL, useRecords, type PubRecord } from "./records";

type Tip = { id: SourceId; name: string; steps: string[] };
const TIPS: Tip[] = [
  { id: "scholar", name: "Google Scholar", steps: ["Open your Scholar profile and tick the papers you want.", "Choose Export, then BibTeX.", "Drop the file here, or paste what it shows."] },
  { id: "researchgate", name: "ResearchGate", steps: ["Open a paper's page and choose Download citation.", "Pick BibTeX or RIS.", "Drop the file here. Repeat for each paper."] },
  { id: "zotero", name: "Zotero or Mendeley", steps: ["Select a collection and choose Export.", "Pick BibTeX, RIS or CSV.", "Drop the file here."] },
];

export function VaultImport({ open, onOpenChange, onKept, narrow }: { open: boolean; onOpenChange: (o: boolean) => void; onKept?: () => void; narrow: boolean }) {
  const profile = useProfile();
  const kept = useRecords();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<PubRecord[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [tip, setTip] = useState<SourceId | null>(null);
  const [over, setOver] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const d = useMemo(() => detect(text), [text]);
  const preview = d.kind === "bibtex" || d.kind === "ris" || d.kind === "csv" ? parseText(d.kind, d.value).length : 0;
  const badOrcid = d.kind === "orcid" && !orcidOk(d.value);
  const what =
    d.kind === "doi" ? { tile: "crossref" as SourceId, label: "DOI", note: "Crossref, then DataCite", act: "Look it up" }
    : d.kind === "arxiv" ? { tile: "arxiv" as SourceId, label: "arXiv ID", note: "Through DataCite", act: "Look it up" }
    : d.kind === "orcid" ? { tile: "orcid" as SourceId, label: "ORCID iD", note: badOrcid ? "The last character doesn't check out" : "Your public works list", act: "Fetch works" }
    : d.kind === "none" ? null
    : { tile: (d.kind === "csv" ? "zotero" : "scholar") as SourceId, label: SOURCE_LABEL[d.kind], note: `${preview} record${preview === 1 ? "" : "s"} found`, act: `Read ${preview || ""} record${preview === 1 ? "" : "s"}`.replace("  ", " ") };

  const show = (list: PubRecord[]) => {
    setFound(list);
    setPicked(new Set(list.filter((r) => !kept.some((k) => sameRecord(k, r))).map((r) => r.id)));
    if (!list.length) setError("Nothing in it looked like a paper. Check it has titles.");
  };

  const run = async () => {
    setError(null);
    if (d.kind === "none") return setError("Paste a DOI (10.…), an arXiv ID (2403.05530), an ORCID iD, or BibTeX or RIS text.");
    if (d.kind === "bibtex" || d.kind === "ris" || d.kind === "csv") return show(parseText(d.kind, d.value));
    setBusy(true);
    try {
      if (d.kind === "doi") show([await resolveDoi(d.value)]);
      else if (d.kind === "arxiv") show([await resolveArxiv(d.value)]);
      else show(await orcidWorks(d.value));
    } catch (e) {
      setError(e instanceof Error ? e.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const readFile = async (f: File | undefined) => {
    if (!f) return;
    setError(null);
    if (f.size > 5 * 1024 * 1024) return setError(`${f.name} is over 5 MB. Export fewer papers at a time.`);
    const body = await f.text();
    const k = detect(body);
    if (k.kind === "bibtex" || k.kind === "ris" || k.kind === "csv") {
      setText("");
      show(parseText(k.kind, k.value));
    } else setError(`${f.name} isn't BibTeX, RIS or CSV with a title column.`);
  };

  const keep = () => {
    const n = keepRecords(found.filter((r) => picked.has(r.id)));
    toast.success(n ? `${n} record${n === 1 ? "" : "s"} kept in your vault` : "Those are already in your vault", { description: "Under Records. Kept in this browser until real data is on." });
    reset();
    onOpenChange(false);
    onKept?.();
  };
  const reset = () => (setFound([]), setPicked(new Set()), setText(""), setError(null), setTip(null));
  const fresh = found.filter((r) => !kept.some((k) => sameRecord(k, r)));

  return (
    <Sheet open={open} onOpenChange={(o) => (onOpenChange(o), !o && window.setTimeout(reset, 250))}>
      <SheetPopup showCloseButton={false} side={narrow ? "bottom" : "right"} className={cn("flex flex-col", narrow ? "max-h-[92dvh] rounded-t-2xl" : "w-full max-w-md")}>
        <div className="flex items-start gap-3 border-b border-line px-5 pb-3 pt-5">
          <div className="min-w-0 flex-1">
            <h2 className="text-[16px] font-semibold text-ink">Bring in your work</h2>
            <p className="mt-0.5 text-[12px] text-ink-3">Papers you wrote and papers you cite, kept as records beside your files.</p>
          </div>
          <button type="button" aria-label="Close" onClick={() => onOpenChange(false)} className="grid size-8 place-items-center rounded-lg text-ink-3 hover:bg-sunken hover:text-ink">
            <X className="size-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <AnimatePresence mode="wait" initial={false}>
            {found.length === 0 ? (
              <motion.div key="ask" initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -8 }} transition={{ duration: 0.16 }} className="flex flex-col gap-4">
                {/* The one box */}
                <div
                  onDragOver={(e) => (e.preventDefault(), setOver(true))}
                  onDragLeave={() => setOver(false)}
                  onDrop={(e) => (e.preventDefault(), setOver(false), readFile(e.dataTransfer.files[0]))}
                  className={cn("rounded-2xl border bg-paper transition-colors focus-within:border-ink/40", over ? "border-brand bg-brand-wash" : "border-line")}
                >
                  <textarea
                    value={text}
                    onChange={(e) => (setText(e.target.value), setError(null))}
                    onKeyDown={(e) => e.key === "Enter" && (e.metaKey || e.ctrlKey || d.kind === "doi" || d.kind === "arxiv" || d.kind === "orcid") && !e.shiftKey && (e.preventDefault(), run())}
                    rows={text.includes("\n") ? 6 : 2}
                    placeholder="Paste a DOI, an arXiv ID, an ORCID iD, or BibTeX or RIS text. Or drop a file here."
                    className="block w-full resize-none bg-transparent px-3.5 pt-3 text-[13px] text-ink outline-none placeholder:text-ink-3"
                    aria-label="DOI, arXiv ID, ORCID iD, or citation text"
                  />
                  <div className="flex items-center gap-2 px-2.5 pb-2.5 pt-1">
                    <AnimatePresence mode="popLayout" initial={false}>
                      {what ? (
                        <motion.span key={what.label} initial={{ opacity: 0, y: 4, filter: "blur(2px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0 }} className="flex min-w-0 items-center gap-1.5 text-[11.5px]">
                          <SourceTile id={what.tile} size="sm" />
                          <b className="font-medium text-ink">{what.label}</b>
                          <span className={cn("truncate", badOrcid ? "text-bad" : "text-ink-3")}>· {what.note}</span>
                        </motion.span>
                      ) : (
                        <motion.button key="file" type="button" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => file.current?.click()} className="inline-flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-[11.5px] font-medium text-ink-2 hover:bg-sunken">
                          <FileUp className="size-3.5" /> Choose a .bib, .ris or .csv file
                        </motion.button>
                      )}
                    </AnimatePresence>
                    <Button size="sm" className="ml-auto shrink-0" disabled={busy || !what || badOrcid || (preview === 0 && ["bibtex", "ris", "csv"].includes(d.kind))} onClick={run}>
                      {busy && <Loader2 className="animate-spin" />}
                      {what?.act ?? "Look it up"}
                    </Button>
                  </div>
                  <input ref={file} type="file" accept=".bib,.ris,.csv,.txt" hidden onChange={(e) => (readFile(e.target.files?.[0]), (e.target.value = ""))} />
                </div>
                {error && <p role="alert" className="-mt-2 text-[12px] text-bad">{error}</p>}

                {/* Where to get it */}
                <div>
                  <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-ink-3">From somewhere else</p>
                  <div className="grid grid-cols-2 gap-2">
                    <SourceButton id="orcid" name="Your ORCID" note={profile.orcid || "Add it in Profile"} onClick={() => profile.orcid && (setText(profile.orcid), setError(null), setTip(null))} />
                    <SourceButton id="drive" name="Google Drive" note="Files for Ask AI" active={tip === "drive"} onClick={() => setTip(tip === "drive" ? null : "drive")} />
                    {TIPS.map((t) => (
                      <SourceButton key={t.id} id={t.id} name={t.name} note="How to export" active={tip === t.id} onClick={() => setTip(tip === t.id ? null : t.id)} />
                    ))}
                  </div>
                  <AnimatePresence initial={false}>
                    {tip && (
                      <motion.div key={tip} initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                        <div className="mt-2 rounded-xl bg-sunken/70 p-3 text-[12px] text-ink-2">
                          {tip === "drive" ? (
                            <p>
                              Google Drive opens Google's own picker, and only the files you pick are read. It needs Google sign-in, which isn't connected in this preview. Until then, download the file from Drive and use <b className="font-medium text-ink">Add files</b>.
                            </p>
                          ) : (
                            <ol className="flex list-decimal flex-col gap-1 pl-4">
                              {TIPS.find((t) => t.id === tip)!.steps.map((s) => (
                                <li key={s}>{s}</li>
                              ))}
                            </ol>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </motion.div>
            ) : (
              <motion.div key="pick" initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 8 }} transition={{ duration: 0.16 }}>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="text-[12.5px] text-ink-2">
                    <b className="font-semibold text-ink">{found.length}</b> found{found.length > fresh.length && `, ${found.length - fresh.length} already kept`}
                  </p>
                  {fresh.length > 1 && (
                    <button type="button" onClick={() => setPicked(picked.size === fresh.length ? new Set() : new Set(fresh.map((r) => r.id)))} className="text-[11.5px] font-medium text-ink-3 hover:text-ink">
                      {picked.size === fresh.length ? "Pick none" : "Pick all"}
                    </button>
                  )}
                </div>
                <ul className="flex flex-col gap-1.5">
                  {found.map((r) => {
                    const had = !fresh.includes(r);
                    const on = picked.has(r.id);
                    return (
                      <li key={r.id}>
                        <button
                          type="button"
                          disabled={had}
                          onClick={() => setPicked((p) => (p.has(r.id) ? (p.delete(r.id), new Set(p)) : new Set(p.add(r.id))))}
                          aria-pressed={on}
                          className={cn("flex w-full items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors", on ? "border-ink/30 bg-paper" : "border-line hover:bg-sunken/60", had && "opacity-55")}
                        >
                          <span className={cn("mt-0.5 grid size-4 shrink-0 place-items-center rounded border", on ? "border-ink bg-ink text-paper" : "border-line-strong")}>{(on || had) && <Check className="size-3" />}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-[12.5px] font-medium leading-snug text-ink">{r.title}</span>
                            <span className="mt-0.5 block truncate text-[11px] text-ink-3">{[r.authors, r.venue, r.year].filter(Boolean).join(" · ")}</span>
                            {had ? <span className="text-[10.5px] text-ink-3">Already in your vault</span> : r.doi && <span className="block truncate text-[10.5px] text-ink-3">doi:{r.doi}</span>}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {found.length > 0 && (
          <div className="flex items-center gap-2 border-t border-line px-5 py-3">
            <Button variant="ghost" size="sm" onClick={reset}>
              <ChevronDown className="rotate-90" /> Back
            </Button>
            <Button size="sm" className="ml-auto" disabled={!picked.size} onClick={keep}>
              Keep {picked.size || ""} record{picked.size === 1 ? "" : "s"}
            </Button>
          </div>
        )}
      </SheetPopup>
    </Sheet>
  );
}

function SourceButton({ id, name, note, active, onClick }: { id: SourceId; name: string; note: string; active?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-expanded={active} className={cn("flex min-w-0 items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors", active ? "border-ink/30 bg-sunken" : "border-line hover:bg-sunken/60")}>
      <SourceTile id={id} size="md" />
      <span className="min-w-0">
        <span className="block truncate text-[12px] font-medium text-ink">{name}</span>
        <span className="block truncate text-[10.5px] text-ink-3">{note}</span>
      </span>
    </button>
  );
}
