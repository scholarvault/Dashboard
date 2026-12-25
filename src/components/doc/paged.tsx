/**
 * Paged documents: real A4 pages, laid out by measuring, for the CV and the
 * manuscript. One source of truth for what the PDF will look like.
 *
 *   blocks     the document as a list of unbreakable pieces (a heading, a
 *              line, a paragraph, a reference). Each can span the page or sit
 *              in a column, keep with the next one, or start a new page.
 *   paginate   every block is measured off-screen at its real width, then
 *              poured into pages (and into two columns when asked).
 *   preview    on a computer: the pages, scaled to fit, with a page count.
 *              On a phone: a small first-page thumbnail; tap it and the
 *              viewer opens full screen, every page at the phone's width,
 *              with zoom and the document's own actions at the bottom.
 *   print      printPages() sends exactly these pages to the browser's print
 *              dialog in a hidden frame, so "Save as PDF" matches the preview.
 */
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { ChevronLeft, Expand, Minus, Plus, X } from "lucide-react";
import { Dialog, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const PAGE_W = 794; // A4 at 96 dpi
export const PAGE_H = 1123;

export type DocBlock = {
  id: string;
  node: ReactNode;
  /** In a two-column document: "full" spans both (title, abstract). Default "col". */
  span?: "full" | "col";
  /** Never leave this at the foot of a page without the block after it (headings). */
  keepNext?: boolean;
  breakBefore?: boolean;
};

export type PageSetup = {
  /** Margin in px at 96 dpi (1 mm ≈ 3.78 px). */
  margin: number;
  cols?: 1 | 2;
  gap?: number;
  font: string;
  /** Base size in px. */
  size: number;
  color?: string;
  lineHeight?: number;
  letterSpacing?: number;
  wordSpacing?: number;
  /** "2 / 3" at the foot of each page. */
  numbers?: boolean;
  footer?: string;
};

type Page = { full: DocBlock[]; cols: [DocBlock[], DocBlock[]] };

/* ── Pagination ───────────────────────────────────────────── */

function paginate(blocks: DocBlock[], heights: Map<string, number>, setup: PageSetup): Page[] {
  const two = setup.cols === 2;
  const content = PAGE_H - 2 * setup.margin - (setup.numbers || setup.footer ? 22 : 0);
  const pages: Page[] = [];
  let cur: Page = { full: [], cols: [[], []] };
  let usedFull = 0;
  const used = [0, 0];
  let col = 0;
  const empty = () => cur.full.length + cur.cols[0].length + cur.cols[1].length === 0;
  const next = () => {
    pages.push(cur);
    cur = { full: [], cols: [[], []] };
    usedFull = 0;
    used[0] = used[1] = 0;
    col = 0;
  };

  blocks.forEach((b, i) => {
    const h = heights.get(b.id) ?? 0;
    const after = b.keepNext && blocks[i + 1] ? (heights.get(blocks[i + 1].id) ?? 0) : 0;
    if (b.breakBefore && !empty()) next();
    const full = !two || b.span === "full";
    if (full) {
      if (two && (cur.cols[0].length || cur.cols[1].length)) next();
      if (usedFull + h + after > content && !empty()) next();
      cur.full.push(b);
      usedFull += h;
      return;
    }
    const avail = content - usedFull;
    if (used[col] + h + after > avail && (used[col] > 0 || col === 1)) {
      if (col === 0) col = 1;
      else next();
      if (col === 1 && used[1] + h + after > avail && used[1] > 0) next();
    }
    cur.cols[col].push(b);
    used[col] += h;
  });
  if (!empty() || pages.length === 0) pages.push(cur);
  return pages;
}

function usePages(blocks: DocBlock[], setup: PageSetup) {
  const full = useRef<HTMLDivElement>(null);
  const colRef = useRef<HTMLDivElement>(null);
  // The layout is kept as ids, so new text in the same places never re-lays the pages.
  const [layout, setLayout] = useState<string>("");
  const sig = useRef("");
  const measure = () => {
    const heights = new Map<string, number>();
    for (const root of [full.current, colRef.current]) {
      root?.querySelectorAll<HTMLElement>(":scope > [data-block]").forEach((el) => {
        const id = el.dataset.block!;
        const wantCol = root === colRef.current;
        const b = blocks.find((x) => x.id === id);
        if (!b) return;
        const isCol = setup.cols === 2 && b.span !== "full";
        // offsetHeight: layout pixels, untouched by zoom or transforms (+1 for sub-pixel rounding).
        if (isCol === wantCol) heights.set(id, el.offsetHeight + 1);
      });
    }
    const next = paginate(blocks, heights, setup);
    const s = next.map((p) => [p.full.map((b) => b.id).join(","), p.cols[0].map((b) => b.id).join(","), p.cols[1].map((b) => b.id).join(",")].join("|")).join("#");
    if (s !== sig.current) {
      sig.current = s;
      setLayout(s);
    }
  };
  const byId = new Map(blocks.map((b) => [b.id, b]));
  const ids = (list: string) => (list ? list.split(",").map((id) => byId.get(id)).filter((b): b is DocBlock => !!b) : []);
  const pages: Page[] = layout
    ? layout.split("#").map((p) => {
        const [f, a, b] = p.split("|");
        return { full: ids(f), cols: [ids(a), ids(b)] };
      })
    : [{ full: setup.cols === 2 ? blocks.filter((b) => b.span === "full") : blocks, cols: [setup.cols === 2 ? blocks.filter((b) => b.span !== "full") : [], []] }];
  useLayoutEffect(measure);
  // Web fonts change line breaks: measure again once they're in.
  useEffect(() => {
    let live = true;
    document.fonts?.ready.then(() => live && measure());
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const inner = PAGE_W - 2 * setup.margin;
  const gap = setup.gap ?? 24;
  const stage = (
    <div aria-hidden style={{ position: "fixed", left: -20000, top: 0, visibility: "hidden", pointerEvents: "none", ...textStyle(setup) }}>
      <div ref={full} style={{ width: inner }}>
        {blocks.map((b) => (
          <div key={b.id} data-block={b.id} style={{ display: "flow-root" }}>
            {b.node}
          </div>
        ))}
      </div>
      {setup.cols === 2 && (
        <div ref={colRef} style={{ width: (inner - gap) / 2 }}>
          {blocks
            .filter((b) => b.span !== "full")
            .map((b) => (
              <div key={b.id} data-block={b.id} style={{ display: "flow-root" }}>
                {b.node}
              </div>
            ))}
        </div>
      )}
    </div>
  );
  return { pages, stage };
}

const textStyle = (s: PageSetup): CSSProperties => ({ fontFamily: s.font, fontSize: s.size, lineHeight: s.lineHeight ?? 1.4, letterSpacing:s.letterSpacing, wordSpacing:s.wordSpacing, color: s.color ?? "#1f1d1a" });

/* ── One page, at true size ───────────────────────────────── */

function PageSheet({ page, n, total, setup }: { page: Page; n: number; total: number; setup: PageSetup }) {
  const gap = setup.gap ?? 24;
  return (
    <div data-page={n} style={{ width: PAGE_W, height: PAGE_H, padding: setup.margin, boxSizing: "border-box", background: "#fff", position: "relative", overflow: "hidden", ...textStyle(setup) }}>
      {page.full.map((b) => (
        <div key={b.id} style={{ display: "flow-root" }}>
          {b.node}
        </div>
      ))}
      {(page.cols[0].length > 0 || page.cols[1].length > 0) && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", columnGap: gap }}>
          {page.cols.map((c, i) => (
            <div key={i}>
              {c.map((b) => (
                <div key={b.id} style={{ display: "flow-root" }}>
                  {b.node}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      {(setup.numbers || setup.footer) && (
        <div style={{ position: "absolute", left: setup.margin, right: setup.margin, bottom: setup.margin - 22, display: "flex", justifyContent: "space-between", fontSize: 9, color: "#8a8378" }}>
          <span>{setup.footer}</span>
          {setup.numbers && (
            <span>
              {n} / {total}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/** A page drawn at `scale`, taking exactly the space it shows. */
function Scaled({ scale, children, className }: { scale: number; children: ReactNode; className?: string }) {
  return (
    <div className={cn("relative shrink-0 overflow-hidden bg-white", className)} style={{ width: PAGE_W * scale, height: PAGE_H * scale }}>
      <div style={{ position: "absolute", left: 0, top: 0, transform: `scale(${scale})`, transformOrigin: "0 0" }}>{children}</div>
    </div>
  );
}

/** The width of an element, kept current. A callback ref, so it works inside dialogs that mount later. */
function useWidth<T extends HTMLElement>() {
  const [el, setEl] = useState<T | null>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    if (!el) return;
    const read = () => setW(el.clientWidth);
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    // Some panes throttle observers; a window resize still re-measures.
    window.addEventListener("resize", read);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", read);
    };
  }, [el]);
  return [setEl, w] as const;
}

const phoneQuery = "(max-width: 639px)";
export function usePhone() {
  return useSyncExternalStore(
    (l) => {
      const m = matchMedia(phoneQuery);
      m.addEventListener("change", l);
      return () => m.removeEventListener("change", l);
    },
    () => matchMedia(phoneQuery).matches,
    () => false,
  );
}

/* ── Print: the same pages, through a hidden frame ────────── */

const PrintCtx = createContext<{ html: () => string } | null>(null);

export function printPages(stageHtml: string, title: string, marginMm = 0) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  Object.assign(frame.style, { position: "fixed", right: "0", bottom: "0", width: "0", height: "0", border: "0" });
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  const styles = [...document.querySelectorAll('link[rel="stylesheet"], style')].map((n) => n.outerHTML).join("");
  doc.open();
  doc.write(
    `<!doctype html><html><head><title>${title.replace(/</g, "")}</title>${styles}<style>@page{size:A4;margin:${marginMm}mm}html,body{margin:0;background:#fff!important}[data-page]{break-after:page;page-break-after:always}[data-page]:last-child{break-after:auto}</style></head><body>${stageHtml}</body></html>`,
  );
  doc.close();
  const go = () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 1500);
  };
  (doc.fonts?.ready ?? Promise.resolve()).then(() => setTimeout(go, 150));
}

/* ── The preview ──────────────────────────────────────────── */

export type PagedHandle = { print: () => void; pageCount: number; pageBlocks: string[][] };

export function PagedPreview({
  blocks,
  setup,
  title,
  meta,
  actions,
  onReady,
  className,
}: {
  blocks: DocBlock[];
  setup: PageSetup;
  title: string;
  /** One line under the thumbnail on a phone ("A4 · Classic"). */
  meta?: string;
  /** The document's own buttons, shown in the viewer's bottom bar. */
  actions?: ReactNode;
  onReady?: (h: PagedHandle) => void;
  className?: string;
}) {
  const { pages, stage } = usePages(blocks, setup);
  const phone = usePhone();
  const [open, setOpen] = useState(false);
  const printRef = useRef<HTMLDivElement>(null);
  const [wrap, width] = useWidth<HTMLDivElement>();
  const scale = width ? Math.min(1, width / PAGE_W) : 0.6;
  const total = pages.length;

  const pageKey = JSON.stringify(pages.map(p=>[...p.full,...p.cols[0],...p.cols[1]].map(b=>b.id)));
  const handle = useMemo<PagedHandle>(() => ({ pageCount: total, pageBlocks:JSON.parse(pageKey), print: () => printRef.current && printPages(printRef.current.innerHTML, title) }), [total, title,pageKey]);
  useEffect(() => onReady?.(handle), [handle, onReady]);

  const sheets = (s: number, cls?: string) =>
    pages.map((p, i) => (
      <Scaled key={i} scale={s} className={cls}>
        <PageSheet page={p} n={i + 1} total={total} setup={setup} />
      </Scaled>
    ));

  return (
    <PrintCtx.Provider value={{ html: () => printRef.current?.innerHTML ?? "" }}>
      {stage}
      {/* True-size pages for printing; never shown. */}
      <div ref={printRef} aria-hidden style={{ position: "fixed", left: -20000, top: 0, visibility: "hidden" }}>
        {pages.map((p, i) => (
          <PageSheet key={i} page={p} n={i + 1} total={total} setup={setup} />
        ))}
      </div>

      {phone ? (
        <button type="button" onClick={() => setOpen(true)} className={cn("group flex w-full items-center gap-3.5 rounded-2xl border border-line bg-surface p-3 text-left shadow-card", className)}>
          <span className="relative shrink-0 rounded-[3px] shadow-[0_1px_2px_rgba(0,0,0,.12),0_6px_18px_-8px_rgba(0,0,0,.35)] ring-1 ring-black/5">
            <Scaled scale={104 / PAGE_W}>
              <PageSheet page={pages[0]} n={1} total={total} setup={setup} />
            </Scaled>
            {total > 1 && <span className="absolute -right-1.5 -top-1.5 rounded-full bg-ink px-1.5 py-px text-[10px] font-semibold text-paper">{total}</span>}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13.5px] font-semibold text-ink">{title}</span>
            <span className="mt-0.5 block text-[11.5px] text-ink-3">
              {total} {total === 1 ? "page" : "pages"} · A4{meta ? ` · ${meta}` : ""}
            </span>
            <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-1 text-[11.5px] font-medium text-paper transition-transform group-active:scale-95">
              <Expand className="size-3" /> View
            </span>
          </span>
        </button>
      ) : (
        <div className={cn("flex min-w-0 flex-col", className)}>
          <div className="mb-2 flex items-center gap-2">
            <p className="text-[11.5px] text-ink-3">
              {total} {total === 1 ? "page" : "pages"} · A4{meta ? ` · ${meta}` : ""}
            </p>
            <Button size="xs" variant="ghost" className="ml-auto" onClick={() => setOpen(true)}>
              <Expand /> Full screen
            </Button>
          </div>
          <div ref={wrap} className="flex w-full flex-col items-center gap-4">
            {sheets(scale, "rounded-[2px] shadow-[0_1px_2px_rgba(0,0,0,.08),0_10px_30px_-14px_rgba(0,0,0,.3)]")}
          </div>
        </div>
      )}

      <Viewer open={open} onOpenChange={setOpen} title={title} total={total} actions={actions}>
        {(s) => sheets(s, "rounded-[2px] shadow-[0_1px_2px_rgba(0,0,0,.2),0_10px_30px_-12px_rgba(0,0,0,.5)]")}
      </Viewer>
    </PrintCtx.Provider>
  );
}

export const usePrintHtml = () => useContext(PrintCtx);

/* ── Full-screen viewer ───────────────────────────────────── */

const ZOOMS = [1, 1.5, 2];

function Viewer({ open, onOpenChange, title, total, actions, children }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; total: number; actions?: ReactNode; children: (scale: number) => ReactNode }) {
  const [z, setZ] = useState(0);
  const [area, width] = useWidth<HTMLDivElement>();
  const [page, setPage] = useState(1);
  const fit = width ? Math.min(1.1, (width - 24) / PAGE_W) : 0.45;
  const scale = fit * ZOOMS[z];
  const onScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const per = PAGE_H * scale + 16;
    setPage(Math.min(total, Math.max(1, Math.round(el.scrollTop / per) + 1)));
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup showCloseButton={false} bottomStickOnMobile={false} className="h-[100dvh] max-h-none max-w-none overflow-hidden rounded-none border-0 bg-[#2b2925] p-0 text-white sm:h-[94dvh] sm:max-w-4xl sm:rounded-2xl">
        <div className="flex items-center gap-2 border-b border-white/10 px-2 py-2 sm:px-3">
          <Button size="icon-sm" variant="ghost" className="text-white hover:bg-white/10 hover:text-white" aria-label="Close" onClick={() => onOpenChange(false)}>
            <ChevronLeft className="sm:hidden" />
            <X className="max-sm:hidden" />
          </Button>
          <DialogTitle className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-white">{title}</DialogTitle>
          <span className="num shrink-0 rounded-md bg-white/10 px-2 py-0.5 text-[11.5px] text-white/80">
            {page} / {total}
          </span>
          <div className="flex shrink-0 items-center rounded-lg bg-white/10">
            <button type="button" aria-label="Zoom out" disabled={z === 0} onClick={() => setZ((v) => Math.max(0, v - 1))} className="grid size-8 place-items-center text-white/80 hover:text-white disabled:opacity-30">
              <Minus className="size-3.5" />
            </button>
            <span className="num w-9 text-center text-[11px] text-white/70">{Math.round(ZOOMS[z] * 100)}%</span>
            <button type="button" aria-label="Zoom in" disabled={z === ZOOMS.length - 1} onClick={() => setZ((v) => Math.min(ZOOMS.length - 1, v + 1))} className="grid size-8 place-items-center text-white/80 hover:text-white disabled:opacity-30">
              <Plus className="size-3.5" />
            </button>
          </div>
        </div>
        <div ref={area} onScroll={onScroll} className="min-h-0 flex-1 overflow-auto overscroll-contain">
          <div className="flex w-max min-w-full flex-col items-center gap-4 px-3 py-4">{children(scale)}</div>
        </div>
        {actions && <div className="flex flex-wrap items-center justify-center gap-2 border-t border-white/10 bg-[#24221f] px-3 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">{actions}</div>}
      </DialogPopup>
    </Dialog>
  );
}
