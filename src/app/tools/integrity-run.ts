/**
 * Integrity check on a real draft (16 Dec 2026). The file comes from your Research Vault (Supabase Storage) and is
 * read in this browser, as Ask AI reads attachments (src/chat/attachments.ts). Then:
 *
 *   references   the list after "References" / "Bibliography", split into entries, resolved on the Worker
 *                (POST /api/tools/citations: Crossref, OpenAlex, Retraction Watch), 30 at a time as the Worker allows.
 *   sites        each site the draft cites, looked up in the conference checks (/real/researcher/checks/lookup);
 *                one marked risky becomes a finding.
 *   wording      phrases of six or more words repeated in the draft, and sentences over 40 words.
 *
 * The result is the same marked-up shape the sample uses ([text]{id} pieces), so one reader shows both. The text is
 * never compared with other people's work; nothing is sent anywhere for that.
 */
import { readAttachment } from "@/chat/attachments";
import { lookupCheck } from "@/app/real/researcher";

export type MarkKind = "ref-ok" | "ref-retracted" | "ref-missing" | "repeat" | "long" | "risk";
export type Finding = { id: string; kind: MarkKind; severity: "high" | "medium" | "low" | "fine"; title: string; note: string };
export type Piece = string | { text: string; id: string };
export type IntegrityResult = { name: string; at: string; paras: Piece[][]; findings: Record<string, Finding>; stats: { label: string; value: number }[]; refsChecked: number; refsTotal: number; partial?: boolean };

type Ref = { n: number; wrote: string; status: "ok" | "differs" | "retracted" | "missing"; retraction?: string; record?: { title: string; year: number; doi: string } };

const clean = (s: string) => s.replace(/[{}]/g, (c) => (c === "{" ? "(" : ")"));

/** Lines into paragraphs: a short line ending a sentence closes one; blank lines always do. */
function paragraphs(text: string): string[] {
  const blocks = text.split(/\n\s*\n/);
  const out: string[] = [];
  for (const b of blocks) {
    const lines = b.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    const avg = lines.reduce((n, l) => n + l.length, 0) / lines.length;
    let cur = "";
    for (const l of lines) {
      cur = cur ? (cur.endsWith("-") ? cur.slice(0, -1) + l : `${cur} ${l}`) : l;
      if (/[.?!:]$/.test(l) && l.length < avg * 0.75) (out.push(cur), (cur = ""));
    }
    if (cur) out.push(cur);
  }
  return out.map((p) => p.replace(/\s+/g, " ").trim()).filter((p) => p.length > 1);
}

/** The reference list: everything after a References heading, one entry per [n], "n." or new line. */
function splitRefs(text: string): { body: string; heading: string | null; refs: string[] } {
  const m = /\n\s*(references|bibliography|works cited|literature cited)\s*:?\s*\n/i.exec(text);
  if (!m) return { body: text, heading: null, refs: [] };
  const tail = text.slice(m.index + m[0].length);
  const lines = tail.split("\n").map((l) => l.trim()).filter(Boolean);
  const start = /^(\[\d{1,3}\]|\d{1,3}[.)]\s)/;
  const refs: string[] = [];
  const numbered = lines.filter((l) => start.test(l)).length >= 3;
  for (const l of lines) {
    if (!refs.length || (numbered ? start.test(l) : /^[A-Z][^\s,]+,|^[A-Z][a-z]+ [A-Z]\./.test(l))) refs.push(l);
    else refs[refs.length - 1] = refs[refs.length - 1].endsWith("-") ? refs[refs.length - 1].slice(0, -1) + l : `${refs[refs.length - 1]} ${l}`;
  }
  return { body: text.slice(0, m.index), heading: m[1], refs: refs.map((r) => r.replace(/\s+/g, " ")).filter((r) => r.length > 12).slice(0, 90) };
}

const sentencesOf = (p: string) => p.match(/[^.?!]+[.?!]+(\s|$)|[^.?!]+$/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
const words = (s: string) => s.split(/\s+/).filter((w) => /[a-z0-9]/i.test(w));

/** Repeated phrases: six-word runs that occur more than once (ignoring case and punctuation), longest first. */
function repeats(paras: string[]) {
  const seen = new Map<string, number>();
  for (const p of paras) {
    const w = words(p.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " "));
    for (let i = 0; i + 6 <= w.length; i++) {
      const k = w.slice(i, i + 6).join(" ");
      seen.set(k, (seen.get(k) ?? 0) + 1);
    }
  }
  const dup = [...seen.entries()].filter(([k, n]) => n > 1 && !/^(the|of|and|in|to|a) /.test(k)).map(([k]) => k);
  // One phrase per overlapping run: a six-word run sharing any four words in a row with a kept one is the same repeat.
  const kept: string[] = [];
  const fours = new Set<string>();
  for (const k of dup) {
    const w = k.split(" ");
    const mine = [0, 1, 2].map((i) => w.slice(i, i + 4).join(" "));
    if (mine.some((f) => fours.has(f))) continue;
    kept.push(k);
    mine.forEach((f) => fours.add(f));
  }
  return kept.slice(0, 8);
}

/** Wraps found spans in a paragraph, without overlaps. */
function mark(p: string, spans: { from: number; to: number; id: string }[]): Piece[] {
  const sorted = spans.sort((a, b) => a.from - b.from).filter((s, i, a) => i === 0 || s.from >= a[i - 1].to);
  const out: Piece[] = [];
  let at = 0;
  for (const s of sorted) {
    if (s.from > at) out.push(p.slice(at, s.from));
    out.push({ text: p.slice(s.from, s.to), id: s.id });
    at = s.to;
  }
  if (at < p.length) out.push(p.slice(at));
  return out;
}

/** Where a normalised phrase sits in the original paragraph (case and punctuation ignored). */
function locate(p: string, phrase: string): { from: number; to: number } | null {
  const ws = phrase.split(" ").map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(ws.join("[^\\p{L}\\p{N}]+"), "iu");
  const m = re.exec(p);
  return m ? { from: m.index, to: m.index + m[0].length } : null;
}

/** Free reads the first part of a paper (agreed 16 Dec 2026): about 12,000 characters and 20 references. Gold reads it all. */
export const FREE_INTEGRITY = { chars: 12000, refs: 20 };

export async function runIntegrity(doc: { id: string; name: string }, token: string | null, onStep: (s: string, progress?: {completed:number;total:number}) => void, full = true): Promise<IntegrityResult> {
  onStep(`Opening ${doc.name} from your Vault`);
  const res = await fetch(`/api/real/researcher/vault/${encodeURIComponent(doc.id)}/file`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new Error(`Couldn't open it (the server answered ${res.status}).`);
  const blob = await res.blob();
  onStep("Reading the text");
  const att = await readAttachment(new File([blob], doc.name, { type: blob.type }));
  if (att.error) throw new Error(att.error);
  const text = clean(att.text);
  const split = splitRefs(text);
  const partial = !full && (split.body.length > FREE_INTEGRITY.chars || split.refs.length > FREE_INTEGRITY.refs);
  const body = full ? split.body : split.body.slice(0, FREE_INTEGRITY.chars);
  const heading = split.heading;
  const refs = full ? split.refs : split.refs.slice(0, FREE_INTEGRITY.refs);
  const paras = paragraphs(body);
  const findings: Record<string, Finding> = {};
  const spans: { from: number; to: number; id: string }[][] = paras.map(() => []);

  // References, 30 at a time.
  const checked: Ref[] = [];
  for (let i = 0; i < refs.length; i += 30) {
    onStep(`Resolving references ${i + 1}–${Math.min(refs.length, i + 30)} of ${refs.length}`, {completed:i,total:refs.length});
    const r = await fetch("/api/tools/citations", { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ text: refs.slice(i, i + 30).join("\n") }) });
    const j = (await r.json().catch(() => ({}))) as { refs?: Ref[]; error?: string };
    if (!r.ok) throw new Error(j.error ?? `The reference check answered ${r.status}`);
    checked.push(...(j.refs ?? []).map((x) => ({ ...x, n: x.n + i })));
  }
  checked.forEach((x, k) => {
    const id = `r${k + 1}`;
    const n = k + 1;
    findings[id] =
      x.status === "retracted"
        ? { id, kind: "ref-retracted", severity: "high", title: `Reference ${n} is retracted`, note: `${x.retraction ?? "Retraction Watch lists it."} Remove it, or cite the retraction notice if you discuss it.` }
        : x.status === "missing"
          ? { id, kind: "ref-missing", severity: "medium", title: `Reference ${n} wasn't found`, note: "Not in Crossref or OpenAlex. Add a DOI or a URL, or check it exists." }
          : x.status === "differs"
            ? { id, kind: "ref-missing", severity: "low", title: `Reference ${n}'s details differ`, note: `Found${x.record ? `: "${x.record.title}" (${x.record.year})` : ""}, but what you wrote doesn't match the record. Citation audit shows the fields side by side.` }
            : { id, kind: "ref-ok", severity: "fine", title: `Reference ${n} resolved`, note: x.record ? `Matches "${x.record.title}" (${x.record.year}).` : "Found, and it matches." };
  });

  // Sites the draft cites, against your conference checks.
  const domains = [...new Set([...body.matchAll(/\b(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)\/?[^\s)]*/gi)].map((m) => m[1].toLowerCase()).filter((d) => !/(doi\.org|orcid\.org|github\.com|arxiv\.org|ieee\.org|acm\.org|springer|elsevier|wiley|nature\.com|sciencedirect|google|wikipedia|\.(png|jpg|pdf)$)/.test(d) && /\.[a-z]{2,}$/.test(d)))].slice(0, 6);
  if (domains.length) onStep("Looking up the sites you cite");
  for (const d of domains) {
    const r = await lookupCheck(d, token).catch(() => null);
    if (r?.report && (r.report.verdict === "risk" || r.report.verdict === "caution")) {
      const id = `site-${d}`;
      findings[id] = { id, kind: "risk", severity: r.report.verdict === "risk" ? "medium" : "low", title: `${d} ${r.report.verdict === "risk" ? "failed" : "raised doubts in"} the conference check`, note: `Score ${r.report.score}/100. Open Conference check for the evidence before you rely on it.` };
      paras.forEach((p, i) => {
        const at = p.toLowerCase().indexOf(d);
        if (at >= 0) spans[i].push({ from: at, to: at + d.length, id });
      });
    }
  }

  // Wording: repeats and long sentences.
  onStep("Reading your wording");
  repeats(paras).forEach((phrase, k) => {
    let count = 0;
    paras.forEach((p, i) => {
      const at = locate(p, phrase);
      if (!at) return;
      count++;
      const id = `rep${k}-${count}`;
      findings[id] = { id, kind: "repeat", severity: "low", title: "Repeated phrase", note: `"${p.slice(at.from, at.to)}" appears more than once. Reword one, unless it's a defined term.` };
      spans[i].push({ ...at, id });
    });
  });
  let sentences = 0;
  let long = 0;
  let total = 0;
  paras.forEach((p, i) => {
    let from = 0;
    for (const s of sentencesOf(p)) {
      const n = words(s).length;
      const at = p.indexOf(s, from);
      from = at >= 0 ? at + s.length : from;
      if (n < 3) continue;
      sentences++;
      total += n;
      if (n > 40 && at >= 0 && long < 12) {
        long++;
        const id = `long${i}-${at}`;
        findings[id] = { id, kind: "long", severity: "low", title: `A ${n}-word sentence`, note: "Hard to follow in one breath. Split it where the second claim starts." };
        spans[i].push({ from: at, to: at + s.length, id });
      }
    }
  });

  const out: Piece[][] = paras.map((p, i) => mark(p, spans[i]));
  if (heading && refs.length) {
    out.push([heading.replace(/^\w/, (c) => c.toUpperCase())]);
    refs.forEach((r, k) => out.push(findings[`r${k + 1}`] ? [{ text: r, id: `r${k + 1}` }] : [r]));
  }
  return {
    name: doc.name,
    at: new Date().toISOString(),
    paras: out,
    findings,
    stats: [
      { label: "Words", value: total },
      { label: "Sentences", value: sentences },
      { label: "Words a sentence", value: sentences ? Math.round(total / sentences) : 0 },
      { label: "Over 40 words", value: long },
    ],
    refsChecked: checked.length,
    refsTotal: refs.length,
    partial,
  };
}
