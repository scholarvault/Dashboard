/**
 * Research Vault (/research/vault): your private files, and what each one
 * has been through. Production's vault does the storage (a private
 * Supabase bucket, 50 MB a file, 200 MB free or 500 MB on Gold, folders,
 * favourites, publication records, saved conference checks). This page
 * is designed around the file's life instead of a file browser:
 *
 *   shelves   Drafts, Sent copies, References, Data, Conference checks
 *   list      each file with where it's been: sent to an edition as v1,
 *             checked, audited, or never left the vault
 *   detail    the file's record (size, fingerprint, history) and what you
 *             can do next: send it as a paper's revision, check it in
 *             Integrity, audit its references
 *   revision  a paper with changes asked can take its new version straight
 *             from here: sendRevision() files it on the paper, tells the
 *             organizers (their inbox), and clears your "Needs you"
 *   add       a file you pick is fingerprinted (real SHA-256) and kept in
 *             this browser for the session; nothing is uploaded until real
 *             data is on
 *
 * Data: sample files that match the papers in records.ts. With real data
 * on: vault_folders, vault_documents and the research-vault bucket, as
 * production's /api/vault reads them.
 */
import { Suspense,lazy,useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import { Archive, ArrowUpRight, BookMarked, Library, Trash2, Check, Database, FileSpreadsheet, FileText, FolderLock, Lock, Radar, Send, ShieldCheck, Upload, X } from "lucide-react";
import { CopyButton } from "@/components/hairline/copy-button";
import { EmptyState } from "@/components/hairline/empty-state";
import { RelativeTime } from "@/components/hairline/relative-time";
import { toast } from "@/components/hairline/toast-stack";
import { InfoTip } from "@/components/hint";
import { Button } from "@/components/ui/button";
import { Sheet, SheetPopup } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useDemo } from "@/app/demo";
import { replyNote, sendRevision, tickNote, useFlow } from "@/app/flow/store";
import { NoteRow } from "@/app/flow/PaperWork";
import { VaultImport } from "./VaultImport";
import { dropRecord, SOURCE_LABEL, useRecords } from "./records";
import { useQueryClient } from "@tanstack/react-query";
import { useGetBytes, useTokenGetter } from "@/app/api";
import { uploadToVault, useRealVault, type RealVault } from "@/app/real/researcher";

const VaultPdf=lazy(()=>import("./VaultPdf"));
type Shelf = "drafts" | "sent" | "refs" | "data" | "checks";
const SHELF: Record<Shelf, { label: string; icon: typeof FileText; note: string }> = {
  drafts: { label: "Drafts", icon: FileText, note: "Work in progress. Only you can see it." },
  sent: { label: "Sent copies", icon: Send, note: "The exact file each conference received, kept as it was sent." },
  refs: { label: "References", icon: BookMarked, note: "Bibliographies, ready for Citation audit." },
  data: { label: "Data", icon: Database, note: "Never sent anywhere unless you send it." },
  checks: { label: "Conference checks", icon: Radar, note: "Reports you saved from Conference check." },
};

type Step = { at: string; text: string; href?: string; tone?: "ok" | "warn" | "brand" };
type VFile = { id: string; name: string; shelf: Shelf; size: number; at: string; sha: string; sample: boolean; url?: string; history: Step[]; revisionFor?: string; report?: { id: string; verdict: "verified" | "caution" | "risk" | "pending"; score: number }; remote?: string };

/** Demo off: vault_documents, saved checks (research_vault_items) and the copies your papers sent, as the designed files. */
function realFiles(v: RealVault): VFile[] {
  const shelfOf = (name: string, category: string | null): Shelf => (/\.(csv|xlsx)$/i.test(name) ? "data" : /\.(bib|ris)$/i.test(name) || /reference/i.test(category ?? "") ? "refs" : "drafts");
  const verdictWord = { verified: "Verified", caution: "Caution", risk: "Risk", pending: "Pending" } as const;
  return [
    ...v.documents.map((d) => ({
      id: `doc:${d.id}`,
      name: d.name,
      shelf: d.sent ? ("sent" as const) : shelfOf(d.name, d.category),
      size: d.size,
      at: d.updatedAt,
      sha: d.sha ?? "",
      sample: false,
      remote: d.id,
      history: d.sent ? [{ at: d.createdAt, text: `Sent to ${d.sent.edition} as v${d.sent.version}`, href: `/p/${d.sent.reference}`, tone: "brand" as const }] : [{ at: d.createdAt, text: `Saved${d.category ? ` as ${d.category.toLowerCase()}` : ""}${d.folder ? ` in ${d.folder}` : ""}. Hasn't left the vault.` }],
    })),
    ...v.items.map((x) => ({
      id: `item:${x.id}`,
      name: `${x.title}.report`,
      shelf: "checks" as const,
      size: 0,
      at: x.at,
      sha: "",
      sample: false,
      remote: undefined,
      history: [{ at: x.report?.at ?? x.at, text: x.report ? `Conference check: ${verdictWord[x.report.verdict]}, ${x.report.score} of 100` : `Saved from Conference check${x.domain ? ` · ${x.domain}` : ""}`, href: x.report ? `/research/venue?report=${x.report.id}` : undefined, tone: x.report?.verdict === "verified" ? ("ok" as const) : ("warn" as const) }],
      report: x.report ? { id: x.report.id, verdict: x.report.verdict, score: x.report.score } : undefined,
    })),
  ];
}

const REF = "SV-ICDS-261130-2F9";
const hex = (seed: string) => {
  let h = 2166136261;
  let out = "";
  for (let i = 0; i < 64; i++) {
    h ^= seed.charCodeAt(i % seed.length) + i;
    h = Math.imul(h, 16777619);
    out += ((h >>> 0) % 16).toString(16);
  }
  return out;
};
const f = (id: string, name: string, shelf: Shelf, size: number, at: string, history: Step[], extra: Partial<VFile> = {}): VFile => ({ id, name, shelf, size, at, sha: hex(name), sample: true, history, ...extra });

const FILES: VFile[] = [
  f("v1", "ai-disclosure-rubric-v2.docx", "drafts", 497_664, "2026-12-06T21:40:00+05:30", [
    { at: "2026-12-06T21:40:00+05:30", text: "Saved. Answers both notes from the ICDS programme committee." },
  ], { revisionFor: REF }),
  f("v2", "thesis-chapter2-draft.docx", "drafts", 655_360, "2026-12-02T18:05:00+05:30", [{ at: "2026-12-02T18:05:00+05:30", text: "Saved. Hasn't left the vault." }]),
  f("v3", "ai-disclosure-rubric.pdf", "sent", 1_204_224, "2026-11-30T12:00:00+05:30", [
    { at: "2026-11-30T12:00:00+05:30", text: "Sent to ICDS 2027 as v1", href: `/p/${REF}`, tone: "brand" },
    { at: "2026-12-05T16:10:00+05:30", text: "Small changes asked by the programme committee", href: "/research/papers", tone: "warn" },
  ]),
  f("v4", "retraction-signals.pdf", "sent", 1_887_436, "2026-12-05T18:42:00+05:30", [
    { at: "2026-12-05T18:42:00+05:30", text: "Sent to ICDS 2027 as v1", href: "/p/SV-ICDS-261205-7A1", tone: "brand" },
    { at: "2026-12-05T19:02:00+05:30", text: "Integrity check: references resolve, two repeated phrases", href: "/research/integrity", tone: "ok" },
  ]),
  f("v5", "edge-caching-portals.pdf", "sent", 2_310_144, "2026-11-28T10:12:00+05:30", [
    { at: "2026-11-28T10:12:00+05:30", text: "Sent to ICDS 2027 as v1", href: "/p/SV-ICDS-261128-4C2", tone: "brand" },
    { at: "2026-12-03T11:05:00+05:30", text: "Accepted for presentation", href: "/research/papers", tone: "ok" },
  ]),
  f("v6", "chapter2-refs.bib", "refs", 18_432, "2026-12-03T09:30:00+05:30", [
    { at: "2026-12-03T09:30:00+05:30", text: "Citation audit: 10 references, one retracted, two that differ", href: "/research/cite", tone: "warn" },
  ]),
  f("v7", "survey-responses-2026.csv", "data", 2_202_009, "2026-12-01T16:20:00+05:30", [{ at: "2026-12-01T16:20:00+05:30", text: "Saved. Private, never sent anywhere." }]),
  f("v8", "World Congress on Everything 2027.report", "checks", 9_216, "2026-12-04T10:00:00+05:30", [{ at: "2026-12-04T10:00:00+05:30", text: "Conference check: Risk, 18 of 100", href: "/research/venue?report=SCH-SAMPLE-0302", tone: "warn" }], { report: { id: "SCH-SAMPLE-0302", verdict: "risk", score: 18 } }),
  f("v9", "Global Summit on Engineering.report", "checks", 9_011, "2026-11-20T10:00:00+05:30", [
    { at: "2026-11-20T10:00:00+05:30", text: "Conference check: Caution, 62 of 100", href: "/research/venue?report=SCH-SAMPLE-0377", tone: "warn" },
    { at: "2026-11-21T15:30:00+05:30", text: "The ScholarVault team answered your expert review", href: "/research/inbox", tone: "ok" },
  ], { report: { id: "SCH-SAMPLE-0377", verdict: "caution", score: 62 } }),
];

const LIMIT = 500 * 1024 * 1024;
const PER_FILE = 50 * 1024 * 1024;
const ACCEPT = ".pdf,.docx,.pptx,.xlsx,.csv,.bib,.tex,.txt";
function size(b: number) {
  if (b === 0) return "no file";
  if (b < 1024 * 1024) return `${Math.max(1, Math.round(b / 1024))} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}
const iconFor = (v: VFile) => (v.shelf === "checks" ? Radar : /\.(csv|xlsx)$/.test(v.name) ? FileSpreadsheet : v.shelf === "refs" ? BookMarked : FileText);
const TONE = { ok: "bg-ok", warn: "bg-warn", brand: "bg-brand" } as const;

export function VaultPage() {
  const [demo] = useDemo();
  const flow = useFlow();
  const real = useRealVault();
  const token = useTokenGetter();
  const qc = useQueryClient();
  const [uploading, setUploading] = useState(false);
  const [added, setAdded] = useState<VFile[]>([]);
  const [shelf, setShelf] = useState<"all" | Shelf | "records">("all");
  const [importing, setImporting] = useState(false);
  const records = useRecords();
  const narrow = useMedia("(max-width: 767px)");
  const [open, setOpen] = useState<string | null>(null);
  const wide = useMedia("(min-width: 1280px)");
  const pick = useRef<HTMLInputElement>(null);

  // A revision sent from here (or from My papers) shows in the draft's history.
  const files = useMemo(() => {
    if (!demo) {
      if (!real.data) return [];
      return realFiles(real.data);
    }
    const sent = flow.papers[REF]?.files.slice(1) ?? [];
    return [...added, ...FILES].map((v) => {
      if (v.revisionFor !== REF) return v;
      const mine = sent.filter((s) => s.name === v.name);
      if (!mine.length) return v;
      return { ...v, history: [...v.history, ...mine.map((s) => ({ at: s.at, text: `Sent to ICDS 2027 as v${s.v}, the revision`, href: `/p/${REF}`, tone: "brand" as const }))] };
    });
  }, [added, flow, demo, real.data]);

  useEffect(() => {
    if (wide && !open && demo) setOpen("v1");
  }, [wide, demo]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!demo && (!real.live || real.isLoading)) return <div className="h-48 animate-pulse rounded-2xl bg-sunken" aria-busy="true" />;
  if (!demo && real.error)
    return (
      <div className="rounded-2xl border border-line bg-surface py-6 shadow-card">
        <EmptyState scene="inbox" title="Your Vault didn't load" description={`Nothing was lost. ${real.error.message}`} />
      </div>
    );
  const limit = demo ? LIMIT : real.data?.limitBytes ?? LIMIT;

  const used = demo ? files.reduce((t, v) => t + v.size, 0) : real.data?.usedBytes ?? (real.data?.documents ?? []).filter(d => !d.sent).reduce((t,d)=>t+d.size,0);
  const list = files.filter((v) => shelf === "all" || v.shelf === shelf).sort((a, b) => b.at.localeCompare(a.at));
  const current = files.find((v) => v.id === open) ?? null;
  const waiting = flow.papers[REF]?.status === "changes";

  const onPick = async (fl: FileList | null) => {
    if (!fl) return;
    for (const file of Array.from(fl)) {
      if (file.size > PER_FILE) {
        toast.error(`${file.name} is over 50 MB`, { description: "Split it, or keep a smaller copy here." });
        continue;
      }
      if (!demo) {
        // Real: into the private research-vault bucket, with production's rules (PDF, DOCX, PPTX, XLSX).
        setUploading(true);
        try {
          const r = await uploadToVault(file, await token());
          await qc.invalidateQueries({ queryKey: ["real-researcher", "vault"] });
          setOpen(`doc:${r.id}`);
          toast.success("Saved to your Vault", { description: file.name });
        } catch (e) {
          toast.error(`${file.name} wasn't saved`, { description: e instanceof Error ? e.message : "Try again in a minute." });
        } finally {
          setUploading(false);
        }
        continue;
      }
      const buf = await file.arrayBuffer();
      const sha = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", buf)), (b) => b.toString(16).padStart(2, "0")).join("");
      const now = new Date().toISOString();
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
      const sh: Shelf = ["csv", "xlsx"].includes(ext) ? "data" : ext === "bib" ? "refs" : "drafts";
      const v: VFile = { id: `u${Date.now()}${file.name}`, name: file.name, shelf: sh, size: file.size, at: now, sha, sample: false, url: URL.createObjectURL(file), history: [{ at: now, text: "Added in this browser. Not uploaded: real data is off." }] };
      setAdded((a) => [v, ...a]);
      setOpen(v.id);
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {/* Shelves and space */}
      <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
        <div className="flex flex-wrap items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sunken text-ink-2">
            <FolderLock className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-ink">
              {files.length} {files.length === 1 ? "file" : "files"} · {used ? size(used) : "0 KB"} of {Math.round(limit / 1024 / 1024)} MB
            </p>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-sunken">
              <motion.div className="h-full rounded-full bg-ink" initial={false} animate={{ width: `${Math.max(1, (used / limit) * 100)}%` }} />
            </div>
            <p className="mt-1 flex items-center gap-1 text-[11.5px] text-ink-3">
              <Lock className="size-3" /> Private to you.{!demo && " Sent copies do not count against your storage."}
            </p>
          </div>
          <input ref={pick} type="file" accept={demo ? ACCEPT : ".pdf,.docx,.pptx,.xlsx"} multiple hidden onChange={(e) => (onPick(e.target.files), (e.target.value = ""))} />
          <div className="flex gap-2 max-sm:w-full">
            <Button size="sm" disabled={uploading} onClick={() => pick.current?.click()} className="max-sm:flex-1">
              <Upload /> Add files
            </Button>
            <Button size="sm" variant="outline" onClick={() => setImporting(true)} className="max-sm:flex-1">
              <Library /> Import papers
            </Button>
          </div>
        </div>
        <div className="-mx-4 mt-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]" role="radiogroup" aria-label="Shelf">
          {(["all", ...Object.keys(SHELF), "records"] as ("all" | Shelf | "records")[]).map((s) => {
            const n = s === "all" ? files.length : s === "records" ? records.length : files.filter((v) => v.shelf === s).length;
            const Icon = s === "all" ? Archive : s === "records" ? Library : SHELF[s].icon;
            return (
              <button key={s} type="button" role="radio" aria-checked={shelf === s} onClick={() => setShelf(s)} className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors pointer-coarse:min-h-11", shelf === s ? "border-ink bg-ink text-paper" : "border-line text-ink-2 hover:bg-sunken")}>
                <Icon className="size-3.5" />
                {s === "all" ? "Everything" : s === "records" ? "Records" : SHELF[s].label}
                <span className={cn("num", shelf === s ? "text-paper/70" : "text-ink-3")}>{n}</span>
              </button>
            );
          })}
        </div>
        {shelf !== "all" && <p className="mt-2 text-[11.5px] text-ink-3">{shelf === "records" ? "Papers you wrote and papers you cite, brought in by DOI, arXiv, ORCID or an export." : SHELF[shelf].note}</p>}
      </section>

      {!demo && real.data?.sentUnavailable && <p role="status" className="rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink-2">Your saved files are here. Conference copies could not be loaded just now; try refreshing.</p>}

      {waiting && (
        <button type="button" onClick={() => setOpen("v1")} className="flex items-center gap-3 rounded-2xl border border-warn/30 bg-warn-wash px-4 py-3 text-left">
          <Send className="size-4 shrink-0 text-warn" />
          <span className="min-w-0 flex-1 text-[12.5px] text-ink">
            <b className="font-semibold">ICDS 2027 is waiting for a revision</b> of “A rubric for disclosing AI assistance”. Your draft v2 is here; send it from the vault.
          </span>
          <ArrowUpRight className="size-4 shrink-0 text-ink-3" />
        </button>
      )}

      {shelf === "records" ? (
        <section className="min-w-0 rounded-2xl border border-line bg-surface shadow-card">
          {records.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-10 text-center">
              <Library className="size-5 text-ink-3" />
              <p className="mt-2 text-[13.5px] font-semibold text-ink">No records yet</p>
              <p className="mt-1 max-w-sm text-[12px] text-ink-3">Bring in your papers by ORCID, a DOI or arXiv ID, or an export from Google Scholar, ResearchGate or Zotero.</p>
              <Button size="sm" className="mt-3" onClick={() => setImporting(true)}>
                <Library /> Import papers
              </Button>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {records.map((r) => (
                <li key={r.id} className="group flex items-start gap-3 px-4 py-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-sunken text-ink-2">
                    <BookMarked className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium leading-snug text-ink">{r.title}</span>
                    <span className="mt-0.5 block truncate text-[11.5px] text-ink-3">{[r.authors, r.venue, r.year].filter(Boolean).join(" · ")}</span>
                    <span className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-ink-3">
                      <span className="rounded bg-sunken px-1.5 py-px font-medium text-ink-2">{SOURCE_LABEL[r.source]}</span>
                      {r.doi && (
                        <a href={`https://doi.org/${r.doi}`} target="_blank" rel="noreferrer" className="truncate hover:text-ink hover:underline">
                          doi:{r.doi}
                        </a>
                      )}
                      <span className="rounded bg-info-wash px-1.5 py-px font-medium text-info">This browser</span>
                    </span>
                  </span>
                  <button type="button" aria-label={`Remove ${r.title}`} onClick={() => dropRecord(r.id)} className="grid size-8 shrink-0 place-items-center rounded-lg text-ink-3 hover:bg-sunken hover:text-bad sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100">
                    <Trash2 className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <section className="min-w-0 rounded-2xl border border-line bg-surface shadow-card">
          <ul className="divide-y divide-line">
            {list.map((v) => {
              const Icon = iconFor(v);
              const last = v.history[v.history.length - 1];
              return (
                <li key={v.id}>
                  <button type="button" onClick={() => setOpen(open === v.id && wide ? open : v.id)} aria-current={open === v.id} className={cn("flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-sunken/60", open === v.id && "bg-sunken")}>
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-sunken text-ink-2">
                      <Icon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium text-ink">{v.name}</span>
                      <span className="mt-0.5 block text-[11.5px] text-ink-3">
                        {SHELF[v.shelf].label} · {size(v.size)} · <RelativeTime date={v.at} />
                      </span>
                      <span className="mt-1 flex items-center gap-1.5 text-[11.5px] text-ink-2">
                        <span className={cn("size-1.5 shrink-0 rounded-full", last.tone ? TONE[last.tone] : "bg-line-strong")} />
                        <span className="truncate">{last.text}</span>
                      </span>
                    </span>
                    {v.revisionFor && waiting && <span className="shrink-0 rounded bg-warn-wash px-1.5 py-px text-[10.5px] font-medium text-warn">Ready to send</span>}
                    {!v.sample && demo && <span className="shrink-0 rounded bg-info-wash px-1.5 py-px text-[10.5px] font-medium text-info">This browser</span>}
                  </button>
                </li>
              );
            })}
          </ul>
          {list.length === 0 && <p className="px-4 py-6 text-center text-[12.5px] text-ink-3">Nothing on this shelf yet.</p>}
        </section>

        {wide ? (
          <aside className="min-w-0 xl:sticky xl:top-4 xl:self-start">
            <AnimatePresence mode="wait">
              {current && (
                <motion.div key={current.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.16 }} className="rounded-2xl border border-line bg-surface shadow-card">
                  <Detail key={current.id} v={current} waiting={waiting} onRemove={() => (setAdded((a) => a.filter((x) => x.id !== current.id)), setOpen(null))} />
                </motion.div>
              )}
            </AnimatePresence>
          </aside>
        ) : (
          <FileSheet v={current} waiting={waiting} onClose={() => setOpen(null)} onRemove={() => (setAdded((a) => a.filter((x) => x.id !== current?.id)), setOpen(null))} />
        )}
      </div>
      )}
      <VaultImport open={importing} onOpenChange={setImporting} onKept={() => setShelf("records")} narrow={narrow} />
    </div>
  );
}

function FileSheet({ v, waiting, onClose, onRemove }: { v: VFile | null; waiting: boolean; onClose: () => void; onRemove: () => void }) {
  const narrow = useMedia("(max-width: 639px)");
  const [last, setLast] = useState(v);
  useEffect(() => {
    if (v) setLast(v);
  }, [v]);
  const shown = v ?? last;
  return (
    <Sheet open={Boolean(v)} onOpenChange={(o) => !o && onClose()}>
      <SheetPopup side={narrow ? "bottom" : "right"} className={cn(narrow ? "max-h-[92dvh] rounded-t-2xl" : "max-w-md")}>
        <div className="overflow-y-auto">{shown && <Detail key={shown.id} v={shown} waiting={waiting} onRemove={onRemove} />}</div>
      </SheetPopup>
    </Sheet>
  );
}

/* ── One file ─────────────────────────────────────────────── */

function Detail({ v, waiting, onRemove }: { v: VFile; waiting: boolean; onRemove: () => void }) {
  const [pdf,setPdf]=useState<ArrayBuffer|null>(null);
  const [opening,setOpening]=useState(false);
  const token=useTokenGetter(),cache=useQueryClient();
  async function openPdf(){
    setOpening(true);
    try{
      if(v.remote)setPdf(await getBytes("/real/researcher/vault/"+v.remote+"/file"));
      else if(v.url?.startsWith("blob:"))setPdf(await (await fetch(v.url)).arrayBuffer());
    }catch{toast.error("Could not open the PDF. Try downloading it again.")}
    finally{setOpening(false)}
  }
  async function savePdf(file:File){
    if(file.size>52428800)throw Error("Over 50 MB. Download a copy instead.");
    await uploadToVault(file,await token());
    await cache.invalidateQueries({queryKey:["real-researcher","vault"]});
    toast.success("Edited copy saved to your Vault");
  }
  const getBytes = useGetBytes();
  const [demo] = useDemo();
  /** A Vault file of yours, from the private bucket, saved under its own name. */
  const download = async () => {
    try {
      const buf = await getBytes(`/real/researcher/vault/${v.remote}/file`);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([buf]));
      a.download = v.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch (e) {
      toast.error("Couldn't download it", { description: e instanceof Error ? e.message : "Try again in a minute." });
    }
  };
  const [sending, setSending] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [note, setNote] = useState("");
  const notes = useFlow().papers[REF]?.ask?.notes ?? [];
  const done = notes.filter((n) => n.done).length;
  const Icon = iconFor(v);
  const send = () => {
    // The organizers' count comes from these ticks; sending with some unticked asks once.
    if (done < notes.length && !confirm) return setConfirm(true);
    sendRevision(REF, { name: v.name, size: v.size, sha: v.sha, note: note.trim() || undefined });
    setSending(false);
    setConfirm(false);
    toast.success("Sent to ICDS 2027 as the revision", { description: notes.length ? `${done} of ${notes.length} notes marked done. Your paper is back in screening.` : "The organizers have it. Your paper is back in screening." });
  };
  return (
    <div className="p-4">
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-sunken text-ink-2">
          <Icon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="break-all text-[14px] font-semibold leading-snug text-ink">{v.name}</p>
          <p className="mt-0.5 text-[11.5px] text-ink-3">
            {SHELF[v.shelf].label} · {size(v.size)} · {new Date(v.at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
          </p>
        </div>
      </div>

      {/* What you can do with it */}
      <div className="mt-4 flex flex-col gap-2">
        {v.revisionFor && waiting && !sending && (
          <Button onClick={() => setSending(true)}>
            <Send /> Send it as the revision
          </Button>
        )}
        <AnimatePresence initial={false}>
          {sending && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
              <div className="rounded-xl border border-line bg-sunken/60 p-3">
                <p className="text-[12.5px] font-medium text-ink">To ICDS 2027, for {REF}</p>
                <p className="mt-0.5 text-[11.5px] text-ink-3">It goes on the paper as v2. The organizers see it in their inbox; you can't take it back once they open it.</p>
                {notes.length > 0 && (
                  <div className="mt-3">
                    <p className="flex items-center justify-between text-[11.5px] text-ink-3">
                      <span>Tick what this version changes</span>
                      <span className="num">
                        {done} of {notes.length} done
                      </span>
                    </p>
                    <ul className="mt-1.5 divide-y divide-line rounded-lg border border-line bg-surface">
                      {notes.map((n, i) => (
                        <NoteRow key={n.id} index={i + 1} text={n.text} done={n.done} reply={n.reply} onTick={(x) => (tickNote(REF, n.id, x), setConfirm(false))} onReply={(x) => replyNote(REF, n.id, x)} />
                      ))}
                    </ul>
                  </div>
                )}
                <label className="mt-3 block text-[11.5px] text-ink-3">
                  A note with it
                  <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Anything the organizers should know about this version" className="mt-1 w-full resize-none rounded-lg border border-line bg-surface p-2 text-[12.5px] text-ink placeholder:text-ink-3" />
                </label>
                {confirm && (
                  <p className="mt-2 rounded-lg bg-warn-wash px-2.5 py-1.5 text-[11.5px] text-warn">
                    {notes.length - done} of the notes {notes.length - done === 1 ? "isn't" : "aren't"} ticked. Send anyway, or tick what you've done first.
                  </p>
                )}
                <div className="mt-2 flex justify-end gap-2">
                  <Button size="sm" variant="ghost" onClick={() => (setSending(false), setConfirm(false))}>
                    Cancel
                  </Button>
                  <Button size="sm" onClick={send}>
                    <Send /> {confirm ? "Send anyway" : "Send v2"}
                  </Button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <div className="flex flex-wrap gap-2">
          {/\.(pdf|docx)$/.test(v.name) && (
            <Button size="sm" variant="outline" render={<Link to="/$space/$page" params={{ space: "research", page: "integrity" }} />}>
              <ShieldCheck /> Check it
            </Button>
          )}
          {v.shelf === "refs" && (
            <Button size="sm" variant="outline" render={<Link to="/$space/$page" params={{ space: "research", page: "cite" }} />}>
              <BookMarked /> Audit the references
            </Button>
          )}
          {v.report && (
            <Button size="sm" variant="outline" render={<a href={`/research/venue?report=${v.report.id}`} />}>
              <Radar /> Open the report
            </Button>
          )}
          {(/\.pdf$/i.test(v.name)&&(v.remote||v.url?.startsWith("blob:")))&&<Button size="sm" variant="outline" disabled={opening} onClick={()=>void openPdf()}>{opening?"Opening…":"Edit PDF"}</Button>}
          {pdf&&<Suspense fallback={<span>Opening editor…</span>}><VaultPdf bytes={pdf} name={v.name} close={()=>setPdf(null)} save={v.remote&&!demo?savePdf:undefined}/></Suspense>}
          {v.remote ? (
            <Button size="sm" variant="ghost" onClick={() => void download()}>
              Download
            </Button>
          ) : v.url ? (
            <Button size="sm" variant="ghost" render={<a href={v.url} download={v.name} />}>
              Download
            </Button>
          ) : (
            <Button size="sm" variant="ghost" disabled title={demo ? "Sample files have nothing to download" : "The conference keeps this copy; open the paper's page for it"}>
              Download
            </Button>
          )}
          {!v.sample && demo && (
            <Button size="sm" variant="ghost" onClick={onRemove}>
              <X /> Remove
            </Button>
          )}
        </div>
      </div>

      {/* Its history */}
      <div className="mt-5">
        <p className="text-[11px] font-medium uppercase tracking-wide text-ink-3">Where it's been</p>
        <ol className="relative mt-2 flex flex-col gap-3 pl-4">
          <span className="absolute bottom-1.5 left-[3px] top-1.5 w-px bg-line" aria-hidden />
          {v.history.map((h, i) => (
            <li key={i} className="relative">
              <span className={cn("absolute -left-4 top-1.5 size-[7px] rounded-full ring-2 ring-surface", h.tone ? TONE[h.tone] : "bg-line-strong")} />
              <p className="text-[12.5px] leading-snug text-ink">
                {h.href ? (
                  <a href={h.href} className="underline decoration-line-strong underline-offset-2 hover:decoration-ink">
                    {h.text}
                  </a>
                ) : (
                  h.text
                )}
              </p>
              <p className="text-[11px] text-ink-3">
                <RelativeTime date={h.at} />
              </p>
            </li>
          ))}
        </ol>
      </div>

      {/* Its fingerprint */}
      <div className="mt-5 rounded-xl bg-sunken p-3">
        <div className="flex items-center gap-1.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-3">Fingerprint</p>
          <InfoTip>SHA-256 of the file. If a conference's copy has the same fingerprint, it's the same file, byte for byte. {v.sample ? "This one is a sample." : v.remote ? "Computed when the document was filed." : "Computed in your browser from the file you picked."}</InfoTip>
          <span className="flex-1" />
          <CopyButton text={v.sha} label="Copy fingerprint" size="xs" />
        </div>
        <p className="mt-1 break-all font-mono text-[10.5px] leading-relaxed text-ink-2">{v.sha}</p>
        {v.sample && <p className="mt-1 text-[10.5px] text-ink-3">Sample fingerprint</p>}
        {!v.sample && (
          <p className="mt-1 flex items-center gap-1 text-[10.5px] text-ok">
            <Check className="size-3" /> Real, from your file
          </p>
        )}
      </div>
    </div>
  );
}

function useMedia(q: string) {
  const [on, setOn] = useState(() => typeof window !== "undefined" && window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const h = () => setOn(m.matches);
    m.addEventListener("change", h);
    return () => m.removeEventListener("change", h);
  }, [q]);
  return on;
}
