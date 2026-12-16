/**
 * SwipeToReply: drag a chat message to the right to quote it in a reply, as WhatsApp does on phones.
 *
 * A reply arrow grows in behind the bubble as it moves; past the threshold the phone ticks, and letting go
 * calls `onReply`. The bubble always springs back. Touch screens only: on desktop the hover toolbar's Reply
 * button does the same job. Vertical scrolling is untouched (`pan-y`, direction lock).
 *
 * Our own build on Motion; none of the component sources ship this gesture.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { animate, motion, useMotionValue, useTransform, useReducedMotion } from "motion/react";
import { CornerUpLeft } from "lucide-react";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";

const THRESHOLD = 64;

export function SwipeToReply({ onReply, disabled, className, children }: { onReply: () => void; disabled?: boolean; className?: string; children: ReactNode }) {
  const [coarse, setCoarse] = useState(false);
  const reduce = useReducedMotion();
  const x = useMotionValue(0);
  const armed = useRef(false);
  const opacity = useTransform(x, [12, THRESHOLD], [0, 1]);
  const scale = useTransform(x, [12, THRESHOLD], [0.5, 1]);

  useEffect(() => {
    const m = window.matchMedia("(pointer: coarse)");
    const on = () => setCoarse(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);

  useEffect(
    () =>
      x.on("change", (v) => {
        const now = v > THRESHOLD;
        if (now !== armed.current) {
          armed.current = now;
          if (now) haptic("select");
        }
      }),
    [x],
  );

  if (!coarse || disabled) return <div className={className}>{children}</div>;

  return (
    <div className={cn("relative", className)}>
      <motion.span aria-hidden style={{ opacity, scale }} className="absolute top-1/2 left-1 grid size-8 -translate-y-1/2 place-items-center rounded-full bg-surface text-ink-2 shadow-card">
        <CornerUpLeft className="size-4" />
      </motion.span>
      <motion.div
        drag="x"
        dragDirectionLock
        dragConstraints={{ left: 0, right: 96 }}
        dragElastic={{ left: 0, right: 0.2 }}
        dragMomentum={false}
        dragSnapToOrigin={false}
        style={{ x, touchAction: "pan-y" }}
        onDragEnd={() => {
          const fire = armed.current;
          armed.current = false;
          animate(x, 0, reduce ? { duration: 0 } : { type: "spring", stiffness: 600, damping: 40 });
          if (fire) onReply();
        }}
        data-no-drag
      >
        {children}
      </motion.div>
    </div>
  );
}
