/**
 * From BoardUI Stat cards (boardui.com/components/stat-cards), ported to our
 * tokens. BoardUI's own version needs its globals.css, React Aria and Remix
 * icons; this keeps its two richer looks on what we already have:
 *
 *   sparkline  one outlined strip ruled into a cell per stat: a label, the
 *              value with its change chip, and a small chart of `series`
 *              (a line, or with `chart="bars"` thin pills). Under the pointer
 *              the chart marks a point and the value rolls to it.
 *   footer     an icon tile, the label over a large value, and a band below
 *              with the comparison caption and a change pill.
 *
 * The monotone sparkline, the bar packing and the roll are BoardUI's.
 */
import { useEffect, useId, useRef, useState, type ComponentType, type PointerEvent } from "react";
import { ArrowDown, ArrowUp, Info, Minus } from "lucide-react";
import { Tooltip, TooltipPopup, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

type Icon = ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
export type Tone = "up" | "down" | "flat";

export type Stat = {
  label: string;
  value: string;
  delta?: string;
  /** Good news is green, bad is red, whichever way the number moved. */
  tone?: Tone;
  /** Which way the arrow points, when it differs from the tone. */
  trend?: "up" | "down";
  icon?: Icon;
  caption?: string;
  hint?: string;
  /** Oldest first; the last point is the stat's own value. */
  series?: number[];
  seriesLabels?: string[];
  format?: (v: number) => string;
};

const TONE: Record<Tone, { text: string; wash: string; icon: Icon }> = {
  up: { text: "text-ok", wash: "bg-ok-wash", icon: ArrowUp },
  down: { text: "text-bad", wash: "bg-bad-wash", icon: ArrowDown },
  flat: { text: "text-ink-3", wash: "bg-sunken", icon: Minus },
};

/** Rolls from the shown number to `target` (BoardUI's useCountUp). */
export function useCountUp(target: number, duration = 320) {
  const [display, setDisplay] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const a = from.current;
    if (a === target) return;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      const v = Math.round(a + (target - a) * (1 - Math.pow(1 - t, 3)));
      from.current = v;
      setDisplay(v);
      if (t < 1) raf = requestAnimationFrame(tick);
      else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return display;
}

function Chip({ stat, className }: { stat: Stat; className?: string }) {
  if (!stat.delta) return null;
  const t = TONE[stat.tone ?? "flat"];
  const I = stat.trend === "up" ? ArrowUp : stat.trend === "down" ? ArrowDown : t.icon;
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-0.5 rounded-full py-0.5 pe-1.5 ps-1 text-[11px] font-medium tabular-nums", t.wash, t.text, className)}>
      <I className="size-3" aria-hidden />
      {stat.delta}
    </span>
  );
}

/* ------------------------------------------------------------ sparkline */

const SW = 100;
const SH = 40;
const INSET = 4;

function points(series: number[]) {
  const lo = Math.min(...series);
  const hi = Math.max(...series);
  const step = series.length > 1 ? SW / (series.length - 1) : 0;
  return series.map((v, i) => ({ x: i * step, y: hi === lo ? SH / 2 : INSET + (1 - (v - lo) / (hi - lo)) * (SH - INSET * 2) }));
}

/** A monotone cubic: a count that only grew is never drawn dipping. */
function line(p: { x: number; y: number }[]) {
  const last = p.length - 1;
  if (last < 1) return "";
  const s = p.slice(0, -1).map((q, i) => (p[i + 1].y - q.y) / (p[i + 1].x - q.x));
  const m = p.map((_, i) => (i === 0 ? s[0] : i === last ? s[last - 1] : s[i - 1] * s[i] <= 0 ? 0 : (s[i - 1] + s[i]) / 2));
  for (let i = 0; i < last; i++) {
    if (s[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / s[i];
    const b = m[i + 1] / s[i];
    const r = a * a + b * b;
    if (r > 9) { m[i] = (3 / Math.sqrt(r)) * a * s[i]; m[i + 1] = (3 / Math.sqrt(r)) * b * s[i]; }
  }
  let d = `M${p[0].x} ${p[0].y.toFixed(2)}`;
  for (let i = 0; i < last; i++) {
    const h = (p[i + 1].x - p[i].x) / 3;
    d += ` C${(p[i].x + h).toFixed(2)} ${(p[i].y + m[i] * h).toFixed(2)} ${(p[i + 1].x - h).toFixed(2)} ${(p[i + 1].y - m[i + 1] * h).toFixed(2)} ${p[i + 1].x.toFixed(2)} ${p[i + 1].y.toFixed(2)}`;
  }
  return d;
}

function Sparkline({ series, active, onActive }: { series: number[]; active: number | null; onActive: (i: number | null) => void }) {
  const fade = useId();
  const p = points(series);
  const d = line(p);
  const mark = p[active ?? p.length - 1];
  const follow = (e: PointerEvent<HTMLDivElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    const share = b.width > 0 ? (e.clientX - b.left) / b.width : 0;
    onActive(Math.min(series.length - 1, Math.max(0, Math.round(share * (series.length - 1)))));
  };
  return (
    <div aria-hidden className="relative mt-auto w-full text-brand" style={{ height: SH }} onPointerEnter={follow} onPointerMove={follow} onPointerLeave={() => onActive(null)} onPointerCancel={() => onActive(null)}>
      <svg viewBox={`0 0 ${SW} ${SH}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
        <defs>
          <linearGradient id={fade} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="currentColor" stopOpacity="0.2" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${d} L${SW} ${SH} L0 ${SH} Z`} fill={`url(#${fade})`} />
        <path d={d} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {active !== null && <span className="absolute inset-y-0 w-px -translate-x-1/2 bg-line-strong" style={{ left: `${mark.x}%` }} />}
      <span className="absolute size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-current" style={{ left: `${mark.x}%`, top: `${(mark.y / SH) * 100}%` }} />
    </div>
  );
}

const BAR = 4;
const BAR_GAP = 4;
const FLOOR = 0.25;
const barCount = (w: number, n: number) => Math.min(n, Math.max(1, Math.floor((w + BAR_GAP) / (BAR + BAR_GAP))));

/** Thin pills laid out newest first from the right; only the first line shows, so a narrow cell draws the latest that fit. */
function SparkBars({ series, active, onActive }: { series: number[]; active: number | null; onActive: (i: number | null) => void }) {
  const lo = Math.min(...series);
  const hi = Math.max(...series);
  const follow = (e: PointerEvent<HTMLDivElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    const shown = barCount(b.width, series.length);
    const share = b.width > 0 ? (e.clientX - b.left) / b.width : 0;
    onActive(series.length - shown + Math.min(shown - 1, Math.max(0, Math.round(share * (shown - 1)))));
  };
  return (
    <div aria-hidden className="mt-auto flex w-full flex-row-reverse flex-wrap-reverse justify-between overflow-hidden text-brand" style={{ height: SH, columnGap: BAR_GAP }} onPointerEnter={follow} onPointerMove={follow} onPointerLeave={() => onActive(null)} onPointerCancel={() => onActive(null)}>
      {series
        .map((v, i) => (
          <span key={i} className="flex shrink-0 items-end" style={{ width: BAR, height: SH }}>
            <span className={cn("w-full rounded-full bg-current transition-opacity duration-150 ease-out", active !== null && active !== i && "opacity-30")} style={{ height: `${(hi === lo ? 0.5 : FLOOR + (1 - FLOOR) * ((v - lo) / (hi - lo))) * 100}%` }} />
          </span>
        ))
        .reverse()}
    </div>
  );
}

const grouped = (v: number) => v.toLocaleString("en-IN");

function SparkCell({ stat, chart, className }: { stat: Stat; chart: "line" | "bars"; className?: string }) {
  const [active, setActive] = useState<number | null>(null);
  const series = stat.series ?? [];
  const latest = series[series.length - 1] ?? 0;
  const hovering = active !== null && active < series.length;
  const shown = useCountUp(hovering ? series[active] : latest);
  const resting = !hovering && shown === latest;
  const pointLabel = hovering ? stat.seriesLabels?.[active] : undefined;
  return (
    <section className={cn("flex min-w-0 flex-col gap-3 border-line p-4", className)}>
      <div className="flex w-full flex-col gap-0.5">
        <div className="flex w-full items-baseline justify-between gap-2 text-xs">
          <p className="min-w-0 truncate text-ink-3">{stat.label}</p>
          {pointLabel && <span key={pointLabel} className="bui-number-fade shrink-0 whitespace-nowrap text-ink-3">{pointLabel}</span>}
        </div>
        <div className="flex w-full flex-wrap items-center gap-2">
          <p className="whitespace-nowrap text-xl font-semibold tracking-tight text-ink tabular-nums">{resting ? stat.value : (stat.format ?? grouped)(shown)}</p>
          <Chip stat={stat} className={hovering ? "invisible" : undefined} />
        </div>
      </div>
      {series.length > 1 && (chart === "bars" ? <SparkBars series={series} active={hovering ? active : null} onActive={setActive} /> : <Sparkline series={series} active={hovering ? active : null} onActive={setActive} />)}
    </section>
  );
}

/* --------------------------------------------------------------- footer */

function FooterCard({ stat }: { stat: Stat }) {
  const I = stat.icon;
  return (
    <section className="flex min-w-0 flex-col rounded-2xl border border-line bg-paper p-2">
      <div className="flex w-full items-start justify-between gap-2.5 p-2">
        {I && (
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-linear-to-b from-[#2a2925] to-[#1b1a17] text-[#f4efe4] dark:from-[#f4efe4] dark:to-[#e4ddcc] dark:text-[#1b1a17]">
            <I className="size-4" aria-hidden />
          </span>
        )}
        {stat.hint && (
          <Tooltip>
            <TooltipTrigger render={<button type="button" aria-label={`About ${stat.label}`} className="grid size-6 shrink-0 place-items-center rounded-full text-ink-3 outline-none transition-colors hover:text-ink focus-visible:ring-2 focus-visible:ring-ring" />}>
              <Info className="size-4" aria-hidden />
            </TooltipTrigger>
            <TooltipPopup className="max-w-60">{stat.hint}</TooltipPopup>
          </Tooltip>
        )}
      </div>
      <div className="flex flex-col gap-0.5 px-2 pt-1.5 pb-3">
        <p className="truncate text-xs text-ink-3">{stat.label}</p>
        <p className="whitespace-nowrap text-2xl font-semibold tracking-tight text-ink tabular-nums">{stat.value}</p>
      </div>
      <div className="mt-auto flex w-full items-center justify-between gap-2 rounded-xl bg-surface py-1.5 pe-1.5 ps-2.5 shadow-[0_0_0_1px_var(--line)]">
        <p className="truncate text-xs text-ink-3">{stat.caption ?? "From last month"}</p>
        <Chip stat={stat} />
      </div>
    </section>
  );
}

export function StatCards({ variant = "sparkline", chart = "line", stats, columns = 4, className }: { variant?: "sparkline" | "footer"; chart?: "line" | "bars"; stats: Stat[]; columns?: 1 | 2 | 4; className?: string }) {
  if (variant === "sparkline") {
    return (
      <div className={cn("grid w-full overflow-hidden rounded-2xl border border-line bg-paper", columns === 1 ? "grid-cols-1" : "grid-cols-2", columns === 4 && "lg:grid-cols-4", className)}>
        {stats.map((s, i) => (
          <SparkCell
            key={s.label}
            stat={s}
            chart={chart}
            className={cn(columns === 1 ? i > 0 && "border-t" : [i % 2 === 1 && "border-s", i >= 2 && "border-t"], columns === 4 && ["lg:border-t-0", i > 0 && "lg:border-s"])}
          />
        ))}
      </div>
    );
  }
  return (
    <div className={cn("grid w-full gap-3", columns === 1 ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2", columns === 4 && "xl:grid-cols-4", className)}>
      {stats.map((s) => <FooterCard key={s.label} stat={s} />)}
    </div>
  );
}
