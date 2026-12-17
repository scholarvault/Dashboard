/**
 * ScholarVault's AI mark: the sparkle (17 Dec 2026, the founder's call, replacing the Scholar bot, which they didn't
 * like). A large four-point star with curved sides, a small one above it and a dot, drawn in `currentColor` like a
 * Lucide icon, so it sits in nav rows, buttons and the dock.
 *
 * Alive, cheaply (CSS only, no re-renders except a press):
 *   - idle: the small star and the dot twinkle, each mark on its own rhythm, and the big star breathes now and then;
 *   - `active` (the assistant is working): the big star turns slowly and fills with amber, the small ones twinkle
 *     faster;
 *   - pressing the button it sits in: the star pops and settles.
 * All motion is off under reduced motion. `tile` sets it on the soft brand tile.
 */
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** A four-point star with concave sides, centred on (x, y), r from the centre to a tip. */
const star = (x: number, y: number, r: number) => {
  const k = r * 0.3;
  return `M${x} ${y - r}C${x} ${y - k} ${x + k} ${y} ${x + r} ${y}C${x + k} ${y} ${x} ${y + k} ${x} ${y + r}C${x} ${y + k} ${x - k} ${y} ${x - r} ${y}C${x - k} ${y} ${x} ${y - k} ${x} ${y - r}Z`;
};
const BIG = star(10.2, 13.2, 8);
const SMALL = star(18.6, 5.4, 3.1);

export function AiMark({
  className,
  strokeWidth = 1.7,
  active = false,
  tile = false,
  ...rest
}: { className?: string; strokeWidth?: number; active?: boolean; tile?: boolean; "aria-hidden"?: boolean | "true" | "false" }) {
  const ref = useRef<SVGSVGElement>(null);
  const [pop, setPop] = useState(0);
  // Each mark twinkles on its own rhythm, so a page of them doesn't pulse in unison.
  const [beat] = useState(() => ({ dur: 2.6 + Math.random() * 1.6, delay: -Math.random() * 4 }));

  // A press on the button (or link) the mark sits in: the star pops for a moment.
  useEffect(() => {
    const svg = ref.current;
    if (!svg || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const host = svg.closest("button, a, [role='button'], [role='tab'], [role='menuitem']") ?? svg.parentElement;
    const press = () => setPop((n) => n + 1);
    host?.addEventListener("pointerdown", press);
    return () => host?.removeEventListener("pointerdown", press);
  }, []);

  const twinkle = { animationDuration: `${active ? beat.dur / 2.2 : beat.dur}s`, animationDelay: `${beat.delay}s`, transformBox: "fill-box", transformOrigin: "center" } as const;
  const svg = (
    <svg ref={ref} viewBox="0 0 24 24" fill="none" aria-hidden={rest["aria-hidden"] ?? true} className={cn(tile ? "size-[56%]" : className, "shrink-0 overflow-visible")}>
      {/* The big star: breathes when idle, turns slowly and fills with amber while working, pops on press. */}
      <g key={pop} className={cn(pop > 0 && "animate-[sv-ai-pop_.42s_cubic-bezier(.2,1.4,.4,1)]", "motion-reduce:animate-none")} style={{ transformBox: "view-box", transformOrigin: "10.2px 13.2px" }}>
        <g
          className={cn(active ? "animate-[sv-ai-turn_3.2s_cubic-bezier(.45,0,.55,1)_infinite]" : "animate-[sv-ai-swell_6s_ease-in-out_infinite]", "motion-reduce:animate-none")}
          style={{ transformBox: "view-box", transformOrigin: "10.2px 13.2px", animationDelay: active ? undefined : `${beat.delay}s` }}
        >
          <path d={BIG} stroke="currentColor" strokeWidth={strokeWidth} strokeLinejoin="round" className={cn("transition-[fill] duration-300", active ? "fill-brand/30" : "fill-transparent")} />
        </g>
      </g>
      {/* The small star and the dot twinkle. */}
      <path d={SMALL} fill="currentColor" className="animate-[sv-ai-twinkle_3s_ease-in-out_infinite] motion-reduce:animate-none" style={twinkle} />
      <circle cx="19" cy="16.6" r="1.25" fill="currentColor" className="animate-[sv-ai-twinkle_3s_ease-in-out_infinite] motion-reduce:animate-none" style={{ ...twinkle, animationDelay: `${beat.delay - beat.dur / 2}s` }} />
    </svg>
  );
  if (!tile) return svg;
  return <span className={cn("grid place-items-center rounded-2xl bg-brand-wash text-ink-2", className)}>{svg}</span>;
}
