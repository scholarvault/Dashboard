"use client";

import "./ContextMeter.css";
import "./bencho-tokens.css";
import { useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";

/* From bencho.dev/blocks/context-meter (MIT). Adapted for ScholarVault:
   the parts, the total and the words come in as props (up to five
   parts, which take the block's five ink strengths in order), and the
   Compact action is gone.

   ══ Context meter ════════════════════════════════════════
   A model's context window as a field of dots, one per thousand
   tokens. Each kind of content fills its own band, column by column,
   in its own strength of ink, and the empty room is a faint grid.
   Point at a chip, or at any dot, and that kind lights while the rest
   fall back, and the big number rolls to its share. Compact folds the
   conversation down: its dots go out in a ripple from the far end,
   the bands after it close up, and the count rolls down with them.

   ── EVERY DOT IS AN INDEX ───────────────────────────────
   Dot i belongs to whichever kind's running total it falls inside,
   so a dot never moves: compacting changes which kind each index
   belongs to, and the colour change is the animation. A delay that
   grows along the indices that changed makes it a ripple rather
   than a cut.

   ── THE FIGURE POPS IN ──────────────────────────────────
   The Price flow block's number pop-in, recycled: a digit that
   changes rises a hair out of a 2px blur and lands a touch past
   its mark, left to right 70ms apart — from below when the figure
   grows, from above when it shrinks. Every digit is keyed by its
   place and its value, so one that did not change never moves. */

/** One part of the whole. `k` is its size in dots' units (see `per`). */
export type MeterPart = { name: string; k: number };
/* the block styles five kinds by these ids, biggest first */
const IDS = ["chat", "files", "tools", "sys", "mem"] as const;
const COLS = 20;
const ROWS = 10;
const DOT_W = 11;
const DOT_H = 11;
const GAP = 3;
export type MeterStyle = "Field" | "Bar";

function Roll({ text, up }: { text: string; up: boolean }) {
  const chars = text.split("");
  /* places counted from the right, so a new leading digit does not
     shift the keys of the ones already there */
  return (
    <span className="ctx-roll" aria-hidden="true">
      {chars.map((c, i) => {
        const place = chars.length - 1 - i;
        if (!/[0-9]/.test(c)) return <span key={`s${place}`} className="ctx-sym">{c}</span>;
        return (
          <span key={`p${place}`} className="ctx-wheel">
            <AnimatePresence initial={false} mode="popLayout">
              <motion.span
                key={c}
                className="ctx-digit"
                initial={{ y: up ? "0.18em" : "-0.18em", opacity: 0, filter: "blur(2px)" }}
                animate={{ y: "0em", opacity: 1, filter: "blur(0px)" }}
                exit={{ opacity: 0, filter: "blur(2px)", transition: { duration: 0.16 } }}
                transition={{ duration: 0.5, ease: [0.34, 1.45, 0.64, 1], delay: i * 0.07 }}
              >
                {c}
              </motion.span>
            </AnimatePresence>
          </span>
        );
      })}
    </span>
  );
}

/* the bar's corners: OUTER at its two ends, INNER where pieces meet */
const OUTER = 6;
const INNER = 2;
const corners = (first: boolean, last: boolean) => ({
  borderTopLeftRadius: first ? OUTER : INNER,
  borderBottomLeftRadius: first ? OUTER : INNER,
  borderTopRightRadius: last ? OUTER : INNER,
  borderBottomRightRadius: last ? OUTER : INNER,
});

export function ContextMeter({
  style = "Bar",
  colour = "Mono",
  title,
  parts,
  window: WINDOW,
  fmt,
  ofLabel,
}: {
  style?: MeterStyle;
  colour?: "Colour" | "Mono";
  title: string;
  /** Up to five, any order; drawn biggest first. */
  parts: MeterPart[];
  /** The whole, in the same units as each part (200 fills the field). */
  window: number;
  /** How a size reads, e.g. (k) => `${k * 10} credits`. */
  fmt: (k: number) => string;
  /** Beside the total, e.g. "of 2,000 credits". */
  ofLabel: string;
}) {
  const KINDS = parts.slice(0, 5).sort((x, y) => y.k - x.k).map((c, i) => ({ ...c, id: IDS[i] as string }));
  const ORDER = KINDS.map((_, i) => i);
  const sizes = KINDS.map((c) => c.k);
  const used = sizes.reduce((a, b) => a + b, 0);
  const cells = COLS * ROWS;
  const owner: (number | null)[] = [];
  ORDER.forEach((ci) => {
    for (let j = 0; j < Math.round((sizes[ci] / WINDOW) * cells) && owner.length < cells; j++) owner.push(ci);
  });
  while (owner.length < cells) owner.push(null);
  const [hot, setHot] = useState<string | null>(null);
  const hotKind = hot ? KINDS.findIndex((c) => c.id === hot) : -1;
  const target = hotKind >= 0 ? sizes[hotKind] : used;
  const last = useRef(target);
  const up = useRef(true);
  if (target !== last.current) { up.current = target > last.current; last.current = target; }

  return (
    <div
      className="ctx"
      data-hot={hot || undefined}
      data-mono={colour === "Mono" || undefined}
      onPointerLeave={() => setHot(null)}
    >
      {/* only what reads at a glance: the name, and the one action */}
      <div className="ctx-head">
        <span className="ctx-title">{title}</span>
      </div>
      <div className="ctx-figure" aria-live="polite">
        <span className="ctx-num">
          <span className="ctx-sr">{fmt(target)}</span>
          <Roll text={fmt(target)} up={up.current} />
        </span>
        <span className="ctx-of">{hotKind >= 0 ? KINDS[hotKind].name : ofLabel}</span>
      </div>
      {style === "Bar" ? (
        /* the bar: one segment per kind, as wide as its share, and the
           room left as a faint tail. Compact eases the chat's width */
        /* leaving the field, not the card, is what puts the total back */
        /* ── COMPACT SQUEEZES, IT DOES NOT RESHUFFLE ──────────
           The order is the uncompacted one, biggest first, and it
           never changes: re-sorting made the chat and the files
           cross each other mid-move. The widths are real flex-grow
           transitions rather than a layout scale, so the corners
           stay true every frame; the chat gives a squeeze as it
           folds, and a softer one runs down the bar after it.
           `data-wave` flips a/b on every press, which is what
           restarts the keyframes. */
        <div
          className="ctx-bar"
          aria-hidden="true"
          onPointerLeave={() => setHot(null)}
        >
          {ORDER.map((ci, n) => {
            const c = KINDS[ci];
            return (
              <i
                key={c.id}
                className="ctx-seg"
                data-kind={c.id}
                data-dim={hot !== null && c.id !== hot || undefined}
                /* the bar is one rounded shape cut into pieces: round at
                   its two ends, nearly square where two pieces meet */
                style={{
                  flexGrow: sizes[ci],
                  ...corners(n === 0, false),
                  "--ctx-wave": `${n * 55}ms`,
                  "--ctx-give": 0.93,
                } as React.CSSProperties}
                onPointerEnter={() => setHot(c.id)}
              />
            );
          })}
          <i
            className="ctx-seg ctx-seg-room"
            style={{ flexGrow: WINDOW - used, ...corners(false, true) }}
            data-dim={hot !== null || undefined}
            onPointerEnter={() => setHot(null)}
          />
        </div>
      ) : (
        <div
          className="ctx-grid"
          /* the field gives under the press as the bar does, its
             floor on the sound's knock */
          style={{
            /* fixed tracks, not fractions: a fraction lands each column on
               its own sub-pixel, and neighbouring squares round to
               different sizes */
            gridTemplateRows: `repeat(${ROWS}, ${DOT_H}px)`,
            gridTemplateColumns: `repeat(${COLS}, ${DOT_W}px)`,
            gap: GAP,
          }}
          aria-hidden="true"
          onPointerLeave={() => setHot(null)}
        >
          {owner.map((o, i) => (
            <i
              /* a dot that changes kind is a new element, so its swap
                 animation starts again; the rest keep theirs */
              key={i}
              className="ctx-dot"
              data-kind={o === null ? undefined : KINDS[o].id}
              data-dim={hot !== null && (o === null || KINDS[o].id !== hot) || undefined}
              onPointerEnter={() => setHot(o === null ? null : KINDS[o].id)}
            />
          ))}
        </div>
      )}
      <div className="ctx-chips" onPointerLeave={() => setHot(null)}>
        {ORDER.map((ci) => KINDS[ci]).map((c) => (
          <button
            key={c.id}
            type="button"
            className="ctx-chip"
            data-on={hot === c.id || undefined}
            onPointerEnter={() => setHot(c.id)}
            onFocus={() => setHot(c.id)}
            onBlur={() => setHot(null)}
          >
            <i className="ctx-swatch" data-kind={c.id} />
            {c.name}
          </button>
        ))}
      </div>
    </div>
  );
}
