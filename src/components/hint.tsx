/**
 * Hints: how ScholarVault explains a control (house rule, Dec 2026).
 *
 * 1. Words on the button come first. A hint never holds the only
 *    explanation of something a person needs.
 * 2. <Hint> is for icon-only buttons, and for actions whose effect can't be
 *    seen ("Emails the author", "Opens LinkedIn's form, already filled in").
 *    It shows after a short pause on a mouse, and on keyboard focus.
 *    Inside a <HintGroup> one popup glides from button to button, the way
 *    Animate UI's tooltip does, built on Base UI's tooltip handle; once one
 *    hint is showing, its neighbours open at once.
 * 3. <InfoTip> is the "what is this?" a phone can reach: a small (i) that opens
 *    on hover with a mouse and on tap with a finger. Use it beside a heading or
 *    a field whose meaning a first-time faculty member might not know.
 */
import { createContext, useContext, useMemo, type ReactElement, type ReactNode } from "react";
import { Info } from "lucide-react";
import { Tooltip, TooltipCreateHandle, TooltipPopup, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverPopup, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

type Handle = ReturnType<typeof TooltipCreateHandle<ReactNode>>;
const GroupHandle = createContext<Handle | null>(null);
const DELAY = 450;

/** One shared hint for a row of buttons: it glides between them. */
export function HintGroup({ children }: { children: ReactNode }) {
  const handle = useMemo(() => TooltipCreateHandle<ReactNode>(), []);
  return (
    <GroupHandle.Provider value={handle}>
      {children}
      <Tooltip handle={handle}>{({ payload }) => <TooltipPopup className="max-w-64 text-[12px] leading-snug">{payload}</TooltipPopup>}</Tooltip>
    </GroupHandle.Provider>
  );
}

/** A hint on one control. `children` must be a single element that takes a ref (a button or link). */
export function Hint({ label, children, side = "top" }: { label: ReactNode; children: ReactElement; side?: "top" | "bottom" | "left" | "right" }) {
  const handle = useContext(GroupHandle);
  if (handle) return <TooltipTrigger handle={handle} payload={label} delay={DELAY} render={children} />;
  return (
    <Tooltip>
      <TooltipTrigger delay={DELAY} render={children} />
      <TooltipPopup side={side} className="max-w-64 text-[12px] leading-snug">
        {label}
      </TooltipPopup>
    </Tooltip>
  );
}

/** "What is this?": hover with a mouse, tap with a finger. */
export function InfoTip({ children, label = "What is this?", className }: { children: ReactNode; label?: string; className?: string }) {
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={250}
        aria-label={label}
        className={cn("tap relative inline-grid size-5 shrink-0 cursor-help place-items-center rounded-full text-ink-3 outline-none transition-colors hover:bg-sunken hover:text-ink focus-visible:ring-2 focus-visible:ring-ring/50", className)}
      >
        <Info className="size-3.5" />
      </PopoverTrigger>
      <PopoverPopup side="top" className="max-w-72 text-[12.5px] leading-relaxed text-ink-2">
        {children}
      </PopoverPopup>
    </Popover>
  );
}
