/**
 * Drag to scroll, for a mouse. Phones swipe sideways strips natively, but a
 * mouse can't drag a scroll area (only Shift + wheel moves it), so a strip of
 * cards looks stuck on a desktop or in a phone-sized window. Installed once:
 * a mouse press inside any element that scrolls sideways can drag it.
 *
 *   starts   after 6 px of mostly-sideways movement, so clicks still click
 *   skips    inputs, text areas, editors, sliders and [data-no-drag]
 *   after    the click that ends a drag is swallowed, so a card isn't opened
 */
const SKIP = "input, textarea, select, [contenteditable='true'], [role='slider'], [data-no-drag]";

function scrollerOf(start: Element | null): HTMLElement | null {
  for (let el = start as HTMLElement | null; el && el !== document.body; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth + 1) {
      const o = getComputedStyle(el).overflowX;
      if (o === "auto" || o === "scroll") return el;
    }
  }
  return null;
}

export function installDragScroll() {
  if (typeof window === "undefined" || (window as { __svDrag?: boolean }).__svDrag) return;
  (window as { __svDrag?: boolean }).__svDrag = true;

  window.addEventListener("pointerdown", (down) => {
    if (down.pointerType !== "mouse" || down.button !== 0) return;
    const target = down.target as Element | null;
    if (!target || target.closest(SKIP)) return;
    const el = scrollerOf(target);
    if (!el) return;

    const x0 = down.clientX;
    const y0 = down.clientY;
    const left0 = el.scrollLeft;
    let dragging = false;
    let snap = "";

    const move = (e: PointerEvent) => {
      const dx = e.clientX - x0;
      if (!dragging) {
        if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(e.clientY - y0)) return;
        dragging = true;
        snap = el.style.scrollSnapType;
        el.style.scrollSnapType = "none";
        el.style.cursor = "grabbing";
        document.documentElement.style.userSelect = "none";
      }
      el.scrollLeft = left0 - dx;
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      if (!dragging) return;
      el.style.scrollSnapType = snap;
      el.style.cursor = "";
      document.documentElement.style.userSelect = "";
      // The click that ends a drag should not open what's under the mouse.
      const swallow = (c: MouseEvent) => {
        c.stopPropagation();
        c.preventDefault();
      };
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  });
}
