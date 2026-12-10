/**
 * Hairline's page outline around a long page. Wide screens can get the stepped
 * rail beside the page; narrower ones get the reading pill, which sits above
 * the phone dock and opens the outline upward. The page scrolls inside the
 * shell's main, so the outline follows that element, not the window.
 */
import { useMemo, useState, type ReactNode } from "react";
import { PageOutline, type OutlineItem } from "@/components/hairline/page-outline";
import { cn } from "@/lib/utils";

/** Where the rail starts, and so where the pill stops. "none": pill only, up to `pillUntil`. */
type Rail = "lg" | "2xl" | "none";
type Until = "lg" | "xl" | "2xl";

const GRID: Record<Rail, string> = {
  lg: "lg:grid lg:grid-cols-[190px_minmax(0,1fr)] lg:gap-8",
  "2xl": "2xl:grid 2xl:grid-cols-[190px_minmax(0,1fr)] 2xl:gap-8",
  none: "",
};
const ASIDE: Record<Rail, string> = { lg: "hidden lg:block", "2xl": "hidden 2xl:block", none: "hidden" };
const PILL_HIDE: Record<Until, string> = { lg: "lg:hidden", xl: "xl:hidden", "2xl": "2xl:hidden" };

/** The nearest scrolling ancestor; none means the window scrolls (public pages). */
function useScroller(windowOk: boolean) {
  const [found, setFound] = useState<{ el: HTMLElement | null } | null>(null);
  const probe = (node: HTMLElement | null) => {
    if (!node) return;
    let p = node.parentElement;
    while (p && !/(auto|scroll)/.test(getComputedStyle(p).overflowY)) p = p.parentElement;
    if (!found || found.el !== p) setFound({ el: p });
  };
  const ref = useMemo(() => (found?.el ? { current: found.el } : undefined), [found]);
  return { probe, ref, ready: found !== null && (found.el !== null || windowOk) };
}

/** `windowScroll`: the page scrolls the window (public pages). Elsewhere the outline only shows inside a scrolling panel, so the design preview stays clean. */
export function OutlineFrame({ title, items, rail = "lg", pillUntil, windowScroll = false, children }: { title: string; items: OutlineItem[]; rail?: Rail; pillUntil?: Until; windowScroll?: boolean; children: ReactNode }) {
  const scroller = useScroller(windowScroll);
  const until: Until = pillUntil ?? (rail === "2xl" ? "2xl" : "lg");
  return (
    <div ref={scroller.probe} className={GRID[rail]}>
      {rail !== "none" && (
        <aside className={ASIDE[rail]}>
          <div className="sticky top-0">{scroller.ready && <PageOutline items={items} containerRef={scroller.ref} topOffset={24} title={title} />}</div>
        </aside>
      )}
      <div className="min-w-0 pb-16">{children}</div>
      {scroller.ready && (
        <div className={cn("fixed bottom-[96px] left-3 z-30 transition-[bottom] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none md:bottom-5 md:left-5 [:root[data-dock-hidden]_&]:bottom-[max(env(safe-area-inset-bottom),14px)]", PILL_HIDE[until])}>
          <PageOutline variant="pill" popoverSide="up" items={items} containerRef={scroller.ref} topOffset={16} title={title} />
        </div>
      )}
    </div>
  );
}

/** A section heading that matches across outlined pages. */
export function SectionHead({ icon, title, line }: { icon?: ReactNode; title: string; line?: string }) {
  return (
    <div className="mb-4 flex items-start gap-3 border-b border-line pb-3">
      {icon && <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-sunken text-ink-2 [&_svg]:size-4">{icon}</span>}
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
        {line && <p className="text-xs text-ink-3">{line}</p>}
      </div>
    </div>
  );
}
