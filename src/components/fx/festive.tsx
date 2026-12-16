/**
 * Small moments of delight (12 Dec 2026).
 *
 * - burst("confetti" | "balloons"): a short celebration for good news (accepted, certificate, registered, reward).
 * - Snowfall and snow caps on widgets in the Christmas season; a New Year greeting after it.
 * - Everything honours "reduce motion" (system or Settings → Less motion) and the Settings switch "Season's
 *   decorations"; nothing blocks clicks (pointer-events: none) and the snow pauses when the tab is hidden.
 */
import { SleighFlight } from "./winter";
import { useFestival } from "./festival-calendar";
import { useEffect, useRef, useSyncExternalStore } from "react";

/* ── season and the on/off switch ────────────────────────── */

export type Season = "christmas" | "newyear" | null;

/** 10–30 Dec: Christmas. 31 Dec–6 Jan: New Year. Otherwise nothing. */
export function seasonOn(d = new Date()): Season {
  const m = d.getMonth() + 1;
  const day = d.getDate();
  if (m === 12 && day >= 10 && day <= 30) return "christmas";
  if ((m === 12 && day === 31) || (m === 1 && day <= 6)) return "newyear";
  return null;
}

const KEY = "sv:festive";
const listeners = new Set<() => void>();
function readOn() {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}
export function setFestive(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* private mode */
  }
  listeners.forEach((l) => l());
}
/** The decorations switch (Settings → Appearance). On by default in season. */
export function useFestiveSwitch(): boolean {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    readOn,
    () => true,
  );
}

const reducedMotion = () =>
  typeof window !== "undefined" && (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduce" || document.body.classList.contains("reduce-motion"));

/** The season to decorate for right now, or null when it's off, out of season, or motion is reduced. */
export function useSeason(): Season {
  const on = useFestiveSwitch();
  // The admin's calendar decides (13 Dec 2026): its Christmas is the snow, its New Year the confetti season. Until it
  // answers, the dates above stand in, so the first paint isn't bare.
  const f = useFestival();
  if (!on) return null;
  if (f === undefined) return seasonOn();
  return f?.theme === "snow" ? "christmas" : f?.theme === "confetti" ? "newyear" : null;
}

/* ── burst: confetti or balloons, once ───────────────────── */

const COLORS = ["#c08a2e", "#e0a145", "#1c1b18", "#2f7d4f", "#f4efe4", "#b7791f"];

export function burst(kind: "confetti" | "balloons" = "confetti") {
  if (typeof document === "undefined" || reducedMotion() || !readOn()) return;
  const canvas = Object.assign(document.createElement("canvas"), { width: innerWidth * devicePixelRatio, height: innerHeight * devicePixelRatio });
  Object.assign(canvas.style, { position: "fixed", inset: "0", width: "100vw", height: "100vh", pointerEvents: "none", zIndex: "9999" });
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(devicePixelRatio, devicePixelRatio);
  const W = innerWidth;
  const H = innerHeight;
  type P = { x: number; y: number; vx: number; vy: number; r: number; rot: number; vr: number; c: string; life: number };
  const parts: P[] = [];
  if (kind === "confetti")
    for (let i = 0; i < 140; i++) {
      const fromLeft = i % 2 === 0;
      parts.push({ x: fromLeft ? 0 : W, y: H * 0.65, vx: (fromLeft ? 1 : -1) * (4 + Math.random() * 7), vy: -(9 + Math.random() * 8), r: 4 + Math.random() * 4, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, c: COLORS[i % COLORS.length], life: 1 });
    }
  else
    for (let i = 0; i < 14; i++) parts.push({ x: W * (0.1 + Math.random() * 0.8), y: H + 40 + Math.random() * 120, vx: (Math.random() - 0.5) * 0.6, vy: -(2.2 + Math.random() * 1.6), r: 16 + Math.random() * 10, rot: Math.random() * 6, vr: 0.02, c: COLORS[i % 4], life: 1 });
  const start = performance.now();
  const DURATION = kind === "confetti" ? 2600 : 4200;
  const frame = (t: number) => {
    const k = (t - start) / DURATION;
    ctx.clearRect(0, 0, W, H);
    for (const p of parts) {
      if (kind === "confetti") {
        p.vy += 0.28;
        p.vx *= 0.99;
      } else p.x += Math.sin((t - start) / 600 + p.rot) * 0.4;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      ctx.globalAlpha = Math.max(0, 1 - Math.max(0, k - 0.7) / 0.3);
      ctx.save();
      ctx.translate(p.x, p.y);
      if (kind === "confetti") {
        ctx.rotate(p.rot);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2);
      } else {
        ctx.fillStyle = p.c;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.r * 0.8, p.r, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(28,27,24,.35)";
        ctx.beginPath();
        ctx.moveTo(0, p.r);
        ctx.quadraticCurveTo(6, p.r + 18, 0, p.r + 34);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (k < 1) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
}

/* ── snowfall ────────────────────────────────────────────── */

const isDark = () => document.documentElement.classList.contains("dark");

/**
 * One flake drawn once into a small canvas, then stamped with drawImage each frame (13 Dec 2026): far cheaper
 * than an arc with shadowBlur per flake per frame. Light mode: white flakes vanish on cream, so they are a soft
 * ice blue with a faint darker rim (what light-themed products do); dark mode keeps white flakes.
 */
function flakeSprite(kind: "dot" | "crystal" | "soft", dark: boolean, dpr: number): HTMLCanvasElement {
  if (kind === "soft") {
    // A near flake, out of focus (16 Dec 2026): a soft white disc with a faint cool edge, for depth.
    const size = 24;
    const c = Object.assign(document.createElement("canvas"), { width: Math.ceil(size * dpr), height: Math.ceil(size * dpr) });
    const g = c.getContext("2d")!;
    g.scale(dpr, dpr);
    // A solid white disc, softened by its own shadow (a gradient edge read as a hollow ring on white cards).
    g.filter = "blur(1.2px)";
    g.shadowColor = dark ? "rgba(0,0,0,.35)" : "rgba(70,96,134,.45)";
    g.shadowBlur = 4;
    g.shadowOffsetY = 1;
    g.fillStyle = "rgba(255,255,255,.95)";
    g.beginPath();
    g.arc(12, 12, 6.5, 0, Math.PI * 2);
    g.fill();
    return c;
  }
  const size = kind === "dot" ? 8 : 14; // logical px; a dot is drawn at radius up to 3, a crystal up to 6
  const c = Object.assign(document.createElement("canvas"), { width: Math.ceil(size * dpr), height: Math.ceil(size * dpr) });
  const g = c.getContext("2d")!;
  g.scale(dpr, dpr);
  const m = size / 2;
  if (kind === "dot") {
    g.beginPath();
    g.arc(m, m, 3, 0, Math.PI * 2);
    if (dark) {
      g.shadowColor = "rgba(0,0,0,.35)";
      g.shadowBlur = 1.5;
      g.fillStyle = "rgba(255,255,255,.85)";
      g.fill();
    } else {
      // 16 Dec 2026: white with a soft cool shadow under it, the way snow reads on paper, instead of grey-blue dots.
      g.shadowColor = "rgba(70,96,134,.55)";
      g.shadowBlur = 2.2;
      g.shadowOffsetY = 0.6;
      g.fillStyle = "#ffffff";
      g.fill();
    }
  } else {
    g.strokeStyle = dark ? "rgba(255,255,255,.85)" : "#ffffff";
    if (!dark) {
      g.shadowColor = "rgba(70,96,134,.6)";
      g.shadowBlur = 1.6;
    }
    g.lineWidth = dark ? 1 : 1.3;
    g.lineCap = "round";
    g.translate(m, m);
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, -5.5);
      g.moveTo(0, -3.2);
      g.lineTo(-1.6, -4.6);
      g.moveTo(0, -3.2);
      g.lineTo(1.6, -4.6);
      g.stroke();
      g.rotate(Math.PI / 3);
    }
  }
  return c;
}

/**
 * Gentle flakes over the app. Light: about one flake per 18,000 px², slower on small screens; about one in
 * eight is a six-point crystal.
 *
 * Cheap by design (13 Dec 2026): sprites instead of shadowBlur, drawn at most 30 times a second, a canvas no
 * sharper than 2x, and no drawing at all while the page scrolls (it resumes a moment after) or is hidden.
 */
export function Snowfall() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (reducedMotion()) return;
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    const dpr = Math.min(2, devicePixelRatio || 1);
    let W = 0;
    let H = 0;
    type F = { x: number; y: number; r: number; v: number; d: number; crystal: boolean; soft: boolean; spin: number };
    let flakes: F[] = [];
    let sprites = { dot: flakeSprite("dot", isDark(), dpr), crystal: flakeSprite("crystal", isDark(), dpr), soft: flakeSprite("soft", isDark(), dpr) };
    const size = () => {
      W = innerWidth;
      H = innerHeight;
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Three depths (16 Dec 2026): small far dots, crystals, and a few big soft near flakes that fall faster.
      const n = Math.round((W * H) / 21000);
      flakes = Array.from({ length: n }, (_, i) => {
        const soft = i % 11 === 5;
        return { x: Math.random() * W, y: Math.random() * H, r: soft ? 8 + Math.random() * 6 : 0.9 + Math.random() * 2.1, v: soft ? 1 + Math.random() * 0.6 : 0.3 + Math.random() * 0.7, d: Math.random() * Math.PI * 2, crystal: !soft && i % 7 === 3, soft, spin: Math.random() * Math.PI };
      });
    };
    size();
    addEventListener("resize", size);
    // The theme can change while it snows: redraw the sprites for it.
    const themeWatch = new MutationObserver(() => {
      sprites = { dot: flakeSprite("dot", isDark(), dpr), crystal: flakeSprite("crystal", isDark(), dpr), soft: flakeSprite("soft", isDark(), dpr) };
    });
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    let raf = 0;
    let last = performance.now();
    let drawn = 0;
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      if (t - drawn < 32) return; // ~30 frames a second is plenty for slow snow
      drawn = t;
      const dt = Math.min(50, t - last) / 16;
      last = t;
      ctx.clearRect(0, 0, W, H);
      for (const f of flakes) {
        f.y += f.v * dt;
        f.d += 0.01 * dt;
        f.x += Math.sin(f.d) * 0.3 * dt;
        if (f.y > H + 6) {
          f.y = -6;
          f.x = Math.random() * W;
        }
        if (f.soft) {
          ctx.globalAlpha = 0.8;
          ctx.drawImage(sprites.soft, f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
          ctx.globalAlpha = 1;
        } else if (f.crystal) {
          const s = 7 + f.r * 2.2; // 9 to 14 px across
          ctx.save();
          ctx.translate(f.x, f.y);
          ctx.rotate(f.spin + f.d * 0.4);
          ctx.drawImage(sprites.crystal, -s / 2, -s / 2, s, s);
          ctx.restore();
        } else {
          const s = (f.r / 3) * 8; // the sprite is a radius-3 dot in an 8 px square
          ctx.drawImage(sprites.dot, f.x - s / 2, f.y - s / 2, s, s);
        }
      }
    };
    const start = () => {
      if (raf || document.hidden) return;
      last = performance.now();
      drawn = 0;
      raf = requestAnimationFrame(tick);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
    start();
    const vis = () => (document.hidden ? stop() : start());
    // While anything scrolls, the snow holds still and costs nothing; it picks up again just after.
    let resume = 0;
    const onScroll = () => {
      stop();
      window.clearTimeout(resume);
      resume = window.setTimeout(start, 160);
    };
    document.addEventListener("visibilitychange", vis);
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => {
      stop();
      window.clearTimeout(resume);
      themeWatch.disconnect();
      removeEventListener("resize", size);
      document.removeEventListener("visibilitychange", vis);
      document.removeEventListener("scroll", onScroll, { capture: true });
    };
  }, []);
  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-[60] h-screen w-screen" />;
}

/** Mounted once: marks the page for the season (snow caps in CSS) and lets it snow at Christmas. */
export function FestiveLayer() {
  const season = useSeason();
  useEffect(() => {
    if (season) document.body.dataset.festive = season;
    else delete document.body.dataset.festive;
    return () => void delete document.body.dataset.festive;
  }, [season]);
  return season === "christmas" ? (
    <>
      <Snowfall />
      <SleighFlight />
    </>
  ) : null;
}

/** A line for loading screens and greetings, by season. */
export function seasonGreeting(s: Season): string | null {
  if (s === "christmas") return "Season's greetings from ScholarVault";
  if (s === "newyear") return `Happy New Year ${new Date().getMonth() === 0 ? new Date().getFullYear() : new Date().getFullYear() + 1} from ScholarVault`;
  return null;
}
