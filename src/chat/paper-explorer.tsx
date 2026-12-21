import { Evidence } from "./evidence";
import { useState } from "react";
import { ArrowUpRight, BookOpen, Check, ChevronDown, Columns2, Download, List, X } from "lucide-react";
import { CopyButton } from "@/components/hairline/copy-button";
import { cn } from "@/lib/utils";
import { saveFile } from "@/lib/zip";

export type Paper = {
  id?: string;
  doi?: string | null;
  title?: string;
  authors?: string[] | null;
  year?: string | number | null;
  snippet?: string;
  venue?: string;
  label?: string;
  openAccess?: boolean;
};

function normalize(p: Paper) {
  const doi = String(p.doi ?? "")
    .trim()
    .replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, "");
  const year = String(p.year ?? "");
  return {
    ...p,
    title: typeof p.title==="string"&&p.title.trim()?p.title.trim():"Untitled paper",
    snippet: typeof p.snippet==="string"?p.snippet:"",
    authors: Array.isArray(p.authors) ? p.authors.filter((a):a is string=>typeof a==="string" && !!a.trim()) : [],
    year: /^\d{4}$/.test(year) ? year : "",
    doi: /^10\.\d{4,9}\/\S+$/i.test(doi) ? doi : "",
  };
}

type Entry = ReturnType<typeof normalize> & { key: string; inAnswer: boolean };
const doiUrl = (doi: string) => "https://doi.org/" + doi.split("/").map(encodeURIComponent).join("/");
const reference = (p: Entry) =>
  [p.authors.join(", "), p.year && "(" + p.year + ")", p.title, p.venue, p.doi && doiUrl(p.doi)].filter(Boolean).join(" · ");

async function exportPapers(rows: Entry[], format: string) {
  if (format === "Word") {
    const { docx, DOCX_TYPE } = await import("@/lib/docx");
    const file = docx({title:"References",font:"Cambria",size:11,marginMm:20,
      blocks:rows.map((row,i)=>({kind:"p",after:10,runs:[{text:(i+1)+". ",bold:true},{text:reference(row)}]}))});
    return saveFile("ScholarVault-references.docx",file,DOCX_TYPE);
  }
  if (format === "PDF") {
    const {printPages} = await import("@/components/doc/paged");
    const list = document.createElement("section");
    list.style.cssText="font:12pt/1.55 Georgia,serif;color:#111;overflow-wrap:anywhere";
    const heading = document.createElement("h1");
    heading.textContent="References";
    list.append(heading);
    rows.forEach((row,i)=>{
      const p = document.createElement("p");
      p.style.cssText="break-inside:avoid;margin-top:12pt";
      p.textContent=(i+1)+". "+reference(row);
      list.append(p);
    });
    printPages(list.outerHTML,"ScholarVault references",18);
    return;
  }
  if (format === "BibTeX") {
    const clean = (value:string) => value.replace(/[{}\\\r\n]/g," ").replace(/[%&#_$]/g,"\\$&");
    const bib = rows.map((row,i)=>{
      const fields = {title:row.title,author:row.authors.join(" and "),year:row.year,howpublished:row.venue,doi:row.doi};
      return "@misc{sv"+(i+1)+",\n"+Object.entries(fields).filter(([,val])=>val).map(([key,val])=>"  "+key+" = {"+clean(String(val))+"}").join(",\n")+"\n}";
    });
    return saveFile("ScholarVault-references.bib",bib.join("\n\n"),"application/x-bibtex;charset=utf-8");
  }
  const field = (tag: string, value?: string) => (value ? tag + "  - " + value.replace(/[\r\n]+/g, " ") : "");
  const text = rows
    .map((p) =>
      [
        "TY  - GEN",
        field("TI", p.title),
        ...p.authors.map((a) => field("AU", a)),
        field("PY", p.year),
        field("T2", p.venue),
        field("DO", p.doi),
        field("UR", p.doi && doiUrl(p.doi)),
        "ER  - ",
      ]
        .filter(Boolean)
        .join("\r\n"),
    )
    .join("\r\n\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text + "\r\n"], { type: "application/x-research-info-systems" }));
  link.download = "ScholarVault-papers.ris";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

const control =
  "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-medium hover:bg-sunken focus-visible:outline-2";
const chip = "min-h-8 rounded-md px-2 text-[11.5px] font-medium text-ink-2 aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-card";

/** Only display returned metadata. Selecting, comparing and exporting are browser operations. */
export function PaperExplorer({ list, answer = "", sample }: { list: Paper[]; answer?: string; sample?: string }) {
  const [year, setYear] = useState("");
  const [filter, setFilter] = useState("all");
  const [ids, setIds] = useState<string[]>([]);
  const [compare, setCompare] = useState(false);
  const [more, setMore] = useState(false);
  const [format,setFormat] = useState("RIS");
  const [expanded, setExpanded] = useState<string[]>([]);
  const seen = new Set<string>();
  const entries: Entry[] = [];
  const lower = answer.toLowerCase();
  for (const row of list) {
    const p = normalize(row);
    const key = (p.doi || p.id || [p.title, p.year, p.authors[0]].join("|")).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    // A surname or publication year alone cannot establish that a paper was used.
    const i = p.doi ? lower.indexOf(p.doi.toLowerCase()) : -1;
    const inAnswer = i >= 0 && !/^(?:[\w/+-]|[.]\w)/.test(lower.slice(i + p.doi.length));
    entries.push({ ...p, key, inAnswer });
  }
  if (!entries.length) return null;
  entries.sort((a, b) => Number(b.inAnswer) - Number(a.inAnswer));
  const years = [...new Set(entries.map((p) => p.year).filter(Boolean))].sort();
  const selected = ids.flatMap((id) => entries.filter((p) => p.key === id));
  const comparing = compare && selected.length > 1;
  const linked = entries.filter((p) => p.inAnswer).length;
  const hasDoi = entries.filter((p) => p.doi).length;
  const filters = [["all", "All " + entries.length]];
  if (linked && linked !== entries.length) filters.push(["linked", "In answer " + linked]);
  if (hasDoi && hasDoi !== entries.length) filters.push(["doi", "With DOI " + hasDoi]);
  const current = filters.some(([id]) => id === filter) ? filter : "all";
  const filtered = entries.filter((p) => current === "all" || (current === "linked" ? p.inAnswer : p.doi));
  const matches = filtered.filter((p) => !year || p.year === year);
  const shown = more ? matches : matches.slice(0, 4);
  const output = comparing ? selected : matches;
  const toggle = (p: Entry) => {
    if (ids.includes(p.key)) setIds(ids.filter((id) => id !== p.key));
    else if (ids.length < 3) setIds([...ids, p.key]);
  };
  const showYear = (value: string) => {
    setYear(value === year ? "" : value);
    setMore(false);
  };
  return (
    <section
      aria-label="Papers"
      className="@container min-w-0 overflow-hidden rounded-2xl border border-line bg-surface text-ink shadow-card [overflow-wrap:anywhere]"
    >
      <header className="space-y-2.5 bg-gradient-to-br from-brand/10 via-surface to-surface px-3.5 py-3">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <h3 className="flex items-center gap-2 text-[13px] font-semibold">
            <BookOpen className="size-4 text-brand" />
            {comparing ? "Compare papers" : "Research papers"}
          </h3>
          {(comparing || selected.length + matches.filter((p) => !ids.includes(p.key)).length >= 2) && (
            <button
              type="button"
              className={cn(control, "border border-line bg-surface shadow-card")}
              onClick={() => {
                if (!comparing && selected.length < 2) {
                  const pool = matches.filter((p) => !ids.includes(p.key));
                  setIds([...ids, ...[...new Set(pool.map((p) => p.key))].slice(0, 2 - ids.length)]);
                }
                setCompare(!comparing);
              }}
            >
              {comparing ? (
                <>
                  <List className="size-3.5" />
                  Back to list
                </>
              ) : (
                <>
                  <Columns2 className="size-3.5" />
                  Compare{ids.length > 1 ? " " + ids.length : " two"}
                </>
              )}
            </button>
          )}
        </div>
        {sample && <p className="text-xs text-ink-2">{sample}</p>}
        {!comparing && filters.length > 1 && (
          <div className="flex w-fit flex-wrap gap-0.5 rounded-lg bg-sunken p-0.5">
            {filters.map(([id, title]) => (
              <button
                type="button"
                key={id}
                className={chip}
                aria-pressed={id === current}
                onClick={() => {
                  setYear("");
                  setFilter(id);
                  setMore(false);
                }}
              >
                {title}
              </button>
            ))}
          </div>
        )}
        {!comparing && years.length > 1 && years.length <= 8 && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by publication year">
            {years.map((y) => {
              const count = filtered.filter((p) => p.year === y).length;
              return (
                <button
                  type="button"
                  key={y}
                  onClick={() => showYear(y)}
                  disabled={!count}
                  aria-pressed={y === year}
                  aria-label={y + ", " + count + (count === 1 ? " paper" : " papers")}
                  className="num flex min-h-10 min-w-14 flex-1 flex-col justify-center gap-1.5 rounded-lg border border-line bg-surface/70 px-2 py-1.5 text-[11px] hover:border-line-strong disabled:opacity-40 aria-pressed:border-ink aria-pressed:bg-sunken"
                >
                  <span className="flex w-full justify-between gap-1">
                    {y}
                    <span className="text-ink-3">{count}</span>
                  </span>
                  <span className="flex h-1 w-full gap-0.5" aria-hidden>
                    {Array.from({ length: count }, (_, n) => (
                      <span key={n} className="h-full flex-1 rounded-full bg-brand" />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        {!comparing && years.length > 8 && (
          <select
            value={year}
            aria-label="Publication year"
            className="min-h-9 rounded-lg border border-line bg-surface px-2 text-xs"
            onChange={(e) => showYear(e.target.value)}
          >
            <option value="">All years</option>
            {years.map((y) => (
              <option value={y} key={y}>
                {y}
              </option>
            ))}
          </select>
        )}
        {!comparing && (ids.length > 0 || year) && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-2">
            <span aria-live="polite">{ids.length ? ids.length + " of 3 selected" : matches.length + " in " + year}</span>
            <button
              type="button"
              className="flex min-h-8 items-center gap-1"
              onClick={() => {
                setIds([]);
                setYear("");
                setFilter("all");
              }}
            >
              <X className="size-3.5" />
              Reset
            </button>
          </div>
        )}
      </header>
      <Evidence key={output.map(p=>p.key).join("|")} rows={output} answer={answer}/>
      {comparing ? (
        <div
          className={cn(
            "grid divide-y divide-line border-t border-line",
            selected.length === 2
              ? "@[420px]:grid-cols-2 @[420px]:divide-x @[420px]:divide-y-0"
              : "@[620px]:grid-cols-3 @[620px]:divide-x @[620px]:divide-y-0",
          )}
        >
          {selected.map((p, i) => (
            <article key={p.key} className="min-w-0 space-y-2 p-3.5">
              <div className="flex items-center gap-2 text-[11px] font-medium text-ink-2">
                <span className="grid size-6 place-items-center rounded-lg bg-ink text-surface">{String.fromCharCode(i + 65)}</span>
                {p.year || "Year unavailable"}
                {p.inAnswer && <span className="text-ok">DOI in answer</span>}
              </div>
              <h4 className="text-[13px] font-semibold leading-snug">{p.title}</h4>
              <p className="text-xs text-ink-3">
                {p.authors.join(", ") || "Authors unavailable"}
                {p.venue && " · " + p.venue}
              </p>
              <p className="text-xs leading-relaxed text-ink-2">{p.snippet || "No excerpt returned."}</p>
              {p.doi ? (
                <a href={doiUrl(p.doi)} className="inline-flex items-center gap-1 text-xs font-medium underline" target="_blank" rel="noreferrer">
                  Open DOI <ArrowUpRight className="size-3.5" />
                </a>
              ) : (
                <span className="text-xs text-ink-3">No DOI returned</span>
              )}
            </article>
          ))}
        </div>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {shown.map((p) => {
            const picked = ids.includes(p.key),
              full = expanded.includes(p.key);
            return (
              <li key={p.key} className={cn("flex gap-2.5 px-3 py-3", picked && "bg-brand/5")}>
                {entries.length > 1 && (
                  <button
                    type="button"
                    aria-label={"Select " + p.title}
                    aria-pressed={picked}
                    disabled={!picked && ids.length === 3}
                    onClick={() => toggle(p)}
                    className="tap relative grid size-7 shrink-0 place-items-center rounded-lg border border-line bg-sunken text-xs font-medium text-ink-2 disabled:opacity-40 aria-pressed:bg-ink aria-pressed:text-surface"
                  >
                    {picked ? <Check className="size-4" /> : entries.indexOf(p) + 1}
                  </button>
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink-3">
                    {p.year}
                    {p.inAnswer && <span className="rounded-full bg-ok-wash px-2 py-0.5 text-ok">DOI in answer</span>}
                    {!p.doi && <span>No DOI returned</span>}
                    {p.openAccess && <span className="text-ok">Open access</span>}
                    {p.label && <span>{p.label}</span>}
                  </div>
                  <h4 className="text-[13px] font-medium leading-snug">
                    {p.doi ? (
                      <a className="hover:underline" href={doiUrl(p.doi)} target="_blank" rel="noreferrer">
                        {p.title} <ArrowUpRight className="inline size-3.5 text-ink-3" />
                      </a>
                    ) : (
                      p.title
                    )}
                  </h4>
                  <p className="text-[11.5px] text-ink-3">{[p.authors.join(", "), p.venue].filter(Boolean).join(" · ")}</p>
                  {p.snippet && (
                    <p className={cn("text-xs leading-relaxed text-ink-2", !full && (p.doi || p.snippet.length > 80) && "line-clamp-2")}>
                      {p.snippet}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-1">
                    {(p.doi || (p.snippet && p.snippet.length > 80)) && (
                      <button
                        type="button"
                        aria-expanded={full}
                        className="mr-auto flex min-h-8 items-center gap-1 text-[11px] font-medium"
                        onClick={() => setExpanded(full ? expanded.filter((k) => k !== p.key) : [...expanded, p.key])}
                      >
                        {full ? "Show less" : "Details"}
                        <ChevronDown className={cn("size-3", full && "rotate-180")} />
                      </button>
                    )}
                    {p.doi && <CopyButton text={p.doi} label="Copy DOI" showLabel size="sm" variant="ghost" />}
                    <CopyButton text={reference(p)} label="Copy reference" showLabel size="sm" variant="ghost" />
                  </div>
                  {full && p.doi && <p className="font-mono text-[11px] text-ink-3">{p.doi}</p>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <footer className="flex flex-wrap items-center justify-between gap-1 border-t border-line bg-sunken/40 px-2 py-1.5">
        {!comparing && matches.length > 4 ? (
          <button type="button" className={control} onClick={() => setMore(!more)}>
            {more ? "Show fewer" : "Show all " + matches.length}
          </button>
        ) : (
          <span className="px-2 text-[11px] text-ink-2">{comparing ? "Source excerpts" : "Returned metadata"}</span>
        )}
        <div className="flex flex-wrap items-center gap-1">
        <select className="min-h-10 rounded-md border border-line bg-surface px-1 text-base text-ink sm:text-xs" aria-label="Citation format" value={format} onChange={e=>setFormat(e.target.value)}>
          {["RIS","BibTeX","Word","PDF"].map(f=><option key={f}>{f}</option>)}
        </select>
        <button type="button" disabled={!output.length} className={control} onClick={() => void exportPapers(output,format)}>
          <Download className="size-3.5" />
          Export citations ({output.length})
        </button>
        </div>
      </footer>
      <p className="px-4 py-2 text-xs text-ink-2">{format==="RIS"?"Import references into Zotero or EndNote.":format==="PDF"?"Choose Save as PDF to print the reference list.":format==="Word"?"Edit your reference list in Word.":"Use this bibliography in LaTeX or Overleaf."} Full papers are separate.</p>
    </section>
  );
}
