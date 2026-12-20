import { useEffect, useRef, useState } from "react";
import { CircleArrowUp } from "lucide-react";
import { useDisplay } from "./display";

/** Attach only to the page scroller. Nested lists, panels and the sidebar have their own scroll positions. */
export function BackToTop() {
  const [visible, setVisible] = useState(false);
  const scroller = useRef<HTMLElement | null>(null);
  const reduce = useDisplay().motion;
  useEffect(() => {
    let previous = 0;
    let frame = 0;
    const scroll = (event: Event) => {
      const el = event.target;
      if (!(el instanceof HTMLElement) || !el.matches("[data-workspace-scroll]")) return;
      if (el !== scroller.current) {
        previous = 0;
        scroller.current = el;
      }
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const y = Math.max(0, Math.min(el.scrollTop, el.scrollHeight - el.clientHeight));
        if (y > 100 && Math.abs(y - previous) < 4) return;
        setVisible(y < previous && y > Math.min(320, el.clientHeight * 0.5));
        previous = y;
      });
    };
    document.addEventListener("scroll", scroll, { capture: true, passive: true });
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("scroll", scroll, true);
    };
  }, []);
  if (!visible) return null;
  return (
    <button type="button"
      className="sv-back-top fixed top-[calc(4rem+env(safe-area-inset-top))] left-1/2 z-30 inline-flex min-h-10 -translate-x-1/2 items-center gap-2 rounded-full bg-ink px-4 text-xs font-semibold text-paper shadow-card"
      onClick={() => {
        const el = scroller.current;
        if (!el?.isConnected) return;
        el.scrollTo({ top: 0, behavior: reduce || matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
        el.focus({ preventScroll: true });
        setVisible(false);
      }}>
      Back to top <CircleArrowUp aria-hidden className="size-4" />
    </button>
  );
}
