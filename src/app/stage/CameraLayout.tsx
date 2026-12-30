import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Users } from "lucide-react";

type Member = { id: string; name: string };
type LayoutProps<T extends Member> = { people: T[]; self: string; tile: (person: T) => ReactNode };
export type GalleryPage = { current: number; count: number; total: number; busy?: boolean; error?: string; onChange: (page: number) => void };

/** Follow the *available stage*, not the full window (the side panel can take 360px). */
export function useStageSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 800, height: 450 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const { width, height } = el.getBoundingClientRect();
      if (width > 0 && height > 0) setSize(old => Math.abs(old.width - width) < 1 && Math.abs(old.height - height) < 1 ? old : { width, height });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, ...size };
}
export function useCompactStage() {
  const query = "(max-width: 639px), (pointer: coarse) and (max-height: 600px) and (max-width: 1024px)";
  const [compact, setCompact] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const sync = () => setCompact(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return compact;
}
export function galleryCapacity(width: number, height: number, compact: boolean) {
  if (compact || width < 720 || height < 400) return 6;
  if (width < 1120 || height < 580) return 9;
  return width>=1220 && height>=640 ? 20 : 12;
}
function columnsFor(n: number, width: number, height: number, compact: boolean) {
  if (n < 2) return 1;
  if (compact && width < height) return n === 2 ? 1 : 2;
  if (compact) return Math.min(n, 3);
  if (n <= 4) return 2;
  if (n <= 9 || width < 1024) return 3;
  return n>16?5:4;
}

/** Keep labels separate from the SDK and hide them on small presentation cameras. */
function CameraCard<T extends Member>({ person, self, tile, className = "" }: { person: T; self: string; tile: (person: T) => ReactNode; className?: string }) {
  return (
    <figure data-camera-card data-self={person.id === self ? "true" : undefined} className={"relative flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-white/[.06] bg-[var(--sv-stage-tile,#000)] " + className}>
      <div data-camera-frame className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-[var(--sv-stage-surface,#000)]">{tile(person)}</div>
      <figcaption data-camera-label className="pointer-events-none absolute bottom-0 inset-x-0 truncate bg-gradient-to-t from-black/80 to-transparent px-3 pb-2 pt-5 text-xs font-medium text-white" title={person.name}>
        {person.id === self ? "You" : person.name}
      </figcaption>
    </figure>
  );
}

/** People beside a presentation: your camera comes first, then the SDK's selected cameras. */
export function CameraStrip<T extends Member>({ people, self, tile,featured }: LayoutProps<T>&{featured?:string}) {
  if (!people.length) return null;
  const ordered = [...people].sort((a,b) => Number(b.id===featured)-Number(a.id===featured)||Number(b.id === self) - Number(a.id === self));
  return (
    <div data-camera-strip role="region" aria-label="On stage" tabIndex={0}
      className="flex min-h-0 min-w-0 shrink-0 gap-1.5 overflow-auto overscroll-contain [scrollbar-width:thin] max-sm:snap-x max-sm:px-1 max-sm:pb-1 sm:w-[clamp(9rem,20vw,15rem)] sm:flex-col">
      {ordered.map(p => (
        <CameraCard key={p.id} person={p} self={self} tile={tile}
          className="shrink-0 snap-start max-sm:h-[clamp(5.75rem,17dvh,8rem)] max-sm:w-[clamp(7rem,31vw,10rem)] sm:h-[clamp(7rem,21dvh,12rem)] sm:w-full" />
      ))}
    </div>
  );
}

/** Displays just the current subscribed SDK page. Paging is owned by the real SDK, not slicing this list. */
export function CameraGallery<T extends Member>({ people, self, tile, width, height, compact, page, featured }: LayoutProps<T> & { width: number; height: number; compact: boolean; page?: GalleryPage; featured?: string | null }) {
  const ordered = [...people].sort((a,b) => Number(b.id === featured) - Number(a.id === featured) || Number(b.id === self) - Number(a.id === self));
  const mosaic = !!featured && ordered.length >= 3 && ordered.length <= 6;
  const columns = mosaic ? (compact && width < height ? 3 : Math.min(ordered.length - 1, 4)) : columnsFor(ordered.length, width, height, compact);
  const rows = Math.max(1, Math.ceil(ordered.length / columns));
  const layoutRows = mosaic ? "minmax(0, 2fr) " + "minmax(0, 1fr) ".repeat(Math.ceil((ordered.length-1)/columns)).trim() : "repeat(" + rows + ", minmax(0, 1fr))";
  return <section data-camera-gallery data-camera-layout={mosaic?"auto":"gallery"} aria-label={mosaic?"Adaptive stage":"Stage gallery"} className="flex h-full min-h-0 w-full flex-col gap-1.5 p-1.5 sm:gap-2 sm:p-1">
    <div className="grid min-h-0 flex-1 gap-1.5 sm:gap-2" style={{ gridTemplateColumns: "repeat(" + columns + ", minmax(0, 1fr))", gridTemplateRows: layoutRows }}>
      {ordered.map((p,i) => <CameraCard key={p.id} person={p} self={self} tile={tile} className={mosaic && i===0?"col-span-full":""}/>)}
      {!ordered.length && <div role="status" className="grid place-items-center rounded-xl bg-[var(--sv-stage-tile,#000)] text-center text-sm text-white/65">
        <span className="flex flex-col items-center gap-2"><Users size={24}/>{page?.busy || (page?.total ?? 0) > 0 ? "Loading cameras" : "Waiting for someone to come on stage"}</span>
      </div>}
    </div>
    {page && page.count > 1 && <div data-camera-pagination className="flex shrink-0 items-center justify-center gap-2 text-xs text-white/85">
      <button type="button" aria-label="Previous participants" disabled={page.busy || page.current <= 1}
        className="grid size-10 place-items-center rounded-full border border-white/10 bg-white/5 hover:bg-white/10 disabled:opacity-30" onClick={() => page.onChange(page.current - 1)}><ChevronLeft size={18}/></button>
      <span aria-live="polite" className="min-w-28 text-center tabular-nums">Page {page.current} of {page.count}<span className="block text-[11px] text-white/55">{page.total} on stage</span></span>
      <button type="button" aria-label="Next participants" disabled={page.busy || page.current >= page.count}
        className="grid size-10 place-items-center rounded-full border border-white/10 bg-white/5 hover:bg-white/10 disabled:opacity-30" onClick={() => page.onChange(page.current + 1)}><ChevronRight size={18}/></button>
    </div>}
    {page?.error && <p role="status" className="shrink-0 text-center text-xs text-white/70">{page.error}</p>}
  </section>;
}

/** Isolated 20-person visual fixture uses a simulated SDK page. Not used by the live room. */
export function PhoneGallery<T extends Member>({ people, self, tile }: LayoutProps<T>) {
  const [index, go] = useState(1);
  const { ref, width, height } = useStageSize();
  const local = people.find(p => p.id === self);
  const others = people.filter(p => p.id !== self);
  const per = local ? 5 : 6;
  const count = Math.max(1, Math.ceil(others.length / per));
  const current = Math.min(index, count);
  const visible = [...(local ? [local] : []), ...others.slice((current - 1)*per, current*per)];
  return <div ref={ref} className="h-full min-h-0"><CameraGallery people={visible} self={self} tile={tile} width={width} height={height} compact page={{ current, count, total: people.length, onChange: go }} /></div>;
}

/** Speaker and paired views share the rail; pairs are equal, not a miniature gallery. */
export function CameraFocus<T extends Member>({ people, self, tile, primary, paired = false }: LayoutProps<T> & { primary: T; paired?: boolean }) {
  const rest = people.filter(p=>p.id!==primary.id);
  const second = paired ? rest[0] : undefined;
  const rail = rest.filter(p=>p.id!==second?.id);
  return <div data-camera-layout={paired?"side":"speaker"} className="flex h-full min-h-0 gap-2 max-sm:flex-col">
    <div className={"grid min-h-0 min-w-0 flex-1 gap-2 "+(second?"grid-rows-2 sm:grid-cols-2 sm:grid-rows-1":"grid-cols-1")}>
      <CameraCard person={primary} self={self} tile={tile}/>
      {second && <CameraCard person={second} self={self} tile={tile}/>}
    </div>
    <CameraStrip people={rail} self={self} tile={tile}/>
  </div>;
}