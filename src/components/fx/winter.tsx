/**
 * Christmas scenes (16 Dec 2026), drawn here as original SVG. Inspired by how Christmas apps on Dribbble use one
 * illustration in the header or splash and keep the working UI clean.
 *
 *   Sleigh          Santa in his sleigh with three reindeer, Rudolph in front (nose glows)
 *   SleighFlight    the sleigh crosses the screen once a day, leaving a sparkle trail
 *   MoonLoader      the start loading screen: the sleigh flies across a full moon over snowy hills, snow inside
 *   SidebarScene    the sidebar's empty space: hills, a fir, a reindeer grazing, a cabin with a lit window
 *
 * All decoration: aria-hidden, no clicks, nothing when decorations are off or reduced motion asks for stillness
 * (the scenes then sit still).
 */
import { cue, useSounds } from "@/app/flow/sound";
import { whenCalm } from "@/lib/calm";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { useFestiveSwitch, useSeason } from "./festive";

/** On only at Christmas with decorations on. */
export function useChristmasOn() {
  const on = useFestiveSwitch();
  const season = useSeason();
  return on && season === "christmas";
}

function Reindeer({ x, nose = false, phase = 0, still }: { x: number; nose?: boolean; phase?: number; still: boolean }) {
  const legs = still ? "" : "animate-[sv-gallop_.5s_ease-in-out_infinite]";
  return (
    <g transform={`translate(${x} 0)`}>
      {/* body */}
      <ellipse cx="14" cy="22" rx="11" ry="5.5" fill="#8a5a36" />
      <ellipse cx="14" cy="24" rx="8" ry="2.6" fill="#b4825a" />
      {/* legs: front pair and back pair stretch and tuck */}
      <g className={legs} style={{ animationDelay: `${phase}s`, transformOrigin: "14px 24px" }}>
        <path d="M21 25 l5 6 M19 26 l2 7" stroke="#6b4428" strokeWidth="2" strokeLinecap="round" />
        <path d="M7 25 l-5 5 M9 26 l-2 7" stroke="#6b4428" strokeWidth="2" strokeLinecap="round" />
      </g>
      {/* neck, head */}
      <path d="M22 20 q4 -5 6 -10" stroke="#8a5a36" strokeWidth="5" strokeLinecap="round" fill="none" />
      <ellipse cx="31" cy="9" rx="5.2" ry="3.6" fill="#8a5a36" />
      <circle cx="30.5" cy="7.6" r=".9" fill="#1b1a17" />
      <circle cx="36" cy="9.4" r={nose ? 2.1 : 1.3} fill={nose ? "#e0352f" : "#3b2516"} className={nose ? "sv-nose" : undefined} />
      {nose && <circle cx="36" cy="9.4" r="4.5" fill="#ff5a4f" opacity=".28" className={`sv-nose ${still ? "" : "animate-[sv-twinkle_1.4s_ease-in-out_infinite]"}`} />}
      {/* antlers */}
      <path d="M29 5.5 l-2 -5 M28 3 l-3 -1 M31.5 5.5 l2 -5 M33 2.5 l3 -1" stroke="#c9a273" strokeWidth="1.3" strokeLinecap="round" />
      {/* ear, tail */}
      <path d="M27 7 l-3 -1.5" stroke="#6b4428" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="3.5" cy="20" r="2" fill="#f1e6d6" />
      {/* harness */}
      <path d="M8 21 h14" stroke="#c8302c" strokeWidth="1.6" />
      <circle cx="18" cy="21" r="1" fill="#f1d27a" />
    </g>
  );
}

/** Santa's sleigh with three reindeer (Rudolph leads). 240 by 48 units, facing right. */
export function Sleigh({ className, still = false }: { className?: string; still?: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 240 48" className={className}>
      {/* reins */}
      <path d="M60 26 C 100 18, 140 18, 205 16" stroke="#8a2420" strokeWidth="1" fill="none" opacity=".8" />
      <Reindeer x={82} phase={0.25} still={still} />
      <Reindeer x={128} phase={0.1} still={still} />
      <Reindeer x={174} nose still={still} />
      {/* sleigh */}
      <g>
        <path d="M6 36 q2 6 10 6 h42 q6 0 8 -4" stroke="#d8a23a" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        <path d="M10 18 q-4 0 -4 6 v6 q0 6 6 6 h40 q8 0 12 -10 l2 -8 h-10 q-4 6 -10 6 h-24 q-4 0 -4 -6 z" fill="#c8302c" />
        <path d="M18 24 h30" stroke="#f1d27a" strokeWidth="1.4" />
        {/* the sack */}
        <path d="M14 18 q-2 -10 6 -12 q6 -1 7 6 q1 4 -1 6 z" fill="#8a5a36" />
        <path d="M17 9 q4 -3 8 1" stroke="#c8302c" strokeWidth="1.2" fill="none" />
        {/* Santa */}
        <circle cx="38" cy="15" r="6.5" fill="#c8302c" />
        <circle cx="38" cy="8" r="3.6" fill="#f2c9a6" />
        <path d="M34.4 9 q3.6 6 7.2 0 q-1 4.5 -3.6 4.5 q-2.6 0 -3.6 -4.5 z" fill="#ffffff" />
        <path d="M34.3 7 q3 -6 7.5 -1.5 l2.5 -1.5 l-1.8 3.4 z" fill="#c8302c" />
        <circle cx="44.6" cy="4.4" r="1.4" fill="#ffffff" />
        <path d="M34.5 7.2 h7.2" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M44 15 q8 -2 14 6" stroke="#c8302c" strokeWidth="3" strokeLinecap="round" fill="none" />
      </g>
    </svg>
  );
}

const FLIGHT_KEY = () => `sv:sleigh:${new Date().toISOString().slice(0, 10)}`;

/**
 * The sleigh crosses the screen once a day (the first time the app opens that day), in about 9 seconds, high up
 * where nothing is read. A trail of little sparkles follows it.
 */
export function SleighFlight() {
  const on = useChristmasOn();
  const reduce = Boolean(useReducedMotion());
  const [fly, setFly] = useState(false);
  useEffect(() => {
    if (!on || reduce) return;
    try {
      if (localStorage.getItem(FLIGHT_KEY())) return;
    } catch {
      return;
    }
    // Marked as flown when it takes off, not before (a re-run of this effect must not cancel today's flight).
    // It waits its turn with the other notices (src/lib/calm.ts): never over onboarding or a sheet.
    return whenCalm(
      "sleigh",
      () => {
        try {
          localStorage.setItem(FLIGHT_KEY(), "1");
        } catch {
          /* private mode */
        }
        setFly(true);
      },
      { after: 3_000, holdFor: 9_000 },
    );
  }, [on, reduce]);
  if (!fly) return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[58] h-28 overflow-hidden">
      <div className="absolute left-0 top-0 w-[200px] animate-[sv-sleigh_9s_cubic-bezier(.45,.05,.55,.95)_forwards] sm:w-[260px]" onAnimationEnd={() => setFly(false)}>
        <Sleigh className="w-full drop-shadow-[0_6px_10px_rgba(27,26,23,.18)]" />
        <span className="absolute -left-24 top-[58%] h-[2px] w-24 rounded-full bg-gradient-to-l from-[#f1d27a] to-transparent" />
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i} className="absolute top-[60%] size-1 rounded-full bg-[#f1d27a] animate-[sv-spark_1.2s_ease-out_infinite]" style={{ left: -18 - i * 16, animationDelay: `${i * 0.18}s` }} />
        ))}
      </div>
    </div>
  );
}

/**
 * The start loading screen at Christmas: a full moon, snowy hills, a fir, snow falling inside the circle, and the
 * sleigh flying across the moon in a loop. 200 px across.
 */
export function MoonLoader() {
  const reduce = Boolean(useReducedMotion());
  return (
    <div aria-hidden className="relative size-[200px] overflow-hidden rounded-full bg-[radial-gradient(circle_at_50%_40%,#2d3e5c_0%,#1c2740_70%,#141c2f_100%)] shadow-[0_24px_60px_-24px_rgba(28,39,64,.7)] ring-1 ring-black/10">
      {/* stars */}
      {[
        [30, 40], [150, 30], [170, 70], [56, 22], [120, 52], [24, 92],
      ].map(([x, y], i) => (
        <span key={i} className={`absolute size-[3px] rounded-full bg-white/80 ${reduce ? "" : "animate-[sv-twinkle_2.4s_ease-in-out_infinite]"}`} style={{ left: x, top: y, animationDelay: `${i * 0.4}s` }} />
      ))}
      {/* moon */}
      <span className="absolute left-[58px] top-[34px] size-[92px] rounded-full bg-[radial-gradient(circle_at_40%_38%,#fffaf0,#f3e7cf_70%,#e8d8b8)] shadow-[0_0_40px_10px_rgba(255,244,220,.25)]" />
      {/* sleigh across the moon */}
      <div className={`absolute left-0 top-[64px] w-[130px] ${reduce ? "translate-x-[40px]" : "animate-[sv-moon-sleigh_3.6s_linear_infinite]"}`}>
        <Sleigh className="w-full [&_:not(.sv-nose)]:!fill-[#1b2236] [&_:not(.sv-nose)]:!stroke-[#1b2236]" still={reduce} />
      </div>
      {/* snow inside */}
      {!reduce &&
        Array.from({ length: 14 }, (_, i) => (
          <span key={i} className="absolute top-[-6px] size-[3px] rounded-full bg-white/90 animate-[sv-moon-snow_3s_linear_infinite]" style={{ left: 8 + ((i * 37) % 184), animationDelay: `${(i * 0.23) % 3}s`, animationDuration: `${2.4 + (i % 4) * 0.5}s` }} />
        ))}
      {/* hills, a fir, a cabin */}
      <svg viewBox="0 0 200 70" className="absolute inset-x-0 bottom-0 w-full">
        <path d="M0 40 C40 20 80 30 110 36 S170 26 200 34 V70 H0 Z" fill="#dfe7f2" />
        <path d="M0 52 C50 38 90 50 130 46 S180 44 200 50 V70 H0 Z" fill="#ffffff" />
        <path d="M150 42 l9 -20 l9 20 z M152 34 l7 -16 l7 16 z" fill="#2f6b3a" />
        <rect x="157.5" y="42" width="3" height="4" fill="#6b4428" />
        <rect x="36" y="34" width="20" height="13" fill="#8a5a36" />
        <path d="M33 35 l13 -9 l13 9 z" fill="#ffffff" />
        <rect x="43" y="38" width="5" height="5" fill="#f7c548" className={reduce ? "" : "animate-[sv-twinkle_2s_ease-in-out_infinite]"} />
      </svg>
    </div>
  );
}

/**
 * The sidebar's empty space: a small winter scene. A reindeer grazing by a fir, a cabin with a lit window, a few
 * flakes. Shown above Credits; 88 px high, 64 on shorter screens such as phones (17 Dec 2026: it used to hide below
 * 780 px, so phones never showed it), hidden only under 600 px.
 */
export function SidebarScene() {
  const [sounds] = useSounds();
  const nextPlay = useRef(0);
  const on = useChristmasOn();
  const reduce = Boolean(useReducedMotion());
  if (!on) return null;
  return (
    <button type="button" aria-label="Play Jingle Bells" title={sounds ? "Play Jingle Bells" : "Sounds are off"} disabled={!sounds}
      onClick={() => {
        const now = performance.now();
        if (now < nextPlay.current) return;
        nextPlay.current = now + 2600;
        cue("christmas");
      }}
      className="relative enabled:cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 h-[88px] shrink-0 overflow-hidden rounded-xl [@media(max-height:780px)]:h-16 [@media(max-height:600px)]:hidden bg-gradient-to-b from-[#e9eff7] to-[#f7f4ee] ring-1 ring-line dark:from-[#1c2740] dark:to-[#253252]">
      <span className="absolute right-4 top-3 size-7 rounded-full bg-[#fff7e4] shadow-[0_0_18px_4px_rgba(255,236,190,.55)] dark:bg-[#f3e7cf]" />
      {!reduce &&
        Array.from({ length: 8 }, (_, i) => (
          <span key={i} className="absolute top-[-4px] size-[3px] rounded-full bg-white shadow-[0_0_0_.5px_rgba(84,112,150,.4)] animate-[sv-moon-snow_4s_linear_infinite]" style={{ left: 10 + ((i * 29) % 220), animationDelay: `${i * 0.5}s` }} />
        ))}
      <svg viewBox="0 0 240 88" preserveAspectRatio="xMidYMax slice" className="absolute inset-0 h-full w-full">
        <path d="M0 60 C50 46 100 56 140 58 S210 48 240 54 V88 H0 Z" className="fill-[#dde6f1] dark:fill-[#3a4a6b]" />
        <path d="M0 72 C60 62 120 72 170 68 S220 66 240 70 V88 H0 Z" fill="#ffffff" />
        {/* firs */}
        <path d="M24 66 l10 -26 l10 26 z M27 54 l7 -20 l7 20 z" fill="#2f6b3a" />
        <path d="M200 64 l7 -18 l7 18 z" fill="#3c7d46" />
        {/* presents under the fir (17 Dec 2026) */}
        <rect x="45" y="63" width="10" height="8" rx="1" fill="#c8302c" />
        <rect x="49" y="63" width="2" height="8" fill="#f1d27a" />
        <rect x="56" y="66" width="8" height="5" rx="1" fill="#2b5d9e" />
        <rect x="59.2" y="66" width="1.6" height="5" fill="#ffffff" />
        <rect x="47" y="57" width="7" height="6" rx="1" fill="#d8a23a" />
        <rect x="49.8" y="57" width="1.4" height="6" fill="#c8302c" />
        {/* cabin */}
        <rect x="150" y="52" width="26" height="16" fill="#8a5a36" />
        <path d="M146 53 l17 -12 l17 12 z" fill="#ffffff" stroke="#c9d4e3" strokeWidth=".8" />
        <rect x="158" y="57" width="6" height="6" fill="#f7c548" className={reduce ? "" : "animate-[sv-twinkle_2.2s_ease-in-out_infinite]"} />
        <path d="M170 44 v-6 h4 v9" fill="#6b4428" />
      </svg>
      {/* a reindeer grazing */}
      <svg viewBox="0 0 40 36" className={`absolute bottom-[12px] left-[78px] h-9 w-10 ${reduce ? "" : "origin-bottom animate-[sv-graze_5s_ease-in-out_infinite]"}`}>
        <Reindeer x={0} nose still />
      </svg>
    </button>
  );
}
