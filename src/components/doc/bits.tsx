/** Small pieces shared by the document tools (CV, Manuscript Studio). */
import type { ReactNode } from "react";
import { motion } from "motion/react";
import { InfoTip } from "@/components/hint";
import { cn } from "@/lib/utils";

export const Card = ({ title, aside, children, className }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={cn("rounded-2xl border border-line bg-surface p-4 shadow-card", className)}>
    {title && (
      <div className="mb-2.5 flex items-center gap-2">
        <h2 className="text-[13px] font-semibold text-ink">{title}</h2>
        {aside && <div className="ml-auto">{aside}</div>}
      </div>
    )}
    {children}
  </section>
);

/** A segmented control with a sliding pill (Motion's shared layout). */
export function Seg<T extends string | number>({ value, options, onChange, label, id }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; label: string; id: string }) {
  return (
    <div className="flex gap-0.5 rounded-lg bg-sunken p-0.5" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)} className="relative flex-1 rounded-md px-2 py-1 text-[11.5px] font-medium text-ink-3 transition-colors aria-checked:text-ink">
          {value === o.value && <motion.span layoutId={`seg-${id}`} className="absolute inset-0 rounded-md bg-surface shadow-sm" transition={{ type: "spring", stiffness: 500, damping: 36 }} />}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export const Field = ({ label, tip, children }: { label: string; tip?: string; children: ReactNode }) => (
  <div>
    <p className="mb-1.5 flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-ink-3">
      {label}
      {tip && <InfoTip>{tip}</InfoTip>}
    </p>
    {children}
  </div>
);

/** The tab strip the document tools share: an ink pill slides to the open tab. */
export function ToolTabs<T extends string>({ tabs, value, onChange, id, badge }: { tabs: { id: T; label: string }[]; value: T; onChange: (t: T) => void; id: string; badge?: Partial<Record<T, ReactNode>> }) {
  return (
    <div className="sticky top-2 z-10 flex gap-0.5 overflow-x-auto rounded-xl border border-line bg-surface/90 p-1 shadow-card backdrop-blur [scrollbar-width:none]" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} type="button" role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)} className="relative flex-1 whitespace-nowrap rounded-lg px-1.5 py-1.5 pointer-coarse:min-h-11 text-[12.5px] font-medium text-ink-3 transition-colors aria-selected:text-paper sm:px-2">
          {value === t.id && <motion.span layoutId={`tabs-${id}`} className="absolute inset-0 rounded-lg bg-ink" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
          <span className="relative inline-flex items-center gap-1.5">
            {t.label}
            {badge?.[t.id]}
          </span>
        </button>
      ))}
    </div>
  );
}
