/** Small helpers for the sample's files: a one-page PDF built by hand, fingerprints, and opening or saving a file. */

const ascii = (s: string) => s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—·]/g, "-").replace(/[^\x20-\x7e]/g, "?").replace(/([()\\])/g, "\\$1");

/** Wraps a paragraph to lines of about `width` characters. */
export function wrap(text: string, width = 84): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    if ((line + " " + word).trim().length > width) {
      out.push(line);
      line = word;
    } else line = (line + " " + word).trim();
  }
  if (line) out.push(line);
  return out;
}

/** A one-page A4 PDF of plain lines. The same lines give the same bytes. */
export function pdfFromLines(lines: string[]): Uint8Array {
  const text = `BT /F1 11 Tf 56 780 Td 16 TL ${lines.map((l) => `(${ascii(l)}) Tj T*`).join(" ")} ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

export async function sha256(data: ArrayBuffer | Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", data as BufferSource);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Opens a file in a new tab ("view") or saves it ("download"). */
export function openFile(source: string | Uint8Array, name: string, mode: "view" | "download", type = "application/pdf") {
  const url = typeof source === "string" ? source : URL.createObjectURL(new Blob([source as BlobPart], { type }));
  const a = document.createElement("a");
  a.href = url;
  if (mode === "view") {
    a.target = "_blank";
    a.rel = "noopener";
  } else a.download = name;
  a.click();
  if (typeof source !== "string") setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export const bytes = (n: number) => (n >= 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
export const shortSha = (sha: string) => `${sha.slice(0, 6)}…${sha.slice(-4)}`;
