/**
 * The research tools that read public records, on the Worker.
 *
 *   citations   a pasted reference list, each line looked up in Crossref and
 *               checked for a retraction notice. Free, no key, nothing stored.
 *
 * Crossref is the registry every DOI resolves through, so a reference that is
 * not there is either mistyped or does not exist. Retractions are read from
 * Crossref's own update links, not guessed.
 */

export type CitationStatus = "ok" | "differs" | "retracted" | "missing";

export type CitationRecord = { authors: string; year: number; title: string; venue: string; doi: string };

export type CitationRef = {
  n: number;
  wrote: string;
  status: CitationStatus;
  fields?: { field: string; wrote: string; record: string }[];
  record?: CitationRecord;
  retraction?: string;
};

const MAILTO = "support@scholarvault.org";
const UA = `ScholarVault/1.0 (mailto:${MAILTO})`;
const MAX_LINES = 30;

type CrossrefAuthor = { family?: string; given?: string; name?: string };
type CrossrefItem = {
  DOI?: string;
  title?: string[];
  author?: CrossrefAuthor[];
  issued?: { "date-parts"?: number[][] };
  "container-title"?: string[];
  type?: string;
  relation?: Record<string, unknown>;
  /** Crossref's own update links, Retraction Watch's included (type "retraction"). */
  "updated-by"?: { type?: string; DOI?: string; source?: string; updated?: { "date-parts"?: number[][] } }[];
};

/** A title without the publisher's RETRACTED:/Retraction/Erratum prefix, for comparing records. */
const bare = (t: string) => t.replace(/^\s*(retracted|retraction|erratum|correction|withdrawn|expression of concern)\s*[:\-–—]?\s*/i, "").trim();
/** A notice about a paper rather than the paper itself. */
const isNotice = (t: string) => /^\s*(retraction|erratum|correction|expression of concern|withdrawal)\b/i.test(t) && !/^\s*retracted\s*:/i.test(t);

const clean = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** How much of the title the line actually contains, 0 to 1. */
function overlap(wrote: string, record: string) {
  const a = new Set(clean(record).split(" ").filter((w) => w.length > 3));
  if (a.size === 0) return 0;
  const b = new Set(clean(wrote).split(" ").filter((w) => w.length > 3));
  let hit = 0;
  for (const w of a) if (b.has(w)) hit++;
  return hit / a.size;
}

const authorLine = (authors: CrossrefAuthor[] | undefined) =>
  (authors ?? [])
    .map((a) => (a.family ? (a.given ? `${a.family}, ${a.given.replace(/\b\w/g, (c) => c.toUpperCase()).split(" ")[0]}` : a.family) : (a.name ?? "")))
    .filter(Boolean)
    .join("; ");

const yearOf = (item: CrossrefItem) => Number(item.issued?.["date-parts"]?.[0]?.[0] ?? 0);

/** The year the author wrote, if the line carries one. */
function wroteYear(line: string) {
  const m = line.match(/\((\d{4})[a-z]?\)/) ?? line.match(/\b(19|20)\d{2}\b/);
  if (!m) return 0;
  return Number(m[1].length === 4 ? m[1] : m[0]);
}

async function crossref(path: string): Promise<unknown | null> {
  const res = await fetch(`https://api.crossref.org${path}`, {
    headers: { Accept: "application/json", "User-Agent": UA },
    cf: { cacheTtl: 86400, cacheEverything: true },
  }).catch(() => null);
  if (!res || !res.ok) return null;
  return res.json().catch(() => null);
}

/**
 * Retracted? Four checks (16 Dec 2026, after a retracted paper came back "ok"): Crossref's own update links (Retraction
 * Watch's data lives there), a "RETRACTED:" title, a retraction notice pointing at the DOI, and OpenAlex's flag.
 */
async function retractedWhy(item: CrossrefItem): Promise<string | null> {
  const rw = (item["updated-by"] ?? []).find((u) => /retraction/i.test(String(u.type)));
  if (rw) {
    const y = rw.updated?.["date-parts"]?.[0]?.[0];
    return `Retracted${y ? ` in ${y}` : ""}${rw.DOI ? ` (notice ${rw.DOI})` : ""}${rw.source === "retraction-watch" ? ", per Retraction Watch" : ""}`;
  }
  if (/^\s*retracted\s*:/i.test(item.title?.[0] ?? "")) return "Retracted: the publisher's own record is titled RETRACTED";
  const notice = item.DOI ? await retractionFor(item.DOI) : null;
  if (notice) return notice;
  if (item.DOI) {
    const oa = await fetch(`https://api.openalex.org/works/doi:${encodeURIComponent(item.DOI)}?select=is_retracted&mailto=support@scholarvault.org`, { cf: { cacheTtl: 86400, cacheEverything: true } }).catch(() => null);
    const j = oa?.ok ? ((await oa.json().catch(() => null)) as { is_retracted?: boolean } | null) : null;
    if (j?.is_retracted) return "Retracted, per OpenAlex";
  }
  return null;
}

/** Is there a retraction notice pointing at this DOI? */
async function retractionFor(doi: string): Promise<string | null> {
  const json = (await crossref(`/works?filter=updates:${encodeURIComponent(doi)}&rows=5&select=DOI,type,title,issued`)) as
    | { message?: { items?: CrossrefItem[] } }
    | null;
  const notice = (json?.message?.items ?? []).find((x) => x.type === "retraction");
  if (!notice) return null;
  const when = yearOf(notice);
  const title = notice.title?.[0] ?? "Retraction notice";
  return when ? `Retracted in ${when}: ${title}` : title;
}

/**
 * The probable title inside a reference line: the longest sentence-like piece that isn't the author list ("et al.",
 * initials), the venue or the year. "Vaswani A et al. Attention is all you need. NeurIPS 2017." gives
 * "Attention is all you need".
 */
function titleGuess(line: string): string | null {
  const parts = line
    .replace(/^\s*(?:\[\d+\]|\d+[.)])\s*/, "")
    .split(/\.\s+|["“”]/)
    .map((x) => x.trim())
    .filter((x) => x.split(/\s+/).length >= 3)
    .filter((x) => !/\bet al\b/i.test(x) && !/^([A-Z][a-z]+,?\s+[A-Z]{1,3}\.?,?\s*)+$/.test(x))
    .filter((x) => !/^(proc(eedings)?|journal|vol\.?|pp\.?|in:)\b/i.test(x) && !/^\W*\d{4}\W*$/.test(x));
  return parts.sort((a, b) => b.length - a.length)[0] ?? null;
}

/** The best OpenAlex work for a reference line, when its title clearly matches (60% of its words). */
async function openAlexMatch(wrote: string): Promise<{ record: CitationRecord; retracted: boolean } | null> {
  const SEL = "select=id,doi,title,publication_year,authorships,primary_location,is_retracted&mailto=support@scholarvault.org";
  const title = titleGuess(wrote);
  const y = wroteYear(wrote);
  const get = (url: string) => fetch(url, { cf: { cacheTtl: 86400, cacheEverything: true } }).catch(() => null);
  // Title search first (with the year when the line gives one), then the whole line as a fallback.
  let res = title ? await get(`https://api.openalex.org/works?filter=title.search:${encodeURIComponent(clean(title))}${y ? `,publication_year:${y}` : ""}&per-page=3&${SEL}`) : null;
  if (res?.ok) {
    const peek = (await res.clone().json().catch(() => null)) as { results?: unknown[] } | null;
    if (!peek?.results?.length) res = null;
  } else res = null;
  if (!res) {
    const q = clean(wrote).split(" ").filter((w) => w.length > 2).slice(0, 18).join(" ");
    if (!q) return null;
    res = await get(`https://api.openalex.org/works?search=${encodeURIComponent(q)}&per-page=3&${SEL}`);
  }
  if (!res?.ok) return null;
  const j = (await res.json().catch(() => null)) as { results?: { id: string; doi?: string | null; title?: string; publication_year?: number; is_retracted?: boolean; authorships?: { author?: { display_name?: string } }[]; primary_location?: { source?: { display_name?: string } | null } | null }[] } | null;
  const best = (j?.results ?? []).map((w) => ({ w, o: overlap(wrote, w.title ?? "") })).sort((a, b) => b.o - a.o)[0];
  if (!best || best.o < 0.6) return null;
  const w = best.w;
  const names = (w.authorships ?? []).map((a) => a.author?.display_name).filter(Boolean) as string[];
  return {
    retracted: Boolean(w.is_retracted),
    record: {
      authors: names.length > 3 ? `${names.slice(0, 3).join(", ")} et al.` : names.join(", ") || "Not listed",
      year: w.publication_year ?? 0,
      title: w.title ?? "Untitled",
      venue: w.primary_location?.source?.display_name ?? "",
      doi: w.doi ? w.doi.replace(/^https?:\/\/doi\.org\//, "") : w.id.replace("https://openalex.org/", "openalex:"),
    },
  };
}

/** One reference line, resolved and compared. */
async function auditLine(line: string, n: number): Promise<CitationRef> {
  const wrote = line.trim();
  const doi = wrote.match(/\b(10\.\d{4,9}\/[^\s,;]+)/)?.[1]?.replace(/[.,;]+$/, "");

  let item: CrossrefItem | null = null;
  if (doi) {
    const one = (await crossref(`/works/${encodeURIComponent(doi)}`)) as { message?: CrossrefItem } | null;
    item = one?.message ?? null;
  }
  // A sibling record of the same paper that is retracted (Crossref often holds a paper twice: the original and a
  // reprint or supplement copy). If the paper was retracted under any of its records, the reference is retracted.
  let siblingRetraction: string | null = null;
  if (!item) {
    const found = (await crossref(`/works?query.bibliographic=${encodeURIComponent(wrote)}&rows=5&select=DOI,title,author,issued,container-title,type,updated-by`)) as
      | { message?: { items?: CrossrefItem[] } }
      | null;
    const wroteY = wroteYear(wrote);
    // Rank: the paper itself (not a notice about it), closest title, the year the author wrote.
    const scored = (found?.message?.items ?? [])
      .filter((x) => x.DOI && !isNotice(x.title?.[0] ?? ""))
      .map((x) => ({
        x,
        score:
          overlap(wrote, bare(x.title?.[0] ?? "")) +
          (wroteY && yearOf(x) === wroteY ? 0.3 : 0) -
          // Re-uploads of a famous paper (posted-content, years later) are not the paper the author cited.
          (x.type === "posted-content" && wroteY && yearOf(x) !== wroteY ? 0.5 : 0),
      }))
      .sort((a, b) => b.score - a.score);
    item = scored[0]?.x ?? null;
    if (item) {
      const t = bare(item.title?.[0] ?? "").toLowerCase();
      for (const { x } of scored.slice(1)) {
        if (bare(x.title?.[0] ?? "").toLowerCase() !== t) continue;
        const why = (x["updated-by"] ?? []).some((u) => /retraction/i.test(String(u.type))) || /^\s*retracted\s*:/i.test(x.title?.[0] ?? "") ? await retractedWhy(x) : null;
        if (why) {
          siblingRetraction = `${why} (record ${x.DOI})`;
          break;
        }
      }
    }
  }
  // Not in Crossref, or only a poor match (conference papers, arXiv): OpenAlex covers NeurIPS, ICML, arXiv and more.
  const yWrote = wroteYear(wrote);
  if (!item?.DOI || (!doi && (overlap(wrote, bare(item.title?.[0] ?? "")) < 0.5 || (yWrote > 0 && yearOf(item) > 0 && yearOf(item) !== yWrote)))) {
    const oa = await openAlexMatch(wrote);
    if (oa && (!yWrote || !oa.record.year || oa.record.year === yWrote || !item?.DOI)) return oa.retracted ? { n, wrote, status: "retracted", retraction: "Retracted, per OpenAlex", record: oa.record } : { n, wrote, status: "ok", record: oa.record };
    if (!item?.DOI) return { n, wrote, status: "missing" };
  }

  const record: CitationRecord = {
    authors: authorLine(item.author) || "Not listed",
    year: yearOf(item),
    title: bare(item.title?.[0] ?? "") || "Untitled",
    venue: item["container-title"]?.[0] ?? "",
    doi: item.DOI,
  };

  const retraction = siblingRetraction ?? (await retractedWhy(item));
  if (retraction) return { n, wrote, status: "retracted", retraction, record };

  // A line that only names a DOI is a match by definition.
  if (doi) return { n, wrote, status: "ok", record };

  const fields: { field: string; wrote: string; record: string }[] = [];
  const y = wroteYear(wrote);
  if (y && record.year && y !== record.year) fields.push({ field: "Year", wrote: String(y), record: String(record.year) });
  if (overlap(wrote, record.title) < 0.6) fields.push({ field: "Title", wrote: wrote.slice(0, 90), record: record.title });

  return fields.length > 0 ? { n, wrote, status: "differs", fields, record } : { n, wrote, status: "ok", record };
}

/** A pasted reference list, checked line by line. */
export async function auditCitations(text: string): Promise<CitationRef[]> {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 12)
    .slice(0, MAX_LINES);
  const out: CitationRef[] = [];
  // Four at a time: fast enough for a page, gentle on Crossref.
  for (let i = 0; i < lines.length; i += 4) {
    const batch = await Promise.all(lines.slice(i, i + 4).map((l, k) => auditLine(l, i + k + 1)));
    out.push(...batch);
  }
  return out;
}
