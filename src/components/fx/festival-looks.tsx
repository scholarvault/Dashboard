/**
 * The look of each festival in the admin's calendar (13 Dec 2026). useFestival() says which festival is live for
 * this visitor (or the admin's preview); this draws it. Light on purpose: SVG and CSS for the decorations, one
 * small canvas for falling things (40 at most, paused when the tab is hidden), nothing under reduced motion except
 * the still decorations. Off when the person switched decorations off in Settings (useFestiveSwitch).
 *
 * Christmas ("snow") keeps the snowfall in festive.tsx; every other theme is drawn here:
 *   confetti (New Year)       gold confetti once per day, then a few gold sparkles
 *   kolam (Pongal)            a kolam border of dots and loops along the top, falling rice-white dots
 *   tricolour / merah-putih / jalur-gemilang / stars   a thin flag line along the top
 *   flowers (Ganesh, Navratri, Janmashtami)            a marigold toran along the top, falling petals
 *   diyas (Diwali, Gurpurab)  string lights along the top and three diyas glowing bottom left
 *   lanterns (Chinese New Year) two red lanterns swaying at the top corners
 *   crescent (Eid)            a crescent and star top right, warm string lights
 *   colours (Holi)            soft colour powder drifting
 *   pookalam (Onam)           a pookalam flower circle top right, falling petals
 *   lotus / spring / calm     falling petals (lotus, spring) or nothing but the greeting (calm)
 *   harvest / bonfire         warm embers rising
 *   autumn                    falling leaves
 *   fireworks                 a firework burst now and then
 *   quiet / rakhi             a thin line only
 * Plus the greeting: a small pill at the top, once a day, with the local greeting when there is one.
 */
import { whenCalm } from "@/lib/calm";
import { audio, TAP_EVENTS } from "@/components/hairline/ui-sounds";
import { MoonLoader } from "./winter";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { X } from "lucide-react";
import { seasonOn, useFestiveSwitch } from "./festive";
import { useFestival, type Festival } from "./festival-calendar";

type Fall = { shape: "dot" | "petal" | "leaf" | "confetti" | "ember" | "powder"; colors: string[]; count: number; speed: number; rise?: boolean };
const FALL: Record<string, Fall | undefined> = {
  confetti: { shape: "confetti", colors: ["#d8a23a", "#f1d27a", "#b06e16"], count: 26, speed: 0.6 },
  kolam: { shape: "dot", colors: ["#f4efe6", "#e8dcc7"], count: 22, speed: 0.35 },
  flowers: { shape: "petal", colors: ["#f2a33a", "#f7c548", "#e8742b"], count: 22, speed: 0.45 },
  pookalam: { shape: "petal", colors: ["#f2a33a", "#f7c548", "#d9473b", "#ffffff"], count: 22, speed: 0.45 },
  colours: { shape: "powder", colors: ["#f26d9c", "#f2c94c", "#5bc0be", "#8e7cc3", "#6fcf97"], count: 18, speed: 0.3 },
  lotus: { shape: "petal", colors: ["#f4b6c8", "#f8d3df"], count: 16, speed: 0.35 },
  spring: { shape: "petal", colors: ["#f4b6c8", "#fbe3a4", "#cfe8c4"], count: 16, speed: 0.35 },
  harvest: { shape: "ember", colors: ["#f2a33a", "#e8742b"], count: 18, speed: 0.4, rise: true },
  bonfire: { shape: "ember", colors: ["#f2a33a", "#e8742b", "#f7c548"], count: 22, speed: 0.45, rise: true },
  autumn: { shape: "leaf", colors: ["#c8752a", "#a9542a", "#d9a441"], count: 16, speed: 0.4 },
  halloween: { shape: "leaf", colors: ["#e8742b", "#f2862f", "#6b4c9a"], count: 16, speed: 0.4 },
  fireworks: { shape: "ember", colors: ["#f7c548", "#e8463d", "#7fc8f8"], count: 20, speed: 0.5, rise: true },
  diyas: { shape: "ember", colors: ["#f7c548", "#f2a33a"], count: 12, speed: 0.25, rise: true },
};
const LINE: Record<string, string[] | undefined> = {
  tricolour: ["#FF9933", "#FFFFFF", "#138808"],
  "merah-putih": ["#CE1126", "#FFFFFF"],
  "jalur-gemilang": ["#CC0001", "#FFFFFF", "#010066", "#FFCC00"],
  stars: ["#B22234", "#FFFFFF", "#3C3B6E"],
  quiet: ["#8a857b"],
  rakhi: ["#e8742b", "#f7c548", "#d9473b"],
};

/** Falling (or rising) things on one small canvas. */
function Particles({ fall }: { fall: Fall }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    let w = 0;
    let h = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const size = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      cv.width = w * dpr;
      cv.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    size();
    const make = (anywhere: boolean) => ({
      x: Math.random() * w,
      y: anywhere ? Math.random() * h : fall.rise ? h + 10 : -10,
      r: fall.shape === "powder" ? 10 + Math.random() * 16 : 2 + Math.random() * 3.5,
      vy: (0.4 + Math.random() * 0.8) * fall.speed * (fall.rise ? -1 : 1),
      vx: (Math.random() - 0.5) * 0.4,
      a: Math.random() * Math.PI * 2,
      va: (Math.random() - 0.5) * 0.04,
      c: fall.colors[Math.floor(Math.random() * fall.colors.length)],
      o: fall.shape === "powder" ? 0.18 + Math.random() * 0.12 : 0.55 + Math.random() * 0.4,
    });
    const ps = Array.from({ length: fall.count }, () => make(true));
    let raf = 0;
    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      for (const p of ps) {
        p.y += p.vy;
        p.x += p.vx + Math.sin(p.a) * 0.3;
        p.a += p.va;
        if ((!fall.rise && p.y > h + 20) || (fall.rise && p.y < -20) || p.x < -30 || p.x > w + 30) Object.assign(p, make(false));
        ctx.globalAlpha = p.o;
        ctx.fillStyle = p.c;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.a);
        if (fall.shape === "confetti") ctx.fillRect(-p.r, -p.r / 2.5, p.r * 2, p.r / 1.25);
        else if (fall.shape === "petal" || fall.shape === "leaf") {
          ctx.beginPath();
          ctx.ellipse(0, 0, p.r * (fall.shape === "leaf" ? 1.8 : 1.4), p.r * 0.7, 0, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(draw);
    };
    const vis = () => {
      cancelAnimationFrame(raf);
      if (document.visibilityState === "visible") raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    window.addEventListener("resize", size);
    document.addEventListener("visibilitychange", vis);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", size);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [fall]);
  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-[45] h-full w-full" />;
}

/** A thin line of colours along the very top (national days, quiet days). */
function FlagLine({ colors }: { colors: string[] }) {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[46] flex h-[3px]">
      {colors.map((c, i) => (
        <span key={i} className="flex-1" style={{ background: c, boxShadow: c === "#FFFFFF" ? "inset 0 -1px 0 rgba(0,0,0,.08)" : undefined }} />
      ))}
    </div>
  );
}

/** Repeating SVG strip along the top: kolam, marigold toran, string lights. */
function TopStrip({ kind, still }: { kind: "kolam" | "toran" | "lights"; still: boolean }) {
  const id = `sv-strip-${kind}`;
  return (
    <svg aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[46] h-[22px] w-full" preserveAspectRatio="none">
      <defs>
        <pattern id={id} width={kind === "kolam" ? 28 : 34} height="22" patternUnits="userSpaceOnUse">
          {kind === "kolam" && (
            <g fill="none" stroke="#b06e16" strokeOpacity=".55" strokeWidth="1">
              <circle cx="7" cy="8" r="1.2" fill="#b06e16" fillOpacity=".6" stroke="none" />
              <circle cx="21" cy="8" r="1.2" fill="#b06e16" fillOpacity=".6" stroke="none" />
              <path d="M0 14 Q7 2 14 14 T28 14" />
              <path d="M0 14 Q7 22 14 14 T28 14" strokeOpacity=".35" />
            </g>
          )}
          {kind === "toran" && (
            <g>
              <path d="M0 4 Q17 12 34 4" stroke="#6b8e3a" strokeWidth="1" fill="none" />
              <circle cx="9" cy="9" r="4" fill="#f2a33a" />
              <circle cx="25" cy="9" r="4" fill="#f7c548" />
              <path d="M17 8 q-3 6 0 12 q3 -6 0 -12" fill="#6b8e3a" />
            </g>
          )}
          {kind === "lights" && (
            <g>
              <path d="M0 4 Q17 11 34 4" stroke="#7a6a4f" strokeWidth=".8" fill="none" />
              <circle cx="17" cy="9.5" r="2.6" fill="#f7c548" className={still ? "" : "animate-[sv-twinkle_2.4s_ease-in-out_infinite]"} />
            </g>
          )}
        </pattern>
      </defs>
      <rect width="100%" height="22" fill={`url(#${id})`} />
    </svg>
  );
}

function Corner({ kind, still }: { kind: "lanterns" | "crescent" | "pookalam" | "diyas" | "pumpkin"; still: boolean }) {
  if (kind === "pumpkin")
    return (
      <svg aria-hidden viewBox="0 0 60 60" className={`pointer-events-none fixed bottom-24 left-3 z-[46] size-11 md:bottom-4 md:left-[268px] ${still ? "" : "animate-[sv-sway_3.6s_ease-in-out_infinite]"}`} style={{ transformOrigin: "30px 56px" }}>
        <ellipse cx="22" cy="36" rx="15" ry="18" fill="#e8742b" />
        <ellipse cx="38" cy="36" rx="15" ry="18" fill="#e8742b" />
        <ellipse cx="30" cy="36" rx="16" ry="20" fill="#f2862f" />
        <path d="M30 17 q3 -8 9 -9" stroke="#4d6b2a" strokeWidth="3.5" fill="none" strokeLinecap="round" />
        <path d="M21 32 l4 -6 4 6 Z M31 32 l4 -6 4 6 Z M21 42 q9 8 18 0" fill="#2a1a0c" stroke="#2a1a0c" strokeWidth="1.5" />
      </svg>
    );
  if (kind === "lanterns")
    return (
      <>
        {[0, 1].map((i) => (
          <svg key={i} aria-hidden viewBox="0 0 40 80" className={`pointer-events-none fixed top-0 z-[46] h-16 w-8 origin-top ${i ? "right-3" : "left-3"} ${still ? "" : "animate-[sv-sway_3.4s_ease-in-out_infinite]"}`} style={{ animationDelay: `${i * -1.2}s` }}>
            <line x1="20" y1="0" x2="20" y2="18" stroke="#7a1f1f" strokeWidth="1.5" />
            <rect x="12" y="17" width="16" height="4" rx="1" fill="#d8a23a" />
            <ellipse cx="20" cy="40" rx="15" ry="19" fill="#c8302c" />
            <path d="M8 40 H32 M10 31 H30 M10 49 H30" stroke="#e7a14a" strokeOpacity=".7" />
            <rect x="12" y="58" width="16" height="4" rx="1" fill="#d8a23a" />
            <path d="M20 62 v12" stroke="#d8a23a" strokeWidth="2" />
          </svg>
        ))}
      </>
    );
  if (kind === "crescent")
    return (
      <svg aria-hidden viewBox="0 0 48 48" className="pointer-events-none fixed right-4 top-6 z-[46] size-10">
        <path d="M30 6a18 18 0 1 0 12 30A15 15 0 1 1 30 6Z" fill="#d8a23a" />
        <path d="M36 15l1.6 3.6 3.9.4-2.9 2.6.9 3.8-3.5-2-3.5 2 .9-3.8-2.9-2.6 3.9-.4Z" fill="#f1d27a" />
      </svg>
    );
  if (kind === "pookalam")
    return (
      <svg aria-hidden viewBox="0 0 60 60" className="pointer-events-none fixed right-3 top-5 z-[46] size-12 opacity-90">
        {[["#d9473b", 28], ["#f2a33a", 22], ["#f7c548", 16], ["#ffffff", 10], ["#6b8e3a", 5]].map(([c, r]) => (
          <circle key={String(c)} cx="30" cy="30" r={Number(r)} fill={String(c)} />
        ))}
        {Array.from({ length: 8 }, (_, i) => (
          <ellipse key={i} cx="30" cy="9" rx="3" ry="6" fill="#e8742b" transform={`rotate(${i * 45} 30 30)`} />
        ))}
      </svg>
    );
  return (
    <div aria-hidden className="pointer-events-none fixed bottom-24 left-3 z-[46] flex gap-2 md:bottom-4">
      {[0, 1, 2].map((i) => (
        <svg key={i} viewBox="0 0 30 30" className="size-7">
          <ellipse cx="15" cy="10" rx="3.2" ry="6" fill="#f7c548" className={still ? "" : "animate-[sv-flicker_1.6s_ease-in-out_infinite]"} style={{ animationDelay: `${i * -0.5}s`, transformOrigin: "15px 16px" }} />
          <path d="M3 18 Q15 30 27 18 Z" fill="#b5532a" />
          <path d="M3 18 H27" stroke="#8a3a1c" strokeWidth="1.5" />
        </svg>
      ))}
    </div>
  );
}

/** Once a day: the greeting, and the local one. */
function Greeting({ f }: { f: Festival }) {
  const key = `sv:festival-greeted:${f.key}:${new Date().toISOString().slice(0, 10)}`;
  const [due] = useState(() => {
    try {
      return !localStorage.getItem(key);
    } catch {
      return true;
    }
  });
  // Not the moment the app opens: it waits its turn (src/lib/calm.ts), after onboarding and other notices.
  const [open, setOpen] = useState(false);
  useEffect(() => (due ? whenCalm("festival-greeting", () => setOpen(true), { after: 25_000, holdFor: 7_000 }) : undefined), [due]);
  // It says hello and goes: after 7 seconds it closes by itself (and stays closed today).
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => close(), 7000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  if (!open) return null;
  function close() {
    try {
      localStorage.setItem(key, "1");
    } catch {
      /* private mode */
    }
    setOpen(false);
  }
  return (
    // Phones: just above the dock, so it never covers the header or the page's first buttons.
    <div role="status" className="fixed bottom-[calc(env(safe-area-inset-bottom,0px)+5.75rem)] left-1/2 z-[60] animate-[ui-fade-up_.3s_ease-out] md:bottom-auto md:top-3 flex max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-2 rounded-full border border-line bg-surface/95 py-1.5 pl-3.5 pr-1.5 text-[12.5px] text-ink shadow-float backdrop-blur">
      <span className="min-w-0 truncate">
        <span className="font-medium">{f.greeting}</span>
        {f.greeting_local && <span className="ml-1.5 text-ink-2">· {f.greeting_local}</span>}
      </span>
      <button type="button" aria-label="Close" onClick={close} className="grid size-6 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-sunken hover:text-ink">
        <X className="size-3.5" />
      </button>
    </div>
  );
}

/**
 * The festival's chime (13 Dec 2026): soft bells at Christmas, a short sparkle at New Year, made with WebAudio (no
 * file). Browsers block sound until the page is touched, so it plays on the first tap or key press, once a day, and
 * never if the person turned sounds off in Settings (sv:sounds = "off").
 */
function useFestivalChime(f: Festival | null | undefined, on: boolean) {
  useEffect(() => {
    if (!on || !f || !f.sound || f.sound === "none") return;
    try {
      if (localStorage.getItem("sv:sounds") === "off") return;
      const k = `sv:festival-chimed:${f.key}:${new Date().toISOString().slice(0, 10)}`;
      if (localStorage.getItem(k)) return;
      let done = false;
      const play = () => {
        if (done) return;
        // The shared context (ui-sounds.ts), unlocked by this same tap. On a phone the first touch's pointerdown
        // can't start sound, so this waits for an event that can, and counts the day only once it really played.
        const ac = audio();
        if (!ac) return;
        const go = () => {
          if (done || ac.state !== "running") return;
          done = true;
          stop();
          localStorage.setItem(k, "1");
          const out = ac.createGain();
          out.gain.value = 0.07; // quiet
          out.connect(ac.destination);
          // Bells: E6 G6 B6 E7, each a sine with a quick bright attack and a long fade, plus a soft octave partial.
          const notes = f.sound === "sparkle" ? [1568, 2093, 2637, 3136, 2637] : [1318.5, 1568, 1975.5, 2637];
          notes.forEach((hz, i) => {
            const t = ac.currentTime + 0.02 + i * (f.sound === "sparkle" ? 0.07 : 0.16);
            for (const [mult, amp] of [[1, 1], [2.01, 0.25]] as const) {
              const o = ac.createOscillator();
              const g = ac.createGain();
              o.type = mult === 1 ? "sine" : "triangle";
              o.frequency.value = hz * mult;
              g.gain.setValueAtTime(0, t);
              g.gain.linearRampToValueAtTime(amp, t + 0.008);
              g.gain.exponentialRampToValueAtTime(0.0008, t + 1.1);
              o.connect(g).connect(out);
              o.start(t);
              o.stop(t + 1.2);
            }
          });
        };
        if (ac.state === "running") go();
        else void ac.resume().then(go).catch(() => {});
      };
      const stop = () => TAP_EVENTS.forEach((t) => window.removeEventListener(t, play, true));
      TAP_EVENTS.forEach((t) => window.addEventListener(t, play, true));
      return stop;
    } catch {
      /* private mode or no audio */
    }
  }, [f, on]);
}

/**
 * The browser tab's icon, by festival (16 Dec 2026): public/icons/seasonal/<theme>-<size>.png, made from the real icon
 * by scripts/gen-seasonal-icons.mjs. The installed home-screen icon can't change from the web (phones keep the one they
 * saved), so only the tab icon follows the festival. Decorations off or no festival: the classic icon comes back.
 */
// Every theme has an icon except "quiet" (Gandhi Jayanti keeps the classic icon).
const ICON_THEME: Record<string, string> = {
  snow: "christmas", confetti: "confetti", kolam: "kolam", diyas: "diyas", tricolour: "tricolour", crescent: "crescent", lanterns: "lanterns",
  halloween: "halloween", autumn: "autumn", spring: "spring", stars: "stars", fireworks: "fireworks", "jalur-gemilang": "jalur-gemilang",
  "merah-putih": "merah-putih", calm: "calm", lotus: "lotus", colours: "colours", pookalam: "pookalam", flowers: "flowers", harvest: "harvest",
  bonfire: "bonfire", rakhi: "rakhi",
};
function useFestivalFavicon(theme: string | null) {
  useEffect(() => {
    const variant = theme ? ICON_THEME[theme] : undefined;
    if (!variant) return;
    const links = [...document.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="shortcut icon"]')];
    const before = links.map((l) => l.href);
    for (const l of links) {
      const size = /(\d+)\.png/.exec(l.href)?.[1] ?? "32";
      l.href = `/icons/seasonal/${variant}-${["32", "48"].includes(size) ? size : "48"}.png`;
    }
    return () => links.forEach((l, i) => (l.href = before[i]));
  }, [theme]);
}

/** The festival layer: mounted once in the app shell, beside festive.tsx's FestiveLayer. */
export function FestivalLayer() {
  const on = useFestiveSwitch();
  const f = useFestival();
  const reduce = Boolean(useReducedMotion());
  useFestivalChime(f, on);
  useFestivalFavicon(on && f ? f.theme : null);
  // Light-mode widget decorations (17 Dec 2026, index.css): body[data-festival-theme] picks the look.
  const theme = on && f ? f.theme : null;
  useEffect(() => {
    if (!theme) return;
    document.body.dataset.festivalTheme = theme;
    return () => void delete document.body.dataset.festivalTheme;
  }, [theme]);
  const confettiDone = useRef(false);
  useEffect(() => {
    if (!on || !f || f.theme !== "confetti" || reduce || confettiDone.current) return;
    confettiDone.current = true;
    const k = `sv:festival-confetti:${f.key}:${new Date().toISOString().slice(0, 10)}`;
    try {
      if (localStorage.getItem(k)) return;
      localStorage.setItem(k, "1");
    } catch {
      /* private mode */
    }
    void import("./festive").then((m) => m.burst("confetti"));
  }, [on, f, reduce]);
  if (!on || !f) return null;
  if (f.theme === "snow") return <Greeting f={f} />; // Christmas: festive.tsx draws the snow.
  const t = f.theme;
  const fall = FALL[t];
  return (
    <>
      <Greeting f={f} />
      {LINE[t] && <FlagLine colors={LINE[t]!} />}
      {t === "kolam" && <TopStrip kind="kolam" still={reduce} />}
      {(t === "flowers" || t === "pookalam") && <TopStrip kind="toran" still={reduce} />}
      {(t === "diyas" || t === "crescent") && <TopStrip kind="lights" still={reduce} />}
      {t === "lanterns" && <Corner kind="lanterns" still={reduce} />}
      {t === "crescent" && <Corner kind="crescent" still={reduce} />}
      {t === "pookalam" && <Corner kind="pookalam" still={reduce} />}
      {t === "diyas" && <Corner kind="diyas" still={reduce} />}
      {t === "halloween" && <Corner kind="pumpkin" still={reduce} />}
      {fall && !reduce && <Particles fall={fall} />}
    </>
  );
}

/**
 * The loading screen's festive scene (13 Dec 2026): the ScholarVault mark with the festival's touch (a snow cap and a
 * swinging bauble at Christmas, the theme's colours otherwise), and the greeting with the local one. Nothing when
 * decorations are off or no festival is live.
 */
/**
 * The loading screen (16 Dec 2026: centred, not a card at the top). The app icon, today's festival touch when
 * decorations are on (a bauble and snow cap at Christmas), the greeting, and a slim line that runs while the page
 * loads. Without a festival: the icon and "Getting your page ready".
 */
export function FestiveLoading() {
  const on = useFestiveSwitch();
  const f = useFestival();
  const reduce = Boolean(useReducedMotion());
  const fest = on && f ? f : null;
  // Before the calendar answers on a first visit, the dates stand in (as for the snow), so it's never the bare logo.
  const guess = on && f === undefined ? seasonOn() : null;
  const snow = fest?.theme === "snow" || guess === "christmas";
  // The festival's own app icon (public/icons/seasonal), as on the browser tab.
  const variant = fest ? ICON_THEME[fest.theme] : guess === "newyear" ? "confetti" : undefined;
  const tint = fest ? (LINE[fest.theme]?.[0] ?? FALL[fest.theme]?.colors[0] ?? "#d8a23a") : "#d8a23a";
  return (
    <div className="flex flex-col items-center gap-4 text-center">
      {snow ? (
        <MoonLoader />
      ) : (
      <div className="relative size-16">
        <img src={variant ? `/icons/seasonal/${variant}-180.png` : "/icons/favicon-180.png"} alt="" className="size-16 rounded-2xl shadow-card" />
        {snow && <span aria-hidden className="absolute -top-1.5 left-1.5 right-1.5 h-3 rounded-full bg-white shadow-[0_1px_0_rgba(84,112,150,.45)]" />}
        {fest && (
          <svg aria-hidden viewBox="0 0 20 30" className={`absolute -right-3 top-1 h-9 w-6 origin-top ${reduce ? "" : "animate-[sv-sway_2.6s_ease-in-out_infinite]"}`}>
            <line x1="10" y1="0" x2="10" y2="12" stroke="#8a857b" strokeWidth="1" />
            <circle cx="10" cy="19" r="7" fill={snow ? "#c8302c" : tint} />
            <rect x="7.5" y="10.5" width="5" height="3" rx="1" fill="#d8a23a" />
            <path d="M5 17 q5 3 10 0" stroke="#fff" strokeOpacity=".55" fill="none" />
          </svg>
        )}
      </div>
      )}
      <div className="min-w-0 max-w-[18rem]">
        {fest && <p className="text-[15px] font-semibold text-ink">{fest.greeting}</p>}
        {fest?.greeting_local && <p className="text-[13px] text-ink-2">{fest.greeting_local}</p>}
        <p className={fest ? "mt-1 text-[12px] text-ink-3" : "text-[13px] font-medium text-ink-2"}>Getting your page ready…</p>
      </div>
      <span aria-hidden className="relative h-1 w-32 overflow-hidden rounded-full bg-sunken">
        <span className={`absolute inset-y-0 left-0 w-1/3 rounded-full bg-brand ${reduce ? "" : "animate-[sv-load_1.1s_ease-in-out_infinite]"}`} />
      </span>
    </div>
  );
}

/**
 * Christmas on the sign-in card (13 Dec 2026): a soft snow cap along its top edge, a sprig of holly at the left and
 * three small gift boxes stacked at the right, sitting on the edge. Decoration only: no clicks, never over a field.
 */
export function CardDecor() {
  const on = useFestiveSwitch();
  const f = useFestival();
  const reduce = Boolean(useReducedMotion());
  if (!on || !f || f.theme !== "snow") return null;
  return (
    <div aria-hidden data-card-decor className="pointer-events-none absolute inset-x-0 -top-[26px] z-10 h-[34px]">
      {/* snow cap on the card's top edge */}
      <svg viewBox="0 0 400 14" preserveAspectRatio="none" className="absolute inset-x-3 bottom-[1px] h-3 w-[calc(100%-24px)]">
        <path d="M0 14 C20 4 40 10 60 6 S100 2 130 8 S180 12 210 5 S270 2 300 8 S360 12 400 6 V14 Z" className="fill-white dark:fill-[#f1ede5]" />
        <path d="M0 14 C20 4 40 10 60 6 S100 2 130 8 S180 12 210 5 S270 2 300 8 S360 12 400 6" fill="none" stroke="rgba(84,112,150,.35)" strokeWidth="1" />
      </svg>
      {/* holly */}
      <svg viewBox="0 0 44 26" className="absolute bottom-2 left-5 h-6 w-10">
        <path d="M6 16 C10 6 18 6 22 14 C18 12 14 14 12 20 Z" fill="#2f6b3a" />
        <path d="M38 16 C34 6 26 6 22 14 C26 12 30 14 32 20 Z" fill="#3c7d46" />
        <circle cx="20" cy="17" r="2.6" fill="#c8302c" />
        <circle cx="24.5" cy="18" r="2.4" fill="#b52a27" />
        <circle cx="22" cy="13.5" r="2.2" fill="#d23b35" />
      </svg>
      {/* gift boxes */}
      <div className={`absolute bottom-[3px] right-5 flex items-end gap-1 ${reduce ? "" : "[&>svg:nth-child(2)]:animate-[sv-sway_3.2s_ease-in-out_infinite] [&>svg:nth-child(2)]:origin-bottom"}`}>
        {[
          { w: 26, h: 22, box: "#c8302c", rib: "#f1d27a" },
          { w: 20, h: 28, box: "#2f6b3a", rib: "#f4efe6" },
          { w: 24, h: 18, box: "#d8a23a", rib: "#c8302c" },
        ].map((g, i) => (
          <svg key={i} viewBox={`0 0 ${g.w} ${g.h + 6}`} width={g.w} height={g.h + 6}>
            <rect x="1" y="6" width={g.w - 2} height={g.h} rx="2" fill={g.box} />
            <rect x={g.w / 2 - 2} y="6" width="4" height={g.h} fill={g.rib} />
            <rect x="0" y="5" width={g.w} height="4" rx="1.5" fill={g.box} stroke="rgba(0,0,0,.12)" strokeWidth=".6" />
            <path d={`M${g.w / 2} 6 C${g.w / 2 - 6} 0 ${g.w / 2 - 8} 6 ${g.w / 2} 6 C${g.w / 2 + 6} 0 ${g.w / 2 + 8} 6 ${g.w / 2} 6`} fill="none" stroke={g.rib} strokeWidth="1.6" />
          </svg>
        ))}
      </div>
    </div>
  );
}
