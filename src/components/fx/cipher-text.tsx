/**
 * Text that decodes out of scrambled characters. Each letter sits in a cell
 * as wide as the real letter (the real one is there, invisible, holding the
 * width), so the line never shifts while it scrambles.
 *
 *   trigger   "view" (first time it scrolls into view), "mount", or "manual"
 *   order     letters lock left to right, or in random order
 *   from      "blank" types the cipher in; "scrambled" starts full
 *   hover     "replay" decodes again when the pointer enters
 *   a11y      screen readers get the real text; reduced motion shows it at once
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ElementType } from "react";
import { cn } from "@/lib/utils";

export type CipherTextHandle = { replay: () => void };

export type CipherTextProps = {
  text: string;
  as?: ElementType;
  /** Seconds for the whole line. */
  duration?: number;
  /** Seconds each letter scrambles before it locks. */
  scramble?: number;
  /** Character changes per second while scrambling. */
  rate?: number;
  trigger?: "view" | "mount" | "manual";
  order?: "left" | "random";
  from?: "blank" | "scrambled";
  hover?: "replay" | "none";
  /** Opacity of letters still scrambling. */
  dim?: number;
  onComplete?: () => void;
  className?: string;
};

const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghijkmnopqrstuvwxyz";
const DIGIT = "23456789";
const MARK = "#%&*+=/<>";

function cipherFor(ch: string) {
  if (/[A-Z]/.test(ch)) return UPPER;
  if (/[a-z]/.test(ch)) return LOWER;
  if (/[0-9]/.test(ch)) return DIGIT;
  return MARK;
}
const pick = (set: string) => set[Math.floor(Math.random() * set.length)];
const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const CipherText = forwardRef<CipherTextHandle, CipherTextProps>(function CipherText(
  { text, as: Tag = "span", duration = 1.2, scramble = 0.4, rate = 16, trigger = "view", order = "left", from = "blank", hover = "none", dim = 0.45, onComplete, className },
  ref,
) {
  const chars = useMemo(() => [...text], [text]);
  const [shown, setShown] = useState<(string | null)[]>(() => (trigger === "manual" ? chars : chars.map(() => null)));
  const [locked, setLocked] = useState<boolean[]>(() => chars.map(() => trigger === "manual"));
  const el = useRef<HTMLElement>(null);
  const raf = useRef(0);
  const played = useRef(false);

  const play = useCallback(() => {
    cancelAnimationFrame(raf.current);
    if (reduced()) {
      setShown(chars);
      setLocked(chars.map(() => true));
      onComplete?.();
      return;
    }
    const n = chars.length;
    const ranks = chars.map((_, i) => i);
    if (order === "random") ranks.sort(() => Math.random() - 0.5);
    const span = Math.max(0.05, duration - scramble);
    // When each letter starts scrambling and when it locks, in seconds.
    const lockAt = chars.map((_, i) => scramble + (n > 1 ? (ranks[i] / (n - 1)) * span : 0));
    const startAt = lockAt.map((t) => (from === "blank" ? t - scramble : 0));
    const t0 = performance.now();
    let lastSwap = 0;
    let frame = chars.map((c) => (/\s/.test(c) ? c : pick(cipherFor(c))));
    const step = (now: number) => {
      const t = (now - t0) / 1000;
      if (now - lastSwap > 1000 / rate) {
        lastSwap = now;
        frame = chars.map((c) => (/\s/.test(c) ? c : pick(cipherFor(c))));
      }
      setShown(chars.map((c, i) => (t >= lockAt[i] ? c : t >= startAt[i] ? frame[i] : null)));
      setLocked(chars.map((_, i) => t >= lockAt[i]));
      if (t < duration) raf.current = requestAnimationFrame(step);
      else onComplete?.();
    };
    raf.current = requestAnimationFrame(step);
  }, [chars, duration, from, onComplete, order, rate, scramble]);

  useImperativeHandle(ref, () => ({ replay: play }), [play]);

  useEffect(() => {
    if (trigger === "mount") play();
    if (trigger !== "view" || !el.current) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting && !played.current) {
          played.current = true;
          play();
        }
      },
      { threshold: 0.4 },
    );
    io.observe(el.current);
    return () => io.disconnect();
  }, [play, trigger]);

  // New text decodes in place.
  useEffect(() => {
    if (played.current || trigger === "mount") play();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  return (
    <Tag ref={el} aria-label={text} className={cn("inline-block whitespace-pre-wrap", className)} onPointerEnter={hover === "replay" ? play : undefined}>
      {chars.map((c, i) =>
        /\s/.test(c) ? (
          <span key={i} aria-hidden>
            {c}
          </span>
        ) : (
          <span key={i} aria-hidden className="inline-grid">
            <span className="invisible [grid-area:1/1]">{c}</span>
            <span className="overflow-hidden text-center transition-opacity duration-150 [grid-area:1/1]" style={{ opacity: locked[i] ? 1 : dim }}>
              {shown[i] ?? ""}
            </span>
          </span>
        ),
      )}
    </Tag>
  );
});
