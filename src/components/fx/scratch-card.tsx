/**
 * A foil card you scratch to reveal what sits under it. Built for
 * ScholarVault (warm foils, ink card), on a canvas.
 *
 *   scratch   press and drag (mouse, pen or finger); the foil clears in a
 *             round brush along the stroke
 *   clears    once `threshold` of the foil is gone the rest fades away and
 *             flakes fall from where you stopped
 *   flakes    small foil bits tumble off as you scratch
 *   shimmer   a light band crosses the foil now and then until touched
 *   a11y      a "Reveal without scratching" button does the same from the
 *             keyboard; reduced motion skips the shimmer and the flakes
 *
 * `revealed` starts it already open (a code revealed on an earlier visit).
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export type ScratchFinish = "gold" | "silver" | "graphite";
export type ScratchCardHandle = { reveal: () => void; reset: () => void };

const FOIL: Record<ScratchFinish, { stops: string[]; ink: string; fleck: string }> = {
  gold: { stops: ["#b8913f", "#e9cf8a", "#c79c45", "#f3e2ad", "#a88132"], ink: "rgba(60,44,12,.55)", fleck: "rgba(255,248,225,.55)" },
  silver: { stops: ["#a9acb3", "#e6e7ea", "#b7b9bf", "#f4f4f6", "#9a9da4"], ink: "rgba(40,42,48,.5)", fleck: "rgba(255,255,255,.6)" },
  graphite: { stops: ["#3a3936", "#5d5b56", "#403f3b", "#6a6862", "#34332f"], ink: "rgba(245,240,230,.55)", fleck: "rgba(255,255,255,.18)" },
};

type Flake = { x: number; y: number; vx: number; vy: number; r: number; a: number; spin: number; life: number; c: string };

export type ScratchCardProps = {
  children: ReactNode;
  /** Words printed on the foil. Empty hides them. */
  label?: string;
  finish?: ScratchFinish;
  /** Brush radius in px. */
  brush?: number;
  /** Share of foil cleared before the rest clears itself, 0 to 1. */
  threshold?: number;
  revealed?: boolean;
  onReveal?: () => void;
  onScratch?: (progress: number) => void;
  className?: string;
};

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const ScratchCard = forwardRef<ScratchCardHandle, ScratchCardProps>(function ScratchCard(
  { children, label = "Scratch to reveal", finish = "gold", brush = 22, threshold = 0.55, revealed: startOpen = false, onReveal, onScratch, className },
  ref,
) {
  const box = useRef<HTMLDivElement>(null);
  const foil = useRef<HTMLCanvasElement>(null);
  const fx = useRef<HTMLCanvasElement>(null);
  const [open, setOpen] = useState(startOpen);
  const [touched, setTouched] = useState(startOpen);
  const [clearing, setClearing] = useState(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const flakes = useRef<Flake[]>([]);
  const raf = useRef(0);
  const strokes = useRef(0);
  const done = useRef(startOpen);

  const paint = useCallback(() => {
    const c = foil.current;
    const el = box.current;
    if (!c || !el) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const { width: w, height: h } = el.getBoundingClientRect();
    for (const cv of [c, fx.current]) {
      if (!cv) continue;
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      cv.getContext("2d")!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    const g = c.getContext("2d")!;
    const f = FOIL[finish];
    const grad = g.createLinearGradient(0, 0, w, h);
    f.stops.forEach((s, i) => grad.addColorStop(i / (f.stops.length - 1), s));
    g.globalCompositeOperation = "source-over";
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    // Fine grain, so it reads as foil and not as a flat fill.
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    g.fillStyle = f.fleck;
    for (let i = 0; i < (w * h) / 90; i++) g.fillRect(rnd() * w, rnd() * h, 1, 1);
    g.fillStyle = "rgba(0,0,0,.06)";
    for (let i = 0; i < (w * h) / 140; i++) g.fillRect(rnd() * w, rnd() * h, 1, 1);
    // Diagonal brushed lines.
    g.strokeStyle = "rgba(255,255,255,.07)";
    g.lineWidth = 1;
    for (let x = -h; x < w; x += 5) {
      g.beginPath();
      g.moveTo(x, h);
      g.lineTo(x + h, 0);
      g.stroke();
    }
    if (label) {
      g.fillStyle = f.ink;
      g.font = "600 13px Inter, system-ui, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(label.toUpperCase().split("").join(String.fromCharCode(8202)), w / 2, h / 2);
    }
  }, [finish, label]);

  useEffect(() => {
    if (open) return;
    paint();
    const el = box.current;
    if (!el) return;
    // Repaint on resize only while nothing is scratched, so a rotate doesn't wipe progress.
    const ro = new ResizeObserver(() => strokes.current === 0 && paint());
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, paint]);

  const tick = useCallback(() => {
    const cv = fx.current;
    if (!cv) return;
    const g = cv.getContext("2d")!;
    const { width, height } = cv.getBoundingClientRect();
    g.clearRect(0, 0, width, height);
    flakes.current = flakes.current.filter((p) => p.life > 0 && p.y < height + 20);
    for (const p of flakes.current) {
      p.vy += 0.12;
      p.vx *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.spin += 0.2;
      p.life -= 1;
      g.save();
      g.globalAlpha = Math.min(1, p.life / 30) * p.a;
      g.translate(p.x, p.y);
      g.rotate(p.spin);
      g.scale(1, Math.abs(Math.cos(p.spin)) + 0.15);
      g.fillStyle = p.c;
      g.fillRect(-p.r, -p.r * 0.6, p.r * 2, p.r * 1.2);
      g.restore();
    }
    raf.current = flakes.current.length ? requestAnimationFrame(tick) : 0;
  }, []);

  const shed = useCallback(
    (x: number, y: number, n: number, burst = false) => {
      if (reduced()) return;
      const stops = FOIL[finish].stops;
      for (let i = 0; i < n; i++)
        flakes.current.push({
          x: x + (Math.random() - 0.5) * brush,
          y: y + (Math.random() - 0.5) * brush,
          vx: (Math.random() - 0.5) * (burst ? 6 : 2.4),
          vy: (burst ? -3 : -1) * Math.random(),
          r: 1.2 + Math.random() * (burst ? 3.4 : 2),
          a: 0.9,
          spin: Math.random() * 6,
          life: 50 + Math.random() * 40,
          c: stops[Math.floor(Math.random() * stops.length)],
        });
      if (!raf.current) raf.current = requestAnimationFrame(tick);
    },
    [brush, finish, tick],
  );

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const finishReveal = useCallback(
    (at?: { x: number; y: number }) => {
      if (done.current) return;
      done.current = true;
      setTouched(true);
      setClearing(true);
      const el = box.current;
      if (el) {
        const { width, height } = el.getBoundingClientRect();
        shed(at?.x ?? width / 2, at?.y ?? height / 2, 36, true);
      }
      window.setTimeout(() => {
        setOpen(true);
        setClearing(false);
      }, reduced() ? 0 : 520);
      onReveal?.();
    },
    [onReveal, shed],
  );

  const progress = () => {
    const c = foil.current;
    if (!c) return 0;
    const g = c.getContext("2d")!;
    const { data } = g.getImageData(0, 0, c.width, c.height);
    let clear = 0;
    let total = 0;
    const step = 4 * 12; // every 12th pixel is plenty
    for (let i = 3; i < data.length; i += step) {
      total++;
      if (data[i] < 40) clear++;
    }
    return total ? clear / total : 0;
  };

  const scratch = (x: number, y: number) => {
    const c = foil.current;
    if (!c) return;
    const g = c.getContext("2d")!;
    g.globalCompositeOperation = "destination-out";
    // Opaque, so the stroke erases fully (the foil's last strokeStyle is a faint line colour).
    g.strokeStyle = "#000";
    g.globalAlpha = 1;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.lineWidth = brush * 2;
    g.beginPath();
    const from = last.current ?? { x: x - 0.1, y };
    g.moveTo(from.x, from.y);
    g.lineTo(x, y);
    g.stroke();
    const dist = Math.hypot(x - from.x, y - from.y);
    last.current = { x, y };
    if (dist > 2 && Math.random() < 0.6) shed(x, y, 1 + Math.floor(dist / 14));
    strokes.current++;
    if (strokes.current % 6 === 0) {
      const p = progress();
      onScratch?.(p);
      if (p >= threshold) finishReveal({ x, y });
    }
  };

  const point = (e: React.PointerEvent) => {
    const r = foil.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  useImperativeHandle(ref, () => ({
    reveal: () => finishReveal(),
    reset: () => {
      done.current = false;
      strokes.current = 0;
      last.current = null;
      setOpen(false);
      setTouched(false);
    },
  }));

  return (
    <div className={cn("relative", className)}>
      <div ref={box} className="relative isolate select-none overflow-hidden rounded-[18px] bg-[#1b1a17] text-[#f4efe4] shadow-[0_18px_40px_-18px_rgba(27,26,23,.55)] ring-1 ring-black/10">
        {/* What sits under the foil. Hidden from screen readers until revealed. */}
        <div aria-hidden={!open} className="relative z-0">
          {children}
        </div>
        {!open && (
          <>
            <canvas
              ref={foil}
              role="img"
              aria-label={`${label}. Drag across it, or use the button below.`}
              className={cn("absolute inset-0 z-10 size-full cursor-grab touch-none transition-opacity duration-500 active:cursor-grabbing", clearing && "opacity-0")}
              onPointerDown={(e) => {
                if (done.current) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                setTouched(true);
                last.current = null;
                const p = point(e);
                scratch(p.x, p.y);
              }}
              onPointerMove={(e) => {
                if (done.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
                const p = point(e);
                scratch(p.x, p.y);
              }}
              onPointerUp={(e) => {
                last.current = null;
                e.currentTarget.releasePointerCapture(e.pointerId);
                if (!done.current) {
                  const p = progress();
                  onScratch?.(p);
                  if (p >= threshold) finishReveal(point(e));
                }
              }}
            />
            {!touched && <span aria-hidden className="sv-foil-shine pointer-events-none absolute inset-0 z-20" />}
          </>
        )}
        <canvas ref={fx} aria-hidden className="pointer-events-none absolute inset-0 z-30 size-full" />
      </div>
      {!open && (
        <button type="button" onClick={() => finishReveal()} className="mt-2 w-full text-center text-[11.5px] font-medium text-ink-3 underline decoration-line-strong underline-offset-2 hover:text-ink">
          Reveal without scratching
        </button>
      )}
    </div>
  );
});
