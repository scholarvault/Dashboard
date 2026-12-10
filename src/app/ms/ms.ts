/**
 * Manuscript Studio's data and assembly. Production's studio taught the
 * rules (venue-correct section order; your own words in the sections they
 * belong to; numbered references; an honest list of gaps; LaTeX in the
 * venue's own class; Word and PDF), and they hold here:
 *
 *   never invent   a sentence, a citation or a number. A section with no
 *                  material keeps a gap that says what belongs there.
 *   provenance     every section says where its words came from: yours
 *                  (written here), assembled from your structured abstract,
 *                  or needs you.
 *   variants       one draft, many shapes: the article type (full, short,
 *                  extended abstract, review) sets the sections and the word
 *                  budget; the venue format (IEEE, ACM, Springer LNCS,
 *                  Elsevier, APA 7, Nature) sets order, layout, headings and
 *                  how references read.
 *
 * Sample, saved on this device (sv:ms:v1). With real data on: production's
 * writer tables, and the model pass on the Worker when a key is set.
 */
import { useSyncExternalStore } from "react";

export type SectionId = "intro" | "related" | "methods" | "results" | "discussion" | "conclusion" | "declarations";
export type FormatId = "ieee" | "acm" | "lncs" | "elsevier" | "apa" | "nature";
export type KindId = "full" | "short" | "extended" | "review";
export type Layout = "venue" | "one" | "two";

export type Author = { id: string; name: string; affiliation: string; email?: string; corresponding?: boolean };
export type Ref = { id: string; authors: string; title: string; venue: string; year: string; doi?: string };
export type Abstract = { background: string; objective: string; methods: string; results: string; conclusion: string };

export type Draft = {
  id: string;
  title: string;
  authors: Author[];
  keywords: string[];
  abstract: Abstract;
  notes: string;
  /** Sections you've written yourself; they replace the assembled text. */
  written: Partial<Record<SectionId, string>>;
  refs: Ref[];
  format: FormatId;
  kind: KindId;
  layout: Layout;
  edited: string;
  sample?: boolean;
};

export const FORMATS: Record<FormatId, { label: string; full: string; cols: 1 | 2; numbered: "roman" | "arabic" | "none"; refs: "ieee" | "acm" | "lncs" | "elsevier" | "apa" | "nature"; order: SectionId[]; latex: string; serif: boolean; abstractWords: number }> = {
  ieee: { label: "IEEE", full: "IEEE conference", cols: 2, numbered: "roman", refs: "ieee", order: ["intro", "related", "methods", "results", "discussion", "conclusion", "declarations"], latex: "IEEEtran (conference)", serif: true, abstractWords: 250 },
  acm: { label: "ACM", full: "ACM (sigconf)", cols: 2, numbered: "arabic", refs: "acm", order: ["intro", "related", "methods", "results", "discussion", "conclusion", "declarations"], latex: "acmart (sigconf)", serif: false, abstractWords: 200 },
  lncs: { label: "Springer LNCS", full: "Springer LNCS", cols: 1, numbered: "arabic", refs: "lncs", order: ["intro", "related", "methods", "results", "discussion", "conclusion", "declarations"], latex: "llncs", serif: true, abstractWords: 250 },
  elsevier: { label: "Elsevier", full: "Elsevier journal", cols: 1, numbered: "arabic", refs: "elsevier", order: ["intro", "related", "methods", "results", "discussion", "conclusion", "declarations"], latex: "elsarticle", serif: true, abstractWords: 250 },
  apa: { label: "APA 7", full: "APA 7th edition", cols: 1, numbered: "none", refs: "apa", order: ["intro", "methods", "results", "discussion", "declarations"], latex: "article (APA references)", serif: true, abstractWords: 250 },
  nature: { label: "Nature", full: "Nature-style article", cols: 1, numbered: "none", refs: "nature", order: ["intro", "results", "discussion", "methods", "declarations"], latex: "article (Nature references)", serif: false, abstractWords: 150 },
};

export const KINDS: Record<KindId, { label: string; hint: string; words: number; drop: SectionId[] }> = {
  full: { label: "Full paper", hint: "Every section, about 6,000 words", words: 6000, drop: [] },
  short: { label: "Short paper", hint: "No related-work section, about 3,000", words: 3000, drop: ["related"] },
  extended: { label: "Extended abstract", hint: "Four sections, about 1,000", words: 1000, drop: ["related", "discussion", "declarations"] },
  review: { label: "Review article", hint: "Search, findings and themes, about 8,000", words: 8000, drop: [] },
};

/** Section names. A review calls Methods and Results by what they are in a review. */
export function sectionName(id: SectionId, kind: KindId) {
  if (kind === "review" && id === "methods") return "Search and selection";
  if (kind === "review" && id === "results") return "Findings";
  return { intro: "Introduction", related: "Related work", methods: "Methods", results: "Results", discussion: "Discussion", conclusion: "Conclusion", declarations: "Declarations" }[id];
}

const CANON: SectionId[] = ["intro", "related", "methods", "results", "discussion", "conclusion", "declarations"];

/**
 * The sections this venue and article type use, plus any the author has
 * already written that the shape would leave out: changing the shape never
 * drops your own text. A kept one goes after the section it follows in the
 * usual order.
 */
export function sectionsFor(d: Draft): SectionId[] {
  const drop = KINDS[d.kind].drop;
  const out = FORMATS[d.format].order.filter((s) => !drop.includes(s));
  CANON.forEach((s, i) => {
    if (out.includes(s) || !d.written[s]?.trim()) return;
    const before = CANON.slice(0, i).reverse().find((x) => out.includes(x));
    out.splice(before ? out.indexOf(before) + 1 : 0, 0, s);
  });
  return out;
}

/** Sections kept only because you wrote them; the venue or type leaves them out. */
export function keptSections(d: Draft): SectionId[] {
  const drop = KINDS[d.kind].drop;
  const usual = FORMATS[d.format].order.filter((s) => !drop.includes(s));
  return sectionsFor(d).filter((s) => !usual.includes(s));
}
export const colsFor = (d: Draft): 1 | 2 => (d.layout === "one" ? 1 : d.layout === "two" ? 2 : FORMATS[d.format].cols);

/* ── Assembly: never filler ───────────────────────────────── */

export type Part = { id: SectionId; name: string; from: "yours" | "assembled" | "needs"; text: string; gap?: string; words: number };

const join = (...xs: string[]) => xs.map((x) => x.trim()).filter(Boolean).join(" ");
export const wordCount = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

export function assemble(d: Draft): Part[] {
  const a = d.abstract;
  const review = d.kind === "review";
  const fromMaterial: Record<SectionId, { text: string; gap: string }> = {
    intro: { text: join(a.background, a.objective), gap: "The gap in earlier work, and your contributions as a short list." },
    related: { text: "", gap: review ? "" : "Two or three earlier approaches, and what yours does that they don't. Cite each one." },
    methods: {
      text: d.notes.trim() ? join(a.methods, d.notes) : "",
      gap: review ? "Where you searched, the search strings, dates, and how papers were included or excluded." : "Who or what you studied, the instruments, and how you measured it. Add these as data notes and this section assembles itself.",
    },
    results: { text: a.results, gap: review ? "What the included papers found, grouped by theme." : "Your measured results, with the table or figure each one comes from." },
    discussion: { text: "", gap: "What the results mean, where they disagree with earlier work, and the limits of your study." },
    conclusion: { text: a.conclusion, gap: "What a reader should take away, and what comes next." },
    declarations: { text: "", gap: "Funding, competing interests, data availability, ethics approval or consent, and how AI tools were used in writing." },
  };
  return sectionsFor(d).map((id) => {
    const mine = d.written[id]?.trim();
    if (mine) return { id, name: sectionName(id, d.kind), from: "yours", text: mine, words: wordCount(mine) };
    const m = fromMaterial[id];
    if (m.text && id !== "intro") return { id, name: sectionName(id, d.kind), from: "assembled", text: m.text, words: wordCount(m.text) };
    if (m.text && id === "intro") return { id, name: sectionName(id, d.kind), from: "assembled", text: m.text, gap: m.gap, words: wordCount(m.text) };
    return { id, name: sectionName(id, d.kind), from: "needs", text: "", gap: m.gap || "Write this section.", words: 0 };
  });
}

export const abstractText = (d: Draft) => join(d.abstract.background, d.abstract.objective, d.abstract.methods, d.abstract.results, d.abstract.conclusion);

/** Citation numbers used in the text that have no reference, and references never cited. */
export function citationCheck(d: Draft) {
  const text = [abstractText(d), ...Object.values(d.written)].join(" ");
  const used = new Set<number>();
  for (const m of text.matchAll(/\[(\d+(?:\s*[,–-]\s*\d+)*)\]/g)) {
    m[1].split(/\s*,\s*/).forEach((part) => {
      const [x, y] = part.split(/\s*[–-]\s*/).map(Number);
      for (let n = x; n <= (y || x); n++) used.add(n);
    });
  }
  const missing = [...used].filter((n) => n < 1 || n > d.refs.length).sort((a, b) => a - b);
  const uncited = d.refs.map((_, i) => i + 1).filter((n) => !used.has(n));
  return { used: [...used].sort((a, b) => a - b), missing, uncited };
}

/* ── References in each style ─────────────────────────────── */

const surnameFirst = (authors: string) => authors.split(/\s*;\s*|\s+and\s+/).filter(Boolean);
export function formatRef(r: Ref, style: (typeof FORMATS)[FormatId]["refs"], n: number) {
  const names = surnameFirst(r.authors);
  const doi = r.doi ? ` https://doi.org/${r.doi}` : "";
  const list = (sep: string, last: string) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(sep)}${last}${names[names.length - 1]}`);
  switch (style) {
    case "ieee":
      return `[${n}] ${list(", ", ", and ")}, “${r.title},” ${r.venue}, ${r.year}.${r.doi ? ` doi: ${r.doi}.` : ""}`;
    case "acm":
      return `[${n}] ${list(", ", ", and ")}. ${r.year}. ${r.title}. ${r.venue}.${doi}`;
    case "lncs":
      return `${n}. ${list(", ", ", ")}: ${r.title}. ${r.venue} (${r.year})${r.doi ? `. https://doi.org/${r.doi}` : ""}`;
    case "elsevier":
      return `[${n}] ${list(", ", ", ")}, ${r.title}, ${r.venue} (${r.year}).${doi}`;
    case "nature":
      return `${n}. ${names.length > 5 ? `${names[0]} et al.` : list(", ", " & ")} ${r.title}. ${r.venue} (${r.year}).`;
    case "apa":
      return `${list(", ", ", & ")} (${r.year}). ${r.title}. ${r.venue}.${doi}`;
  }
}

/* ── Sample draft ─────────────────────────────────────────── */

export const SAMPLE_DRAFT: Draft = {
  id: "d1",
  title: "A five-line rubric for disclosing AI assistance in conference abstracts",
  authors: [
    { id: "a1", name: "Shyam R", affiliation: "Sample Institute of Technology", email: "shyam@example.edu", corresponding: true },
    { id: "a2", name: "Kiran Das", affiliation: "Sample University" },
  ],
  keywords: ["AI disclosure", "peer review", "research integrity", "conference abstracts"],
  abstract: {
    background: "Authors disclose AI assistance in very different ways, which leaves reviewers unsure what was done.",
    objective: "We propose a five-line rubric for disclosing AI assistance in conference abstracts.",
    methods: "Forty volunteer authors rewrote one of their own abstracts with the rubric; two reviewers rated each before and after.",
    results: "Reviewers agreed on what the AI did in 34 of 40 rubric abstracts, against 15 of 40 before.",
    conclusion: "A short, fixed rubric makes disclosures comparable without adding much work.",
  },
  notes: "",
  written: {
    intro:
      "Conferences increasingly ask authors to say whether and how they used AI tools, but rarely say what such a statement should contain [1]. The result is disclosures that range from a single word to a paragraph, and reviewers who cannot tell a spelling check from a drafted section [2]. This paper makes two contributions: a five-line rubric that fixes what a disclosure covers, and a small before-and-after study of whether reviewers read rubric disclosures the same way.",
    related:
      "Journal policies on AI use mostly forbid listing a tool as an author and ask for a statement, without fixing its form [1]. Reporting checklists in other fields show that a fixed form improves agreement between readers [3]. We borrow that idea for AI disclosure.",
  },
  refs: [
    { id: "r1", authors: "L. Banerjee; D. Ghosh", title: "Disclosure of AI assistance in scholarly writing: a policy review", venue: "Journal of Research Policy (sample)", year: "2024", doi: "10.5555/svs.2024.311" },
    { id: "r2", authors: "P. Rao; K. Iyer", title: "What reviewers read into authors' AI statements", venue: "Proc. Peer Review Congress (sample)", year: "2025", doi: "10.5555/svs.2025.044" },
    { id: "r3", authors: "M. Thomas; A. Verma; S. Nair", title: "Reporting checklists and inter-reader agreement", venue: "Research Integrity Notes (sample)", year: "2022", doi: "10.5555/svs.2022.207" },
  ],
  format: "acm",
  kind: "full",
  layout: "venue",
  edited: "2026-12-06T21:10:00+05:30",
  sample: true,
};

const BLANK = (title: string, authorName: string, affiliation: string, email: string): Draft => ({
  id: `d-${Math.random().toString(36).slice(2, 8)}`,
  title,
  authors: [{ id: "a1", name: authorName, affiliation, email, corresponding: true }],
  keywords: [],
  abstract: { background: "", objective: "", methods: "", results: "", conclusion: "" },
  notes: "",
  written: {},
  refs: [],
  format: "ieee",
  kind: "full",
  layout: "venue",
  edited: new Date().toISOString(),
});

/* ── Store ────────────────────────────────────────────────── */

type State = { drafts: Draft[]; active: string };
const KEY = "sv:ms:v1";
const START = (): State => ({ drafts: [SAMPLE_DRAFT], active: "d1" });
const listeners = new Set<() => void>();
let state: State = load();
function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...START(), ...JSON.parse(raw) };
  } catch {
    /* fall through */
  }
  return START();
}
function commit(next: State) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode */
  }
  listeners.forEach((l) => l());
}
export const useMs = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
    () => state,
  );
export const msState = () => state;
export const setDraft = (id: string) => commit({ ...state, active: id });
export function updateDraft(id: string, patch: Partial<Draft>) {
  commit({ ...state, drafts: state.drafts.map((d) => (d.id === id ? { ...d, ...patch, edited: new Date().toISOString() } : d)) });
}
export function newDraft(title: string, name: string, affiliation: string, email: string) {
  const d = BLANK(title, name, affiliation, email);
  commit({ drafts: [d, ...state.drafts], active: d.id });
  return d;
}
export function removeDraft(id: string) {
  const drafts = state.drafts.filter((d) => d.id !== id);
  commit({ drafts, active: state.active === id ? (drafts[0]?.id ?? "") : state.active });
}
export function restoreDraft(d: Draft, at: number) {
  const drafts = [...state.drafts];
  drafts.splice(at, 0, d);
  commit({ drafts, active: d.id });
}
export function resetMs() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
  state = START();
  listeners.forEach((l) => l());
}

/** Read references pasted as BibTeX, or as one DOI per line. */
export function parseRefs(text: string): Ref[] {
  const out: Ref[] = [];
  const entries = text.split(/(?=@\w+\s*\{)/).filter((e) => e.trim().startsWith("@"));
  for (const e of entries) {
    const field = (k: string) => e.match(new RegExp(`${k}\\s*=\\s*[{"]([^}"]*)[}"]`, "i"))?.[1]?.trim() ?? "";
    const authors = field("author")
      .split(/\s+and\s+/i)
      .map((n) => (n.includes(",") ? n.split(",").reverse().map((x) => x.trim()).join(" ") : n.trim()))
      .filter(Boolean)
      .join("; ");
    const title = field("title");
    if (title) out.push({ id: `r-${Math.random().toString(36).slice(2, 8)}`, authors: authors || "Unknown", title, venue: field("journal") || field("booktitle") || field("publisher"), year: field("year"), doi: field("doi") || undefined });
  }
  if (out.length) return out;
  text
    .split(/\n+/)
    .map((l) => l.trim().match(/10\.\d{4,9}\/\S+/)?.[0])
    .filter(Boolean)
    .forEach((doi) => out.push({ id: `r-${Math.random().toString(36).slice(2, 8)}`, authors: "Authors to fill in", title: `Look up ${doi}`, venue: "", year: "", doi: doi! }));
  return out;
}
