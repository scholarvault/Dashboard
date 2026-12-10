/**
 * The manuscript as pieces for the A4 pages, in the venue's shape: the title
 * block and abstract across the page, the body in one or two columns,
 * headings numbered the venue's way, references in its style. A section that
 * still needs you prints as a dashed box saying what belongs there.
 */
import type { CSSProperties } from "react";
import type { DocBlock, PageSetup } from "@/components/doc/paged";
import { abstractText, assemble, colsFor, FORMATS, formatRef, type Draft, type SectionId } from "./ms";

export const SERIF = '"Times New Roman", "Source Serif 4", Georgia, serif';
export const SANS = '"Inter Variable", Inter, Arial, sans-serif';
const MUTED = "#5f594f";
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];

export function msSetup(d: Draft): PageSetup {
  const two = colsFor(d) === 2;
  return { margin: two ? 54 : 72, cols: colsFor(d), gap: 22, font: FORMATS[d.format].serif ? SERIF : SANS, size: two ? 12 : 13, numbers: true };
}

export function headingText(d: Draft, n: number, name: string) {
  const f = FORMATS[d.format];
  if (f.numbered === "roman") return `${ROMAN[n - 1] ?? n}. ${name.toUpperCase()}`;
  if (f.numbered === "arabic") return d.format === "acm" ? `${n} ${name.toUpperCase()}` : `${n} ${name}`;
  return name;
}

export function msBlocks(d: Draft): DocBlock[] {
  const f = FORMATS[d.format];
  const two = colsFor(d) === 2;
  const parts = assemble(d);
  const s = two ? 12 : 13;
  const blocks: DocBlock[] = [];
  const affs = [...new Set(d.authors.map((a) => a.affiliation).filter(Boolean))];
  const corr = d.authors.find((a) => a.corresponding && a.email);

  blocks.push({
    id: "title",
    span: "full",
    node: (
      <div style={{ textAlign: "center", paddingBottom: 14 }}>
        <div style={{ fontSize: s * (two ? 1.85 : 1.7), fontWeight: f.serif ? 400 : 650, lineHeight: 1.2, letterSpacing: f.serif ? 0 : "-0.01em" }}>{d.title || "Untitled manuscript"}</div>
        <div style={{ marginTop: 10, fontSize: s * 1.02 }}>
          {d.authors.map((a, i) => (
            <span key={a.id}>
              {i > 0 && (i === d.authors.length - 1 ? " and " : ", ")}
              {a.name || "Author"}
              {affs.length > 1 && <sup style={{ fontSize: "0.7em" }}>{affs.indexOf(a.affiliation) + 1}</sup>}
              {a.corresponding && <sup style={{ fontSize: "0.7em" }}>*</sup>}
            </span>
          ))}
        </div>
        <div style={{ marginTop: 4, fontSize: s * 0.85, color: MUTED }}>
          {affs.map((x, i) => (
            <div key={x}>
              {affs.length > 1 && <sup>{i + 1}</sup>}
              {x}
            </div>
          ))}
          {corr && <div>*Corresponding author: {corr.email}</div>}
        </div>
      </div>
    ),
  });

  const abs = abstractText(d);
  const absLabel = d.format === "ieee" ? "Abstract—" : "Abstract. ";
  blocks.push({
    id: "abstract",
    span: "full",
    node: (
      <div style={{ padding: two ? "0 0 12px" : "0 28px 14px", fontSize: s * 0.93, lineHeight: 1.45, textAlign: "justify" }}>
        {abs ? (
          <>
            <b>{absLabel}</b>
            {abs}
          </>
        ) : (
          <Gap s={s} text="Your structured abstract: background, what you did, how, what you found, so what." />
        )}
        {d.keywords.length > 0 && (
          <div style={{ marginTop: 6 }}>
            <b>{d.format === "ieee" ? "Index Terms—" : "Keywords: "}</b>
            {d.keywords.join(d.format === "lncs" ? " · " : ", ")}
          </div>
        )}
      </div>
    ),
  });

  parts.forEach((p, i) => {
    blocks.push({ id: `h-${p.id}`, keepNext: true, node: <Heading d={d} s={s} text={headingText(d, i + 1, p.name)} /> });
    const paras = p.text ? p.text.split(/\n\s*\n/).filter((x) => x.trim()) : [];
    paras.forEach((t, j) =>
      blocks.push({
        id: `p-${p.id}-${j}`,
        node: <p style={{ margin: 0, paddingBottom: 6, fontSize: s, lineHeight: 1.45, textAlign: "justify", textIndent: j > 0 && f.serif ? "1.2em" : 0 }}>{t.trim()}</p>,
      }),
    );
    if (p.gap && (p.from === "needs" || p.from === "assembled")) blocks.push({ id: `g-${p.id}`, node: <Gap s={s} text={p.gap} soft={p.from === "assembled"} /> });
  });

  if (d.refs.length) {
    blocks.push({ id: "h-refs", keepNext: true, node: <Heading d={d} s={s} text={f.numbered === "roman" ? "REFERENCES" : "References"} /> });
    const refs = f.refs === "apa" ? [...d.refs].sort((a, b) => a.authors.localeCompare(b.authors)) : d.refs;
    refs.forEach((r, i) =>
      blocks.push({
        id: `r-${r.id}`,
        node: <div style={{ fontSize: s * 0.82, lineHeight: 1.4, paddingBottom: 4, paddingLeft: f.refs === "apa" ? "1.6em" : 0, textIndent: f.refs === "apa" ? "-1.6em" : 0 }}>{formatRef(r, f.refs, i + 1)}</div>,
      }),
    );
  }
  return blocks;
}

function Heading({ d, s, text }: { d: Draft; s: number; text: string }) {
  const f = FORMATS[d.format];
  const base: CSSProperties = { marginTop: 10, marginBottom: 5, fontSize: s, lineHeight: 1.3 };
  if (d.format === "ieee") return <div style={{ ...base, textAlign: "center", fontVariant: "small-caps", letterSpacing: "0.04em", fontSize: s * 0.95 }}>{text}</div>;
  if (d.format === "apa") return <div style={{ ...base, textAlign: "center", fontWeight: 700 }}>{text}</div>;
  if (d.format === "acm") return <div style={{ ...base, fontWeight: 700, letterSpacing: "0.02em", fontSize: s * 0.95 }}>{text}</div>;
  return <div style={{ ...base, fontWeight: 700, fontSize: f.numbered === "none" ? s * 1.05 : s * 1.08 }}>{text}</div>;
}

function Gap({ s, text, soft }: { s: number; text: string; soft?: boolean }) {
  return (
    <div style={{ margin: "2px 0 8px", padding: "6px 9px", border: "1px dashed #d6a94a", borderRadius: 4, background: soft ? "#fdf9ef" : "#fbf4e4", color: "#7a5a17", fontSize: s * 0.85, lineHeight: 1.4, fontFamily: SANS }}>
      <b>{soft ? "Still to add: " : "To write: "}</b>
      {text}
    </div>
  );
}

export type { SectionId };
