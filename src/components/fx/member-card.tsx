/**
 * A membership card that tilts in 3D under the pointer and flips to show its
 * back. Not a payment card: ScholarVault never holds card details (payments
 * run on the provider's own checkout), so this carries the plan, the member
 * and the dates, nothing a payment form would ask for.
 *
 *   tilt      follows the pointer (spring), up to `tilt` degrees
 *   parallax  the name and number sit a little above the card face
 *   shine     a soft light follows the pointer across the foil
 *   flip      click, Enter or Space; the back says what the plan includes
 *   a11y      a button with a label; reduced motion keeps the card flat
 */
import { useState, type ReactNode } from "react";
import { motion, useMotionTemplate, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import { cn } from "@/lib/utils";

export type MemberCardProps = {
  plan: string;
  name: string;
  number: string;
  since: string;
  renews: string;
  /** The back of the card. */
  back: ReactNode;
  tilt?: number;
  className?: string;
};

export function MemberCard({ plan, name, number, since, renews, back, tilt = 12, className }: MemberCardProps) {
  const still = useReducedMotion();
  const [flipped, setFlipped] = useState(false);
  const px = useMotionValue(0.5);
  const py = useMotionValue(0.5);
  const spring = { stiffness: 220, damping: 22, mass: 0.6 };
  const rx = useSpring(useTransform(py, [0, 1], [tilt, -tilt]), spring);
  const ry = useSpring(useTransform(px, [0, 1], [-tilt, tilt]), spring);
  const lift = useSpring(1, spring);
  const shineX = useTransform(px, (v) => `${v * 100}%`);
  const shineY = useTransform(py, (v) => `${v * 100}%`);
  const shine = useMotionTemplate`radial-gradient(circle at ${shineX} ${shineY}, rgba(255,246,220,.38), rgba(255,246,220,0) 55%)`;
  const flip = useSpring(0, { stiffness: 160, damping: 20 });

  const toggle = () => {
    const next = !flipped;
    setFlipped(next);
    flip.set(next ? 180 : 0);
  };
  const rotateY = useTransform([ry, flip] as const, ([a, b]: number[]) => a + b);

  return (
    <div className={cn("[perspective:1100px]", className)}>
      <motion.button
        type="button"
        aria-label={`${plan} membership card for ${name}. ${flipped ? "Showing the back." : "Showing the front."} Press to turn it over.`}
        aria-pressed={flipped}
        onClick={toggle}
        onPointerMove={(e) => {
          if (still || e.pointerType !== "mouse") return;
          const r = e.currentTarget.getBoundingClientRect();
          px.set((e.clientX - r.left) / r.width);
          py.set((e.clientY - r.top) / r.height);
        }}
        onPointerEnter={(e) => !still && e.pointerType === "mouse" && lift.set(1.03)}
        onPointerLeave={() => {
          px.set(0.5);
          py.set(0.5);
          lift.set(1);
        }}
        style={still ? { rotateY: flipped ? 180 : 0 } : { rotateX: rx, rotateY, scale: lift }}
        className="relative block aspect-[1.586] w-full max-w-[380px] rounded-[18px] text-left outline-none [transform-style:preserve-3d] focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
      >
        {/* Front */}
        <span className="absolute inset-0 overflow-hidden rounded-[18px] bg-[#1b1a17] text-[#f4efe4] shadow-[0_24px_48px_-22px_rgba(27,26,23,.7)] ring-1 ring-white/10 [backface-visibility:hidden]">
          <span aria-hidden className="absolute inset-0 bg-[radial-gradient(120%_90%_at_100%_0%,rgba(201,154,62,.42),transparent_55%),radial-gradient(90%_80%_at_0%_100%,rgba(201,154,62,.18),transparent_60%)]" />
          <span aria-hidden className="absolute inset-0 opacity-[.07] [background-image:repeating-linear-gradient(115deg,#fff_0_1px,transparent_1px_6px)]" />
          {!still && <motion.span aria-hidden className="absolute inset-0 mix-blend-soft-light" style={{ background: shine }} />}
          <span className="absolute inset-0 flex flex-col justify-between p-[7%] [transform:translateZ(28px)]">
            <span className="flex items-start justify-between">
              <span className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-lg bg-[#f4efe4] text-[11px] font-bold text-[#1b1a17]">SV</span>
                <span className="text-[12px] font-semibold tracking-tight">ScholarVault</span>
              </span>
              <span className="rounded-full bg-gradient-to-r from-[#c99a3e] via-[#f1d995] to-[#b8873a] px-2.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-[.14em] text-[#2b2110]">{plan}</span>
            </span>
            <span className="font-mono text-[clamp(13px,4.6vw,17px)] tracking-[.16em] text-[#f4efe4]/95">{number}</span>
            <span className="flex items-end justify-between gap-3">
              <span className="min-w-0">
                <span className="block text-[9.5px] uppercase tracking-[.14em] text-[#f4efe4]/55">Member</span>
                <span className="block truncate text-[13.5px] font-semibold uppercase tracking-[.06em]">{name}</span>
              </span>
              <span className="flex shrink-0 gap-4 text-right">
                <span>
                  <span className="block text-[9.5px] uppercase tracking-[.14em] text-[#f4efe4]/55">Since</span>
                  <span className="block font-mono text-[12px]">{since}</span>
                </span>
                <span>
                  <span className="block text-[9.5px] uppercase tracking-[.14em] text-[#f4efe4]/55">Renews</span>
                  <span className="block font-mono text-[12px]">{renews}</span>
                </span>
              </span>
            </span>
          </span>
        </span>
        {/* Back */}
        <span className="absolute inset-0 overflow-hidden rounded-[18px] bg-[#24221e] text-[#f4efe4] shadow-[0_24px_48px_-22px_rgba(27,26,23,.7)] ring-1 ring-white/10 [backface-visibility:hidden] [transform:rotateY(180deg)]">
          <span aria-hidden className="absolute inset-0 bg-[radial-gradient(90%_70%_at_0%_0%,rgba(201,154,62,.22),transparent_60%)]" />
          <span className="absolute inset-0 flex flex-col justify-center p-[7%] text-[11.5px] leading-snug">{back}</span>
        </span>
      </motion.button>
      <p className="mt-2 text-center text-[11px] text-ink-3">{flipped ? "Tap to see the front" : "Tap the card to turn it over"}</p>
    </div>
  );
}
