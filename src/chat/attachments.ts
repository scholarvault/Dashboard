/**
 * Files attached to a question, read in the browser (Phase A, 11 Dec 2026). The file never leaves the device: only
 * its text goes with the question, capped by the Worker at 30,000 characters across up to three files.
 *
 *   PDF          pdf.js, page by page (drafts, brochures, CFPs, acceptance letters)
 *   DOCX         the document's own XML, via JSZip
 *   TXT MD TEX BIB RIS CSV  as text
 *   images       not read yet: said plainly, with what to attach instead
 */
export type Attached = { id: string; name: string; size: number; kind: string; text: string; pages?: number; error?: string; truncated?: boolean };

export const ATTACH_ACCEPT = ".pdf,.docx,.txt,.md,.tex,.bib,.ris,.csv";
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_CHARS = 30000;

async function readPdf(file: File, lines = false): Promise<{ text: string; pages: number }> {
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data: await file.arrayBuffer() });
  try {
    const doc = await task.promise;
    let text = "";
    for (let i = 1; i <= doc.numPages && text.length < MAX_CHARS; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      if(lines){const {formatCvPdfLines}=await import("@/app/cv/intake");text+=formatCvPdfLines(content.items.filter((it):it is Extract<typeof it,{str:string}>=>"str" in it))+"\n\n";}
      else text += content.items.map((it) => ("str" in it ? it.str : "")).join(" ") + "\n\n";
    }
    return { text, pages: doc.numPages };
  } finally { await task.destroy(); }
}

async function readDocx(file: File): Promise<string> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
  return xml
    .replace(/<\/w:p>/g, "\n")
    .replace(/<w:tab\/>/g, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

export async function readAttachment(file: File, options?: { preserveLines: boolean }): Promise<Attached> {
  const base = { id: `${file.name}-${file.size}-${file.lastModified}`, name: file.name, size: file.size, kind: file.name.split(".").pop()?.toLowerCase() ?? "" };
  if (file.size > MAX_BYTES) return { ...base, text: "", error: "Over 20 MB. Attach a smaller file or the chapter you need." };
  if (/^image\//.test(file.type)) return { ...base, text: "", error: "Images can't be read yet. Attach the PDF, or paste the text." };
  try {
    if (base.kind === "pdf") {
      const { text, pages } = await readPdf(file, options?.preserveLines);
      if (!text.trim()) return { ...base, pages, text: "", error: "No readable text in this PDF. Attach the original document or choose Scan." };
      return { ...base, pages, text: text.slice(0, MAX_CHARS), truncated: text.length >= MAX_CHARS };
    }
    if (!["docx","txt","md","tex","bib","ris","csv"].includes(base.kind)) return { ...base, text: "", error: "Unsupported document. Attach a PDF, Word or text file." };
    const text = base.kind === "docx" ? await readDocx(file) : await file.text();
    if (!text.trim()) return { ...base, text: "", error: "No readable text in this file. Replace it or paste the text." };
    return { ...base, text: text.slice(0, MAX_CHARS), truncated: text.length > MAX_CHARS };
  } catch {
    return { ...base, text: "", error: "This file could not be read." };
  }
}

export const sizeLabel = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
