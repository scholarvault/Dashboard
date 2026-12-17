/**
 * Manuscript Studio (/research/studio): write a paper once, then shape it
 * for any venue. Production's studio taught the rules (venue-correct order,
 * your words where they belong, numbered references, honest gaps, LaTeX in
 * the venue's class, Word and PDF); this is designed fresh:
 *
 *   drafts       a shelf of manuscripts, each with how much is written.
 *   write        title, authors, keywords, a structured abstract, data
 *                notes, then each section: yours, assembled from your
 *                abstract, or a gap that says what belongs there.
 *   shape        the variants: article type (full, short, extended
 *                abstract, review) and venue format (IEEE, ACM, Springer
 *                LNCS, Elsevier, APA 7, Nature), one or two columns. The
 *                pages re-lay as you switch.
 *   references   paste BibTeX or DOIs; each style formats them; every [n] in
 *                your text is checked against the list.
 *   check        word budget, abstract length, gaps, citations, and the
 *                Integrity check and Citation audit.
 *   out          PDF (exactly these pages), Word, an Overleaf-ready LaTeX
 *                folder with refs.bib, and Markdown.
 *
 * Sample, kept on this device. Nothing is written for you: a section with no
 * material stays a gap.
 */
import { useKeptText } from "@/lib/kept-text";
import { useEffect, useMemo, useState } from "react";
import { takeHandoff } from "@/chat/handoff";
import { Link } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import { BookMarked, Check, ChevronDown, ClipboardPaste, Download, FileArchive, FileDown, FileText, FileType2, MoreHorizontal, PenLine, Plus, ScanSearch, Sparkles, Trash2, TriangleAlert, X } from "lucide-react";
import { EmptyState } from "@/components/hairline/empty-state";
import { RelativeTime } from "@/components/hairline/relative-time";
import { TagInput, type TagInputTag } from "@/components/hairline/tag-input";
import { toast } from "@/components/hairline/toast-stack";
import { Card, Field, Seg, ToolTabs } from "@/components/doc/bits";
import { PagedPreview, type PagedHandle } from "@/components/doc/paged";
import { InfoTip } from "@/components/hint";
import { Button } from "@/components/ui/button";
import { Dialog, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useDemo } from "@/app/demo";
import { useViewer } from "@/app/conference/viewer";
import { useProfile } from "@/app/profile/profile";
import { Ring } from "@/widgets/kit";
import {
  abstractText,
  assemble,
  citationCheck,
  colsFor,
  FORMATS,
  formatRef,
  keptSections,
  KINDS,
  msState,
  sectionName,
  newDraft,
  parseRefs,
  removeDraft,
  restoreDraft,
  setDraft,
  updateDraft,
  useMs,
  wordCount,
  type Abstract,
  type Draft,
  type FormatId,
  type KindId,
  type Part,
  type Ref,
} from "@/app/ms/ms";
import { msBlocks, msSetup } from "@/app/ms/MsDocument";
import { msDocx, msLatex, msMarkdown, saveMarkdown } from "@/app/ms/ms-export";

type Tab = "write" | "shape" | "refs" | "check";
const TABS: { id: Tab; label: string }[] = [
  { id: "write", label: "Write" },
  { id: "shape", label: "Shape" },
  { id: "refs", label: "References" },
  { id: "check", label: "Check" },
];

export function ManuscriptStudio() {
  const [demo] = useDemo();
  const ms = useMs();
  const [tab, setTab] = useState<Tab>("write");
  const [handle, setHandle] = useState<PagedHandle | null>(null);
  const profileForHandoff = useProfile();
  const viewerForHandoff = useViewer();
  // "Continue in Manuscript Studio" from Ask AI: a new manuscript with the title, and the text as its background.
  useEffect(() => {
    const h = takeHandoff("studio");
    if (!h) return;
    const d0 = newDraft((h.title || "Untitled manuscript").slice(0, 200), profileForHandoff.printName || viewerForHandoff.name, profileForHandoff.institution, viewerForHandoff.email);
    if (h.text) updateDraft(d0.id, { abstract: { ...d0.abstract, background: h.text.slice(0, 4000) } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The studio is local and works for real: drafts live on this device. With
  // the sample switch off, the sample draft is not yours, so it does not count.
  const found = ms.drafts.find((x) => x.id === ms.active) ?? ms.drafts[0];
  const d = demo || !found?.sample ? found : undefined;
  const blocks = useMemo(() => (d ? msBlocks(d) : []), [d]);
  const parts = useMemo(() => (d ? assemble(d) : []), [d]);

  if (!d)
    return (
      <div className="flex flex-col gap-4">
        <div className="rounded-2xl border border-line bg-surface p-6 shadow-card">
          <EmptyState scene="inbox" title="Start a manuscript" description="Write it once, shape it for IEEE, ACM, Springer, Elsevier, APA or Nature, and take it out as PDF, Word or LaTeX." />
        </div>
        <div className="flex justify-center">
          <NewDraft />
        </div>
      </div>
    );

  const checks = runChecks(d, parts);
  const passed = checks.filter((c) => c.ok).length;
  const written = parts.filter((p) => p.from !== "needs").length;
  const pdf = () => {
    handle?.print();
    toast.info("Choose “Save as PDF” in the print window", { description: "It saves exactly the pages you see." });
  };
  const word = () => (msDocx(d), toast.success("Word file saved"));
  const latex = () => (msLatex(d), toast.success("LaTeX folder saved", { description: "main.tex and refs.bib. Upload the .zip to Overleaf as a new project." }));

  return (
    <div className="flex flex-col gap-4">
      <Shelf />
      <div className="grid gap-4 xl:grid-cols-[400px_minmax(0,1fr)]">
        <section className="order-1 min-w-0 xl:order-2">
          <div className="rounded-2xl border border-line bg-sunken/60 p-3 shadow-card sm:p-5 max-sm:border-0 max-sm:bg-transparent max-sm:p-0 max-sm:shadow-none">
            <div className="mb-3 flex flex-wrap items-center gap-2 max-sm:hidden">
              <Button size="sm" onClick={pdf}>
                <FileDown /> PDF
              </Button>
              <Button size="sm" variant="outline" onClick={word}>
                <FileType2 /> Word
              </Button>
              <Button size="sm" variant="outline" onClick={latex}>
                <FileArchive /> LaTeX
              </Button>
              <MoreMenu d={d} />
              <Button size="sm" variant="ghost" className="ml-auto" render={<Link to="/$space/$page" params={{ space: "research", page: "integrity" }} />}>
                <ScanSearch /> Check it
              </Button>
            </div>
            <PagedPreview
              blocks={blocks}
              setup={msSetup(d)}
              title={d.title || "Untitled manuscript"}
              meta={`${FORMATS[d.format].label} · ${colsFor(d) === 2 ? "two columns" : "one column"}`}
              onReady={setHandle}
              actions={
                <>
                  <Button size="sm" onClick={pdf}>
                    <FileDown /> PDF
                  </Button>
                  <Button size="sm" variant="outline" className="border-white/20 bg-transparent text-white hover:bg-white/10" onClick={word}>
                    <FileType2 /> Word
                  </Button>
                  <Button size="sm" variant="outline" className="border-white/20 bg-transparent text-white hover:bg-white/10" onClick={latex}>
                    <FileArchive /> LaTeX
                  </Button>
                </>
              }
            />
            <div className="mt-3 grid grid-cols-[1fr_1fr_1fr_auto] gap-2 sm:hidden">
              <Button size="sm" onClick={pdf}>
                <FileDown /> PDF
              </Button>
              <Button size="sm" variant="outline" onClick={word}>
                <FileType2 /> Word
              </Button>
              <Button size="sm" variant="outline" onClick={latex}>
                <FileArchive /> LaTeX
              </Button>
              <MoreMenu d={d} icon />
            </div>
          </div>
        </section>

        <aside className="order-2 flex min-w-0 flex-col gap-3 xl:order-1">
          <ToolTabs
            id="ms"
            tabs={TABS}
            value={tab}
            onChange={setTab}
            badge={{
              write: <span className={cn("rounded px-1 text-[10px] tabular-nums", tab === "write" ? "bg-paper/20" : "bg-sunken")}>{written}/{parts.length}</span>,
              check: <span className={cn("rounded px-1 text-[10px] tabular-nums", tab === "check" ? "bg-paper/20" : passed === checks.length ? "bg-ok-wash text-ok" : "bg-warn-wash text-warn")}>{passed}/{checks.length}</span>,
            }}
          />
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="flex flex-col gap-3">
              {tab === "write" && <WriteTab d={d} parts={parts} />}
              {tab === "shape" && <ShapeTab d={d} />}
              {tab === "refs" && <RefsTab d={d} />}
              {tab === "check" && <CheckTab d={d} checks={checks} go={setTab} />}
            </motion.div>
          </AnimatePresence>
        </aside>
      </div>
    </div>
  );
}

/* ── Drafts ───────────────────────────────────────────────── */

function Shelf() {
  const ms = useMs();
  return (
    <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:thin]">
      {ms.drafts.map((x) => {
        const on = x.id === ms.active;
        const parts = assemble(x);
        const done = parts.filter((p) => p.from !== "needs").length;
        return (
          <div key={x.id} className={cn("relative flex w-64 shrink-0 items-start gap-2.5 rounded-2xl border bg-surface p-3 shadow-card transition-colors", on ? "border-ink" : "border-line hover:border-line-strong")}>
            <button type="button" onClick={() => setDraft(x.id)} aria-pressed={on} aria-label={`Open ${x.title}`} className="absolute inset-0 rounded-2xl" />
            <span className="pointer-events-none shrink-0">
              <Ring value={Math.round((done / Math.max(1, parts.length)) * 100)} size={36} stroke={3.5} tone={done === parts.length ? "ok" : "brand"}>
                <span className="num text-[9.5px] font-semibold text-ink">
                  {done}/{parts.length}
                </span>
              </Ring>
            </span>
            <span className="pointer-events-none min-w-0 flex-1">
              <span className="line-clamp-2 text-[12.5px] font-medium leading-snug text-ink">{x.title || "Untitled manuscript"}</span>
              <span className="mt-1 block truncate text-[10.5px] text-ink-3">
                {FORMATS[x.format].label} · {KINDS[x.kind].label} · <RelativeTime date={x.edited} />
              </span>
            </span>
            {on && (
              <Menu>
                <MenuTrigger render={<Button size="icon-xs" variant="ghost" className="relative z-[1]" aria-label="Draft options" />}>
                  <MoreHorizontal />
                </MenuTrigger>
                <MenuPopup align="end">
                  <MenuItem
                    variant="destructive"
                    onClick={() => {
                      const at = msState().drafts.findIndex((y) => y.id === x.id);
                      removeDraft(x.id);
                      toast.success("Draft deleted", { action: { label: "Undo", onClick: () => restoreDraft(x, at) } });
                    }}
                  >
                    <Trash2 /> Delete
                  </MenuItem>
                </MenuPopup>
              </Menu>
            )}
          </div>
        );
      })}
      <NewDraft />
    </div>
  );
}

function NewDraft() {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const profile = useProfile();
  const viewer = useViewer();
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="flex w-44 shrink-0 flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-line-strong p-3 text-[12px] font-medium text-ink-2 transition-colors hover:bg-surface hover:text-ink">
        <Plus className="size-4" /> New manuscript
        <span className="text-[10.5px] font-normal text-ink-3">from your abstract</span>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogPopup className="p-5">
          <DialogTitle className="text-[15px] font-semibold">A new manuscript</DialogTitle>
          <p className="mt-1 text-[12.5px] text-ink-3">Give it a working title. You're the first author, from your profile; add co-authors in Write.</p>
          <form
            className="mt-3 flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!title.trim()) return;
              newDraft(title.trim(), profile.printName || viewer.name, profile.institution, viewer.email);
              setOpen(false);
              setTitle("");
              toast.success("Draft started", { description: "Fill in the structured abstract first: most sections grow from it." });
            }}
          >
            <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Working title" aria-label="Working title" className="h-9 rounded-lg border border-line bg-surface px-3 text-[13px] text-ink placeholder:text-ink-3" />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!title.trim()}>
                <Sparkles /> Start
              </Button>
            </div>
          </form>
        </DialogPopup>
      </Dialog>
    </>
  );
}

/* ── Write ────────────────────────────────────────────────── */

const FROM: Record<Part["from"], { label: string; cls: string }> = {
  yours: { label: "Yours", cls: "bg-ok-wash text-ok" },
  assembled: { label: "From your abstract", cls: "bg-sunken text-ink-2" },
  needs: { label: "Needs you", cls: "bg-warn-wash text-warn" },
};

function WriteTab({ d, parts }: { d: Draft; parts: Part[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const total = parts.reduce((n, p) => n + p.words, 0) + wordCount(abstractText(d));
  const budget = KINDS[d.kind].words;
  return (
    <>
      <Card>
        <div className="flex items-center gap-3">
          <Ring value={Math.min(100, Math.round((total / budget) * 100))} size={46} stroke={4} tone={total > budget ? "warn" : "brand"}>
            <span className="num text-[10.5px] font-semibold text-ink">{Math.round((total / budget) * 100)}%</span>
          </Ring>
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-ink">
              <span className="num">{total.toLocaleString("en-IN")}</span> of about <span className="num">{budget.toLocaleString("en-IN")}</span> words
            </p>
            <p className="text-[11.5px] text-ink-3">
              {KINDS[d.kind].label} · {parts.filter((p) => p.from === "needs").length} sections need you
            </p>
          </div>
        </div>
      </Card>

      <Card title="Title and authors">
        <textarea value={d.title} onChange={(e) => updateDraft(d.id, { title: e.target.value })} rows={2} aria-label="Title" className="w-full resize-none rounded-lg border border-line bg-surface px-3 py-2 text-[13.5px] font-medium text-ink" />
        <div className="mt-2.5 flex flex-col gap-1.5">
          {d.authors.map((a, i) => (
            <div key={a.id} className="grid grid-cols-[1fr_1fr_auto] items-center gap-1.5">
              <input value={a.name} onChange={(e) => updateDraft(d.id, { authors: d.authors.map((x) => (x.id === a.id ? { ...x, name: e.target.value } : x)) })} placeholder="Name" aria-label={`Author ${i + 1} name`} className="h-8 min-w-0 rounded-md border border-line bg-surface px-2 text-[12.5px] text-ink" />
              <input value={a.affiliation} onChange={(e) => updateDraft(d.id, { authors: d.authors.map((x) => (x.id === a.id ? { ...x, affiliation: e.target.value } : x)) })} placeholder="Affiliation" aria-label={`Author ${i + 1} affiliation`} className="h-8 min-w-0 rounded-md border border-line bg-surface px-2 text-[12px] text-ink-2" />
              <div className="flex items-center pointer-coarse:gap-2">
                <button
                  type="button"
                  aria-pressed={!!a.corresponding}
                  title="Corresponding author"
                  onClick={() => updateDraft(d.id, { authors: d.authors.map((x) => ({ ...x, corresponding: x.id === a.id })) })}
                  className={cn("tap relative grid size-8 place-items-center rounded-md text-[13px] font-semibold pointer-coarse:size-9", a.corresponding ? "text-ink" : "text-ink-3/50 hover:text-ink-3")}
                >
                  *
                </button>
                <button type="button" aria-label="Remove author" disabled={d.authors.length === 1} onClick={() => updateDraft(d.id, { authors: d.authors.filter((x) => x.id !== a.id) })} className="tap relative grid size-8 place-items-center rounded-md text-ink-3 hover:bg-sunken hover:text-ink disabled:opacity-30 pointer-coarse:size-9">
                  <X className="size-3.5" />
                </button>
              </div>
            </div>
          ))}
          <Button size="xs" variant="ghost" className="self-start" onClick={() => updateDraft(d.id, { authors: [...d.authors, { id: `a-${Date.now()}`, name: "", affiliation: "" }] })}>
            <Plus /> Add a co-author
          </Button>
        </div>
        <div className="mt-2.5">
          <Field label="Keywords" tip="Three to six. IEEE prints them as Index Terms.">
            <TagInput value={d.keywords.map((k) => ({ id: k, value: k }))} onValueChange={(t: TagInputTag[]) => updateDraft(d.id, { keywords: t.map((x) => x.value) })} max={8} placeholder="Add a keyword" />
          </Field>
        </div>
      </Card>

      <AbstractCard d={d} />

      <Card title="Sections" aside={<InfoTip>Write a section here and it's yours. Until then it's assembled from your abstract, or left as a gap that says what belongs there. Nothing is made up.</InfoTip>}>
        <ul className="flex flex-col divide-y divide-line">
          {parts.map((p, i) => {
            const isOpen = open === p.id;
            return (
              <li key={p.id} className="py-1">
                <button type="button" onClick={() => setOpen(isOpen ? null : p.id)} aria-expanded={isOpen} className="flex w-full items-center gap-2 rounded-lg px-1 py-1.5 text-left hover:bg-sunken/60 pointer-coarse:min-h-11">
                  <span className="num w-4 text-right text-[10.5px] text-ink-3">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-ink">{p.name}</span>
                  <span className={cn("shrink-0 rounded-full px-1.5 py-px text-[10px]", FROM[p.from].cls)}>{FROM[p.from].label}</span>
                  <span className="num w-10 shrink-0 text-right text-[10.5px] text-ink-3">{p.words}w</span>
                  <ChevronDown className={cn("size-3.5 shrink-0 text-ink-3 transition-transform", isOpen && "rotate-180")} />
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                      <div className="flex flex-col gap-2 px-1 pb-2 pt-1">
                        {p.gap && p.from !== "yours" && (
                          <p className="flex gap-1.5 rounded-lg bg-warn-wash/60 px-2.5 py-1.5 text-[11.5px] text-warn">
                            <PenLine className="mt-0.5 size-3.5 shrink-0" /> {p.gap}
                          </p>
                        )}
                        <Textarea rows={7} value={d.written[p.id] ?? ""} placeholder={p.from === "assembled" ? p.text : "Write this section. Cite with [1], [2,3] or [4–6]."} onChange={(e) => updateDraft(d.id, { written: { ...d.written, [p.id]: e.target.value } })} className="text-[12.5px] leading-relaxed" aria-label={`${p.name} text`} />
                        <div className="flex flex-wrap items-center gap-1.5">
                          {p.from === "assembled" && !d.written[p.id] && (
                            <Button size="xs" variant="outline" onClick={() => updateDraft(d.id, { written: { ...d.written, [p.id]: p.text } })}>
                              <PenLine /> Edit the assembled text
                            </Button>
                          )}
                          {d.written[p.id] && (
                            <Button size="xs" variant="ghost" onClick={() => updateDraft(d.id, { written: { ...d.written, [p.id]: "" } })}>
                              Clear
                            </Button>
                          )}
                          <span className="ml-auto text-[10.5px] text-ink-3">A blank line starts a new paragraph</span>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </li>
            );
          })}
        </ul>
      </Card>

      <Card title="Data notes" aside={<InfoTip>Sample, instruments, measured results, tables. Methods assembles from your abstract plus these notes; without them it stays a gap.</InfoTip>}>
        <Textarea rows={3} value={d.notes} onChange={(e) => updateDraft(d.id, { notes: e.target.value })} placeholder="e.g. Volunteers came from three ICDS 2026 tracks; each reviewer saw the abstracts in random order; agreement is Cohen's kappa." className="text-[12px]" aria-label="Data notes" />
      </Card>
    </>
  );
}

function AbstractCard({ d }: { d: Draft }) {
  const limit = FORMATS[d.format].abstractWords;
  const words = wordCount(abstractText(d));
  const fields: { k: keyof Abstract; label: string; hint: string }[] = [
    { k: "background", label: "Background", hint: "The problem, in a sentence or two" },
    { k: "objective", label: "What you did", hint: "Your contribution" },
    { k: "methods", label: "How", hint: "Methods, briefly" },
    { k: "results", label: "What you found", hint: "With the numbers" },
    { k: "conclusion", label: "So what", hint: "What it means" },
  ];
  return (
    <Card title="Structured abstract" aside={<span className={cn("num text-[11px]", words > limit ? "text-warn" : "text-ink-3")}>{words}/{limit} words</span>}>
      <div className="flex flex-col gap-2">
        {fields.map((f) => (
          <label key={f.k} className="flex flex-col gap-1">
            <span className="text-[11.5px] font-medium text-ink-2">{f.label}</span>
            <Textarea rows={2} value={d.abstract[f.k]} placeholder={f.hint} onChange={(e) => updateDraft(d.id, { abstract: { ...d.abstract, [f.k]: e.target.value } })} className="text-[12px]" />
          </label>
        ))}
      </div>
    </Card>
  );
}

/* ── Shape: the variants ──────────────────────────────────── */

function ShapeTab({ d }: { d: Draft }) {
  return (
    <>
      <Card title="Article type">
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Article type">
          {(Object.keys(KINDS) as KindId[]).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={d.kind === k} onClick={() => updateDraft(d.id, { kind: k })} className={cn("rounded-xl border p-2.5 text-left transition-colors", d.kind === k ? "border-ink bg-sunken" : "border-line hover:bg-sunken/60")}>
              <span className="block text-[12.5px] font-medium text-ink">{KINDS[k].label}</span>
              <span className="block text-[10.5px] leading-snug text-ink-3">{KINDS[k].hint}</span>
            </button>
          ))}
        </div>
      </Card>
      <Card title="Venue format" aside={<InfoTip>Sets section order, headings, columns, how references read, and the LaTeX class. Nature puts Methods after the Discussion; APA has no Related work or Conclusion of its own.</InfoTip>}>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Venue format">
          {(Object.keys(FORMATS) as FormatId[]).map((f) => (
            <button key={f} type="button" role="radio" aria-checked={d.format === f} onClick={() => updateDraft(d.id, { format: f })} className={cn("flex items-center gap-2.5 rounded-xl border p-2 text-left transition-colors", d.format === f ? "border-ink bg-sunken" : "border-line hover:bg-sunken/60")}>
              <FormatThumb cols={FORMATS[f].cols} />
              <span className="min-w-0">
                <span className="block text-[12.5px] font-medium text-ink">{FORMATS[f].label}</span>
                <span className="block truncate text-[10.5px] text-ink-3">{FORMATS[f].cols === 2 ? "Two columns" : "One column"} · {FORMATS[f].latex.split(" ")[0]}</span>
              </span>
            </button>
          ))}
        </div>
        <div className="mt-3">
          <Field label="Columns">
            <Seg
              id="ms-layout"
              label="Columns"
              value={d.layout}
              onChange={(l) => updateDraft(d.id, { layout: l })}
              options={[
                { value: "venue", label: `As ${FORMATS[d.format].label}` },
                { value: "one", label: "One" },
                { value: "two", label: "Two" },
              ]}
            />
          </Field>
        </div>
        <ol className="mt-3 flex flex-wrap gap-1 text-[11px] text-ink-2">
          {assemble(d).map((p, i) => (
            <motion.li layout key={p.id} className="rounded-md bg-sunken px-1.5 py-0.5">
              <span className="num text-ink-3">{i + 1}</span> {p.name}
            </motion.li>
          ))}
        </ol>
      </Card>
    </>
  );
}

function FormatThumb({ cols }: { cols: 1 | 2 }) {
  const line = (w: string) => <span className="block h-[2px] rounded-full bg-[#d9d3c6]" style={{ width: w }} />;
  return (
    <span className="flex h-[48px] w-[36px] shrink-0 flex-col gap-[3px] rounded-[3px] bg-white p-[5px] shadow-[0_1px_2px_rgba(0,0,0,.12)] ring-1 ring-black/5" aria-hidden>
      <span className="mx-auto block h-[3px] w-[18px] rounded-full bg-[#1f1d1a]" />
      <span className="mx-auto">{line("14px")}</span>
      {cols === 2 ? (
        <span className="mt-[2px] grid grid-cols-2 gap-[3px]">
          {[0, 1].map((c) => (
            <span key={c} className="flex flex-col gap-[2px]">
              {line("100%")}
              {line("100%")}
              {line("70%")}
              {line("100%")}
            </span>
          ))}
        </span>
      ) : (
        <span className="mt-[2px] flex flex-col gap-[2px]">
          {line("100%")}
          {line("100%")}
          {line("80%")}
          {line("100%")}
        </span>
      )}
    </span>
  );
}

/* ── References ───────────────────────────────────────────── */

function RefsTab({ d }: { d: Draft }) {
  const [paste, setPaste] = useKeptText("manuscript-paste");
  const [edit, setEdit] = useState<string | null>(null);
  const style = FORMATS[d.format].refs;
  const cc = citationCheck(d);
  const set = (id: string, patch: Partial<Ref>) => updateDraft(d.id, { refs: d.refs.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  return (
    <>
      <Card title={`References (${d.refs.length})`} aside={<span className="text-[11px] text-ink-3">{FORMATS[d.format].label} style</span>}>
        {d.refs.length === 0 ? (
          <p className="text-[12px] text-ink-3">None yet. Paste BibTeX or DOIs below.</p>
        ) : (
          <ol className="flex flex-col divide-y divide-line">
            {d.refs.map((r, i) => (
              <li key={r.id} className="py-2">
                <div className="flex items-start gap-2">
                  <p className="min-w-0 flex-1 text-[11.5px] leading-snug text-ink">{formatRef(r, style, i + 1)}</p>
                  <button type="button" aria-label="Edit reference" onClick={() => setEdit(edit === r.id ? null : r.id)} className="grid size-7 shrink-0 place-items-center rounded-md text-ink-3 hover:bg-sunken hover:text-ink">
                    <PenLine className="size-3.5" />
                  </button>
                  <button type="button" aria-label="Remove reference" onClick={() => updateDraft(d.id, { refs: d.refs.filter((x) => x.id !== r.id) })} className="grid size-7 shrink-0 place-items-center rounded-md text-ink-3 hover:bg-sunken hover:text-ink">
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
                {!cc.used.includes(i + 1) && <p className="mt-0.5 text-[10.5px] text-warn">Not cited in the text yet</p>}
                <AnimatePresence initial={false}>
                  {edit === r.id && (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                      <div className="mt-2 grid grid-cols-[1fr_72px] gap-1.5">
                        <input value={r.authors} onChange={(e) => set(r.id, { authors: e.target.value })} placeholder="Authors, separated by ;" aria-label="Authors" className="col-span-2 h-8 rounded-md border border-line bg-surface px-2 text-[12px] text-ink" />
                        <input value={r.title} onChange={(e) => set(r.id, { title: e.target.value })} placeholder="Title" aria-label="Title" className="col-span-2 h-8 rounded-md border border-line bg-surface px-2 text-[12px] text-ink" />
                        <input value={r.venue} onChange={(e) => set(r.id, { venue: e.target.value })} placeholder="Journal or proceedings" aria-label="Venue" className="h-8 min-w-0 rounded-md border border-line bg-surface px-2 text-[12px] text-ink" />
                        <input value={r.year} onChange={(e) => set(r.id, { year: e.target.value })} placeholder="Year" aria-label="Year" className="num h-8 min-w-0 rounded-md border border-line bg-surface px-2 text-[12px] text-ink" />
                        <input value={r.doi ?? ""} onChange={(e) => set(r.id, { doi: e.target.value || undefined })} placeholder="DOI" aria-label="DOI" className="col-span-2 h-8 rounded-md border border-line bg-surface px-2 text-[12px] text-ink" />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </li>
            ))}
          </ol>
        )}
      </Card>
      <Card title="Add references">
        <Textarea rows={4} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={"Paste BibTeX entries (@article{…}), or DOIs, one per line"} className="font-mono text-[11.5px]" aria-label="Paste references" />
        <div className="mt-2 flex items-center gap-2">
          <Button
            size="sm"
            disabled={!paste.trim()}
            onClick={() => {
              const found = parseRefs(paste);
              if (!found.length) return toast.error("Nothing to add", { description: "Paste BibTeX entries or DOIs." });
              updateDraft(d.id, { refs: [...d.refs, ...found] });
              setPaste("");
              toast.success(`${found.length} ${found.length === 1 ? "reference" : "references"} added`, { description: found.some((r) => !r.year) ? "DOIs need their details: open each one to fill them in. With real data on, Crossref fills them." : undefined });
            }}
          >
            <ClipboardPaste /> Add
          </Button>
          <Button size="sm" variant="ghost" onClick={() => updateDraft(d.id, { refs: [...d.refs, { id: `r-${Date.now()}`, authors: "", title: "", venue: "", year: "" }] })}>
            <Plus /> Type one
          </Button>
          <Button size="sm" variant="ghost" className="ml-auto" render={<Link to="/$space/$page" params={{ space: "research", page: "cite" }} />}>
            <BookMarked /> Audit them
          </Button>
        </div>
      </Card>
    </>
  );
}

/* ── Check ────────────────────────────────────────────────── */

type Row = { id: string; ok: boolean; label: string; detail: string; go?: Tab };
function runChecks(d: Draft, parts: Part[]): Row[] {
  const abs = wordCount(abstractText(d));
  const limit = FORMATS[d.format].abstractWords;
  const total = parts.reduce((n, p) => n + p.words, 0) + abs;
  const budget = KINDS[d.kind].words;
  const needs = parts.filter((p) => p.from === "needs");
  const cc = citationCheck(d);
  const noDoi = d.refs.filter((r) => !r.doi).length;
  const corr = d.authors.find((a) => a.corresponding);
  const kept = keptSections(d);
  return [
    ...(kept.length
      ? [{ id: "kept", ok: false, label: "Sections this shape leaves out", detail: `${kept.map((s) => sectionName(s, d.kind)).join(", ")}: ${FORMATS[d.format].label} ${KINDS[d.kind].label.toLowerCase()}s usually don't have ${kept.length > 1 ? "these" : "this"}. Kept because you wrote it; clear the text to drop it, or move it into another section.`, go: "write" as Tab }]
      : []),
    { id: "abstract", ok: abs > 0 && abs <= limit, label: "Abstract length", detail: abs ? `${abs} words; ${FORMATS[d.format].label} asks for at most ${limit}` : "Not written yet", go: "write" },
    { id: "sections", ok: needs.length === 0, label: "Every section written", detail: needs.length ? `Still to write: ${needs.map((p) => p.name).join(", ")}` : "Nothing left as a gap", go: "write" },
    { id: "length", ok: total <= budget * 1.1, label: "Length", detail: `${total.toLocaleString("en-IN")} words for a ${KINDS[d.kind].label.toLowerCase()} (about ${budget.toLocaleString("en-IN")})`, go: "shape" },
    { id: "cites", ok: cc.missing.length === 0, label: "Every citation has a reference", detail: cc.missing.length ? `${cc.missing.map((n) => `[${n}]`).join(", ")} in the text, but not in the list` : `${cc.used.length} cited, all found`, go: "refs" },
    { id: "uncited", ok: cc.uncited.length === 0, label: "Every reference is cited", detail: cc.uncited.length ? `Not cited: ${cc.uncited.map((n) => `[${n}]`).join(", ")}` : "All cited", go: "refs" },
    { id: "doi", ok: d.refs.length > 0 && noDoi === 0, label: "References with a DOI", detail: d.refs.length ? `${d.refs.length - noDoi} of ${d.refs.length}` : "No references yet", go: "refs" },
    { id: "keywords", ok: d.keywords.length >= 3 && d.keywords.length <= 6, label: "Keywords", detail: `${d.keywords.length}; three to six reads best`, go: "write" },
    { id: "corr", ok: !!corr?.email, label: "Corresponding author with an email", detail: corr ? (corr.email ? `${corr.name}, ${corr.email}` : `${corr.name} has no email`) : "Mark one author with *", go: "write" },
  ];
}

function CheckTab({ checks, go }: { d: Draft; checks: Row[]; go: (t: Tab) => void }) {
  const passed = checks.filter((c) => c.ok).length;
  return (
    <>
      <Card>
        <div className="flex items-center gap-3">
          <Ring value={Math.round((passed / checks.length) * 100)} size={46} stroke={4} tone={passed === checks.length ? "ok" : "brand"}>
            <span className="num text-[11.5px] font-semibold text-ink">
              {passed}/{checks.length}
            </span>
          </Ring>
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-ink">{passed === checks.length ? "Ready for a last read" : `${checks.length - passed} to look at before you submit`}</p>
            <p className="text-[11.5px] text-ink-3">What an editor checks first.</p>
          </div>
        </div>
        <ul className="mt-3 flex flex-col divide-y divide-line">
          {checks.map((c) => (
            <li key={c.id} className="flex items-start gap-2.5 py-2">
              <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full", c.ok ? "bg-ok-wash text-ok" : "bg-warn-wash text-warn")}>{c.ok ? <Check className="size-3" /> : <TriangleAlert className="size-3" />}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[12.5px] font-medium text-ink">{c.label}</span>
                <span className="block text-[11.5px] text-ink-3">{c.detail}</span>
              </span>
              {!c.ok && c.go && (
                <Button size="xs" variant="ghost" onClick={() => go(c.go!)}>
                  Fix
                </Button>
              )}
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Before you submit">
        <div className="flex flex-col gap-2">
          <Button variant="outline" className="justify-start" render={<Link to="/$space/$page" params={{ space: "research", page: "integrity" }} />}>
            <ScanSearch /> Integrity check: references, risky sources, repeats
          </Button>
          <Button variant="outline" className="justify-start" render={<Link to="/$space/$page" params={{ space: "research", page: "cite" }} />}>
            <BookMarked /> Citation audit: retracted or mismatched references
          </Button>
          <Button variant="outline" className="justify-start" render={<Link to="/$space/$page" params={{ space: "research", page: "polish" }} />}>
            <PenLine /> Abstract polish
          </Button>
        </div>
      </Card>
    </>
  );
}

/* ── More formats ─────────────────────────────────────────── */

function MoreMenu({ d, icon }: { d: Draft; icon?: boolean }) {
  return (
    <Menu>
      <MenuTrigger render={icon ? <Button size="icon-sm" variant="outline" aria-label="More formats" /> : <Button size="sm" variant="outline" />}>
        {icon ? (
          <MoreHorizontal />
        ) : (
          <>
            <Download /> More <ChevronDown />
          </>
        )}
      </MenuTrigger>
      <MenuPopup align="end" className="min-w-56">
        <MenuItem onClick={() => (saveMarkdown(d), toast.success("Markdown saved"))}>
          <FileText /> Markdown (.md)
        </MenuItem>
        <MenuItem
          onClick={() =>
            navigator.clipboard.writeText(msMarkdown(d)).then(
              () => toast.success("Copied as Markdown"),
              () => toast.error("Couldn't copy"),
            )
          }
        >
          <FileText /> Copy as Markdown
        </MenuItem>
        <MenuSeparator />
        <MenuItem render={<Link to="/$space/$page" params={{ space: "research", page: "vault" }} />}>
          <FileArchive /> Your Research Vault
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}

