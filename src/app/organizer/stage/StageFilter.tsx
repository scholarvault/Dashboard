import { useEffect, useId, useRef, type KeyboardEvent } from "react";
import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

type Filter = "all" | "live" | "upcoming" | "done";
type Option = { value: Filter; label: string; count: number };

/** Stage-only variant of the house segmented-control radiogroup: an unboxed
 * optical underline glides between the active choices. The strip scrolls
 * natively when labels/counts outgrow a narrow viewport. */
export function StageFilter({ value, onChange, options }: { value: Filter; onChange: (v: Filter) => void; options: Option[] }) {
  const groupId = useId();
  const reduced = Boolean(useReducedMotion());
  const scroller = useRef<HTMLDivElement>(null);
  const buttons = useRef<Partial<Record<Filter, HTMLButtonElement | null>>>({});
  useEffect(() => {
    const root = scroller.current, selected = buttons.current[value];
    if (!root || !selected) return;
    const outer = root.getBoundingClientRect(), inner = selected.getBoundingClientRect();
    const delta = inner.left < outer.left ? inner.left - outer.left : inner.right > outer.right ? inner.right - outer.right : 0;
    if (delta) root.scrollTo({ left: root.scrollLeft + delta, behavior: reduced ? "auto" : "smooth" });
  }, [value, reduced]);
  const keyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = options.findIndex(option => option.value === value);
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
    let next = current;
    if (event.key === "ArrowRight") next = (current + (rtl ? -1 : 1) + options.length) % options.length;
    else if (event.key === "ArrowLeft") next = (current + (rtl ? 1 : -1) + options.length) % options.length;
    else if (event.key === "ArrowDown") next = (current + 1) % options.length;
    else if (event.key === "ArrowUp") next = (current - 1 + options.length) % options.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = options.length - 1;
    else return;
    if (!options[next]) return;
    event.preventDefault();
    onChange(options[next].value);
    buttons.current[options[next].value]?.focus({ preventScroll: true });
  };
  return <LayoutGroup id={groupId}>
    <div ref={scroller} className="min-w-0 max-w-full overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" data-stage-filter-scroll>
      <div role="radiogroup" aria-label="Conference stage status" onKeyDown={keyDown} className="relative isolate flex min-w-max items-stretch gap-0.5 border-b border-line sm:gap-2" data-stage-filter>
        {options.map(option => {
          const selected = value === option.value;
          return <button key={option.value} ref={el => { buttons.current[option.value] = el; }} type="button" role="radio" aria-checked={selected} tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            className={cn("relative inline-flex min-h-11 shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-t-lg px-2.5 pb-0.5 text-[12px] font-medium outline-none transition-colors hover:text-ink focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand motion-reduce:transition-none sm:px-3.5 sm:text-[13px]", selected ? "text-ink" : "text-ink-3")}>
            {selected && <motion.span aria-hidden="true" data-stage-filter-indicator layoutId={reduced ? undefined : "selected"} className="pointer-events-none absolute inset-x-1 bottom-0 h-0.5 rounded-full bg-brand" transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 460, damping: 35, mass: 0.65 }} />}
            <span className="relative">{option.label}</span>
            <span className={cn("num relative font-mono text-[10.5px] font-medium tabular-nums sm:text-[11px]", selected ? "text-brand-ink" : "text-ink-3")}>{option.count}</span>
          </button>;
        })}
      </div>
    </div>
  </LayoutGroup>;
}
