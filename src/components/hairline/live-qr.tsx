"use client";

import * as React from "react";
import { RotateCw } from "lucide-react";
import { StatusButton, type ActionStatus } from "./status-button";
import { encodeQr, type QrLevel } from "./live-qr-encode";

/* ─────────────────────────────────────────────────────────
 * LIVE QR: a QR code that re-issues itself in place
 *
 *   arrive    the three eyes open, then the dark tiles turn
 *             over in a wave that runs out from them
 *   re-issue  a new value never blanks the code: only the tiles
 *             that differ turn over, in the same wave, tinted
 *             with your colour while they're edge-on
 *   expired   the tiles sink to a faint grain from the middle
 *             out and the code becomes its Refresh button
 *   scanned   the code clears and its own tiles fly in from all
 *             around to draw a check, in stroke order
 *
 * One canvas draws it, tile by tile; each tile turns on its own
 * spring and only ever turns forward, so typing fast re-aims it
 * instead of making it flicker back.
 * ───────────────────────────────────────────────────────── */

export type LiveQRStatus = "live" | "expired" | "scanned";

export interface LiveQRProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "children" | "color"> {
  /** What the code holds: a link, a payment request, an otpauth:// secret, any text. An empty string shows no code. */
  value: string;
  status?: LiveQRStatus;
  /** Shown as a button on an expired code. Throw or reject to keep it expired and say so. */
  onRefresh?: () => Promise<unknown> | void;
  /** Error correction. Defaults to M, or H when there's a logo. */
  level?: QrLevel;
  /** A mark in the middle of the code. */
  logo?: React.ReactNode;
  /** What the code is, for screen readers ("Scan to pay Kept"). */
  label?: string;
  /** Width in px; it shrinks with its container. */
  size?: number;
  /** The colour of the turning tiles and the check: any CSS colour. */
  color?: string;
  labels?: Partial<Record<"refresh" | "refreshing" | "expired" | "scanned", string>>;
}

const LABELS = { refresh: "Refresh code", refreshing: "Refreshing", expired: "Code expired", scanned: "Scanned" };
const QUIET = 3; // light modules around the code
const PI = Math.PI;
const EASE = "cubic-bezier(0.16,1,0.3,1)";

const reducedQuery = "(prefers-reduced-motion: reduce)";
const subscribeReduced = (onChange: () => void) => {
  const query = window.matchMedia(reducedQuery);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};
const useReducedMotion = () => React.useSyncExternalStore(subscribeReduced, () => window.matchMedia(reducedQuery).matches, () => false);

const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const inOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
/** Thrown: a slight overshoot, then settles. */
const thrown = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;

/* ── The engine: plain data the frame loop reads and writes ── */

/** Per-tile progress from `from` to `to`, linear; each tile has its own delay and duration. Eased when drawn. */
type Track = { from: Float32Array; to: number; start: number; delay: Float32Array; dur: Float32Array; end: number };
type Scalar = { from: number; to: number; start: number; dur: number };

interface Engine {
  canvas: HTMLCanvasElement | null;
  frame: number;
  last: number;
  reduced: boolean;
  ink: string;
  tint: string;
  width: number; // css px
  dpr: number;
  n: number; // modules per side, 0 before the first code
  level: QrLevel;
  minVersion: number;
  hasLogo: boolean;
  logoCells: number;
  arrived: boolean;
  status: LiveQRStatus;
  want: Uint8Array; // the bits of the current value
  // Per tile: its face at angle 0, its angle, speed and aim (a multiple of π), and when it may start turning.
  base: Uint8Array;
  angle: Float32Array;
  speed: Float32Array;
  aim: Float32Array;
  startAt: Float64Array;
  tile: Uint8Array; // 1 if drawn as a tile (not an eye, not under the logo)
  axis: Uint8Array; // 1: turns about a vertical axis (narrows), 0: about a horizontal one (flattens)
  wave: Float32Array; // ms after the eyes
  centre: Float32Array; // ms after the middle
  dim: Track;
  gather: Track;
  assigned: Uint8Array; // tiles that fly into the check
  toRow: Float32Array;
  toCol: Float32Array;
  eyesIn: Scalar;
  eyesDim: Scalar;
  eyesGather: Scalar;
  prev: { n: number; bits: Uint8Array; start: number } | null;
}

const scalar = (value: number): Scalar => ({ from: value, to: value, start: 0, dur: 1 });
const scalarAt = (s: Scalar, now: number) => s.from + (s.to - s.from) * clamp01((now - s.start) / s.dur);
function aimScalar(s: Scalar, to: number, now: number, dur: number) {
  s.from = scalarAt(s, now);
  s.to = to;
  s.start = now;
  s.dur = Math.max(1, dur);
}

function makeTrack(count: number, value: number): Track {
  const from = new Float32Array(count).fill(value);
  return { from, to: value, start: 0, delay: new Float32Array(count), dur: new Float32Array(count).fill(1), end: 0 };
}
const trackAt = (t: Track, i: number, now: number) => {
  const p = (now - t.start - t.delay[i]) / t.dur[i];
  return p <= 0 ? t.from[i] : p >= 1 ? t.to : t.from[i] + (t.to - t.from[i]) * p;
};
function aimTrack(t: Track, to: number, now: number, delay: Float32Array, dur: Float32Array, reduced: boolean) {
  let end = 0;
  for (let i = 0; i < t.from.length; i++) {
    t.from[i] = reduced ? to : trackAt(t, i, now);
    end = Math.max(end, delay[i] + dur[i]);
  }
  t.to = to;
  t.start = now;
  t.delay = delay;
  t.dur = reduced ? new Float32Array(t.from.length).fill(1) : dur;
  t.end = reduced ? 0 : end;
}

function createEngine(): Engine {
  const empty = new Uint8Array(0);
  return {
    canvas: null,
    frame: 0,
    last: 0,
    reduced: false,
    ink: "#111",
    tint: "#305dde",
    width: 0,
    dpr: 1,
    n: 0,
    level: "M",
    minVersion: 1,
    hasLogo: false,
    logoCells: 0,
    arrived: false,
    status: "live",
    want: empty,
    base: empty,
    angle: new Float32Array(0),
    speed: new Float32Array(0),
    aim: new Float32Array(0),
    startAt: new Float64Array(0),
    tile: empty,
    axis: empty,
    wave: new Float32Array(0),
    centre: new Float32Array(0),
    dim: makeTrack(0, 0),
    gather: makeTrack(0, 0),
    assigned: empty,
    toRow: new Float32Array(0),
    toCol: new Float32Array(0),
    eyesIn: scalar(0),
    eyesDim: scalar(0),
    eyesGather: scalar(0),
    prev: null,
  };
}

const isEye = (row: number, col: number, n: number) => (row < 8 && col < 8) || (row < 8 && col >= n - 8) || (row >= n - 8 && col < 8);
const faceAt = (base: number, angle: number) => base ^ (Math.floor(angle / PI + 0.5) & 1);

/** Sets up the arrays for a grid of n × n and works out each tile's place in the waves. */
function layout(e: Engine, n: number) {
  const count = n * n;
  e.n = n;
  e.base = new Uint8Array(count);
  e.angle = new Float32Array(count);
  e.speed = new Float32Array(count);
  e.aim = new Float32Array(count);
  e.startAt = new Float64Array(count);
  e.tile = new Uint8Array(count);
  e.axis = new Uint8Array(count);
  e.wave = new Float32Array(count);
  e.centre = new Float32Array(count);
  e.assigned = new Uint8Array(count);
  e.toRow = new Float32Array(count);
  e.toCol = new Float32Array(count);
  const eyes = [[3, 3], [3, n - 4], [n - 4, 3]];
  const mid = (n - 1) / 2;
  const farthest = Math.hypot(n - 7, n - 7);
  const perModule = Math.min(14, 380 / farthest);
  markTiles(e);
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      const i = row * n + col;
      let best = Infinity;
      let dx = 0;
      let dy = 0;
      for (const [r, c] of eyes) {
        const d = Math.hypot(row - r, col - c);
        if (d < best) [best, dx, dy] = [d, col - c, row - r];
      }
      e.axis[i] = Math.abs(dx) > Math.abs(dy) ? 1 : 0;
      e.wave[i] = best * perModule;
      e.centre[i] = (Math.hypot(row - mid, col - mid) / (mid * Math.SQRT2)) * 200;
    }
  }
  e.dim = makeTrack(count, e.status === "expired" ? 1 : 0);
  e.gather = makeTrack(count, e.status === "scanned" ? 1 : 0);
}

/** Which modules are drawn as tiles: not the eyes (drawn whole) and not the hole under a logo. */
function markTiles(e: Engine) {
  const n = e.n;
  const cells = e.hasLogo ? Math.round(n * 0.23) | 1 : 0;
  const from = (n - cells) / 2;
  e.logoCells = cells;
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      const underLogo = cells > 0 && row >= from && row < from + cells && col >= from && col < from + cells;
      e.tile[row * n + col] = isEye(row, col, n) || underLogo ? 0 : 1;
    }
  }
}

/** Puts new bits on the grid. Animated: tiles that differ turn over in the wave; else they're simply there. */
function applyBits(e: Engine, bits: Uint8Array, now: number, animate: boolean) {
  e.want = bits;
  for (let i = 0; i < bits.length; i++) {
    if (!animate) {
      e.base[i] = bits[i];
      e.angle[i] = e.aim[i] = e.speed[i] = 0;
      e.startAt[i] = 0;
      continue;
    }
    if (faceAt(e.base[i], e.aim[i]) === bits[i]) continue;
    // Always onward: a tile heading for the wrong face turns a further half-turn, never back.
    const resting = e.angle[i] === e.aim[i] && e.speed[i] === 0;
    e.aim[i] += PI;
    if (resting || e.startAt[i] > now) e.startAt[i] = now + e.wave[i];
    if (e.reduced) {
      e.angle[i] = e.aim[i];
      e.speed[i] = 0;
    }
  }
}

/** Installs a value: same grid size re-issues in place; a new size fades the old grid out and arrives fresh. */
function install(e: Engine, value: string, now: number) {
  const code = value ? encodeQr(value, e.level, e.minVersion) : null;
  if (value && !code && import.meta.env.DEV) console.warn("LiveQR: the value is too long for a QR code.");
  if (code) e.minVersion = Math.max(e.minVersion, code.version);
  const n = code ? code.size : e.n;
  if (!n) return;
  const bits = code ? code.modules : new Uint8Array(n * n);
  if (n !== e.n) {
    if (e.n && e.arrived && !e.reduced) e.prev = { n: e.n, bits: shownBits(e), start: now };
    layout(e, n);
    if (e.arrived) arrive(e, bits, now);
    else applyBits(e, bits, now, false);
    if (e.status === "scanned") {
      planCheck(e);
      aimTrack(e.gather, 1, now, e.gather.delay, e.gather.dur, true);
    }
    return;
  }
  if (e.logoCells !== (e.hasLogo ? Math.round(n * 0.23) | 1 : 0)) markTiles(e);
  applyBits(e, bits, now, e.arrived);
}

function shownBits(e: Engine) {
  const bits = new Uint8Array(e.n * e.n);
  for (let i = 0; i < bits.length; i++) bits[i] = faceAt(e.base[i], e.angle[i]);
  return bits;
}

/** First time on screen: the eyes open, then every dark tile turns over from blank. */
function arrive(e: Engine, bits: Uint8Array, now: number) {
  e.arrived = true;
  e.base.fill(0);
  e.angle.fill(0);
  e.speed.fill(0);
  e.aim.fill(0);
  e.want = bits;
  for (let i = 0; i < bits.length; i++) {
    if (!bits[i]) continue;
    e.aim[i] = PI;
    e.startAt[i] = now + 140 + e.wave[i];
    if (e.reduced) e.angle[i] = PI;
  }
  e.eyesIn = { from: e.reduced ? 1 : 0, to: 1, start: now, dur: 460 };
}

/** Which tiles draw the check, where each lands, and when. */
function planCheck(e: Engine) {
  const n = e.n;
  const span = n - 1;
  const points = [[0.5, 0.21], [0.72, 0.41], [0.27, 0.8]].map(([r, c]) => [r * span, c * span]);
  const half = Math.max(1.3, n * 0.054);
  const lengths = [Math.hypot(points[1][0] - points[0][0], points[1][1] - points[0][1]), Math.hypot(points[2][0] - points[1][0], points[2][1] - points[1][1])];
  const cells: { row: number; col: number; along: number }[] = [];
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      let near = Infinity;
      let along = 0;
      for (let s = 0; s < 2; s++) {
        const [ar, ac] = points[s];
        const [br, bc] = points[s + 1];
        const t = clamp01(((row - ar) * (br - ar) + (col - ac) * (bc - ac)) / lengths[s] ** 2);
        const d = Math.hypot(row - (ar + (br - ar) * t), col - (ac + (bc - ac) * t));
        if (d < near) [near, along] = [d, (s ? lengths[0] : 0) + t * lengths[s]];
      }
      if (near <= half) cells.push({ row, col, along });
    }
  }
  cells.sort((a, b) => a.along - b.along);

  // Sources: dark tiles, ordered counter-clockwise from the side the check starts on, so the sweep follows the stroke.
  const mid = span / 2;
  const startAngle = Math.atan2(points[0][0] - mid, points[0][1] - mid);
  const sources: { i: number; key: number }[] = [];
  for (let i = 0; i < n * n; i++) {
    if (!e.tile[i] || !faceAt(e.base[i], e.aim[i])) continue;
    const angle = Math.atan2(Math.floor(i / n) - mid, (i % n) - mid);
    sources.push({ i, key: (startAngle - angle + 4 * PI) % (2 * PI) });
  }
  sources.sort((a, b) => a.key - b.key);
  const count = Math.min(cells.length, sources.length);
  const delay = new Float32Array(n * n);
  const dur = new Float32Array(n * n);
  e.assigned.fill(0);
  for (let i = 0; i < n * n; i++) {
    delay[i] = (e.centre[i] / 200) * 140;
    dur[i] = 260;
  }
  for (let k = 0; k < count; k++) {
    const { i } = sources[Math.floor((k * sources.length) / count)];
    e.assigned[i] = 1;
    e.toRow[i] = cells[k].row;
    e.toCol[i] = cells[k].col;
    delay[i] = 60 + (k / count) * 320;
    dur[i] = 470;
  }
  e.gather.delay = delay;
  e.gather.dur = dur;
}

function setStatus(e: Engine, status: LiveQRStatus, now: number) {
  const was = e.status;
  e.status = status;
  if (!e.n || was === status) return;
  const count = e.n * e.n;
  const reduced = e.reduced;
  // Expiring sinks from the middle out (where the button lands); coming back grows with the re-issue wave.
  const dimDur = new Float32Array(count).fill(380);
  aimTrack(e.dim, status === "expired" ? 1 : 0, now, status === "expired" ? e.centre : e.wave, dimDur, reduced);
  aimScalar(e.eyesDim, status === "expired" ? 1 : 0, now, reduced ? 1 : 380);
  // A new plan only from a whole code; a scan that comes back mid-return keeps its tiles and their places.
  const settled = e.gather.to === 0 && now >= e.gather.start + e.gather.end;
  if (status === "scanned" && settled) planCheck(e);
  aimTrack(e.gather, status === "scanned" ? 1 : 0, now, e.gather.delay, e.gather.dur, reduced);
  aimScalar(e.eyesGather, status === "scanned" ? 1 : 0, now, reduced ? 1 : 260);
}

/** Moves every turning tile on; returns whether anything is still moving. */
function step(e: Engine, now: number) {
  const dt = Math.min(1 / 30, Math.max(0, (now - e.last) / 1000));
  e.last = now;
  let busy = false;
  // About 380ms a turn, settling without a bounce.
  const k = 200;
  const c = 24;
  for (let i = 0; i < e.angle.length; i++) {
    if (e.angle[i] === e.aim[i] && e.speed[i] === 0) continue;
    busy = true;
    if (now < e.startAt[i]) continue;
    for (let sub = 0; sub < 2; sub++) {
      const h = dt / 2;
      e.speed[i] += (k * (e.aim[i] - e.angle[i]) - c * e.speed[i]) * h;
      e.angle[i] += e.speed[i] * h;
    }
    if (Math.abs(e.aim[i] - e.angle[i]) < 0.002 && Math.abs(e.speed[i]) < 0.03) {
      // Keep angles small; a whole turn shows the same face.
      const turns = Math.floor(e.aim[i] / (2 * PI)) * 2 * PI;
      e.aim[i] -= turns;
      e.angle[i] = e.aim[i];
      e.speed[i] = 0;
    }
  }
  if (now < e.dim.start + e.dim.end || now < e.gather.start + e.gather.end) busy = true;
  for (const s of [e.eyesIn, e.eyesDim, e.eyesGather]) if (now < s.start + s.dur) busy = true;
  if (e.prev && now - e.prev.start < 200) busy = true;
  else e.prev = null;
  return busy;
}

type Box = { u: number; origin: number; gap: number };
function grid(e: Engine, n: number): Box {
  const size = Math.round(e.width * e.dpr);
  const u = Math.max(1, Math.floor(size / (n + QUIET * 2)));
  const origin = Math.round((size - u * n) / 2);
  return { u, origin, gap: Math.floor(u * 0.1 + 0.3) };
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  if (w <= 0.2 || h <= 0.2) return;
  if ("roundRect" in ctx) ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
  else (ctx as CanvasRenderingContext2D).rect(x, y, w, h);
}

function drawEyes(ctx: CanvasRenderingContext2D, n: number, box: Box, scale: number) {
  const { u, origin, gap } = box;
  for (const [row, col] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
    const cx = origin + (col + 3.5) * u;
    const cy = origin + (row + 3.5) * u;
    const at = (cells: number) => (cells * u - gap) * scale;
    const outer = at(7);
    const hole = (5 * u + gap) * scale;
    const pupil = at(3);
    ctx.beginPath();
    roundRect(ctx, cx - outer / 2, cy - outer / 2, outer, outer, 2.1 * u * scale);
    roundRect(ctx, cx - hole / 2, cy - hole / 2, hole, hole, 1.35 * u * scale);
    ctx.fill("evenodd");
    ctx.beginPath();
    roundRect(ctx, cx - pupil / 2, cy - pupil / 2, pupil, pupil, 0.95 * u * scale);
    ctx.fill();
  }
}

function draw(e: Engine, now: number) {
  const canvas = e.canvas;
  const ctx = canvas?.getContext("2d");
  if (!canvas || !ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!e.n || !e.arrived) return;

  // The old grid, when the code just changed size, fades out under the new one.
  if (e.prev) {
    const fade = 1 - clamp01((now - e.prev.start) / 200);
    const box = grid(e, e.prev.n);
    ctx.globalAlpha = fade;
    ctx.fillStyle = e.ink;
    ctx.beginPath();
    for (let row = 0; row < e.prev.n; row++) {
      for (let col = 0; col < e.prev.n; col++) {
        if (!e.prev.bits[row * e.prev.n + col] || isEye(row, col, e.prev.n)) continue;
        roundRect(ctx, box.origin + col * box.u + box.gap / 2, box.origin + row * box.u + box.gap / 2, box.u - box.gap, box.u - box.gap, (box.u - box.gap) * 0.22);
      }
    }
    ctx.fill();
    drawEyes(ctx, e.prev.n, box, 1);
    ctx.globalAlpha = 1;
  }

  const n = e.n;
  const box = grid(e, n);
  const { u, origin, gap } = box;
  const size = u - gap;
  const half = gap / 2;
  const radius = size * 0.22;

  // Eyes: they open on arrival, dim with the code, and close when it's scanned.
  const opened = thrown(clamp01(scalarAt(e.eyesIn, now)));
  const eyeDim = inOut(clamp01(scalarAt(e.eyesDim, now)));
  const eyeGone = inOut(clamp01(scalarAt(e.eyesGather, now)));
  const eyeScale = (0.55 + 0.45 * opened) * (1 - 0.08 * eyeDim) * (1 - eyeGone);
  ctx.fillStyle = e.ink;
  ctx.globalAlpha = clamp01(scalarAt(e.eyesIn, now) * 2.5) * (1 - 0.72 * eyeDim);
  if (eyeScale > 0.01) drawEyes(ctx, n, box, eyeScale);

  // Tiles at rest go into one path; anything turning, dimmed or flying is drawn on its own.
  ctx.globalAlpha = 1;
  ctx.beginPath();
  const moving: number[] = [];
  for (let i = 0; i < n * n; i++) {
    if (!e.tile[i]) continue;
    const still = e.angle[i] === e.aim[i] && e.speed[i] === 0;
    const quiet = still && e.dim.to === 0 && trackAt(e.dim, i, now) === 0 && trackAt(e.gather, i, now) === 0;
    if (!quiet) {
      moving.push(i);
      continue;
    }
    if (!faceAt(e.base[i], e.angle[i])) continue;
    roundRect(ctx, origin + (i % n) * u + half, origin + Math.floor(i / n) * u + half, size, size, radius);
  }
  ctx.fill();

  for (const i of moving) {
    const row = Math.floor(i / n);
    const col = i % n;
    const a = e.angle[i];
    const face = faceAt(e.base[i], a);
    const turn = Math.abs(Math.cos(a));
    const edge = Math.abs(Math.sin(a));
    const dim = easeOut(clamp01(trackAt(e.dim, i, now)));
    const g = clamp01(trackAt(e.gather, i, now));
    const flies = e.assigned[i] === 1 && g > 0;
    let x = col;
    let y = row;
    let scale = 1 - 0.55 * dim;
    let alpha = 1 - 0.72 * dim;
    // Your colour is the tile's edge: it shows as the tile turns away and is gone once it lies flat again.
    let tint = inOut(clamp01((edge - 0.18) / 0.55));
    if (flies) {
      const p = thrown(g);
      x = col + (e.toCol[i] - col) * p;
      y = row + (e.toRow[i] - row) * p;
      scale = scale + (1 - scale) * clamp01(g * 2);
      alpha = alpha + (1 - alpha) * clamp01(g * 2);
      tint = Math.max(tint * (1 - g), clamp01(g * 1.6));
    } else {
      scale *= 1 - inOut(g);
    }
    if (!flies && !face && tint < 0.02) continue;
    if (scale < 0.02) continue;
    // A tile turned edge-on narrows (vertical axis) or flattens (horizontal axis), away from the eye nearest it. It keeps
    // some thickness edge-on, so the turn reads as a tile with an edge rather than a line.
    const flat = flies && g > 0.5 ? 1 : 0.2 + 0.8 * turn;
    const w = size * scale * (e.axis[i] ? flat : 1);
    const h = size * scale * (e.axis[i] ? 1 : flat);
    const cx = origin + x * u + u / 2;
    const cy = origin + y * u + u / 2;
    ctx.beginPath();
    roundRect(ctx, cx - w / 2, cy - h / 2, w, h, radius * scale);
    if (face || flies) {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = e.ink;
      ctx.fill();
    }
    if (tint > 0.02) {
      ctx.globalAlpha = alpha * tint;
      ctx.fillStyle = e.tint;
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function frame(e: Engine, now: number) {
  e.frame = 0;
  const busy = step(e, now);
  draw(e, now);
  if (busy) e.frame = requestAnimationFrame((t) => frame(e, t));
}
function kick(e: Engine) {
  if (e.frame || !e.canvas) return;
  e.last = performance.now();
  e.frame = requestAnimationFrame((t) => frame(e, t));
}

export function LiveQR({
  value,
  status = "live",
  onRefresh,
  level,
  logo,
  label = "QR code",
  size = 224,
  color,
  labels,
  className = "",
  style,
  ...props
}: LiveQRProps) {
  const reduced = useReducedMotion();
  const rootRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const inkRef = React.useRef<HTMLSpanElement>(null);
  const tintRef = React.useRef<HTMLSpanElement>(null);
  const engineRef = React.useRef<Engine | null>(null);
  const [logoPx, setLogoPx] = React.useState(0);
  const [refresh, setRefresh] = React.useState<ActionStatus>("idle");
  const [arrived, setArrived] = React.useState(false);
  const resolvedLevel: QrLevel = level ?? (logo ? "H" : "M");
  const hasLogo = Boolean(logo);
  const text = { ...LABELS, ...labels };

  const engine = React.useCallback(() => {
    if (!engineRef.current) engineRef.current = createEngine();
    return engineRef.current;
  }, []);

  // Canvas, size and the logo's hole, measured from the rendered width.
  React.useEffect(() => {
    const e = engine();
    const root = rootRef.current;
    const canvas = canvasRef.current;
    if (!root || !canvas) return;
    e.canvas = canvas;
    const measure = () => {
      e.width = root.clientWidth;
      e.dpr = Math.min(3, window.devicePixelRatio || 1);
      const px = Math.round(e.width * e.dpr);
      if (canvas.width !== px) canvas.width = canvas.height = px;
      if (e.n) {
        const box = grid(e, e.n);
        const next = e.logoCells ? (e.logoCells * box.u - box.gap) / e.dpr : 0;
        setLogoPx((was) => (Math.abs(was - next) < 0.25 ? was : next));
      }
      draw(e, performance.now());
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(e.frame);
      e.frame = 0;
      e.canvas = null;
    };
  }, [engine]);

  // The theme's colours, read again whenever the theme changes.
  React.useEffect(() => {
    const e = engine();
    const read = () => {
      const probe = document.createElement("canvas").getContext("2d");
      const usable = (css: string, fallback: string) => {
        if (!probe || !css) return fallback;
        probe.fillStyle = "#010203";
        probe.fillStyle = css;
        return probe.fillStyle === "#010203" ? fallback : css;
      };
      e.ink = usable(inkRef.current ? getComputedStyle(inkRef.current).color : "", "#111111");
      e.tint = usable(tintRef.current ? getComputedStyle(tintRef.current).color : "", "#305dde");
      draw(e, performance.now());
      kick(e);
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme"] });
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", read);
    return () => {
      observer.disconnect();
      media.removeEventListener("change", read);
    };
  }, [engine, color]);

  React.useEffect(() => {
    engine().reduced = reduced;
  }, [engine, reduced]);

  // A new value, level or logo: re-issue in place (or rebuild when the level or logo changes the grid).
  React.useEffect(() => {
    const e = engine();
    const now = performance.now();
    if (e.level !== resolvedLevel) {
      e.level = resolvedLevel;
      e.minVersion = 1;
    }
    e.hasLogo = hasLogo;
    install(e, value, now);
    if (e.n && e.canvas) {
      const box = grid(e, e.n);
      const next = e.logoCells ? (e.logoCells * box.u - box.gap) / e.dpr : 0;
      requestAnimationFrame(() => setLogoPx((was) => (Math.abs(was - next) < 0.25 ? was : next)));
    }
    kick(e);
  }, [engine, value, resolvedLevel, hasLogo]);

  React.useEffect(() => {
    const e = engine();
    setStatus(e, status, performance.now());
    kick(e);
  }, [engine, status]);

  // Arrives the first time it's on screen.
  React.useEffect(() => {
    const e = engine();
    const root = rootRef.current;
    if (!root) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || e.arrived || !e.n) return;
      arrive(e, e.want, performance.now());
      kick(e);
      setArrived(true);
      observer.disconnect();
    });
    observer.observe(root);
    return () => observer.disconnect();
  }, [engine, value]);

  const expired = status === "expired";
  const scanned = status === "scanned";
  const runRefresh = async () => {
    if (!onRefresh || refresh === "pending") return;
    setRefresh("pending");
    try {
      await onRefresh();
      setRefresh("idle");
    } catch {
      setRefresh("error");
    }
  };

  return (
    <div
      ref={rootRef}
      className={`relative aspect-square max-w-full bg-background dark:bg-foreground shadow-[0_0_0_1px_var(--border)] ${className}`}
      style={{ width: size, borderRadius: "8%", ...style }}
      {...props}
    >
      <canvas ref={canvasRef} role="img" aria-label={label} className="absolute inset-0 size-full" />
      <span ref={inkRef} hidden className="text-foreground dark:text-background" />
      <span ref={tintRef} hidden style={{ color: color ?? "var(--primary)" }} />

      {logo && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 m-auto grid place-items-center overflow-clip text-foreground dark:text-background [&_svg]:size-[64%]"
          style={{
            width: logoPx,
            height: logoPx,
            borderRadius: "22%",
            opacity: logoPx && arrived && !scanned ? (expired ? 0.28 : 1) : 0,
            transform: arrived && !scanned ? "none" : "scale(0.6)",
            transition: reduced ? "none" : `opacity 260ms ${EASE} ${arrived && !scanned ? 280 : 0}ms, transform 420ms ${EASE} ${arrived && !scanned ? 280 : 0}ms`,
          }}
        >
          {logo}
        </div>
      )}

      <div
        inert={!expired}
        className="absolute inset-0 grid place-items-center"
        style={{
          opacity: expired ? 1 : 0,
          transform: expired ? "none" : "scale(0.92)",
          filter: expired ? "blur(0px)" : "blur(4px)",
          transition: reduced ? "none" : `opacity 260ms ${EASE} ${expired ? 160 : 0}ms, transform 420ms ${EASE} ${expired ? 160 : 0}ms, filter 260ms ${EASE} ${expired ? 160 : 0}ms`,
        }}
      >
        {onRefresh ? (
          <StatusButton
            status={refresh}
            icon={<RotateCw />}
            labels={{ idle: text.refresh, pending: text.refreshing, success: text.refresh, error: "Try again" }}
            onClick={runRefresh}
          />
        ) : (
          <span className="inline-flex h-8 items-center rounded-full bg-background px-3 text-[13px] text-foreground shadow-[0_0_0_1px_var(--border)]">{text.expired}</span>
        )}
      </div>

      <span className="sr-only" role="status" aria-live="polite">
        {expired ? text.expired : scanned ? text.scanned : ""}
      </span>
    </div>
  );
}
