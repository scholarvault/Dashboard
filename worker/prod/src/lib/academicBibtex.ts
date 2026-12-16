// Ported from the production app (ScholarVault Web App v2). Keep in step with it.
// @ts-nocheck
/**
 * Academic Publication Parser for Google Scholar, ResearchGate, BibTeX, RIS, and CSV.
 * Zero-dependency, resilient parser for researcher imports.
 */

export interface ParsedPublication {
  id: string;
  title: string;
  authors: string[];
  venue: string;
  year?: string;
  type: "journal" | "conference" | "preprint" | "book_chapter";
  doi?: string;
  url?: string;
  citationsCount?: number;
  source: "google_scholar" | "researchgate" | "bibtex" | "ris" | "csv" | "orcid" | "datacite" | "arxiv";
  abstract?: string;
  pdfUrl?: string;
  htmlUrl?: string;
  license?: string;
}

/**
 * Strips enclosing quotes, curly braces, and redundant whitespace.
 */
function cleanValue(val: string): string {
  if (!val) return "";
  let s = val.trim();
  // Strip LaTeX escaped characters like {\L} or \_
  s = s.replace(/\\([a-zA-Z%_{}&])/g, "$1").replace(/[{}]/g, "").trim();
  // Remove wrapping quotes if present
  while (
    (s.startsWith('"') && s.endsWith('"')) ||
    (s.startsWith("'") && s.endsWith("'"))
  ) {
    s = s.slice(1, -1).trim();
  }
  return s;
}

/**
 * Normalizes author string ("Vaswani, Ashish and Shazeer, Noam") to array of clean names.
 */
function normalizeAuthors(raw: string): string[] {
  if (!raw) return [];
  const parts = raw.split(/\s+and\s+/i);
  return parts
    .map((p) => {
      const cleaned = cleanValue(p);
      if (cleaned.includes(",")) {
        const [last, first] = cleaned.split(",").map((s) => s.trim());
        return first ? `${first} ${last}` : last;
      }
      return cleaned;
    })
    .filter(Boolean);
}

/**
 * Determines venue type from BibTeX entry type or fields.
 */
function inferVenueType(
  entryType: string,
  venue: string
): "journal" | "conference" | "preprint" | "book_chapter" {
  const et = entryType.toLowerCase();
  const v = venue.toLowerCase();

  if (
    et === "inproceedings" ||
    et === "conference" ||
    et === "proceedings" ||
    v.includes("proceedings") ||
    v.includes("conference") ||
    v.includes("symposium") ||
    v.includes("workshop")
  ) {
    return "conference";
  }

  if (
    et === "book" ||
    et === "inbook" ||
    et === "incollection" ||
    et === "chapter"
  ) {
    return "book_chapter";
  }

  if (
    v.includes("arxiv") ||
    v.includes("biorxiv") ||
    v.includes("medrxiv") ||
    v.includes("zenodo") ||
    v.includes("ssrn") ||
    v.includes("researchgate") ||
    v.includes("preprint")
  ) {
    return "preprint";
  }

  return "journal";
}

/**
 * Parses BibTeX fields using balanced brace scanning.
 */
function parseBibtexBody(body: string): Record<string, string> {
  const fields: Record<string, string> = {};
  let i = 0;
  const len = body.length;

  while (i < len) {
    // Skip whitespace and commas
    while (i < len && (/\s/.test(body[i]) || body[i] === ",")) i++;
    if (i >= len) break;

    // Read field name
    const keyStart = i;
    while (i < len && /[a-zA-Z0-9_-]/.test(body[i])) i++;
    const key = body.slice(keyStart, i).toLowerCase().trim();
    if (!key) {
      i++;
      continue;
    }

    // Skip to '='
    while (i < len && /\s/.test(body[i])) i++;
    if (body[i] !== "=") {
      i++;
      continue;
    }
    i++; // Skip '='

    // Skip whitespace
    while (i < len && /\s/.test(body[i])) i++;
    if (i >= len) break;

    let value = "";
    if (body[i] === "{") {
      // Balanced brace parsing
      let depth = 1;
      i++;
      const valStart = i;
      while (i < len && depth > 0) {
        if (body[i] === "{" && body[i - 1] !== "\\") depth++;
        else if (body[i] === "}" && body[i - 1] !== "\\") depth--;
        if (depth > 0) i++;
      }
      value = body.slice(valStart, i);
      if (i < len && body[i] === "}") i++; // Skip closing brace
    } else if (body[i] === '"') {
      // Quoted string
      i++;
      const valStart = i;
      while (i < len) {
        if (body[i] === '"' && body[i - 1] !== "\\") break;
        i++;
      }
      value = body.slice(valStart, i);
      if (i < len && body[i] === '"') i++;
    } else {
      // Unquoted literal (e.g. year = 2017)
      const valStart = i;
      while (i < len && body[i] !== "," && body[i] !== "\n" && body[i] !== "}") i++;
      value = body.slice(valStart, i).trim();
    }

    fields[key] = cleanValue(value);
  }

  return fields;
}

/**
 * Parses a BibTeX file/string into structured publications.
 */
export function parseBibtex(
  bibtexText: string,
  preferredSource: "google_scholar" | "researchgate" | "bibtex" = "bibtex"
): ParsedPublication[] {
  const results: ParsedPublication[] = [];
  if (!bibtexText || typeof bibtexText !== "string") return results;

  let i = 0;
  const len = bibtexText.length;
  let idx = 0;

  while (i < len) {
    const atIdx = bibtexText.indexOf("@", i);
    if (atIdx === -1) break;

    i = atIdx + 1;
    // Read type
    const typeStart = i;
    while (i < len && /[a-zA-Z]/.test(bibtexText[i])) i++;
    const entryType = bibtexText.slice(typeStart, i).toLowerCase();

    // Skip whitespace until '{'
    while (i < len && /\s/.test(bibtexText[i])) i++;
    if (bibtexText[i] !== "{") continue;
    i++; // Skip '{'

    // Read key until ','
    const keyStart = i;
    while (i < len && bibtexText[i] !== "," && bibtexText[i] !== "}") i++;
    const entryKey = bibtexText.slice(keyStart, i).trim();
    if (i < len && bibtexText[i] === ",") i++;

    // Scan balanced body until matching '}'
    let depth = 1;
    const bodyStart = i;
    while (i < len && depth > 0) {
      if (bibtexText[i] === "{" && bibtexText[i - 1] !== "\\") depth++;
      else if (bibtexText[i] === "}" && bibtexText[i - 1] !== "\\") depth--;
      if (depth > 0) i++;
    }
    const body = bibtexText.slice(bodyStart, i);
    if (i < len && bibtexText[i] === "}") i++;

    const fields = parseBibtexBody(body);
    const title = fields.title || fields.booktitle || entryKey;
    if (!title || title.trim().length === 0) continue;

    const rawAuthors = fields.author || fields.authors || "";
    const authors = normalizeAuthors(rawAuthors);
    const venue =
      fields.journal ||
      fields.booktitle ||
      fields.publisher ||
      fields.institution ||
      fields.school ||
      "";
    const year = fields.year || (fields.date ? fields.date.slice(0, 4) : undefined);
    const doi = fields.doi || (fields.url?.includes("10.") ? fields.url.split("/").slice(-2).join("/") : undefined);
    const url = fields.url || (doi ? `https://doi.org/${doi}` : undefined);

    let citationsCount: number | undefined;
    if (fields.citations || fields.cites) {
      const c = parseInt(fields.citations || fields.cites || "", 10);
      if (!Number.isNaN(c)) citationsCount = c;
    }

    const type = inferVenueType(entryType, venue);

    results.push({
      id: `pub-${Date.now()}-${idx++}`,
      title,
      authors: authors.length > 0 ? authors : ["Author TBA"],
      venue: venue || (type === "conference" ? "Academic Conference" : "Academic Journal"),
      year,
      type,
      doi: doi ? doi.replace(/^https?:\/\/doi\.org\//i, "") : undefined,
      url,
      citationsCount,
      source: preferredSource,
    });
  }

  return results;
}

/**
 * Parses RIS formatted bibliography files (commonly exported by ResearchGate & Zotero).
 */
export function parseRis(
  risText: string,
  preferredSource: "google_scholar" | "researchgate" | "ris" = "researchgate"
): ParsedPublication[] {
  const results: ParsedPublication[] = [];
  if (!risText || typeof risText !== "string") return results;

  const lines = risText.split(/\r?\n/);
  let current: Partial<ParsedPublication> & { entryType?: string; authorsList: string[] } | null = null;
  let idx = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const m = line.match(/^([A-Z0-9]{2})\s*-\s*(.*)$/);
    if (!m) continue;

    const tag = m[1].toUpperCase();
    const val = m[2].trim();

    if (tag === "TY") {
      current = {
        entryType: val,
        authorsList: [],
      };
      continue;
    }

    if (!current) continue;

    if (tag === "ER") {
      if (current.title) {
        const type =
          current.entryType === "CONF"
            ? "conference"
            : current.entryType === "BOOK" || current.entryType === "CHAP"
            ? "book_chapter"
            : inferVenueType(current.entryType || "", current.venue || "");

        results.push({
          id: `pub-ris-${Date.now()}-${idx++}`,
          title: current.title,
          authors: current.authorsList.length > 0 ? current.authorsList : ["Author TBA"],
          venue: current.venue || (type === "conference" ? "Conference Proceedings" : "Peer-Reviewed Journal"),
          year: current.year,
          type,
          doi: current.doi,
          url: current.url || (current.doi ? `https://doi.org/${current.doi}` : undefined),
          source: preferredSource,
        });
      }
      current = null;
      continue;
    }

    if (tag === "TI" || tag === "T1") {
      current.title = cleanValue(val);
    } else if (tag === "AU" || tag === "A1") {
      const a = cleanValue(val);
      if (a.includes(",")) {
        const [last, first] = a.split(",").map((s) => s.trim());
        current.authorsList.push(first ? `${first} ${last}` : last);
      } else {
        current.authorsList.push(a);
      }
    } else if (tag === "JO" || tag === "JF" || tag === "T2" || tag === "JA") {
      current.venue = cleanValue(val);
    } else if (tag === "PY" || tag === "Y1" || tag === "DA") {
      const yMatch = val.match(/\d{4}/);
      if (yMatch) current.year = yMatch[0];
    } else if (tag === "DO") {
      current.doi = val.replace(/^https?:\/\/doi\.org\//i, "");
    } else if (tag === "UR" || tag === "LK") {
      current.url = val;
    }
  }

  // Handle case where trailing ER was omitted
  if (current && current.title) {
    const type =
      current.entryType === "CONF"
        ? "conference"
        : current.entryType === "BOOK" || current.entryType === "CHAP"
        ? "book_chapter"
        : inferVenueType(current.entryType || "", current.venue || "");

    results.push({
      id: `pub-ris-${Date.now()}-${idx++}`,
      title: current.title,
      authors: current.authorsList.length > 0 ? current.authorsList : ["Author TBA"],
      venue: current.venue || (type === "conference" ? "Conference Proceedings" : "Peer-Reviewed Journal"),
      year: current.year,
      type,
      doi: current.doi,
      url: current.url || (current.doi ? `https://doi.org/${current.doi}` : undefined),
      source: preferredSource,
    });
  }

  return results;
}

/**
 * Parses CSV exported by Google Scholar (My Profile -> Export -> CSV).
 */
export function parseGoogleScholarCsv(csvText: string): ParsedPublication[] {
  const results: ParsedPublication[] = [];
  if (!csvText || typeof csvText !== "string") return results;

  const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return results;

  // Split headers
  const headerLine = lines[0];
  const headers = splitCsvRow(headerLine).map((h) => h.toLowerCase().trim());

  const titleIdx = headers.findIndex((h) => h.includes("title"));
  const authorsIdx = headers.findIndex((h) => h.includes("author"));
  const dateIdx = headers.findIndex((h) => h.includes("date") || h.includes("year"));
  const pubIdx = headers.findIndex((h) => h.includes("publication") || h.includes("journal"));
  const citesIdx = headers.findIndex((h) => h.includes("citation") || h.includes("cites"));

  if (titleIdx === -1) return results;

  let idx = 0;
  for (let i = 1; i < lines.length; i++) {
    const row = splitCsvRow(lines[i]);
    const title = row[titleIdx]?.trim();
    if (!title) continue;

    const rawAuthors = authorsIdx !== -1 ? row[authorsIdx] || "" : "";
    const authors = rawAuthors
      ? rawAuthors.split(/[,;&]/).map((a) => a.trim()).filter(Boolean)
      : ["Author TBA"];

    const venue = pubIdx !== -1 ? row[pubIdx]?.trim() || "" : "";
    const rawDate = dateIdx !== -1 ? row[dateIdx]?.trim() || "" : "";
    const yMatch = rawDate.match(/\d{4}/);
    const year = yMatch ? yMatch[0] : undefined;

    let citationsCount: number | undefined;
    if (citesIdx !== -1 && row[citesIdx]) {
      const c = parseInt(row[citesIdx].trim(), 10);
      if (!Number.isNaN(c)) citationsCount = c;
    }

    const type = inferVenueType("article", venue);

    results.push({
      id: `pub-gs-${Date.now()}-${idx++}`,
      title,
      authors,
      venue: venue || "Academic Publication",
      year,
      type,
      citationsCount,
      source: "google_scholar",
    });
  }

  return results;
}

/**
 * Splits a CSV row respecting double quotes and commas inside quotes.
 */
function splitCsvRow(row: string): string[] {
  const result: string[] = [];
  let current = "";
  let insideQuotes = false;

  for (let i = 0; i < row.length; i++) {
    const ch = row[i];
    if (ch === '"') {
      if (insideQuotes && row[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        insideQuotes = !insideQuotes;
      }
    } else if (ch === "," && !insideQuotes) {
      result.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

/**
 * Universal auto-detecting parser that ingests BibTeX, RIS, or Google Scholar CSV.
 */
export function parseAcademicImport(
  rawText: string,
  preferredPlatform: "google_scholar" | "researchgate" | "general" = "general"
): ParsedPublication[] {
  const text = (rawText || "").trim();
  if (!text) return [];

  const sourcePref =
    preferredPlatform === "google_scholar"
      ? "google_scholar"
      : preferredPlatform === "researchgate"
      ? "researchgate"
      : "bibtex";

  // Check if RIS format (TY  - ...)
  if (text.startsWith("TY  -") || text.includes("\nTY  -") || text.includes("\r\nTY  -")) {
    const risPref = preferredPlatform === "researchgate" ? "researchgate" : "ris";
    return parseRis(text, risPref);
  }

  // Check if CSV format (Header contains Title and Authors)
  const firstLine = text.split(/\r?\n/)[0].toLowerCase();
  if (firstLine.includes("title") && (firstLine.includes("author") || firstLine.includes("publication"))) {
    return parseGoogleScholarCsv(text);
  }

  // Default to BibTeX format (@article, @inproceedings, etc.)
  return parseBibtex(text, sourcePref);
}
