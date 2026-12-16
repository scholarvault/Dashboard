/**
 * SwipeRow: a list row you can swipe on a phone, like a mail app.
 *
 * Swipe right for the `start` action, left for the `end` action. Past the threshold the action's colour
 * fills in and the phone ticks (haptics); letting go there runs it. Short of it, the row springs back.
 * Only touch screens get the gesture: with a mouse the row is a plain row and the same actions must be
 * reachable elsewhere (a menu or the detail sheet), so nothing depends on swiping.
 *
 * Our own build on Motion (`drag="x"`). bencho.dev and the other sources have no swipe row.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { animate, motion, useMotionValue, useTransform, useReducedMotion } from "motion/react";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";

export type SwipeAction = {
  label: string;
  icon: ReactNode;
  /** Tailwind classes for the revealed lane, e.g. "bg-ok text-white". */
  tone: string;
  onRun: () => void;
};

const THRESHOLD = 88;

function useCoarse() {
  const [coarse, setCoarse] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(pointer: coarse)");
    const on = () => setCoarse(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return coarse;
}

export function SwipeRow({ start, end, children, className }: { start?: SwipeAction; end?: SwipeAction; children: ReactNode; className?: string }) {
  const coarse = useCoarse();
  const reduce = useReducedMotion();
  const x = useMotionValue(0);
  const armed = useRef<"start" | "end" | null>(null);
  /** A swipe must not also count as a tap on the row underneath. */
  const dragged = useRef(false);
  const [side, setSide] = useState<"start" | "end" | null>(null);
  const startScale = useTransform(x, [0, THRESHOLD], [0.6, 1]);
  const endScale = useTransform(x, [-THRESHOLD, 0], [1, 0.6]);

  useEffect(
    () =>
      x.on("change", (v) => {
        setSide(v > 4 ? "start" : v < -4 ? "end" : null);
        const now = v > THRESHOLD && start ? "start" : v < -THRESHOLD && end ? "end" : null;
        if (now !== armed.current) {
          armed.current = now;
          if (now) haptic("select");
        }
      }),
    [x, start, end],
  );

  if (!coarse || (!start && !end)) return <div className={className}>{children}</div>;

  const settle = () => {
    const run = armed.current === "start" ? start : armed.current === "end" ? end : null;
    armed.current = null;
    animate(x, 0, reduce ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 38 });
    if (run) {
      haptic("success");
      run.onRun();
    }
  };

  const lane = side === "start" ? start : side === "end" ? end : null;
  return (
    <div className={cn("relative overflow-hidden", className)}>
      {lane && (
        <div aria-hidden className={cn("absolute inset-0 flex items-center px-5 text-[12px] font-medium", lane.tone, side === "end" && "justify-end")}>
          <motion.span style={{ scale: side === "start" ? startScale : endScale }} className="flex items-center gap-1.5 [&_svg]:size-4">
            {lane.icon}
            {lane.label}
          </motion.span>
        </div>
      )}
      <motion.div
        drag="x"
        dragDirectionLock
        dragConstraints={{ left: end ? -160 : 0, right: start ? 160 : 0 }}
        dragElastic={0.12}
        dragMomentum={false}
        style={{ x, touchAction: "pan-y" }}
        onDragStart={() => (dragged.current = true)}
        onDragEnd={() => {
          settle();
          setTimeout(() => (dragged.current = false), 0);
        }}
        onClickCapture={(e) => {
          if (dragged.current) e.stopPropagation();
        }}
        className="relative bg-surface"
        data-no-drag
      >
        {children}
      </motion.div>
    </div>
  );
}
