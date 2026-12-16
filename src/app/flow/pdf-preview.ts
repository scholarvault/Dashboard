/**
 * The first page of an issued certificate PDF as an image, at its own shape (12 Dec 2026). Issued certificates come
 * portrait and landscape (SVRIAS 2026: 21 landscape, 2 portrait), so nothing here assumes A4 upright.
 */
const cache = new Map<string, Promise<{ url: string; landscape: boolean }>>();

export function pdfPreview(key: string, load: () => Promise<ArrayBuffer>, width = 1400): Promise<{ url: string; landscape: boolean }> {
  if (!cache.has(key)) {
    const p = (async () => {
      const pdfjs = await import("pdfjs-dist");
      const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      const doc = await pdfjs.getDocument({ data: new Uint8Array(await load()) }).promise;
      const page = await doc.getPage(1);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: width / Math.max(base.width, base.height) });
      const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(viewport.width), height: Math.round(viewport.height) });
      await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport }).promise;
      return { url: canvas.toDataURL("image/jpeg", 0.9), landscape: base.width > base.height };
    })();
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return cache.get(key)!;
}
