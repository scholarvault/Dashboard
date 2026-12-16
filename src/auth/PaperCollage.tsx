/**
 * Two fanned stacks of research pages for the researcher sign-in, after the
 * Consensus about page the user shared. Nothing is copied: every page is
 * drawn here in SVG (a chart, gel bands, tree rings, a leaf, a seismograph,
 * a contour map, a network, an article page) and tinted in two tones.
 *
 * Motion: the pages deal out from the centre of each stack, then drift.
 * The pointer tilts the stacks (parallax by depth). Hovering a page lifts
 * it and shows what ScholarVault checked on it. Respects reduced motion.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform, type MotionValue } from "motion/react";
import { BadgeCheck, Building2, FileType2, ListChecks, LockOpen, Network, Quote, ScanText, ShieldCheck, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

type Tint = { bg: string; ink: string };
const T: Record<string, Tint> = {
  paper: { bg: "#fbf9f4", ink: "#2a2620" },
  sage: { bg: "#cfe3d3", ink: "#24583f" },
  teal: { bg: "#9fd8c8", ink: "#145a4b" },
  ochre: { bg: "#e9d3a0", ink: "#6e5214" },
  slate: { bg: "#b9cbe6", ink: "#23457d" },
  wine: { bg: "#7d2a3a", ink: "#f3dfe2" },
  forest: { bg: "#2f6b3a", ink: "#e3f1df" },
  blue: { bg: "#2f6fd1", ink: "#e6eefc" },
};

type Kind = "chart" | "gel" | "rings" | "leaf" | "seismo" | "article" | "scatter" | "network" | "contour" | "bars";
type Sheet = { kind: Kind; tint: keyof typeof T; x: number; y: number; r: number; w: number; h: number; z: number; check: string };

/**
 * What ScholarVault checks on a page: each line is a tool that exists (13 Dec 2026), and none carries an invented
 * number. Citation audit: DOI, open access, retraction, cited claim, references. Similarity: the pre-submission
 * check (worker/similarity.ts). Conference check, Abstract polish, Manuscript Studio, Citation map.
 */
const CHECKS = [
  { icon: BadgeCheck, label: "DOI matched on Crossref" },
  { icon: ScanText, label: "Similarity checked: no copied sentences" },
  { icon: LockOpen, label: "Open access copy found" },
  { icon: Building2, label: "Conference checked: not predatory" },
  { icon: ShieldCheck, label: "Not retracted" },
  { icon: Sparkles, label: "Abstract tightened to the word limit" },
  { icon: Quote, label: "Cited claim checked" },
  { icon: FileType2, label: "Manuscript set to the venue's template" },
  { icon: ListChecks, label: "Every reference resolved" },
  { icon: Network, label: "Citations mapped" },
];

const LEFT: Sheet[] = [
  { kind: "article", tint: "paper", x: -40, y: -150, r: -4, w: 168, h: 214, z: 1, check: "DOI matched on Crossref" },
  { kind: "contour", tint: "slate", x: -150, y: -110, r: -9, w: 150, h: 196, z: 2, check: "Similarity checked: no copied sentences" },
  { kind: "seismo", tint: "paper", x: 20, y: -60, r: 3, w: 190, h: 150, z: 3, check: "Open access copy found" },
  { kind: "gel", tint: "paper", x: -170, y: 40, r: -2, w: 150, h: 190, z: 4, check: "Conference checked: not predatory" },
  { kind: "leaf", tint: "teal", x: -20, y: 70, r: 5, w: 170, h: 214, z: 5, check: "Not retracted" },
  { kind: "chart", tint: "paper", x: -110, y: 170, r: -6, w: 176, h: 140, z: 6, check: "Abstract tightened to the word limit" },
];
const RIGHT: Sheet[] = [
  { kind: "bars", tint: "paper", x: -60, y: -160, r: 4, w: 150, h: 190, z: 1, check: "Cited claim checked" },
  { kind: "leaf", tint: "forest", x: 70, y: -140, r: 6, w: 160, h: 210, z: 2, check: "Manuscript set to the venue's template" },
  { kind: "network", tint: "ochre", x: -30, y: -20, r: -5, w: 160, h: 200, z: 3, check: "Every reference resolved" },
  { kind: "rings", tint: "paper", x: 90, y: 30, r: 3, w: 160, h: 200, z: 4, check: "Citations mapped" },
  { kind: "scatter", tint: "paper", x: -70, y: 140, r: -2, w: 190, h: 150, z: 5, check: "Similarity checked: no copied sentences" },
  { kind: "article", tint: "wine", x: 110, y: 170, r: 7, w: 130, h: 160, z: 6, check: "Conference checked: not predatory" },
];

export function PaperCollage({ className }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 60, damping: 18 });
  const sy = useSpring(my, { stiffness: 60, damping: 18 });
  return (
    <div
      ref={ref}
      className={cn("pointer-events-none absolute inset-0", className)}
      onPointerMove={(e) => {
        const b = ref.current?.getBoundingClientRect();
        if (!b) return;
        mx.set((e.clientX - b.left) / b.width - 0.5);
        my.set((e.clientY - b.top) / b.height - 0.5);
      }}
      onPointerLeave={() => {
        mx.set(0);
        my.set(0);
      }}
      style={{ pointerEvents: "auto" }}
    >
      <Stack sheets={LEFT} side="left" sx={sx} sy={sy} />
      <Stack sheets={RIGHT} side="right" sx={sx} sy={sy} />
    </div>
  );
}

/** A small fan for narrow screens: five pages in one row above the card. */
/**
 * Phones: five sheets in a fan. Animated (13 Dec 2026): every few seconds the sheets shuffle so a new one comes to
 * the front; a scan line sweeps it and the check it passed pops up underneath, as the hover does on desktop.
 */
export function PaperFan({ className }: { className?: string }) {
  const reduce = useReducedMotion();
  const pick: Sheet[] = [LEFT[1], LEFT[4], RIGHT[2], RIGHT[1], LEFT[5]];
  const [turn, setTurn] = useState(0);
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setEntered(true), 900);
    if (reduce) return () => clearTimeout(t);
    const id = setInterval(() => setTurn((v) => v + 1), 3000);
    return () => (clearTimeout(t), clearInterval(id));
  }, [reduce]);
  const n = pick.length;
  const C = CHECKS[turn % CHECKS.length]; // every check gets its turn on the front page
  return (
    <div className={cn("relative mx-auto h-[168px] w-[300px]", className)} aria-hidden>
      {pick.map((s, i) => {
        const slot = ((i - turn) % n + n) % n; // where this sheet sits now, 0..4, 2 = front
        const off = slot - 2;
        const isFront = slot === 2;
        return (
          <motion.div
            key={i}
            initial={reduce ? false : { rotate: 0, x: 0, opacity: 0, y: 30 }}
            animate={{ rotate: off * 9, x: off * 46, y: Math.abs(off) * 8 - (isFront && entered ? 6 : 0), opacity: 1, scale: isFront && entered ? 1.06 : 1 }}
            transition={entered ? { type: "spring", stiffness: 170, damping: 20 } : { delay: 0.15 + i * 0.07, type: "spring", stiffness: 140, damping: 16 }}
            className="absolute left-1/2 top-2 -ml-[48px] origin-bottom"
            style={{ zIndex: isFront ? 10 : 5 - Math.abs(off) }}
          >
            <div className="relative">
              <Page s={{ ...s, w: 96, h: 124 }} lifted={isFront && entered} />
              {isFront && entered && !reduce && (
                <motion.span
                  key={turn}
                  className="pointer-events-none absolute inset-x-0 top-0 h-6 rounded-[3px] bg-gradient-to-b from-transparent via-brand/35 to-transparent"
                  initial={{ y: -12, opacity: 0 }}
                  animate={{ y: [-12, 112], opacity: [0, 1, 1, 0] }}
                  transition={{ duration: 1.3, ease: "easeInOut", times: [0, 0.15, 0.85, 1] }}
                />
              )}
            </div>
          </motion.div>
        );
      })}
      {entered && (
        <motion.span
          key={`check-${turn}`}
          initial={reduce ? false : { opacity: 0, y: 6, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ delay: reduce ? 0 : 1.15, type: "spring", stiffness: 320, damping: 22 }}
          className="absolute bottom-0 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-ink px-2.5 py-1 text-[11px] font-medium text-primary-foreground shadow-float"
        >
          <C.icon className="size-3 text-brand" /> {C.label}
        </motion.span>
      )}
    </div>
  );
}

function Stack({ sheets, side, sx, sy }: { sheets: Sheet[]; side: "left" | "right"; sx: MotionValue<number>; sy: MotionValue<number> }) {
  return (
    <div className={cn("absolute top-1/2 h-0 w-0", side === "left" ? "left-[19%]" : "right-[19%]")}>
      {sheets.map((s, i) => (
        <Placed key={i} s={s} i={i} side={side} sx={sx} sy={sy} />
      ))}
    </div>
  );
}

function Placed({ s, i, side, sx, sy }: { s: Sheet; i: number; side: "left" | "right"; sx: MotionValue<number>; sy: MotionValue<number> }) {
  const reduce = useReducedMotion();
  const [hover, setHover] = useState(false);
  const depth = 6 + s.z * 5;
  const px = useTransform(sx, (v) => v * depth);
  const py = useTransform(sy, (v) => v * depth);
  return (
    <motion.div className="absolute" style={{ x: px, y: py, zIndex: hover ? 20 : s.z }}>
      <motion.div
        initial={reduce ? false : { x: side === "left" ? 120 : -120, y: 0, rotate: 0, opacity: 0, scale: 0.85 }}
        animate={{ x: s.x - s.w / 2, y: s.y - s.h / 2, rotate: hover ? 0 : s.r, opacity: 1, scale: hover ? 1.06 : 1 }}
        transition={{ delay: hover ? 0 : 0.2 + i * 0.08, type: "spring", stiffness: hover ? 260 : 90, damping: hover ? 22 : 15 }}
        onHoverStart={() => setHover(true)}
        onHoverEnd={() => setHover(false)}
        className="relative cursor-default"
      >
        <motion.div animate={reduce ? undefined : { y: [0, -5, 0] }} transition={{ duration: 5 + (i % 3), repeat: Infinity, ease: "easeInOut", delay: i * 0.4 }}>
          <Page s={s} lifted={hover} />
        </motion.div>
        <motion.span
          initial={false}
          animate={{ opacity: hover ? 1 : 0, y: hover ? 0 : 6 }}
          className="pointer-events-none absolute -bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-ink px-2.5 py-1 text-[11px] font-medium text-primary-foreground shadow-float"
        >
          {(() => {
            const C = CHECKS.find((c) => c.label === s.check)!;
            return <C.icon className="size-3 text-brand" />;
          })()}
          {s.check}
        </motion.span>
      </motion.div>
    </motion.div>
  );
}

function Page({ s, lifted }: { s: Pick<Sheet, "kind" | "tint" | "w" | "h">; lifted?: boolean }) {
  const t = T[s.tint];
  return (
    <div
      className={cn("overflow-hidden rounded-[3px] transition-shadow", lifted ? "shadow-[0_24px_48px_-16px_rgba(27,26,23,.45)]" : "shadow-[0_2px_4px_rgba(27,26,23,.08),0_12px_24px_-12px_rgba(27,26,23,.3)]")}
      style={{ width: s.w, height: s.h, background: t.bg, color: t.ink }}
    >
      <svg viewBox="0 0 100 130" preserveAspectRatio="none" className="size-full">
        {FIG[s.kind](t)}
      </svg>
    </div>
  );
}

// ---- figures. All coordinates in a 100 × 130 page. ----

const lines = (y: number, n: number, x = 8, w = 84, gap = 3.2) =>
  Array.from({ length: n }, (_, i) => <rect key={`l${y}-${i}`} x={x} y={y + i * gap} width={w * (i === n - 1 ? 0.6 : 0.82 + ((i * 37) % 18) / 100)} height={1.1} fill="currentColor" opacity={0.35} />);

const rand = (seed: number) => {
  let s = seed;
  return () => ((s = (s * 9301 + 49297) % 233280) / 233280);
};

const FIG: Record<Kind, (t: Tint) => ReactNode> = {
  article: () => (
    <g>
      <rect x="8" y="9" width="62" height="3" fill="currentColor" opacity=".8" />
      <rect x="8" y="15" width="40" height="1.6" fill="currentColor" opacity=".45" />
      {lines(22, 9, 8, 40)}
      {lines(22, 9, 52, 40)}
      <rect x="8" y="54" width="84" height="34" fill="currentColor" opacity=".08" />
      <polyline points="12,82 24,74 36,77 48,64 60,67 72,58 86,60" fill="none" stroke="currentColor" strokeWidth=".9" />
      {lines(94, 9, 8, 40)}
      {lines(94, 9, 52, 40)}
    </g>
  ),
  chart: () => {
    const r = rand(7);
    const series = [0, 1, 2].map((k) => Array.from({ length: 12 }, (_, i) => `${10 + i * 7.4},${90 - k * 12 - r() * 12 - i * (k === 0 ? 4 : 1.2)}`).join(" "));
    return (
      <g>
        <line x1="10" y1="96" x2="92" y2="96" stroke="currentColor" strokeWidth=".6" />
        <line x1="10" y1="20" x2="10" y2="96" stroke="currentColor" strokeWidth=".6" />
        {series.map((p, i) => (
          <polyline key={i} points={p} fill="none" stroke={i === 0 ? "#b3412e" : "currentColor"} strokeWidth={i === 0 ? 1.2 : 0.8} opacity={i === 0 ? 1 : 0.7} />
        ))}
        <rect x="10" y="8" width="50" height="2.4" fill="currentColor" opacity=".7" />
        {lines(104, 6)}
      </g>
    );
  },
  gel: () => {
    const r = rand(3);
    return (
      <g>
        <rect x="8" y="8" width="44" height="2.2" fill="currentColor" opacity=".6" />
        {Array.from({ length: 7 }, (_, row) =>
          Array.from({ length: 6 }, (_, col) => <rect key={`${row}-${col}`} x={10 + col * 13.5} y={18 + row * 11} width={10} height={2.6 + r() * 1.5} rx={1.2} fill="currentColor" opacity={0.15 + r() * 0.75} />),
        )}
        {Array.from({ length: 6 }, (_, i) => (
          <text key={i} x={11 + i * 13.5} y={16} fontSize="3" fill="currentColor" opacity=".5">
            {String.fromCharCode(65 + i)}
          </text>
        ))}
        {lines(100, 8)}
      </g>
    );
  },
  rings: () => {
    const r = rand(11);
    return (
      <g>
        {Array.from({ length: 18 }, (_, i) => {
          const rad = 3 + i * 2.3;
          const pts = Array.from({ length: 36 }, (_, k) => {
            const a = (k / 36) * Math.PI * 2;
            const j = rad + (r() - 0.5) * 1.4;
            return `${50 + Math.cos(a) * j},${58 + Math.sin(a) * j * 1.05}`;
          }).join(" ");
          return <polygon key={i} points={pts} fill={i === 17 ? "currentColor" : "none"} fillOpacity={i === 17 ? 0.06 : 0} stroke="currentColor" strokeWidth={i % 4 === 0 ? 0.9 : 0.4} opacity={0.75} />;
        })}
        {lines(108, 6)}
      </g>
    );
  },
  leaf: () => {
    const veins = Array.from({ length: 9 }, (_, i) => {
      const y = 26 + i * 9;
      const w = 30 - Math.abs(i - 4) * 4;
      return (
        <g key={i} opacity=".85">
          <path d={`M50 ${y + 6} Q ${50 - w / 2} ${y + 2} ${50 - w} ${y - 4}`} fill="none" stroke="currentColor" strokeWidth=".6" />
          <path d={`M50 ${y + 6} Q ${50 + w / 2} ${y + 2} ${50 + w} ${y - 4}`} fill="none" stroke="currentColor" strokeWidth=".6" />
        </g>
      );
    });
    return (
      <g>
        <path d="M50 14 C 86 36, 86 92, 50 118 C 14 92, 14 36, 50 14 Z" fill="currentColor" opacity=".14" stroke="currentColor" strokeWidth=".7" />
        <line x1="50" y1="14" x2="50" y2="124" stroke="currentColor" strokeWidth="1" />
        {veins}
        <text x="8" y="10" fontSize="3.6" fill="currentColor" opacity=".8" fontStyle="italic">
          Folium, venatio
        </text>
      </g>
    );
  },
  seismo: () => {
    const r = rand(5);
    return (
      <g>
        {Array.from({ length: 6 }, (_, row) => (
          <polyline
            key={row}
            points={Array.from({ length: 60 }, (_, i) => {
              const burst = i > 24 && i < 36 ? 9 : 1.4;
              return `${6 + i * 1.5},${20 + row * 15 + (r() - 0.5) * burst * (row === 3 ? 2 : 1)}`;
            }).join(" ")}
            fill="none"
            stroke={row === 3 ? "#b0306a" : "currentColor"}
            strokeWidth=".55"
          />
        ))}
        {lines(112, 4)}
      </g>
    );
  },
  scatter: () => {
    const r = rand(17);
    return (
      <g>
        <line x1="10" y1="92" x2="92" y2="92" stroke="currentColor" strokeWidth=".6" />
        <line x1="10" y1="16" x2="10" y2="92" stroke="currentColor" strokeWidth=".6" />
        {Array.from({ length: 46 }, (_, i) => {
          const x = 14 + r() * 74;
          const y = 88 - (x - 14) * 0.8 + (r() - 0.5) * 22;
          return <circle key={i} cx={x} cy={Math.max(18, y)} r={1.1} fill={i % 7 === 0 ? "#2f6fd1" : "currentColor"} opacity=".75" />;
        })}
        <line x1="14" y1="88" x2="88" y2="29" stroke="#b06e16" strokeWidth="1" strokeDasharray="2 1.5" />
        {lines(102, 7)}
      </g>
    );
  },
  network: () => {
    const r = rand(23);
    const nodes = Array.from({ length: 16 }, () => [12 + r() * 76, 14 + r() * 88] as const);
    return (
      <g>
        {nodes.map(([x, y], i) =>
          nodes.slice(i + 1, i + 4).map(([x2, y2], k) => <line key={`${i}-${k}`} x1={x} y1={y} x2={x2} y2={y2} stroke="currentColor" strokeWidth=".4" opacity=".55" />),
        )}
        {nodes.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={i % 5 === 0 ? 3 : 1.7} fill={i % 5 === 0 ? "currentColor" : "none"} stroke="currentColor" strokeWidth=".6" />
        ))}
        {lines(112, 4)}
      </g>
    );
  },
  contour: () => (
    <g>
      {Array.from({ length: 11 }, (_, i) => (
        <path key={i} d={`M -5 ${20 + i * 9} C 20 ${10 + i * 9}, 40 ${34 + i * 8}, 60 ${22 + i * 9} S 95 ${30 + i * 8}, 110 ${18 + i * 9}`} fill="none" stroke="currentColor" strokeWidth={i % 3 === 0 ? 1.4 : 0.5} opacity=".8" />
      ))}
      {[30, 62, 78].map((x, i) => (
        <circle key={i} cx={x} cy={44 + i * 18} r={3.2} fill="none" stroke="currentColor" strokeWidth=".7" />
      ))}
      <rect x="8" y="112" width="40" height="8" fill="currentColor" opacity=".12" />
    </g>
  ),
  bars: () => {
    const r = rand(31);
    return (
      <g>
        <rect x="8" y="8" width="56" height="2.6" fill="currentColor" opacity=".7" />
        {Array.from({ length: 14 }, (_, i) => {
          const h = 10 + r() * 54;
          return <rect key={i} x={10 + i * 5.8} y={80 - h} width={4} height={h} fill={i === 9 ? "#2e7d4f" : "currentColor"} opacity={i === 9 ? 0.9 : 0.55} />;
        })}
        <line x1="8" y1="80" x2="92" y2="80" stroke="currentColor" strokeWidth=".6" />
        {lines(88, 11)}
      </g>
    );
  },
};
