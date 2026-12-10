"use client";

import * as React from "react";

/* ─────────────────────────────────────────────────────────
 * SUDO GATE MARK: a padlock inside the ring of time it has left
 *
 *   locked    the shackle is down, the ring is an empty track
 *   unlocked  the shackle lifts and swings open on its right leg;
 *             the ring is the trust left, draining clockwise
 *   ending    the last minute turns the ring amber
 *
 * `level` (0–1) sets the ring with a transition; leave it out and
 * drive the ring yourself through `arcRef` (the badge drains it
 * with one long Web Animation, so nothing re-renders per frame).
 * ───────────────────────────────────────────────────────── */

const EASE = "cubic-bezier(0.16,1,0.3,1)";
const THROW = "cubic-bezier(0.34,1.36,0.64,1)";

export function SudoGateMark({
  open,
  level,
  ending = false,
  reduced = false,
  arcRef,
  className = "",
}: {
  open: boolean;
  level?: number;
  ending?: boolean;
  reduced?: boolean;
  arcRef?: React.Ref<SVGCircleElement>;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={`block ${className}`}>
      <circle cx="12" cy="12" r="10.6" strokeWidth="1.6" stroke="color-mix(in oklab, var(--foreground) 14%, var(--border))" />
      <circle
        ref={arcRef}
        cx="12"
        cy="12"
        r="10.6"
        strokeWidth="1.6"
        pathLength={1}
        strokeDasharray="1"
        transform="rotate(-90 12 12)"
        className={`transition-[stroke] duration-500 ${ending ? "stroke-amber-500 dark:stroke-amber-400" : "stroke-emerald-500 dark:stroke-emerald-400"}`}
        // Shown only while open, so an empty ring never leaves a sliver at twelve o'clock.
        style={{
          opacity: open ? 1 : 0,
          strokeDashoffset: level === undefined ? 1 : 1 - level,
          transition: reduced ? "none" : `opacity 300ms ${EASE}, stroke 500ms${level === undefined ? "" : `, stroke-dashoffset 560ms ${EASE}`}`,
        }}
      />
      <g
        className={`transition-colors duration-300 ${open ? "text-foreground" : "text-muted-foreground"}`}
      >
        <path
          d="M9.6 11.2V9.4a2.4 2.4 0 0 1 4.8 0v1.8"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          style={{
            transformBox: "view-box",
            transformOrigin: "14.4px 11.2px",
            transform: open ? "translateY(-1.4px) rotate(24deg)" : "none",
            transition: reduced ? "none" : `transform ${open ? `460ms ${THROW}` : `300ms ${EASE}`}`,
          }}
        />
        <rect x="7.9" y="11" width="8.2" height="6.4" rx="1.7" fill="currentColor" />
      </g>
    </svg>
  );
}
