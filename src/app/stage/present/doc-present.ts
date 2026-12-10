/**
 * Present a file from a phone: PDF, PowerPoint, Word or photos.
 *
 * Phone browsers can't share their screen (no getDisplayMedia on iPhone; on Android it exists
 * but always fails), so a speaker on a phone had no way to present. Here the file is drawn,
 * page by page, onto a canvas, and the canvas's video is handed to the call as if it were a
 * shared screen: the kit asks navigator.mediaDevices.getDisplayMedia for a stream, and for that
 * one call we answer with ours. To everyone else it is an ordinary presentation, so pinning, the
 * stack, side by side and a host's Stop all work as they do for a screen.
 *
 * Everything is read on the phone: nothing is uploaded. PDF uses Mozilla's pdf.js; PowerPoint
 * PptxViewJS (draws slides on a canvas); Word docx-preview (lays the document out as HTML), then
 * html-to-image to turn each page into a picture. The libraries load only when someone presents.
 * Old .ppt and .doc files can't be read in a browser: the sheet asks for .pptx, .docx or PDF.
 */
import { useEffect, useState } from "react";
import type { useRealtimeKitClient } from "@cloudflare/realtimekit-react";

type Meeting = NonNullable<ReturnType<typeof useRealtimeKitClient>[0]>;

export type DocKind = "pdf" | "pptx" | "docx" | "image";

/** A file, as numbered pages that can each be drawn onto a canvas. */
type Deck = {
  count: number;
  /** Draws page i (0-based) to fit inside w by h on ctx, centred. */
  draw: (i: number, ctx: CanvasRenderingContext2D, w: number, h: number) => Promise<void>;
  destroy?: () => void;
};

export type DocShow = {
  status: "idle" | "loading" | "presenting";
  name: string;
  kind: DocKind | null;
  page: number;
  count: number;
  error: string;
};

const IDLE: DocShow = { status: "idle", name: "", kind: null, page: 0, count: 0, error: "" };

/** The video the audience sees: 16:9 at 1080p, so slides fill it and pages sit on a dark ground. */
const W = 1920;
const H = 1080;
const GROUND = "#1B1A17";

/* ------------------------------------------------------------------ store */

let state: DocShow = IDLE;
const listeners = new Set<(s: DocShow) => void>();
const set = (patch: Partial<DocShow>) => {
  state = { ...state, ...patch };
  listeners.forEach((f) => f(state));
};

export function useDocShow() {
  const [s, setS] = useState(state);
  useEffect(() => {
    listeners.add(setS);
    setS(state);
    return () => void listeners.delete(setS);
  }, []);
  return s;
}

/* ------------------------------------------------------------- capability */

/**
 * Whether this device can really share its screen. Phones and tablets can't, even where the
 * browser has the function (Android Chrome rejects every call), so they present a file instead.
 */
export function canShareScreen() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  const uaMobile = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData?.mobile;
  // iPadOS reports itself as a Mac; a Mac has no touch points.
  const iPad = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  const mobile = uaMobile ?? (/Android|iPhone|iPad|iPod|Mobile/i.test(ua) || iPad);
  return !!navigator.mediaDevices && "getDisplayMedia" in navigator.mediaDevices && !mobile && !iPad;
}

/** What a file is, from its name and type; null for anything we can't present. */
export function kindOf(file: File): DocKind | "old" | null {
  const n = file.name.toLowerCase();
  if (n.endsWith(".pdf") || file.type === "application/pdf") return "pdf";
  if (n.endsWith(".pptx") || n.endsWith(".ppsx")) return "pptx";
  if (n.endsWith(".docx")) return "docx";
  if (n.endsWith(".ppt") || n.endsWith(".pps") || n.endsWith(".doc")) return "old";
  if (file.type.startsWith("image/")) return "image";
  return null;
}

/* ---------------------------------------------------------------- readers */

/** Draws src to fit inside w by h on ctx, centred, over the dark ground. */
function fit(ctx: CanvasRenderingContext2D, src: CanvasImageSource & { width: number; height: number }, w: number, h: number) {
  ctx.fillStyle = GROUND;
  ctx.fillRect(0, 0, w, h);
  const s = Math.min(w / src.width, h / src.height);
  const dw = Math.round(src.width * s);
  const dh = Math.round(src.height * s);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, Math.round((w - dw) / 2), Math.round((h - dh) / 2), dw, dh);
}

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};

async function readPdf(file: File): Promise<Deck> {
  const pdfjs = await import("pdfjs-dist");
  const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const cache = new Map<number, HTMLCanvasElement>();
  return {
    count: doc.numPages,
    async draw(i, ctx, w, h) {
      let c = cache.get(i);
      if (!c) {
        const page = await doc.getPage(i + 1);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: Math.min(w / base.width, h / base.height) });
        c = canvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
        const g = c.getContext("2d")!;
        g.fillStyle = "#fff";
        g.fillRect(0, 0, c.width, c.height);
        await page.render({ canvas: c, canvasContext: g, viewport }).promise;
        cache.set(i, c);
        if (cache.size > 6) cache.delete(cache.keys().next().value!);
      }
      fit(ctx, c, w, h);
    },
    destroy: () => void doc.loadingTask.destroy(),
  };
}

async function readPptx(file: File): Promise<Deck> {
  const { PPTXViewer } = await import("pptxviewjs");
  const c = canvas(W, H);
  const viewer = new PPTXViewer({ canvas: c, slideSizeMode: "fit", backgroundColor: GROUND });
  await viewer.loadFile(await file.arrayBuffer());
  return {
    count: viewer.getSlideCount(),
    async draw(i, ctx, w, h) {
      await viewer.renderSlide(i, c, { quality: "high" });
      fit(ctx, c, w, h);
    },
    destroy: () => viewer.destroy(),
  };
}

/**
 * Word lays out as one long flow, broken only where the document breaks a page or section, so
 * each section is cut into page-sized pieces (its own page height, from docx-preview).
 */
async function readDocx(file: File): Promise<Deck> {
  const [{ renderAsync }, { toCanvas }] = await Promise.all([import("docx-preview"), import("html-to-image")]);
  const host = document.createElement("div");
  // Laid out off screen, at its real width, so pages measure true.
  host.style.cssText = "position:fixed;left:-20000px;top:0;width:1000px;pointer-events:none";
  document.body.append(host);
  await renderAsync(file, host, undefined, { inWrapper: true, breakPages: true, ignoreLastRenderedPageBreak: false, renderHeaders: true, renderFooters: true });
  const sections = [...host.querySelectorAll<HTMLElement>("section.docx")];
  if (!sections.length) throw new Error("empty");
  // One entry per screen page: which section, and how far down it.
  const pages: { section: HTMLElement; top: number; height: number }[] = [];
  for (const section of sections) {
    const width = section.offsetWidth;
    const pageH = parseFloat(section.style.minHeight) || width * 1.294;
    const total = Math.max(section.scrollHeight, pageH);
    for (let top = 0; top < total - 4; top += pageH) pages.push({ section, top, height: pageH });
  }
  const shots = new Map<HTMLElement, Promise<HTMLCanvasElement>>();
  const shot = (s: HTMLElement) => {
    if (!shots.has(s)) shots.set(s, toCanvas(s, { pixelRatio: 2, backgroundColor: "#fff", skipFonts: true }));
    return shots.get(s)!;
  };
  return {
    count: pages.length,
    async draw(i, ctx, w, h) {
      const p = pages[i];
      const full = await shot(p.section);
      const scale = full.width / p.section.offsetWidth;
      const c = canvas(full.width, Math.round(p.height * scale));
      const g = c.getContext("2d")!;
      g.fillStyle = "#fff";
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(full, 0, -Math.round(p.top * scale));
      fit(ctx, c, w, h);
    },
    destroy: () => host.remove(),
  };
}

async function readImages(files: File[]): Promise<Deck> {
  const bitmaps = await Promise.all(files.map((f) => createImageBitmap(f)));
  return {
    count: bitmaps.length,
    async draw(i, ctx, w, h) {
      fit(ctx, bitmaps[i], w, h);
    },
    destroy: () => bitmaps.forEach((b) => b.close()),
  };
}

/* ---------------------------------------------------------------- session */

let deck: Deck | null = null;
let out: HTMLCanvasElement | null = null;
let shown: HTMLCanvasElement | null = null;
let tick: ReturnType<typeof setInterval> | null = null;
let unlisten: (() => void) | null = null;
let drawing = Promise.resolve();

/** Shows page i: drawn off to the side, then copied to the outgoing canvas in one go. */
function show(i: number) {
  drawing = drawing.then(async () => {
    if (!deck || !out) return;
    const next = shown ?? canvas(W, H);
    const g = next.getContext("2d")!;
    try {
      await deck.draw(i, g, W, H);
    } catch {
      // One page that won't draw shouldn't stop the rest: say so on screen, move on.
      g.fillStyle = GROUND;
      g.fillRect(0, 0, W, H);
      g.fillStyle = "#B5AFA3";
      g.font = "500 40px Inter, system-ui, sans-serif";
      g.textAlign = "center";
      g.fillText(`Page ${i + 1} couldn't be shown`, W / 2, H / 2);
    }
    shown = next;
    out.getContext("2d")!.drawImage(next, 0, 0);
    set({ page: i });
  });
  return drawing;
}

function cleanUp() {
  if (tick) clearInterval(tick);
  tick = null;
  unlisten?.();
  unlisten = null;
  deck?.destroy?.();
  deck = null;
  out = null;
  shown = null;
}

const ERRORS: Record<string, string> = {
  old: "This is an older Office file. Save it as .pptx or .docx (or PDF), then try again.",
  none: "That file can't be presented. Choose a PDF, PowerPoint (.pptx), Word (.docx) or photos.",
  many: "Choose one PDF, PowerPoint or Word file at a time. Several files work for photos.",
  empty: "That file has no pages to show.",
  read: "That file couldn't be opened. If it's protected or damaged, try saving it as PDF.",
  share: "Presenting didn't start. Check that you're on stage, then try again.",
};

/**
 * Opens the file(s) and presents them. If you're already presenting a file, the new one simply
 * takes its place on the same video: no new share, nothing flickers for the audience.
 */
export async function presentFiles(meeting: Meeting, files: File[]): Promise<boolean> {
  if (!files.length) return false;
  const kinds = files.map(kindOf);
  const kind = kinds[0];
  const images = kinds.every((k) => k === "image");
  const fail = (patch: Partial<DocShow>) => (set(patch), false);
  if (kinds.includes("old")) return fail({ error: ERRORS.old });
  if (files.length > 1 && !images) return fail({ error: ERRORS.many });
  if (!kind || kind === "old") return fail({ error: ERRORS.none });
  const name = images && files.length > 1 ? `${files.length} photos` : files[0].name;
  set({ status: state.status === "presenting" ? "presenting" : "loading", error: "" });

  let next: Deck;
  try {
    next = kind === "pdf" ? await readPdf(files[0]) : kind === "pptx" ? await readPptx(files[0]) : kind === "docx" ? await readDocx(files[0]) : await readImages(files);
    if (!next.count) throw new Error("empty");
  } catch (e) {
    return fail({ status: state.status === "presenting" ? "presenting" : "idle", error: e instanceof Error && e.message === "empty" ? ERRORS.empty : ERRORS.read });
  }

  const swapping = state.status === "presenting" && !!out;
  const old = deck;
  deck = next;
  set({ name, kind, count: next.count, page: 0 });
  if (swapping) {
    old?.destroy?.();
    await show(0);
    return true;
  }

  out = canvas(W, H);
  await show(0);
  // Static pages still need fresh frames now and then, so someone who joins late (or whose
  // connection asks for a full frame) gets a picture straight away.
  tick = setInterval(() => out && shown && out.getContext("2d")!.drawImage(shown, 0, 0), 500);
  const stream = out.captureStream(15);
  // Pages are text: keep them sharp and let the frame rate give way when the connection is thin.
  const track = stream.getVideoTracks()[0];
  if (track) track.contentHint = "detail";

  // The kit reads this one function; it may be missing (iPhone) or a stub that always fails.
  const md = navigator.mediaDevices as Omit<MediaDevices, "getDisplayMedia"> & { getDisplayMedia?: (o?: DisplayMediaStreamOptions) => Promise<MediaStream> };
  const own = Object.prototype.hasOwnProperty.call(md, "getDisplayMedia");
  const before = md.getDisplayMedia;
  md.getDisplayMedia = async () => stream;
  try {
    await meeting.self.enableScreenShare();
    if (!meeting.self.screenShareEnabled) throw new Error("share");
  } catch {
    stream.getTracks().forEach((t) => t.stop());
    cleanUp();
    return fail({ ...IDLE, error: ERRORS.share });
  } finally {
    if (own) md.getDisplayMedia = before;
    else delete md.getDisplayMedia;
  }

  const ended = ({ screenShareEnabled }: { screenShareEnabled: boolean }) => {
    if (screenShareEnabled) return;
    stream.getTracks().forEach((t) => t.stop());
    cleanUp();
    set(IDLE);
  };
  meeting.self.on("screenShareUpdate", ended);
  unlisten = () => void meeting.self.removeListener("screenShareUpdate", ended);
  set({ status: "presenting" });
  return true;
}

export const goToPage = (i: number) => {
  if (!deck || state.status !== "presenting") return;
  const p = Math.max(0, Math.min(deck.count - 1, i));
  if (p !== state.page) void show(p);
};
export const nextPage = () => goToPage(state.page + 1);
export const prevPage = () => goToPage(state.page - 1);
export const clearDocError = () => set({ error: "" });
