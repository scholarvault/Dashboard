/**
 * Christmas, done quietly (13 Dec 2026). Everything here shows only in the Christmas season with the Settings
 * switch "Season's decorations" on (useSeason in ./festive), and every motion stops under reduced motion.
 *
 *   ChristmasLoading  the page loading scene: the ScholarVault mark under a light dusting of snow, a small
 *                     amber ornament swinging from its corner, and the season's greeting. CSS and SVG only.
 *   CardDecorations   sits on a sign-in card: two small gifts with ribbons on its top edge, a sprig of holly at
 *                     the corner and a soft snow cap along the top. Never over inputs or buttons (it lives
 *                     above the card's padding and ignores the pointer).
 *   useChristmasChime a short, soft bell chime (WebAudio, under 1.5 s) on the first tap or key press of the
 *                     day, only when Settings → Sounds is on. Browsers block audio before a gesture, so it
 *                     never tries to autoplay on load.
 */
import { useEffect } from "react";
import { LogoMark } from "@/components/brand/logo";
import { soundsOn } from "@/app/flow/sound";
import { cn } from "@/lib/utils";
import { seasonGreeting, useSeason } from "./festive";

/* ── the loading scene ───────────────────────────────────── */

export function ChristmasLoading() {
  const season = useSeason();
  if (season !== "christmas") return null;
  return (
    <div className="flex items-center gap-3 py-1" aria-hidden>
      <span className="relative inline-block size-11 shrink-0">
        <LogoMark size={44} />
        {/* A light dusting of snow on the mark's top edge. */}
        <svg viewBox="0 0 44 10" className="sv-snowcap absolute -top-[3px] left-0 h-[10px] w-11 overflow-visible">
          <path d="M3 6 Q5 1 10 3 Q13 0 18 2.5 Q22 0 26 2.5 Q31 0 34 3 Q39 1 41 6 Q38 7.5 34 6.5 Q30 8 26 6.8 Q22 8.2 18 6.8 Q13 8 9 6.6 Q5 8 3 6Z" />
        </svg>
        {/* An ornament on a thread from the corner, swinging gently. */}
        <span className="sv-ornament absolute -right-2 top-1 block h-6 w-3 origin-top">
          <span className="mx-auto block h-3 w-px bg-ink-3/60" />
          <svg viewBox="0 0 12 14" className="block h-3.5 w-3">
            <rect x="4.2" y="0" width="3.6" height="2.4" rx="0.6" fill="var(--color-ink-3)" />
            <circle cx="6" cy="8" r="5" fill="var(--brand)" />
            <path d="M2.6 6.6 Q6 5 9.4 6.6" stroke="#fff8" strokeWidth="0.8" fill="none" />
            <circle cx="4.2" cy="6.4" r="1" fill="#fff9" />
          </svg>
        </span>
      </span>
      <p className="text-[12px] text-ink-3">{seasonGreeting(season)}</p>
    </div>
  );
}

/* ── sign-in card decorations ────────────────────────────── */

function Gift({ w, h, box, ribbon, className }: { w: number; h: number; box: string; ribbon: string; className?: string }) {
  return (
    <svg viewBox={`0 0 ${w} ${h + 7}`} width={w} height={h + 7} className={className}>
      {/* the bow */}
      <path d={`M${w / 2} 7 C${w / 2 - 7} 0 ${w / 2 - 9} 6 ${w / 2} 7 C${w / 2 + 9} 6 ${w / 2 + 7} 0 ${w / 2} 7Z`} fill={ribbon} />
      {/* the box and its lid */}
      <rect x="1" y="7" width={w - 2} height={h} rx="2" fill={box} />
      <rect x="0" y="7" width={w} height="4" rx="1.4" fill={box} style={{ filter: "brightness(1.08)" }} />
      {/* the ribbon, both ways */}
      <rect x={w / 2 - 1.6} y="7" width="3.2" height={h} fill={ribbon} />
      <rect x="1" y={7 + h / 2} width={w - 2} height="2.6" fill={ribbon} opacity=".9" />
    </svg>
  );
}

export function CardDecorations({ dark = false }: { dark?: boolean }) {
  const season = useSeason();
  if (season !== "christmas") return null;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 z-10">
      {/* A soft snow cap along the card's top edge (inside the card's padding, above every field). */}
      <svg viewBox="0 0 400 12" preserveAspectRatio="none" className={cn("sv-snowcap absolute inset-x-4 -top-[3px] h-[11px] w-[calc(100%-2rem)]", dark && "sv-snowcap-dark")}>
        <path d="M0 6 Q20 0 46 4 Q70 -1 98 4 Q128 0 150 5 Q182 -1 214 4 Q246 0 270 5 Q300 -1 330 4 Q360 0 384 5 Q396 4 400 6 Q396 10 380 8.5 Q350 11 322 8.6 Q290 11 262 8.8 Q230 11 200 8.6 Q168 11 140 8.8 Q110 11 80 8.6 Q46 11 20 8.8 Q6 10 0 6Z" />
      </svg>
      {/* Two gifts sitting on the top edge, right of centre so the eyebrow and title stay clear. */}
      <span className="absolute -top-[29px] right-6 flex items-end gap-1">
        <Gift w={30} h={22} box={dark ? "#e7dfcf" : "#1c1b18"} ribbon="#d9a441" className="sv-gift" />
        <Gift w={20} h={15} box={dark ? "#3c5a46" : "#7d2f2a"} ribbon={dark ? "#f1ede5" : "#e8dcc4"} className="sv-gift" />
      </span>
      {/* A sprig of holly at the top-left corner. */}
      <svg viewBox="0 0 40 26" className="absolute -left-2 -top-3 h-[26px] w-10 -rotate-12">
        <path d="M18 14 C10 4 4 9 1 6 C4 12 2 14 6 17 C9 15 12 18 18 14Z" fill={dark ? "#5c8a68" : "#2f5d3f"} />
        <path d="M20 14 C28 4 34 9 38 7 C35 12 37 15 33 18 C30 15 27 18 20 14Z" fill={dark ? "#4f7d5c" : "#3b6b4a"} />
        <circle cx="17.5" cy="15.5" r="2.6" fill="#a8332c" />
        <circle cx="21.5" cy="16.5" r="2.4" fill="#b23a31" />
        <circle cx="19.4" cy="12.6" r="2.2" fill="#9c2f29" />
      </svg>
    </div>
  );
}

/* ── the chime ────────────────────────────────────────────── */

const CHIME_KEY = "sv:festive:chime";

/** A few bell-like notes, soft and short (about 1.3 s, quiet), made in the browser: nothing to download. */
export function christmasChime() {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  const ctx = new Ctx();
  const t0 = ctx.currentTime + 0.02;
  const master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
  // G5 E5 C6 G6: a little descending-then-rising carol figure; each a sine with a soft triangle overtone.
  const notes: [number, number][] = [
    [783.99, 0],
    [659.25, 0.16],
    [1046.5, 0.32],
    [1567.98, 0.5],
  ];
  for (const [freq, at] of notes) {
    for (const [type, mult, level] of [
      ["sine", 1, 0.09],
      ["triangle", 2.01, 0.02],
    ] as const) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq * mult;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0 + at);
      g.gain.exponentialRampToValueAtTime(level, t0 + at + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.75);
      osc.connect(g).connect(master);
      osc.start(t0 + at);
      osc.stop(t0 + at + 0.8);
    }
  }
  window.setTimeout(() => void ctx.close().catch(() => {}), 1600);
}

/** Once a day at most: the first tap or key press of the session plays the chime, if Sounds are on. */
export function useChristmasChime(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const today = new Date().toISOString().slice(0, 10);
    try {
      if (localStorage.getItem(CHIME_KEY) === today) return;
    } catch {
      return;
    }
    const first = () => {
      off();
      if (!soundsOn()) return;
      try {
        localStorage.setItem(CHIME_KEY, today);
      } catch {
        /* private mode: it may chime again tomorrow-ish, that's fine */
      }
      christmasChime();
    };
    const off = () => {
      window.removeEventListener("pointerdown", first, true);
      window.removeEventListener("keydown", first, true);
    };
    window.addEventListener("pointerdown", first, true);
    window.addEventListener("keydown", first, true);
    return off;
  }, [on]);
}
