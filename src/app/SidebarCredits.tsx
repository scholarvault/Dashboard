/**
 * Credits in the sidebar, as usage: a small ring that fills as the month's
 * credits are spent (Hairline UsageMeter, ring variant).
 *
 *   normal  ring in ink, "Credits" and the share used
 *   low     under a fifth left: the ring turns amber
 *   out     nothing left: red, and "Top up" shows beside it
 *
 * Hover (or tap, on a phone's drawer) opens the line a researcher checks:
 * "N of M left this month · resets 1 Jan", with the way to Plan and credits.
 *
 * Real wallet from /api/credits (the same `useCredits` cache Plan and credits
 * reads, so the two never disagree). With Demo data on it shows the sample
 * month from BillingPage's design. No wallet (signed out, not loaded, failed):
 * it renders nothing.
 */
import * as React from "react";
import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { UsageMeter } from "@/components/hairline/usage-meter";
import { NumberRoll } from "@/components/hairline/number-roll";
import { useCredits, type Credits } from "@/app/api";
import { useDemo } from "@/app/demo";
import { cn } from "@/lib/utils";

type Wallet = Credits["wallet"];

/** BillingPage's sample month (2,000 included, 820 used across 1 to 7 Dec). */
const SAMPLE: Wallet = { periodStart: "2026-12-01", granted: 2000, used: 820, purchased: 0, remaining: 1180 };

function nextReset(periodStart: string): string {
  const [y, m] = periodStart.split("-").map(Number);
  return new Date(Date.UTC(y, m, 1)).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function SidebarCredits({ className }: { className?: string }) {
  const [demo] = useDemo();
  const credits = useCredits();
  const [open, setOpen] = React.useState(false);
  const id = React.useId();

  const wallet = demo ? SAMPLE : credits.data?.wallet;
  if (!wallet) return null;

  // Pack credits count towards this month's total; the ring fills with what is spent of it.
  const total = Math.max(1, wallet.granted + wallet.purchased);
  const left = Math.max(0, Math.min(total, wallet.remaining));
  const used = total - left;
  const out = left <= 0;
  const low = !out && left / total <= 0.2;
  const fmt = (n: number) => n.toLocaleString("en-IN");
  const resets = nextReset(wallet.periodStart);

  return (
    <div
      className={cn(
        "group/credits rounded-lg border border-line bg-surface text-xs transition-colors hover:border-line-strong",
        out && "border-bad/30",
        className,
      )}
    >
      <div className="flex items-center gap-2 p-2">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((o) => !o)}
          className="tap relative flex min-w-0 flex-1 items-center gap-2 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
        >
          <UsageMeter
            variant="ring"
            used={used}
            limit={total}
            label="Credits this month"
            title={undefined}
            className="shrink-0 [&>span]:hidden [&_circle:first-of-type]:stroke-ink/15"
          />
          <span className="truncate font-medium text-ink">Credits</span>
          <span className={cn("ml-auto flex shrink-0 items-baseline gap-1 text-[11px]", out ? "text-bad" : low ? "text-warn" : "text-ink-3")}>{out ? (
              "None left"
            ) : (
              <>
                <NumberRoll value={Math.round((used / total) * 100)} suffix="%" duration={700} className="num" /> used
              </>
            )}
          </span>
        </button>
        {out && (
          <Link
            to="/$space/$page"
            params={{ space: "research", page: "plan" }}
            hash="packs"
            className="tap relative shrink-0 rounded-full bg-ink px-2 py-0.5 text-[11px] font-medium text-paper hover:bg-ink/90 pointer-coarse:py-1.5"
          >
            Top up
          </Link>
        )}
      </div>
      {/* Opens on hover or keyboard focus on a desktop, and on tap in the phone drawer. */}
      <div
        id={id}
        className={cn(
          "grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none",
          open ? "grid-rows-[1fr]" : "grid-rows-[0fr] pointer-fine:group-hover/credits:grid-rows-[1fr] group-focus-within/credits:grid-rows-[1fr]",
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <Link
            to="/$space/$page"
            params={{ space: "research", page: "plan" }}
            hash={low || out ? "packs" : undefined}
            className="mx-2 mb-2 flex items-center gap-1 border-t border-line pt-1.5 text-ink-3 hover:text-ink"
          >
            <span className="min-w-0 flex-1">
              <span className={cn("num", out ? "text-bad" : low ? "text-warn" : "text-ink")}>{fmt(left)}</span> of <span className="num">{fmt(total)}</span> left this month
              <span className="block text-[11px]">
                Resets {resets}
                {wallet.purchased > 0 ? ` · ${fmt(wallet.purchased)} from packs` : ""}
                {low || out ? " · Top up" : ""}
              </span>
            </span>
            <ChevronRight className="size-3.5 shrink-0" />
          </Link>
        </div>
      </div>
    </div>
  );
}
