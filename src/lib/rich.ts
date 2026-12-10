/**
 * Rich text for documents (CV summary, entry details). The editor stores a
 * small HTML subset; everything that reads it goes through parseRich, so the
 * preview, Word, LaTeX and plain text all see the same structure and nothing
 * else in the HTML is ever rendered. Plain text from before rich text (no
 * tags) reads as paragraphs split on blank lines.
 *
 *   marks    bold, italic, underline, link
 *   blocks   paragraph, bullet list, numbered list
 */
export type RichRun = { text: string; bold?: boolean; italic?: boolean; underline?: boolean; link?: string };
export type RichBlock = { kind: "p"; runs: RichRun[] } | { kind: "ul" | "ol"; items: RichRun[][] };

const isHtml = (s: string) => /^\s*</.test(s);
const safeLink = (href: string | null) => (href && /^(https?:|mailto:)/i.test(href) ? href : undefined);

function runsOf(node: Node, marks: Omit<RichRun, "text"> = {}): RichRun[] {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ? [{ text: node.textContent, ...marks }] : [];
  if (node.nodeType !== Node.ELEMENT_NODE) return [];
  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (tag === "br") return [{ text: "\n", ...marks }];
  const next = { ...marks };
  if (tag === "strong" || tag === "b") next.bold = true;
  if (tag === "em" || tag === "i") next.italic = true;
  if (tag === "u") next.underline = true;
  if (tag === "a") next.link = safeLink(el.getAttribute("href"));
  return [...el.childNodes].flatMap((c) => runsOf(c, next));
}

/** Merge neighbouring runs with the same marks, and drop empty ones. */
function tidy(runs: RichRun[]): RichRun[] {
  const out: RichRun[] = [];
  for (const r of runs) {
    const last = out[out.length - 1];
    if (last && last.bold === r.bold && last.italic === r.italic && last.underline === r.underline && last.link === r.link) last.text += r.text;
    else if (r.text) out.push({ ...r });
  }
  return out;
}

export function parseRich(value: string): RichBlock[] {
  if (!value?.trim()) return [];
  if (!isHtml(value))
    return value
      .split(/\n\s*\n/)
      .map((t) => t.trim())
      .filter(Boolean)
      .map((t) => ({ kind: "p" as const, runs: [{ text: t }] }));
  const doc = new DOMParser().parseFromString(`<body>${value}</body>`, "text/html");
  const blocks: RichBlock[] = [];
  doc.body.childNodes.forEach((n) => {
    if (n.nodeType !== Node.ELEMENT_NODE) {
      const runs = tidy(runsOf(n));
      if (runs.some((r) => r.text.trim())) blocks.push({ kind: "p", runs });
      return;
    }
    const el = n as Element;
    const tag = el.tagName.toLowerCase();
    if (tag === "ul" || tag === "ol") {
      const items = [...el.querySelectorAll(":scope > li")].map((li) => tidy(runsOf(li))).filter((r) => r.some((x) => x.text.trim()));
      if (items.length) blocks.push({ kind: tag, items });
    } else {
      const runs = tidy(runsOf(el));
      if (runs.some((r) => r.text.trim())) blocks.push({ kind: "p", runs });
    }
  });
  return blocks;
}

const runText = (runs: RichRun[]) => runs.map((r) => r.text).join("");

/** The words alone, for counts, keyword matching and plain-text files. */
export function richPlain(value: string): string {
  return parseRich(value)
    .map((b) => (b.kind === "p" ? runText(b.runs) : b.items.map((i, n) => `${b.kind === "ol" ? `${n + 1}.` : "•"} ${runText(i)}`).join("\n")))
    .join("\n\n");
}

export const richWords = (value: string) => richPlain(value).split(/\s+/).filter((w) => w && w !== "•" && !/^\d+\.$/.test(w)).length;

/** Plain text as editor HTML, for text that came from somewhere without marks. */
export function plainToRich(text: string): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return isHtml(text) ? text : text.split(/\n\s*\n/).filter((t) => t.trim()).map((t) => `<p>${esc(t.trim())}</p>`).join("");
}
