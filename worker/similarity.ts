/**
 * Pre-submission similarity check, first build (Phase B, 12 Dec 2026). Our own engine; nothing copied from anyone.
 *
 *   1. Probes: the draft's most distinctive sentences (12 to 60 words), never the reference list. Up to 12.
 *   2. Candidates: each probe is searched in OpenAlex (about 250M works, arXiv and PubMed included) by its rarest
 *      words; the top works' abstracts are rebuilt from OpenAlex's inverted index.
 *   3. Match: overlap of word 5-grams ("shingles") between the probe and each abstract. Word-for-word reuse shows
 *      up; two papers merely on the same topic do not.
 *   4. Report: which sentences match what, and the share of the draft's words in matching sentences.
 *
 * What it is not: not a full-text check (OpenAlex has abstracts, not full papers), not paraphrase detection yet
 * (embeddings come next), and never an "AI percentage". It is a self-check before the university's own report.
 */

const MAILTO = "support@scholarvault.org";
const STOP = new Set(
  "a an the and or but if of in on at to for from by with as is are was were be been being this that these those it its we our you your they their he she his her not no can could would should may might will shall do does did done have has had into over under than then there here which who whom whose what when where why how also such using use used based via each other more most less least very".split(" "),
);

const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, " ").split(/\s+/).filter(Boolean);

function shingles(ws: string[], n = 5) {
  const out = new Set<string>();
  for (let i = 0; i + n <= ws.length; i++) out.add(ws.slice(i, i + n).join(" "));
  return out;
}

/** Sentences worth probing: long enough to be specific, not citations or headings. */
export function pickProbes(text: string, max = 12): string[] {
  // Drop everything from a References / Bibliography heading on.
  const body = text.split(/\n\s*(references|bibliography|works cited)\s*\n/i)[0];
  const sentences = body
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+(?=[A-Z0-9“"(])/)
    .map((s) => s.trim())
    .filter((s) => {
      const n = words(s).length;
      return n >= 12 && n <= 60 && !/^\[?\d+\]?\s/.test(s) && !/doi\.org|et al\.,? \(?\d{4}/i.test(s);
    });
  // Most distinctive first: share of words that aren't stop words, then length.
  const score = (s: string) => {
    const ws = words(s);
    return ws.filter((w) => !STOP.has(w) && w.length > 3).length / ws.length + Math.min(ws.length, 40) / 400;
  };
  return [...new Set(sentences)].sort((a, b) => score(b) - score(a)).slice(0, max);
}

type Work = { id: string; doi: string | null; title: string; year: number | null; venue: string | null; abstract: string };

function rebuild(inv: Record<string, number[]> | null | undefined): string {
  if (!inv) return "";
  const at: string[] = [];
  for (const [w, ps] of Object.entries(inv)) for (const p of ps) at[p] = w;
  return at.filter(Boolean).join(" ");
}

/** The rarest content words of a sentence make the sharpest search. */
function queryFor(sentence: string) {
  const ws = words(sentence).filter((w) => !STOP.has(w) && w.length > 3);
  return [...new Set(ws)].sort((a, b) => b.length - a.length).slice(0, 8).join(" ");
}

/** An exact phrase from the middle of the sentence: copied text keeps its word order. */
function phraseFor(sentence: string) {
  const ws = sentence.replace(/[^\p{L}\p{N}\s-]/gu, " ").split(/\s+/).filter(Boolean);
  const start = Math.max(0, Math.floor(ws.length / 2) - 4);
  return `"${ws.slice(start, start + 8).join(" ")}"`;
}

/** Candidates from two searches, rare words and an exact phrase, so reworded and copied text both surface. */
async function candidates(sentence: string): Promise<Work[]> {
  const [a, b] = await Promise.all([search(queryFor(sentence)), search(phraseFor(sentence))]);
  const seen = new Set<string>();
  return [...b, ...a].filter((w) => (seen.has(w.id) ? false : (seen.add(w.id), true)));
}

async function search(q: string): Promise<Work[]> {
  const url = new URL("https://api.openalex.org/works");
  url.searchParams.set("search", q);
  url.searchParams.set("per-page", "5");
  url.searchParams.set("select", "id,doi,title,publication_year,primary_location,abstract_inverted_index");
  url.searchParams.set("mailto", MAILTO);
  const res = await fetch(url, { headers: { Accept: "application/json" }, cf: { cacheTtl: 86400, cacheEverything: true } } as RequestInit).catch(() => null);
  if (!res || !res.ok) return [];
  const j = (await res.json().catch(() => ({}))) as { results?: Record<string, unknown>[] };
  return (j.results ?? []).map((r) => ({
    id: String(r.id ?? ""),
    doi: r.doi ? String(r.doi).replace(/^https?:\/\/doi\.org\//, "") : null,
    title: String(r.title ?? ""),
    year: (r.publication_year as number) ?? null,
    venue: ((r.primary_location as { source?: { display_name?: string } } | null)?.source?.display_name as string) ?? null,
    abstract: rebuild(r.abstract_inverted_index as Record<string, number[]> | null),
  }));
}

export type SimilarityMatch = { sentence: string; overlap: number; source: { title: string; doi: string | null; year: number | null; venue: string | null; url: string } };
export type SimilarityReport = {
  probes: number;
  checked_words: number;
  matched_words: number;
  /** Share of the probed words that sit in a matching sentence, 0 to 100. */
  share: number;
  matches: SimilarityMatch[];
  sources: { title: string; doi: string | null; year: number | null; url: string; sentences: number }[];
  note: string;
};

/** Runs the check. `threshold` is the share of a sentence's 5-grams found in one source to count it a match. */
export async function checkSimilarity(text: string, threshold = 0.35): Promise<SimilarityReport> {
  const probes = pickProbes(text);
  const results = await Promise.all(
    probes.map(async (sentence) => {
      const mine = shingles(words(sentence));
      if (!mine.size) return null;
      let best: { overlap: number; work: Work } | null = null;
      for (const w of await candidates(sentence)) {
        if (!w.abstract) continue;
        const theirs = shingles(words(w.abstract));
        let hit = 0;
        for (const s of mine) if (theirs.has(s)) hit++;
        const overlap = hit / mine.size;
        if (!best || overlap > best.overlap) best = { overlap, work: w };
      }
      return best && best.overlap >= threshold ? { sentence, overlap: best.overlap, work: best.work } : null;
    }),
  );
  const matches = results.filter((r): r is NonNullable<typeof r> => Boolean(r));
  const checked = probes.reduce((n, s) => n + words(s).length, 0);
  const matched = matches.reduce((n, m) => n + words(m.sentence).length, 0);
  const bySource = new Map<string, { title: string; doi: string | null; year: number | null; url: string; sentences: number }>();
  for (const m of matches) {
    const key = m.work.id;
    const url = m.work.doi ? `https://doi.org/${m.work.doi}` : m.work.id;
    const cur = bySource.get(key) ?? { title: m.work.title, doi: m.work.doi, year: m.work.year, url, sentences: 0 };
    cur.sentences++;
    bySource.set(key, cur);
  }
  return {
    probes: probes.length,
    checked_words: checked,
    matched_words: matched,
    share: checked ? Math.round((matched / checked) * 100) : 0,
    matches: matches
      .sort((a, b) => b.overlap - a.overlap)
      .map((m) => ({
        sentence: m.sentence.length > 320 ? `${m.sentence.slice(0, 320)}…` : m.sentence,
        overlap: Math.round(m.overlap * 100),
        source: { title: m.work.title, doi: m.work.doi, year: m.work.year, venue: m.work.venue, url: m.work.doi ? `https://doi.org/${m.work.doi}` : m.work.id },
      })),
    sources: [...bySource.values()].sort((a, b) => b.sentences - a.sentences),
    note: probes.length
      ? "Checked the draft's most distinctive sentences against published abstracts (OpenAlex). Word-for-word reuse is found; paraphrase and full texts are not checked yet. A match you cite and quote is fine; one you don't is worth rewriting."
      : "The text had no sentences long enough to check. Attach the draft itself.",
  };
}
