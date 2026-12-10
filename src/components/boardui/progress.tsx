/**
 * From BoardUI Progress (boardui.com/components/progress), ported to our
 * tokens. BoardUI builds on React Aria and its own globals.css; here the
 * accessible part is Base UI's Progress (already ours), and the look is
 * BoardUI's: a rounded rail, a fill that moves by translate so it eases on
 * the compositor (500ms ease-out), and for an unknown amount a band of light
 * that sweeps the rail (a crisp core, a tight glow and a wide bloom).
 *
 *   <ProgressBar label="Credits used" value={40} />
 *   <ProgressBar label="Preparing export" value={null} />
 */
import type { ReactNode } from "react";
import { Progress as P } from "@base-ui/react/progress";
import { cn } from "@/lib/utils";

export type ProgressSize = "sm" | "md" | "lg";
const TRACK: Record<ProgressSize, string> = { sm: "h-1", md: "h-1.5", lg: "h-2" };
const EASE = "ease-[cubic-bezier(0.22,1,0.36,1)]";

/** The sweeping band of light for a bar whose amount is unknown. */
function Sweep() {
  return (
    <span aria-hidden className="absolute inset-0 [clip-path:inset(-8px_0_round_9999px)]">
      <span className="absolute inset-y-0 left-0 w-2/5 animate-[bui-progress-sweep_1.6s_cubic-bezier(0.65,0,0.35,1)_infinite] motion-reduce:[animation-duration:4s]">
        <span className="absolute -inset-y-[5px] right-[10px] left-0 rounded-full bg-linear-to-r from-transparent to-current opacity-30 blur-[5px]" />
        <span className="absolute -inset-y-[1.5px] right-[4px] left-[25%] rounded-full bg-linear-to-r from-transparent to-current opacity-60 blur-[2px]" />
        <span className="absolute inset-y-0 right-0 left-[35%] rounded-full bg-linear-to-r from-transparent to-current" />
      </span>
    </span>
  );
}

/** The rail and its fill. Colour comes from the text colour (default brand). */
export function ProgressTrack({ percentage, size = "md", indeterminate = false, className }: { percentage: number; size?: ProgressSize; indeterminate?: boolean; className?: string }) {
  const p = Math.min(100, Math.max(0, percentage));
  return (
    <div className={cn("relative w-full rounded-full bg-line text-brand", TRACK[size], className)}>
      {indeterminate ? (
        <Sweep />
      ) : (
        <span className="absolute inset-0 overflow-hidden rounded-full">
          <span className={cn("absolute inset-0 rounded-full bg-current transition-[translate] duration-500 motion-reduce:transition-none", EASE)} style={{ translate: `${-(100 - p)}% 0` }} />
        </span>
      )}
    </div>
  );
}

export function ProgressBar({
  label,
  value,
  max = 100,
  valueText,
  description,
  size = "md",
  className,
  trackClassName,
}: {
  label?: ReactNode;
  /** `null` draws the sweep: the amount is not known yet. */
  value: number | null;
  max?: number;
  /** What the end of the label row says; default the percentage. */
  valueText?: ReactNode;
  description?: ReactNode;
  size?: ProgressSize;
  className?: string;
  /** e.g. `text-ok` for a fill in another colour. */
  trackClassName?: string;
}) {
  const pct = value == null ? 0 : (value / max) * 100;
  return (
    <P.Root value={value} max={max} className={cn("flex w-full flex-col gap-1.5", className)}>
      {label != null && (
        <div className="flex items-baseline justify-between gap-3 text-xs">
          <P.Label className="min-w-0 truncate font-medium text-ink-2">{label}</P.Label>
          {value != null && <span className="shrink-0 tabular-nums text-ink-3">{valueText ?? `${Math.round(pct)}%`}</span>}
        </div>
      )}
      <ProgressTrack percentage={pct} size={size} indeterminate={value == null} className={trackClassName} />
      {description && <span className="text-[11px] text-ink-3">{description}</span>}
    </P.Root>
  );
}
