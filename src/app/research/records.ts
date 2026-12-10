/**
 * Publication records in the Research Vault: papers and references brought
 * in by DOI, arXiv ID, ORCID iD, or a BibTeX, RIS or CSV export (Google
 * Scholar and ResearchGate both export these). Production does the same job
 * with /api/academic/resolve and /api/academic/publications; here records
 * stay in this browser until real data is on.
 *
 * Lookups are real and public: Crossref and DataCite for a DOI (an arXiv ID
 * is DataCite's 10.48550/arXiv.<id>), pub.orcid.org for an ORCID iD. The
 * sample profile's iD returns the sample works, so pages agree.
 */
import { useSyncExternalStore } from "react";
import { WORKS } from "@/app/research/works";
import { SAMPLE_PROFILE } from "@/app/profile/profile";

export type RecordSource = "doi" | "arxiv" | "orcid" | "bibtex" | "ris" | "csv";
export type PubRecord = { id: string; title: string; authors: string; year?: number; venue?: string; doi?: string; source: RecordSource; at: string };

/* ── Store ─────────────────────────────────────────────── */

const KEY = "sv:vault-records:v1";
const listeners = new Set<() => void>();
let state: PubRecord[] = load();
function load(): PubRecord[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as PubRecord[]) : [];
  } catch {
    return [];
  }
}
function commit(next: PubRecord[]) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode */
  }
  listeners.forEach((l) => l());
}
export const useRecords = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => state, () => state);

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export const sameRecord = (a: PubRecord, b: PubRecord) => (a.doi && b.doi ? a.doi.toLowerCase() === b.doi.toLowerCase() : norm(a.title) === norm(b.title));

/** Adds the ones not already kept (same DOI, or the same title). Returns how many were new. */
export function keepRecords(list: PubRecord[]) {
  const fresh = list.filter((r) => !state.some((s) => sameRecord(s, r)));
  if (fresh.length) commit([...fresh, ...state]);
  return fresh.length;
}
export const dropRecord = (id: string) => commit(state.filter((r) => r.id !== id));
export function resetRecords() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
  commit([]);
}

/* ── What was pasted ───────────────────────────────────── */

export type Detected =
  | { kind: "doi"; value: string }
  | { kind: "arxiv"; value: string }
  | { kind: "orcid"; value: string }
  | { kind: "bibtex" | "ris" | "csv"; value: string }
  | { kind: "none" };

const DOI_RE = /\b(10\.\d{4,9}\/[^\s"<>]+)/i;
const ARXIV_RE = /^(?:arxiv:\s*|https?:\/\/arxiv\.org\/(?:abs|pdf)\/)?(\d{4}\.\d{4,5}(?:v\d+)?|[a-z-]+(?:\.[A-Z]{2})?\/\d{7}(?:v\d+)?)(?:\.pdf)?$/i;
const ORCID_RE = /(?:orcid\.org\/)?(\d{4}-\d{4}-\d{4}-\d{3}[\dX])/i;

export function detect(raw: string): Detected {
  const t = raw.trim();
  if (!t) return { kind: "none" };
  if (/@\w+\s*\{/.test(t)) return { kind: "bibtex", value: t };
  if (/^TY {2}- /m.test(t)) return { kind: "ris", value: t };
  if (/^[^\n]*\btitle\b[^\n]*,/i.test(t) && t.includes("\n")) return { kind: "csv", value: t };
  const o = t.match(ORCID_RE);
  if (o && t.length < 60) return { kind: "orcid", value: o[1].toUpperCase() };
  const a = t.match(ARXIV_RE);
  if (a) return { kind: "arxiv", value: a[1] };
  const d = t.match(DOI_RE);
  if (d && t.length < 300) return { kind: "doi", value: d[1].replace(/[.,;)]+$/, "") };
  return { kind: "none" };
}

/** ISO 7064 11,2: the last character of an ORCID iD checks the rest. */
export function orcidOk(id: string) {
  const d = id.replace(/-/g, "");
  let total = 0;
  for (const ch of d.slice(0, -1)) total = (total + Number(ch)) * 2;
  const r = (12 - (total % 11)) % 11;
  return d.slice(-1) === (r === 10 ? "X" : String(r));
}

/* ── Files: BibTeX, RIS, CSV ───────────────────────────── */

const now = () => new Date().toISOString();
let seq = 0;
const rid = () => `r${Date.now().toString(36)}${(seq++).toString(36)}`;
const clean = (s = "") => s.replace(/[{}]/g, "").replace(/\\&/g, "&").replace(/\s+/g, " ").trim();
const authorsOf = (list: string[]) => {
  const names = list.map((n) => (n.includes(",") ? n.split(",").reverse().join(" ") : n)).map(clean).filter(Boolean);
  return names.length > 3 ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more` : names.join(", ");
};

export function parseBibtex(text: string): PubRecord[] {
  const out: PubRecord[] = [];
  for (const entry of text.split(/(?=@\w+\s*\{)/)) {
    if (!/^@\w+\s*\{/.test(entry.trim()) || /^@(comment|string|preamble)/i.test(entry.trim())) continue;
    const field = (name: string) => {
      const m = entry.match(new RegExp(`\\b${name}\\s*=\\s*(\\{((?:[^{}]|\\{[^{}]*\\})*)\\}|"([^"]*)"|(\\d+))`, "i"));
      return m ? clean(m[2] ?? m[3] ?? m[4]) : undefined;
    };
    const title = field("title");
    if (!title) continue;
    out.push({ id: rid(), title, authors: authorsOf((field("author") ?? "").split(/\s+and\s+/i)), year: Number(field("year")) || undefined, venue: field("journal") ?? field("booktitle"), doi: field("doi"), source: "bibtex", at: now() });
  }
  return out;
}

export function parseRis(text: string): PubRecord[] {
  const out: PubRecord[] = [];
  for (const block of text.split(/^ER {2}-.*$/m)) {
    const tag = (t: string) => [...block.matchAll(new RegExp(`^${t} {2}- (.*)$`, "gm"))].map((m) => m[1].trim());
    const title = tag("TI")[0] ?? tag("T1")[0];
    if (!title) continue;
    out.push({ id: rid(), title: clean(title), authors: authorsOf([...tag("AU"), ...tag("A1")]), year: Number((tag("PY")[0] ?? tag("Y1")[0] ?? "").slice(0, 4)) || undefined, venue: tag("JO")[0] ?? tag("T2")[0] ?? tag("JF")[0], doi: tag("DO")[0], source: "ris", at: now() });
  }
  return out;
}

/** A header row naming title (and any of authors, year, venue or journal, doi). */
export function parseCsv(text: string): PubRecord[] {
  const rows = text.trim().split(/\r?\n/).map((line) => {
    const cells: string[] = [];
    let cur = "";
    let q = false;
    for (const ch of line) {
      if (ch === '"') q = !q;
      else if (ch === "," && !q) (cells.push(cur), (cur = ""));
      else cur += ch;
    }
    cells.push(cur);
    return cells.map((c) => c.trim());
  });
  const head = rows.shift()?.map((h) => h.toLowerCase()) ?? [];
  const col = (...names: string[]) => head.findIndex((h) => names.includes(h));
  const [ti, au, yr, ve, doi] = [col("title"), col("authors", "author"), col("year"), col("venue", "journal", "source", "publication"), col("doi")];
  if (ti < 0) return [];
  return rows.filter((r) => r[ti]).map((r) => ({ id: rid(), title: r[ti], authors: au >= 0 ? r[au] : "", year: yr >= 0 ? Number(r[yr]) || undefined : undefined, venue: ve >= 0 ? r[ve] : undefined, doi: doi >= 0 ? r[doi] || undefined : undefined, source: "csv" as const, at: now() }));
}

export function parseText(kind: "bibtex" | "ris" | "csv", text: string) {
  return kind === "bibtex" ? parseBibtex(text) : kind === "ris" ? parseRis(text) : parseCsv(text);
}

/* ── Lookups ───────────────────────────────────────────── */

type CslName = { given?: string; family?: string; name?: string };

export async function resolveDoi(doi: string, source: RecordSource = "doi"): Promise<PubRecord> {
  const cr = await fetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}`).catch(() => null);
  if (cr?.ok) {
    const m = (await cr.json()).message;
    const year = m.issued?.["date-parts"]?.[0]?.[0];
    return { id: rid(), title: clean(m.title?.[0] ?? doi), authors: authorsOf((m.author ?? []).map((a: CslName) => a.name ?? `${a.given ?? ""} ${a.family ?? ""}`)), year, venue: m["container-title"]?.[0], doi: m.DOI ?? doi, source, at: now() };
  }
  const dc = await fetch(`https://api.datacite.org/dois/${encodeURIComponent(doi)}`).catch(() => null);
  if (dc?.ok) {
    const a = (await dc.json()).data.attributes;
    return { id: rid(), title: clean(a.titles?.[0]?.title ?? doi), authors: authorsOf((a.creators ?? []).map((c: CslName) => c.name ?? `${c.given ?? ""} ${c.family ?? ""}`)), year: a.publicationYear, venue: a.publisher, doi: a.doi ?? doi, source, at: now() };
  }
  throw new Error(dc || cr ? "Crossref and DataCite don't know this DOI. Check it on doi.org." : "Couldn't reach Crossref or DataCite. Check your connection and try again.");
}

export const resolveArxiv = (id: string) => resolveDoi(`10.48550/arXiv.${id.replace(/v\d+$/, "")}`, "arxiv");

export async function orcidWorks(id: string): Promise<PubRecord[]> {
  if (id === SAMPLE_PROFILE.orcid)
    return WORKS.filter((w) => w.via.includes("ORCID")).map((w) => ({ id: rid(), title: w.title, authors: "Shyam R and co-authors", year: w.year, venue: w.venue, doi: w.doi, source: "orcid" as const, at: now() }));
  const res = await fetch(`https://pub.orcid.org/v3.0/${id}/works`, { headers: { Accept: "application/json" } }).catch(() => null);
  if (!res) throw new Error("Couldn't reach ORCID. Check your connection and try again.");
  if (res.status === 404) throw new Error("ORCID has no public record with this iD.");
  if (!res.ok) throw new Error("ORCID didn't answer. Try again in a minute.");
  const groups = (await res.json()).group ?? [];
  return groups.map((g: { "work-summary": { title?: { title?: { value?: string } }; "publication-date"?: { year?: { value?: string } }; "journal-title"?: { value?: string }; "external-ids"?: { "external-id"?: { "external-id-type": string; "external-id-value": string }[] } }[] }) => {
    const w = g["work-summary"][0];
    const doi = w["external-ids"]?.["external-id"]?.find((e) => e["external-id-type"] === "doi")?.["external-id-value"];
    return { id: rid(), title: clean(w.title?.title?.value ?? "Untitled"), authors: "", year: Number(w["publication-date"]?.year?.value) || undefined, venue: w["journal-title"]?.value, doi, source: "orcid" as const, at: now() };
  });
}

export const SOURCE_LABEL: Record<RecordSource, string> = { doi: "DOI", arxiv: "arXiv", orcid: "ORCID", bibtex: "BibTeX", ris: "RIS", csv: "CSV" };
