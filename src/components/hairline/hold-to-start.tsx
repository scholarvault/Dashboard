"use client";

import * as React from "react";
import { LightSurface, clamp, useLightReducedMotion, type LightPalette, type LightPaletteName, type LightPoint, type LightSurfaceHandle } from "./light-surface";
import { TextMorph } from "./text-morph";
import { INTERACTION_FOCUS } from "./ui-interaction-motion";

/* ─────────────────────────────────────────────────────────
 * HOLD TO START: a card whose main action is held, not tapped
 *
 *   hold     light gathers into the card toward your finger:
 *            a halo closes in, dust is pulled toward the press,
 *            the content draws back a fraction and the button
 *            fills from the left
 *   release  let go early and it all relaxes back; a quick tap
 *            just says "Hold to start" and pulses once
 *   start    held to the end, the gathered light bursts as a
 *            crest from your finger across the card; your
 *            change lands under it and the rim stays lit while
 *            it's on
 *   end      while it's on, a tap ends it with the same crest
 *            (or a hold, if you ask for one)
 *
 * Keyboard: hold Enter or Space. Reduced motion: no light; a
 * hold still has to be held, and the change lands at once.
 * ───────────────────────────────────────────────────────── */

export interface HoldToStartProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "children" | "onChange"> {
  /** Whether it's on. */
  active: boolean;
  /** Called with the new state at the moment the light covers the card: change your state here. */
  onActiveChange: (active: boolean) => void;
  /** Called the moment a hold completes, before the change lands: send your request here. */
  onHoldComplete?: () => void;
  /** The card's content above the button. */
  children: React.ReactNode;
  label?: string;
  activeLabel?: string;
  /** Shown while held. */
  holdingLabel?: string;
  /** Shown for a moment after a tap that wasn't held. */
  hint?: string;
  /** How long to hold, ms. */
  holdMs?: number;
  /** Ending also needs a hold. */
  holdToEnd?: boolean;
  palette?: LightPaletteName | LightPalette;
}

const GRACE = 140;

export function HoldToStart({
  active,
  onActiveChange,
  onHoldComplete,
  children,
  label = "Start",
  activeLabel = "End",
  holdingLabel = "Keep holding",
  hint = "Hold to start",
  holdMs = 900,
  holdToEnd = false,
  palette = "prism",
  className = "",
  ...props
}: HoldToStartProps) {
  const surface = React.useRef<LightSurfaceHandle>(null);
  const button = React.useRef<HTMLButtonElement>(null);
  const fill = React.useRef<HTMLSpanElement>(null);
  const hold = React.useRef<{ start: number; origin: LightPoint; raf: number; fired: boolean } | null>(null);
  const hintTimer = React.useRef(0);
  const reduced = useLightReducedMotion();
  const [phase, setPhase] = React.useState<"rest" | "holding" | "hint">("rest");
  const needsHold = !active || holdToEnd;
  const live = React.useRef({ active, onActiveChange, onHoldComplete });
  React.useLayoutEffect(() => {
    live.current = { active, onActiveChange, onHoldComplete };
  });

  React.useEffect(
    () => () => {
      if (hold.current) cancelAnimationFrame(hold.current.raf);
      window.clearTimeout(hintTimer.current);
    },
    [],
  );

  const setFill = (p: number, animate: boolean) => {
    const el = fill.current;
    if (!el) return;
    el.style.transition = animate && !reduced ? "transform 260ms cubic-bezier(0.16,1,0.3,1), opacity 260ms ease-out" : "none";
    el.style.transform = `scaleX(${p})`;
    el.style.opacity = p > 0 ? "1" : "0";
  };

  /** Where the press is, 0 to 1 inside the card. */
  const originOf = (clientX?: number, clientY?: number): LightPoint => {
    const card = surface.current?.element();
    const btn = button.current;
    if (!card) return { x: 0.5, y: 0.88 };
    const c = card.getBoundingClientRect();
    let x = clientX;
    let y = clientY;
    if (x === undefined || y === undefined || (x === 0 && y === 0)) {
      const b = btn?.getBoundingClientRect();
      x = b ? b.left + b.width / 2 : c.left + c.width / 2;
      y = b ? b.top + b.height / 2 : c.bottom;
    }
    return { x: clamp((x - c.left) / c.width, 0.06, 0.94), y: clamp((y - c.top) / c.height, 0.06, 0.96) };
  };

  const fire = (origin: LightPoint) => {
    const next = !live.current.active;
    surface.current?.charge(0);
    setFill(0, true);
    setPhase("rest");
    const s = surface.current;
    if (!s) return live.current.onActiveChange(next);
    s.wave({ direction: "radial", origin, onMidpoint: () => live.current.onActiveChange(next) });
  };

  const begin = (origin: LightPoint) => {
    if (hold.current) return;
    window.clearTimeout(hintTimer.current);
    const h = { start: performance.now(), origin, raf: 0, fired: false };
    hold.current = h;
    const step = (now: number) => {
      if (hold.current !== h) return;
      const elapsed = now - h.start;
      if (elapsed > GRACE) {
        const p = clamp((elapsed - GRACE) / (holdMs - GRACE), 0, 1);
        setPhase("holding");
        surface.current?.charge(p, h.origin);
        setFill(p, false);
        if (p >= 1) {
          h.fired = true;
          hold.current = null;
          live.current.onHoldComplete?.();
          fire(h.origin);
          return;
        }
      }
      h.raf = requestAnimationFrame(step);
    };
    h.raf = requestAnimationFrame(step);
  };

  /** Let go: before the end it relaxes; a short tap either acts (no hold needed) or hints. */
  const end = (commitTap: boolean) => {
    const h = hold.current;
    if (!h) return;
    hold.current = null;
    cancelAnimationFrame(h.raf);
    if (h.fired) return;
    surface.current?.charge(0);
    setFill(0, true);
    const tap = performance.now() - h.start <= GRACE + 60;
    if (!commitTap) return setPhase("rest");
    if (!needsHold) return fire(h.origin);
    if (tap) {
      setPhase("hint");
      // A small pulse of light says something is here to hold.
      surface.current?.charge(0.22, h.origin);
      window.setTimeout(() => surface.current?.charge(0), 120);
      hintTimer.current = window.setTimeout(() => setPhase("rest"), 1400);
      return;
    }
    setPhase("rest");
  };

  const text = phase === "holding" ? holdingLabel : phase === "hint" ? hint : active ? activeLabel : label;

  return (
    <LightSurface ref={surface} palette={palette} direction="radial" lit={active} className={`flex flex-col rounded-[30px] ${className}`} {...props}>
      <div className="flex h-full flex-col px-6 pb-6 pt-7">
        <div className="flex-1">{children}</div>
        <button
          ref={button}
          type="button"
          aria-pressed={active}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            begin(originOf(e.clientX, e.clientY));
          }}
          onPointerUp={() => end(true)}
          onPointerCancel={() => end(false)}
          onLostPointerCapture={() => end(false)}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
              e.preventDefault();
              begin(originOf());
            }
          }}
          onKeyUp={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              end(true);
            }
          }}
          onBlur={() => end(false)}
          onContextMenu={(e) => e.preventDefault()}
          // A click with no pointer or key behind it comes from assistive tech, which can't hold: act on it.
          onClick={(e) => {
            if (e.detail === 0 && !hold.current) fire(originOf());
          }}
          className={`relative mt-6 flex h-[50px] w-full cursor-pointer touch-none select-none items-center justify-center overflow-clip rounded-full bg-primary px-6 text-[15px] font-medium tracking-[-0.01em] text-primary-foreground [-webkit-touch-callout:none] transition-[scale] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.98] motion-reduce:active:scale-100 ${INTERACTION_FOCUS}`}
        >
          <span
            ref={fill}
            aria-hidden
            className="pointer-events-none absolute inset-0 origin-left opacity-0"
            style={{ transform: "scaleX(0)", background: "linear-gradient(90deg, rgb(255 255 255 / 0.14), rgb(255 255 255 / 0.3))" }}
          />
          <TextMorph className="relative">{text}</TextMorph>
          {needsHold && <span className="sr-only">. Press and hold to {active ? "end" : "start"}.</span>}
        </button>
      </div>
    </LightSurface>
  );
}
