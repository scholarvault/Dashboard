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
    let lastTop = 0, lastBottom = 0, frame = 0;
    const measure = () => {
      const top = h.offsetHeight, bottom = d.offsetHeight;
      if (top !== lastTop) { lastTop = top; root.style.setProperty("--sv-stage-top", top + "px"); }
      if (bottom !== lastBottom) { lastBottom = bottom; root.style.setProperty("--sv-stage-bottom", bottom + "px"); }
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; measure(); }); };
    measure();
    const ro = new ResizeObserver(schedule);
    ro.observe(h);
    ro.observe(d);
    window.visualViewport?.addEventListener("resize", schedule);
    return () => {
      ro.disconnect();
      window.visualViewport?.removeEventListener("resize", schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [shell]);
  return { header, dock };
}

/**
 * Mobile chrome visibility is deliberately not React state: tapping the video or
 * restarting the inactivity timer must not render the video grid, RTC web components,
 * or sidebar. Only the two compositor layers receive an opacity/translate transition.
 */
export function useStageChromeVisibility(
  shell: React.RefObject<HTMLDivElement | null>,
  chrome: ReturnType<typeof useStageChrome>,
  phone: boolean,
  busy: boolean,
  immersive: boolean,
) {
  const hidden = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const options = useRef({phone,busy,immersive});
  options.current = {phone,busy,immersive};
  function clear() { window.clearTimeout(timer.current); timer.current = undefined; }
  function show(hide: boolean) {
    const root = shell.current;
    if (!root) return;
    hidden.current = hide;
    root.dataset.chromeHidden = hide ? "true" : "false";
    if (chrome.header.current) chrome.header.current.inert = hide;
    if (chrome.dock.current) chrome.dock.current.inert = hide;
  }
  function arm() {
    clear();
    const o = options.current;
    if (!o.phone || o.busy || o.immersive || hidden.current) return;
    timer.current = window.setTimeout(() => {
      const focus = document.activeElement;
      if (focus?.matches(":focus-visible") &&
          (chrome.header.current?.contains(focus) || chrome.dock.current?.contains(focus))) {
        arm(); return;
      }
      show(true);
    },5000);
  }
  useLayoutEffect(() => {
    show(phone && immersive && !busy);
    arm();
    return clear;
  },[phone,busy,immersive]);
  return {
    activity: arm,
    toggle: () => {
      if (!options.current.phone || options.current.busy || options.current.immersive) return;
      show(!hidden.current);
      if (hidden.current) clear(); else arm();
    },
  };
}
