import { useLayoutEffect, useRef } from "react";

/** The mobile header/dock can change height (safe-area, font size, smart slots, live island).
 * Measure their layout boxes, not their transforms, then reserve exactly that much space.
 * Desktop chrome remains in the flex flow; the same variables position the mobile side sheet.
 */
export function useStageChrome(shell: React.RefObject<HTMLDivElement | null>) {
  const header = useRef<HTMLElement>(null);
  const dock = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const root = shell.current;
    if (!root || !header.current || !dock.current) return;
    const h = header.current, d = dock.current;
    const measure = () => {
      root.style.setProperty("--sv-stage-top", h.offsetHeight + "px");
      root.style.setProperty("--sv-stage-bottom", d.offsetHeight + "px");
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(h);
    ro.observe(d);
    window.visualViewport?.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.visualViewport?.removeEventListener("resize", measure);
    };
  }, [shell]);
  return { header, dock };
}
