import { jsPDF } from "jspdf";
import JSZip from "jszip";
import { NOTO_FONTS } from "./fonts/noto";

const MAX = 20 * 1024 * 1024;
const PDF = "application/pdf";
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export class AbstractFileError extends Error {
  constructor(message: string, public status = 422) { super(message); }
}
type Prepared = { name: string; mime: string; bytes: Buffer; extension: "pdf" | "docx" };
/** Bound ZIP expansion and entries before parsing central directory. Reject encrypted and zip64 containers. */
function validateZipDirectory(bytes: Buffer) {
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--)
    if (bytes.readUInt32LE(i) === 0x06054b50 && i + 22 + bytes.readUInt16LE(i + 20) === bytes.length) { eocd = i; break; }
  if (eocd < 0) throw new AbstractFileError("The DOCX archive is incomplete.");
  const count = bytes.readUInt16LE(eocd + 10);
  const start = bytes.readUInt32LE(eocd + 16);
  const size = bytes.readUInt32LE(eocd + 12);
  if (bytes.readUInt16LE(eocd + 4) || bytes.readUInt16LE(eocd + 6) || bytes.readUInt16LE(eocd + 8) !== count ||
      !count || count > 3000 || start + size !== eocd) throw new AbstractFileError("Unsupported DOCX archive.");
  let at = start, total = 0;
  const names = new Set<string>();
  for (let i = 0; i < count; i++) {
    if (at + 46 > eocd || bytes.readUInt32LE(at) !== 0x02014b50) throw new AbstractFileError("Invalid DOCX archive.");
    const flags = bytes.readUInt16LE(at + 8), method = bytes.readUInt16LE(at + 10);
    const compressed = bytes.readUInt32LE(at + 20), expanded = bytes.readUInt32LE(at + 24);
    const length = bytes.readUInt16LE(at + 28), extra = bytes.readUInt16LE(at + 30), comment = bytes.readUInt16LE(at + 32);
    const offset = bytes.readUInt32LE(at + 42);
    const next = at + 46 + length + extra + comment;
    if ((flags & 1) || ![0, 8].includes(method) || next > eocd || compressed > bytes.length ||
        offset + 30 > start || bytes.readUInt32LE(offset) !== 0x04034b50 || expanded > MAX || (total += expanded) > 64 * 1024 * 1024) throw new AbstractFileError("Unsupported or oversized DOCX archive.");
    const name = bytes.subarray(at + 46, at + 46 + length).toString("utf8");
    if (!name || names.has(name) || /(?:^|\/)\.\.(?:\/|$)|\\|^\//.test(name) || /vbaProject\.bin$/i.test(name)) throw new AbstractFileError("The DOCX archive contains unsafe content.");
    names.add(name);
    at = next;
  }
  if (at !== eocd || !names.has("[Content_Types].xml") || !names.has("word/document.xml") || !names.has("_rels/.rels")) throw new AbstractFileError("The uploaded archive is not a Word document.");
}
function readZipText(file: JSZip.JSZipObject | null, cap:number): Promise<string> {
  if (!file) return Promise.reject(new Error("missing XML"));
  return new Promise((resolve,reject)=>{
    const chunks: Uint8Array[]=[];
    let size=0;
    const stream=file.nodeStream("nodebuffer");
    stream.on("data",(chunk: Buffer)=>{
      if ((size += chunk.byteLength)>cap) { stream.pause(); reject(new Error("XML too large")); return; }
      chunks.push(chunk);
    }).on("error",reject).on("end",()=>resolve(Buffer.concat(chunks).toString("utf8")));
  });
}
async function validateDocx(bytes: Buffer) {
  validateZipDirectory(bytes);
  try {
    const zip = await JSZip.loadAsync(bytes);
    const types = await readZipText(zip.file("[Content_Types].xml"),256*1024);
    const doc = await readZipText(zip.file("word/document.xml"),4*1024*1024);
    if (!types?.includes("application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml") ||
        !doc || !/\b(?:w:)?document\b/.test(doc) || /<!DOCTYPE|<!ENTITY/i.test(types + doc))
      throw new Error("not Word");
  } catch { throw new AbstractFileError("The uploaded file is not a valid DOCX."); }
}
function fontFor(cluster: string) {
  const cps = [...cluster].map(c => c.codePointAt(0)!);
  return NOTO_FONTS.find(font => cps.every(cp => cp === 0x200c || cp === 0x200d || font.coverage.some(([a,b]) => cp >= a && cp <= b)));
}
/** Preserve Unicode characters via embedded Noto fonts; never replace unknown characters with ?.
 * In scripts outside the bundled fonts, require an original PDF/DOCX instead of losing text.
 */
export function buildAbstractPdf(title: string, abstract: string): Buffer {
  const doc = new jsPDF({unit:"pt",format:"a4",compress:true,putOnlyUsedFonts:true});
  const loaded = new Set<string>();
  const segmenter = new Intl.Segmenter(undefined,{granularity:"grapheme"});
  let x=54,y=60;
  const right=doc.internal.pageSize.getWidth()-54, bottom=doc.internal.pageSize.getHeight()-54;
  const newline = (size:number) => { x=54;y+=size*1.55;if(y>bottom) { doc.addPage(); y=60; } };
  function write(text:string,size:number) {
    doc.setFontSize(size);
    // Whole-word font runs preserve grouping/kerning; wrap before overflowing.
    for (const word of text.replace(/\r\n?/g,"\n").split(/(\n|[^\S\n]+)/).filter(Boolean)) {
      if (word==="\n") { newline(size); continue; }
      if (/^\s+$/.test(word)) { x += size*0.35; continue; }
      const runs: {font:NonNullable<ReturnType<typeof fontFor>>,text:string}[]=[];
      for(const {segment} of segmenter.segment(word)) {
        const font=fontFor(segment);
        if(!font) throw new AbstractFileError("Some characters need a font not available in generated documents. Attach your original PDF or DOCX to preserve the abstract exactly.");
        const last=runs.at(-1);
        if(last?.font.name===font.name) last.text+=segment; else runs.push({font,text:segment});
      }
      for(const {font} of runs) if(!loaded.has(font.name)) {
        doc.addFileToVFS(font.name+".ttf",font.base64); doc.addFont(font.name+".ttf",font.name,"normal"); loaded.add(font.name);
      }
      const width=runs.reduce((n,r)=>{doc.setFont(r.font.name);return n+doc.getTextWidth(r.text);},0);
      if(x+width>right && x>54) newline(size);
      for(const r of runs) {
        doc.setFont(r.font.name);
        if (doc.getTextWidth(r.text)>right-54) {
          for(const {segment} of segmenter.segment(r.text)) {
            const w=doc.getTextWidth(segment);
            if(x+w>right) newline(size);
            doc.text(segment,x,y); x+=w;
          }
        } else { doc.text(r.text,x,y);x+=doc.getTextWidth(r.text); }
      }
    }
    newline(size);
  }
  write(title,16);newline(12);write("Abstract",12);newline(10);write(abstract,11);
  return Buffer.from(doc.output("arraybuffer"));
}

export async function prepareAbstractFile(file: unknown, title: string, abstract: string): Promise<Prepared> {
  if (file === null || file === "") {
    const bytes=buildAbstractPdf(title,abstract);
    return {name:"abstract.pdf",mime:PDF,bytes,extension:"pdf"};
  }
  if (!(file instanceof File)) throw new AbstractFileError("Choose a PDF or DOCX attachment.");
  if (!file.size) throw new AbstractFileError("The attachment is empty.");
  if (file.size > MAX) throw new AbstractFileError("The attachment exceeds 20 MB.",413);
  const bytes=Buffer.from(await file.arrayBuffer());
  if (/\.pdf$/i.test(file.name) && (!file.type || file.type==="application/octet-stream" || file.type===PDF)) {
    if (!bytes.subarray(0,5).equals(Buffer.from("%PDF-")) || bytes.lastIndexOf("%%EOF") < Math.max(0,bytes.length-2048))
      throw new AbstractFileError("The uploaded file is not a valid PDF.");
    return {name:file.name,mime:PDF,bytes,extension:"pdf"};
  }
  if (/\.docx$/i.test(file.name) && (!file.type || file.type==="application/octet-stream" || file.type===DOCX || file.type==="application/zip")) {
    await validateDocx(bytes);
    return {name:file.name,mime:DOCX,bytes,extension:"docx"};
  }
  throw new AbstractFileError("Attach a valid PDF or DOCX.");
}
