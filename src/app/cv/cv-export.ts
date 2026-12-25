/**
 * The CV as files: Word (.docx), LaTeX (.tex), BibTeX (.bib), plain text
 * (for job portals that want pasted text) and a backup (.json) of the master
 * and every version. PDF is the print path in paged.tsx, so it matches the
 * preview exactly.
 */
import { docx, DOCX_TYPE, type Block, type Run } from "@/lib/docx";
import { saveFile, slugName } from "@/lib/zip";
import { parseRich, richPlain, type RichRun } from "@/lib/rich";
import { WORKS } from "@/app/research/works";
import type { Profile } from "@/app/profile/profile";
import { citation, sectionTitle, sectionContent, isCustomSection, cvMarginMm, safeCvLink, type CvState, type Item, type Master, type Version } from "./cv";
import { checkHref, cvIdentity, doiHref, visibleItems } from "./CvDocument";

type Ctx = { personal?: Master["personal"]; portrait?: import("./Studio").Portrait; v: Version; items: Item[]; profile: Profile; email: string };

function sectionsOf({ v, items }: Ctx) {
  const on = visibleItems(v, items);
  return v.order
    .filter((k) => !v.hidden.includes(k) && (k === "summary" ? richPlain(v.summary).trim() : isCustomSection(k) ? richPlain(sectionContent(v,k)).trim() : on.some((i) => i.section === k)))
    .map((k) => ({ key: k, title: sectionTitle(v,k), items: on.filter((i) => i.section === k) }));
}
const head = ({ profile, email, personal }: Ctx) => cvIdentity(profile,email,personal);
const isPaper = (i: Item) => (i.section === "journals" || i.section === "conferences") && !i.title.endsWith("(accepted)");
const lineText = (c: Ctx, i: Item) => (isPaper(i) ? citation(i, c.v.look.pubStyle, head(c).name) : i.title);
const detailsOf = (c: Ctx, i: Item) => (richPlain(c.v.details?.[i.id] ?? "").trim() ? c.v.details![i.id] : "");

/** Rich text as Word paragraphs: marks become run properties, list items get a hanging indent. */
function richDocx(value: string, base: Omit<Run, "text"> = {}, align?: "both"): Block[] {
  const toRuns = (rs: RichRun[]): Run[] => rs.map((r) => ({ ...base, text: r.text.replace(/\n/g, " "), bold: r.bold || base.bold, italic: r.italic, underline: r.underline, link: r.link }));
  // A list item: its marker, then the text; the hanging indent lines wrapped lines up under the text.
  return parseRich(value).flatMap<Block>((b) =>
    b.kind === "p"
      ? [{ kind: "p", align, after: 3, runs: toRuns(b.runs) }]
      : b.items.map((it, n) => ({ kind: "p" as const, hanging: 5, after: 1, runs: [{ ...base, text: b.kind === "ol" ? `${n + 1}.\t` : "•\t" }, ...toRuns(it)] })),
  );
}

/* ── Word ─────────────────────────────────────────────────── */

export function cvDocx(c: Ctx) {
  const file=cvWordFile(c);
  saveFile(file.name,file);
}
export function cvWordFile(c: Ctx) {
  const h = head(c);
  const accent = c.v.look.ats?"#1f1d1a":c.v.look.accent;
  const density = c.v.look.sectionSpacing??(c.v.look.density==="airy"?1.3:c.v.look.density==="tight"?.7:1);
  const paragraphAfter=c.v.look.paragraphSpacing===undefined?undefined:c.v.look.paragraphSpacing*.75;
  const size = Math.round(c.v.look.size * 0.82 * 2) / 2; // px → pt
  const center = c.v.template === "classic" || c.v.template === "cas";
  const blocks: Block[] = [
    { kind: "p", align: center ? "center" : "left", after: 2, runs: [{ text: h.name, bold: true, size: size * 2 }] },
    { kind: "p", align: center ? "center" : "left", after: 0, runs: [{ text: h.role, color: c.v.template === "modern" || c.v.template === "compact" ? accent : "5F594F" }] },
    { kind: "p", align: center ? "center" : "left", after: 10, runs: [{ text: h.contact, size: size - 1, color: "5F594F" }] },
  ];
  const highlights=(c.v.highlights??[]).filter(h=>h.value.trim()&&h.label.trim()).slice(0,8);
  if(highlights.length) blocks.push({kind:"p",align:center?"center":"left",before:5,after:5,rule:"E7E1D4",runs:highlights.flatMap((h,n)=>[{text:(n?"  |  ":"")+h.value+" ",bold:true,color:accent},{text:h.label,color:"5F594F",size:size-1}])});
  sectionsOf(c).forEach((s,index) => {
    if(index && c.v.pageBreaks?.includes(s.key)) blocks.push({kind:"pageBreak"});
    const style=c.v.look.ats?undefined:c.v.sectionStyles?.[s.key];
    blocks.push({ kind: "p", before: 8*(c.v.look.sectionSpacing===undefined?1:density), after:4*(c.v.look.sectionSpacing===undefined?1:density), keepNext: true, rule: style?.rule===false?undefined:"E7E1D4", shading:style?.background, runs: [{ text: s.title, bold: true, caps: !style && c.v.template !== "modern" && c.v.template !== "cas", color: style?.color??accent, size: style?.size!==undefined?size*style.size:size-0.5 }] });
    if (s.key === "summary" || isCustomSection(s.key)) {
      blocks.push(...richDocx(s.key==="summary"?c.v.summary:sectionContent(c.v,s.key), {}, "both").map(b=>b.kind==="p"&&paragraphAfter!==undefined?{...b,after:paragraphAfter}:b));
      return;
    }
    if (s.key === "skills") {
      s.items.forEach((i) => blocks.push({ kind: "p", after: 2, runs: [{ text: `${i.title}: `, bold: true }, { text: (i.tags ?? []).join(", ") }] }));
      if (c.v.extra.length) blocks.push({ kind: "p", after: 2, runs: [{ text: "Also: ", bold: true }, { text: c.v.extra.join(", ") }] });
      return;
    }
    if (s.key === "languages") {
      blocks.push({ kind: "p", runs: [{ text: s.items.map((i) => `${i.title} (${i.sub?.toLowerCase()})`).join(" · ") }] });
      return;
    }
    s.items.forEach((i) => {
      const external=safeCvLink(c.v.entryLinks?.[i.id]);
      const runs: Run[] = [{ text: lineText(c, i),bold:!isPaper(i) }, { text: `\t${i.year}`, color: "8A8378",size:size-1 }];
      blocks.push({ kind: "p", tabRight: true, before: 4, keepNext: !!((i.sub && !isPaper(i)) || (c.v.look.dois && i.doi) || (c.v.look.checks && i.check) || external || detailsOf(c,i)), after: i.sub && !isPaper(i) ? 0 : 3, runs });
      const extra: Run[] = [];
      if (i.sub && !isPaper(i)) extra.push({ text: i.sub, color: "5F594F", size: size - 1 });
      if(external)extra.push({text:`${extra.length?"  ":""}${i.section==="certifications"?"View certificate":i.section==="projects"?"View project":"View source"}`,link:external,underline:true,size:size-1});
      if (c.v.look.dois && i.doi) extra.push({ text: `${extra.length ? "  " : ""}doi:${i.doi}`, link: doiHref(i.doi), size: size - 1.5 });
      if (c.v.look.checks && i.check) extra.push({ text: `${extra.length ? "  " : ""}check ${i.check}`, link: checkHref(i.check), color: "2F6B3A", size: size - 1.5 });
      if (extra.length) blocks.push({ kind: "p", keepNext: !!detailsOf(c,i), after: 4, runs: extra });
      const d = detailsOf(c, i);
      if (d) blocks.push(...richDocx(d, { size: size - 0.5, color: "3D3A34" }).map(b=>b.kind==="p"&&paragraphAfter!==undefined?{...b,after:paragraphAfter}:b));
    });
  });
  if (c.v.look.checks) blocks.push({ kind: "p", before: 10, align: "center", runs: [{ text: "Lines marked “check” open a live record at ScholarVault.", size: size - 2, color: "8A8378" }] });
  const fonts={sans:"Calibri",serif:"Cambria",arial:"Arial",georgia:"Georgia",times:"Times New Roman"};
  const blob = docx({ portrait: c.v.look.ats?undefined:c.portrait, title: `${h.name}, CV`, font: fonts[c.v.look.font], size, marginMm:cvMarginMm(c.v), lineHeight:c.v.look.lineHeight, letterSpacing:c.v.look.letterSpacing, wordSpacing:c.v.look.wordSpacing, blocks });
  return new File([blob], `${slugName(`${h.name} cv ${c.v.purpose}`)}.docx`, {type:DOCX_TYPE});
}

/* ── LaTeX ────────────────────────────────────────────────── */

const tex = (s: string) =>
  s
    .replace(/\\/g, "\\textbackslash{}")
    .replace(/([&%$#_{}])/g, "\\$1")
    .replace(/~/g, "\\textasciitilde{}")
    .replace(/\^/g, "\\textasciicircum{}")
    .replace(/₹/g, "Rs.~")
    .replace(/[“”]/g, '"')
    .replace(/–/g, "--")
    .replace(/·/g, "\\textperiodcentered{}");

/** Rich text as LaTeX: \textbf, \emph, \underline, \href; lists as itemize and enumerate. */
function richTex(value: string) {
  const runs = (rs: RichRun[]) =>
    rs
      .map((r) => {
        let t = tex(r.text).replace(/\n/g, "\\\\ ");
        if (r.bold) t = `\\textbf{${t}}`;
        if (r.italic) t = `\\emph{${t}}`;
        if (r.underline) t = `\\underline{${t}}`;
        if (r.link) t = `\\href{${r.link.replace(/([%#\\{}])/g, "\\$1")}}{${t}}`;
        return t;
      })
      .join("");
  return parseRich(value)
    .map((b) => {
      if (b.kind === "p") return `${runs(b.runs)}\\par`;
      const env = b.kind === "ul" ? "itemize" : "enumerate";
      return [`\\begin{${env}}\\setlength{\\itemsep}{0pt}\\setlength{\\parskip}{0pt}`, ...b.items.map((it) => `  \\item ${runs(it)}`), `\\end{${env}}`].join("\n");
    })
    .join("\n");
}

export function cvLatex(c: Ctx) {
  const h = head(c);
  const color = c.v.look.accent.replace("#", "").toUpperCase();
  const out: string[] = [
    "% Generated by ScholarVault. Compiles with pdflatex or on Overleaf.",
    "\\documentclass[11pt,a4paper]{article}",
    "\\usepackage[margin=17mm]{geometry}",
    "\\usepackage[T1]{fontenc}",
    c.v.look.font === "serif" ? "\\usepackage{lmodern}" : "\\usepackage[scaled]{helvet}\\renewcommand{\\familydefault}{\\sfdefault}",
    "\\usepackage{xcolor}",
    "\\usepackage{titlesec}",
    "\\usepackage{tabularx}",
    "\\usepackage[hidelinks]{hyperref}",
    `\\definecolor{accent}{HTML}{${color}}`,
    "\\pagestyle{plain}",
    "\\setlength{\\parindent}{0pt}",
    "\\titleformat{\\section}{\\color{accent}\\small\\bfseries\\MakeUppercase}{}{0pt}{}[\\vspace{-0.6ex}\\rule{\\linewidth}{0.3pt}]",
    "\\titlespacing*{\\section}{0pt}{2.2ex}{1ex}",
    "\\newcommand{\\entry}[3]{\\noindent\\begin{tabularx}{\\linewidth}{@{}X r@{}}#1 & \\textcolor{gray}{#2}\\\\\\end{tabularx}\\par\\if\\relax\\detokenize{#3}\\relax\\else{\\small\\textcolor{gray}{#3}}\\par\\fi\\vspace{0.6ex}}",
    "\\begin{document}",
    "\\begin{center}",
    `{\\LARGE\\bfseries ${tex(h.name)}}\\\\[0.8ex]`,
    `${tex(h.role)}\\\\`,
    `{\\small ${tex(h.contact)}}`,
    "\\end{center}",
  ];
  const highlights=(c.v.highlights??[]).filter(h=>h.value.trim()&&h.label.trim()).slice(0,8);
  if(highlights.length) out.push(highlights.map(h=>`\\textbf{${tex(h.value)}} ${tex(h.label)}`).join(" \\quad ")+"\\par","");
  sectionsOf(c).forEach((s,index) => {
    if(index && c.v.pageBreaks?.includes(s.key)) out.push("\\newpage");
    out.push(`\\section*{${tex(s.title)}}`);
    if (s.key === "summary" || isCustomSection(s.key)) return out.push(richTex(s.key==="summary"?c.v.summary:sectionContent(c.v,s.key)), "");
    if (s.key === "skills") {
      s.items.forEach((i) => out.push(`\\textbf{${tex(i.title)}:} ${tex((i.tags ?? []).join(", "))}\\par`));
      if (c.v.extra.length) out.push(`\\textbf{Also:} ${tex(c.v.extra.join(", "))}\\par`);
      return;
    }
    if (s.key === "languages") return out.push(tex(s.items.map((i) => `${i.title} (${i.sub?.toLowerCase()})`).join(" · ")) + "\\par");
    s.items.forEach((i) => {
      const extra = [
        !isPaper(i) && i.sub ? tex(i.sub) : "",
        safeCvLink(c.v.entryLinks?.[i.id]) ? `\\href{${safeCvLink(c.v.entryLinks?.[i.id])!.replace(/([%#\\{}])/g,"\\$1")}}{View source}` : "",
        c.v.look.dois && i.doi ? `\\href{${doiHref(i.doi)}}{doi:${tex(i.doi)}}` : "",
        c.v.look.checks && i.check ? `\\href{${checkHref(i.check)}}{check ${tex(i.check)}}` : "",
      ]
        .filter(Boolean)
        .join(" \\quad ");
      out.push(`\\entry{${tex(lineText(c, i))}}{${tex(i.year)}}{${extra}}`);
      const d = detailsOf(c, i);
      if (d) out.push(`{\\small ${richTex(d)}}`, "\\vspace{0.6ex}");
    });
  });
  out.push("\\end{document}", "");
  saveFile(`${slugName(`${h.name} cv ${c.v.purpose}`)}.tex`, out.join("\n"), "application/x-tex;charset=utf-8");
}

/* ── BibTeX: your papers, for a publication list elsewhere ── */

export function cvBibtex(c: Ctx) {
  const h = head(c);
  const papers = visibleItems(c.v, c.items).filter((i) => i.section === "journals" || i.section === "conferences");
  const bib = papers
    .map((i) => {
      const w = WORKS.find((x) => x.id === i.id);
      const key = `${h.name.split(/\s+/)[0].toLowerCase()}${i.year}${i.title.split(/\s+/)[0].toLowerCase().replace(/[^a-z]/g, "")}`;
      const journal = w?.kind === "journal";
      return [
        `@${journal ? "article" : "inproceedings"}{${key},`,
        `  title = {${i.title.replace(/ \(accepted\)$/, "")}},`,
        `  author = {${h.name}${w && w.authors > 1 ? " and others" : ""}},`,
        `  ${journal ? "journal" : "booktitle"} = {${i.sub ?? ""}},`,
        `  year = {${i.year}},`,
        i.doi ? `  doi = {${i.doi}},` : "",
        i.check ? `  note = {Certificate ${i.check}, ${checkHref(i.check)}},` : "",
        "}",
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n\n");
  saveFile(`${slugName(`${h.name} publications`)}.bib`, `% ${papers.length} entries from ScholarVault. Co-authors show as "others": add them before you publish this list.\n\n${bib}\n`, "application/x-bibtex;charset=utf-8");
}

/* ── Plain text ───────────────────────────────────────────── */

export function cvPlainText(c: Ctx) {
  const h = head(c);
  const lines = [h.name, h.role, h.contact, ""];
  (c.v.highlights??[]).filter(h=>h.value.trim()&&h.label.trim()).slice(0,8).forEach(h=>lines.push(`${h.value} — ${h.label}`));
  if(c.v.highlights?.length) lines.push("");
  sectionsOf(c).forEach((s) => {
    lines.push(s.title.toUpperCase());
    if (s.key === "summary" || isCustomSection(s.key)) lines.push(richPlain(s.key==="summary"?c.v.summary:sectionContent(c.v,s.key)));
    else if (s.key === "skills") s.items.forEach((i) => lines.push(`${i.title}: ${(i.tags ?? []).join(", ")}`));
    else if (s.key === "languages") lines.push(s.items.map((i) => `${i.title} (${i.sub?.toLowerCase()})`).join(", "));
    else s.items.forEach((i) => lines.push(`${i.year ? `${i.year}  ` : ""}${lineText(c, i)}${!isPaper(i) && i.sub ? ` - ${i.sub}` : ""}${i.doi && c.v.look.dois ? ` doi:${i.doi}` : ""}${safeCvLink(c.v.entryLinks?.[i.id]) ? " "+safeCvLink(c.v.entryLinks?.[i.id]) : ""}${detailsOf(c, i) ? `\n${richPlain(detailsOf(c, i)).replace(/^/gm, "    ")}` : ""}`));
    lines.push("");
  });
  return lines.join("\n");
}
export function cvTxt(c: Ctx) {
  saveFile(`${slugName(`${head(c).name} cv ${c.v.purpose}`)}.txt`, cvPlainText(c));
}

/* ── Backup ───────────────────────────────────────────────── */

export function cvBackup(s: CvState, library: import("./Studio").Library) {
  saveFile(`scholarvault-cv-backup.json`, JSON.stringify({ app: "ScholarVault CV", saved: new Date().toISOString(), master: s.master, versions: s.versions, active: s.active, library: { entries: library.entries, photos: Object.fromEntries(s.versions.filter(v => library.photos[v.id]).map(v => [v.id,library.photos[v.id]])) } }, null, 2), "application/json");
}
