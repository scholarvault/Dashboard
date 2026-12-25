/**
 * A Word (.docx) writer for documents made of paragraphs: CVs and
 * manuscripts. Real OOXML, A4, with the document's font, sizes, links, rules
 * under headings, right-aligned dates (a right tab stop) and one or two
 * columns. Opens in Word, Google Docs and LibreOffice.
 */
import { zip } from "./zip";

export type Run = { text: string; bold?: boolean; italic?: boolean; size?: number; color?: string; link?: string; caps?: boolean; underline?: boolean };
export type Block =
  | {
      kind: "p";
      runs: Run[];
      align?: "left" | "center" | "right" | "both";
      /** Points. */
      before?: number;
      after?: number;
      /** A thin line under the paragraph, as under a section heading. */
      rule?: string;
      shading?: string;
      /** Optional native line spacing multiplier. */
      lineHeight?: number;
      /** A tab stop at the right margin: put "\t" in a run to push what follows right. */
      tabRight?: boolean;
      /** Hanging indent in mm, for numbered references. */
      hanging?: number;
      keepNext?: boolean;
    }
  | { kind: "pageBreak" }
  /** Ends a section above, laid out in `cols` columns; what follows continues on the same page. */
  | { kind: "sectionEnd"; cols: 1 | 2 };

export type DocOptions = { portrait?: { image: string; radius: number }; title: string; font: string; size: number; marginMm: number; lineHeight?:number; letterSpacing?:number; wordSpacing?:number; cols?: 1 | 2; blocks: Block[] };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const twip = (mm: number) => Math.round(mm * 56.6929);
const A4 = { w: 11906, h: 16838 };

export function docx(o: DocOptions): Blob {
  const links: string[] = [];
  const margin = twip(o.marginMm);
  const textWidth = A4.w - 2 * margin;

  const runXml = (r: Run,space?:number) => {
    // Schema order inside w:rPr: b, i, caps, color, sz, u.
    const pr = [
      r.bold && "<w:b/>",
      r.italic && "<w:i/>",
      r.caps && "<w:caps/>",
      (r.color || r.link) && `<w:color w:val="${(r.color ?? "1F4E79").replace("#", "")}"/>`,
      space!==undefined && `<w:spacing w:val="${Math.round(space*15)}"/>`,
      r.size && `<w:sz w:val="${Math.round(r.size * 2)}"/><w:szCs w:val="${Math.round(r.size * 2)}"/>`,
      r.underline && `<w:u w:val="single"/>`,
    ]
      .filter(Boolean)
      .join("");
    const pieces = r.text.split("\t");
    const body = pieces.map((t, i) => `${i ? "<w:tab/>" : ""}<w:t xml:space="preserve">${esc(t)}</w:t>`).join("");
    const run = `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ""}${body}</w:r>`;
    if (!r.link) return run;
    links.push(r.link);
    return `<w:hyperlink r:id="rLink${links.length}">${run}</w:hyperlink>`;
  };

  const styledRuns = (r:Run) => {
    if(o.wordSpacing===undefined && o.letterSpacing===undefined)return runXml(r);
    return r.text.split(/( +)/).filter(Boolean).map(text=>runXml({...r,text},(o.letterSpacing??0)+(/^ +$/.test(text)?o.wordSpacing??0:0))).join("");
  };
  const sect = (cols: 1 | 2, continuous: boolean) =>
    `<w:sectPr>${continuous ? '<w:type w:val="continuous"/>' : ""}<w:pgSz w:w="${A4.w}" w:h="${A4.h}"/><w:pgMar w:top="${margin}" w:right="${margin}" w:bottom="${margin}" w:left="${margin}" w:header="420" w:footer="420" w:gutter="0"/><w:cols w:num="${cols}" w:space="425"/></w:sectPr>`;

  const body = o.blocks
    .map((b) => {
      if (b.kind === "pageBreak") return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
      if (b.kind === "sectionEnd") return `<w:p><w:pPr>${sect(b.cols, true)}</w:pPr></w:p>`;
      const ppr = [
        b.keepNext && "<w:keepNext/>",
        b.rule && `<w:pBdr><w:bottom w:val="single" w:sz="4" w:space="1" w:color="${b.rule.replace("#", "")}"/></w:pBdr>`,
        b.shading && `<w:shd w:val="clear" w:color="auto" w:fill="${b.shading.replace("#","")}"/>`,
        b.tabRight && `<w:tabs><w:tab w:val="right" w:pos="${textWidth}"/></w:tabs>`,
        `<w:spacing w:before="${Math.round((b.before ?? 0) * 20)}" w:after="${Math.round((b.after ?? 4) * 20)}"${(b.lineHeight??o.lineHeight)!==undefined?` w:line="${Math.round((b.lineHeight??o.lineHeight??1.1)*240)}" w:lineRule="auto"`:""}/>`,
        b.hanging && `<w:ind w:left="${twip(b.hanging)}" w:hanging="${twip(b.hanging)}"/>`,
        b.align && `<w:jc w:val="${b.align}"/>`,
      ]
        .filter(Boolean)
        .join("");
      return `<w:p><w:pPr>${ppr}</w:pPr>${b.runs.map(styledRuns).join("")}</w:p>`;
    })
    .join("");

  const photo = o.portrait?.image.match(/^data:image\/jpeg;base64,([a-zA-Z0-9+/=]+)$/)?.[1];
  const shape = o.portrait?.radius === 50 ? "ellipse" : o.portrait?.radius ? "roundRect" : "rect";
  const portrait = photo ? `<w:p><w:pPr><w:keepNext/><w:jc w:val="center"/></w:pPr><w:r><w:drawing>
<wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
<wp:extent cx="720000" cy="720000"/><wp:docPr id="1" name="Portrait"/>
<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="1" name="Portrait"/><pic:cNvPicPr/></pic:nvPicPr>
<pic:blipFill><a:blip r:embed="rPortrait"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="720000" cy="720000"/></a:xfrm><a:prstGeom prst="${shape}"><a:avLst/></a:prstGeom></pic:spPr>
</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>` : "";

  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${portrait}${body}${sect(o.cols ?? 1, false)}</w:body></w:document>`;

  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${esc(o.font)}" w:hAnsi="${esc(o.font)}" w:cs="${esc(o.font)}" w:eastAsia="${esc(o.font)}"/><w:sz w:val="${o.size * 2}"/><w:szCs w:val="${o.size * 2}"/><w:color w:val="1F1D1A"/><w:lang w:val="en-IN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`;

  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${photo ? '<Relationship Id="rPortrait" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/portrait.jpg"/>' : ""}<Relationship Id="rStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${links
    .map((l, i) => `<Relationship Id="rLink${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${esc(l)}" TargetMode="External"/>`)
    .join("")}</Relationships>`;

  return zip([
    ...(photo ? [{ name: "word/media/portrait.jpg", data: Uint8Array.from(atob(photo), c => c.charCodeAt(0)) }] : []),
    {
      name: "[Content_Types].xml",
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    },
    {
      name: "_rels/.rels",
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rDoc" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rCore" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    },
    {
      name: "docProps/core.xml",
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(o.title)}</dc:title><dc:creator>ScholarVault</dc:creator></cp:coreProperties>`,
    },
    { name: "word/document.xml", data: document },
    { name: "word/styles.xml", data: styles },
    { name: "word/_rels/document.xml.rels", data: rels },
  ]);
}

export const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
