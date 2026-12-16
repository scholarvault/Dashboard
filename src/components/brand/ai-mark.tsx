/**
 * ScholarVault's AI mark: Scholar bot (chosen 13 Dec 2026, replacing the Vault keyhole, which read as storage).
 * A graduate's cap on a friendly face: ear pods and a dark visor with cut-out eyes and a small smile (16 Dec 2026,
 * after the line-art mascot set; the amber eyes read as creepy). The small sibling of the ScholarVault mascot.
 *
 * It feels alive, cheaply (one shared pointer listener for every mark on the page, no re-renders):
 *   - the eyes follow the pointer or the last tap, a pixel at most;
 *   - it blinks now and then, each mark on its own rhythm;
 *   - pressing the button it sits in makes it smile (^ ^) for a moment;
 *   - `active` (the assistant is working): the eyes scan side to side.
 * All motion is off under reduced motion. The prop shape matches a Lucide icon, so it drops into nav rows and
 * buttons. Frame and visor take `currentColor`; the eyes and smile take the page colour. `tile` sets it on the soft brand tile.
 */
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/* ── one pointer listener for every mark ───────────────────── */
type Look = { x: number; y: number };
let last: Look | null = null;
const lookers = new Set<() => void>();
let frame = 0;
/* Smoothness (13 Dec 2026): each mark keeps its box until something scrolls or resizes, so a pointer move
 * reads no layout; a scroll only marks the boxes stale (no work while scrolling). */
let epoch = 0;
const stale = () => void epoch++;
function onPointer(e: PointerEvent) {
  if (e.type === "pointerdown") epoch++; // a tap may follow a layout change (a fold, a reflow): measure afresh
  last = { x: e.clientX, y: e.clientY };
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    lookers.forEach((f) => f());
  });
}
function watch(f: () => void) {
  if (lookers.size === 0 && typeof window !== "undefined") {
    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("pointerdown", onPointer, { passive: true });
    window.addEventListener("scroll", stale, { passive: true, capture: true });
    window.addEventListener("resize", stale, { passive: true });
  }
  lookers.add(f);
  return () => {
    lookers.delete(f);
    if (lookers.size === 0 && typeof window !== "undefined") {
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("scroll", stale, { capture: true });
      window.removeEventListener("resize", stale);
    }
  };
}
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function AiMark({
  className,
  strokeWidth = 1.7,
  active = false,
  tile = false,
  ...rest
}: { className?: string; strokeWidth?: number; active?: boolean; tile?: boolean; "aria-hidden"?: boolean | "true" | "false" }) {
  const ref = useRef<SVGSVGElement>(null);
  const eyes = useRef<SVGGElement>(null);
  const [happy, setHappy] = useState(false);
  // Each mark blinks on its own rhythm, so a page of them doesn't blink in unison.
  const [blink] = useState(() => ({ dur: 4.2 + Math.random() * 3, delay: -Math.random() * 6 }));

  useEffect(() => {
    const svg = ref.current;
    if (!svg || reducedMotion()) return;
    // Eyes follow the pointer: up to 1 unit of the 24-unit box.
    let box: DOMRect | null = null;
    let seen = -1;
    const stop = watch(() => {
      if (!last || !eyes.current || active) return;
      if (!box || seen !== epoch) (box = svg.getBoundingClientRect()), (seen = epoch);
      const r = box;
      if (!r.width) return;
      const dx = last.x - (r.left + r.width / 2);
      const dy = last.y - (r.top + r.height * 0.6);
      const d = Math.hypot(dx, dy) || 1;
      const k = Math.min(1, d / 160);
      eyes.current.style.transform = `translate(${((dx / d) * k).toFixed(2)}px, ${((dy / d) * k * 0.8).toFixed(2)}px)`;
    });
    // A press on the button (or link) the mark sits in: it smiles for a moment.
    const host = svg.closest("button, a, [role='button'], [role='tab'], [role='menuitem']") ?? svg.parentElement;
    let t = 0;
    const press = () => {
      setHappy(true);
      window.clearTimeout(t);
      t = window.setTimeout(() => setHappy(false), 700);
    };
    host?.addEventListener("pointerdown", press);
    return () => {
      stop();
      host?.removeEventListener("pointerdown", press);
      window.clearTimeout(t);
    };
  }, [active]);

  useEffect(() => {
    if (active && eyes.current) eyes.current.style.transform = "";
  }, [active]);

  const svg = (
    <svg ref={ref} viewBox="0 0 24 24" fill="none" aria-hidden={rest["aria-hidden"] ?? true} className={cn(tile ? "size-[58%]" : className, "shrink-0 overflow-visible")}>
      {/* The cap and its tassel */}
      <path d="M12 3.4 21 7 12 10.6 3 7Z" stroke="currentColor" strokeWidth={strokeWidth * 0.94} strokeLinejoin="round" />
      <path d="M19 7.8v3.4" stroke="currentColor" strokeWidth={strokeWidth * 0.88} strokeLinecap="round" />
      {/* The face (16 Dec 2026, after the line-art mascot): a head with ear pods and a dark visor; the eyes and
          smile are cut out of the visor in the page colour, so it reads friendly, not the glowing amber it had. */}
      <rect x="5.6" y="9.9" width="12.8" height="10.9" rx="4.2" stroke="currentColor" strokeWidth={strokeWidth} />
      <path d="M4.6 13.9v2.9M19.4 13.9v2.9" stroke="currentColor" strokeWidth={strokeWidth * 0.9} strokeLinecap="round" />
      <rect x="7.6" y="11.9" width="8.8" height="6.9" rx="2.6" fill="currentColor" />
      {/* The eyes: follow (outer g), blink or scan (inner g), smile on press */}
      <g ref={eyes} style={{ transition: "transform 220ms cubic-bezier(.2,0,0,1)" }}>
        {happy ? (
          <path d="M9.4 15.1q.9-1.1 1.8 0M12.8 15.1q.9-1.1 1.8 0" className="stroke-surface" strokeWidth={0.95} strokeLinecap="round" />
        ) : (
          <g
            className={cn(active ? "animate-[sv-ai-scan_1.4s_ease-in-out_infinite]" : "animate-[sv-ai-blink_var(--sv-blink)_ease-in-out_infinite]", "fill-surface motion-reduce:animate-none")}
            style={{ transformBox: "view-box", transformOrigin: "12px 14.7px", ["--sv-blink" as string]: `${blink.dur}s`, animationDelay: active ? undefined : `${blink.delay}s` }}
          >
            <ellipse cx="10.3" cy="14.7" rx=".95" ry="1.1" />
            <ellipse cx="13.7" cy="14.7" rx=".95" ry="1.1" />
          </g>
        )}
        <path d="M10.8 16.8q1.2.8 2.4 0" className="stroke-surface" strokeWidth={0.85} strokeLinecap="round" />
      </g>
    </svg>
  );
  if (!tile) return svg;
  return <span className={cn("grid place-items-center rounded-2xl bg-brand-wash text-ink-2", className)}>{svg}</span>;
}
