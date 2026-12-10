/**
 * A role's widgets, each with its own state picker, plus one control that
 * sets every widget at once. The widget inside is the real one; the picker
 * only tells its frame which state to draw.
 */
import { useState } from "react";
import { cn } from "@/lib/utils";
import { CATALOG, type CatalogEntry, type Role } from "@/widgets/catalog";
import { Tag, WIDGET_STATES, WidgetStateProvider, type WidgetState } from "@/widgets/kit";

const ORIGIN = { prototype: "bg-brand-wash text-brand-ink", "live app": "bg-info-wash text-info", new: "bg-ok-wash text-ok" };

export function Gallery({ role }: { role: Role }) {
  const [all, setAll] = useState<WidgetState>("active");
  const [version, setVersion] = useState(0);
  const items = CATALOG[role];
  return (
    <div>
      <div className="sticky top-[104px] z-20 -mx-2 mb-5 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-paper/95 px-3 py-2 backdrop-blur">
        <span className="text-xs font-medium text-ink-2">Show every widget as</span>
        <StatePicker
          value={all}
          onChange={(s) => {
            setAll(s);
            setVersion((v) => v + 1);
          }}
        />
        <span className="ml-auto flex items-center gap-1.5 text-[11px] text-ink-3">
          {items.length} widgets · idea from
          <Tag className={ORIGIN.prototype}>prototype</Tag>
          <Tag className={ORIGIN["live app"]}>live app</Tag>
          <Tag className={ORIGIN.new}>new</Tag>
        </span>
      </div>
      <div className="grid grid-cols-1 gap-x-4 gap-y-6 md:grid-cols-2 xl:grid-cols-3">
        {items.map((e) => (
          <Lab key={`${e.id}-${version}`} entry={e} initial={all} />
        ))}
      </div>
    </div>
  );
}

function Lab({ entry, initial }: { entry: CatalogEntry; initial: WidgetState }) {
  const [state, setState] = useState<WidgetState>(initial);
  const { C } = entry;
  return (
    <div className={cn("flex min-w-0 flex-col gap-2", entry.span === 2 && "md:col-span-2", entry.span === 3 && "md:col-span-2 xl:col-span-3")}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-0.5">
        <span className="text-xs font-semibold text-ink">{entry.name}</span>
        <Tag className={ORIGIN[entry.origin]}>{entry.origin}</Tag>
        <span className="truncate font-mono text-[10px] text-ink-3">{entry.from.join(" · ")}</span>
      </div>
      <StatePicker value={state} onChange={setState} compact />
      <WidgetStateProvider state={state}>
        <div className="flex min-h-0 flex-1 flex-col [&>*]:flex-1">
          <C />
        </div>
      </WidgetStateProvider>
    </div>
  );
}

export function StatePicker({ value, onChange, compact }: { value: WidgetState; onChange: (s: WidgetState) => void; compact?: boolean }) {
  return (
    <div role="radiogroup" aria-label="Widget state" className={cn("flex flex-wrap gap-1", compact && "gap-0.5")}>
      {WIDGET_STATES.map((s) => (
        <button
          key={s.id}
          type="button"
          role="radio"
          aria-checked={value === s.id}
          title={s.when}
          onClick={() => onChange(s.id)}
          className={cn(
            "rounded-md border font-medium transition-colors",
            compact ? "h-6 px-1.5 text-[11px]" : "h-7 px-2.5 text-xs",
            value === s.id ? "border-ink bg-ink text-primary-foreground" : "border-line bg-surface text-ink-2 hover:border-line-strong hover:text-ink",
          )}
        >
          {s.label}
        </button>
      ))}
    </div>
  );
}
