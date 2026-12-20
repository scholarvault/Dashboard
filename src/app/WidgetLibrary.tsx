import { useEffect, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { Check, Plus, RotateCcw, Search, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetDescription, SheetHeader, SheetPanel, SheetPopup, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import type { CatalogEntry } from "@/widgets/catalog";
import type { Span } from "@/widgets/kit";

type Layout = { ids: string[]; spans: Record<string, Span>; auto: boolean };
type Props = Layout & {
  entries: CatalogEntry[];
  defaults: string[];
  available: (e: CatalogEntry) => boolean;
  demo: boolean;
  apply: (layout: Layout) => void;
};

function group(id: string) {
  if (/numbers|impact|stats|activity|audience|funnel|load|totals|pulse|regs|dropoffs|wires|grants/.test(id)) return "Insights";
  if (/agenda|stage|timeline|programme|calls|next-dates|due|availability|conferences|series/.test(id)) return "Events";
  if (/setup|certs|credentials|recognition|record|showcase|connect|expertise|pbas|speakers/.test(id)) return "Profile & records";
  return "Work";
}

// Layout hints only. Never mount live widgets here or run their queries.
function Miniature({ category }: { category: string }) {
  return (
    <svg viewBox="0 0 84 58" className="h-14 w-20 shrink-0 rounded-lg border border-line bg-paper text-ink-3" aria-hidden>
      <circle cx="10" cy="10" r="3" fill="currentColor" />
      <path d="M17 10h25" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      {category === "Insights" ? (
        [11, 19, 9, 22, 16, 29, 21, 32].map((h, i) => (
          <rect key={i} x={8 + i * 9} y={50 - h} width="6" height={h} rx="2" fill={i === 7 ? "var(--brand)" : "var(--ok)"} opacity={0.45 + i * 0.075} />
        ))
      ) : category === "Events" ? (
        Array.from({ length: 21 }, (_, i) => (
          <rect
            key={i}
            x={8 + (i % 7) * 10}
            y={20 + Math.floor(i / 7) * 11}
            width="8"
            height="8"
            rx="2"
            fill={[3, 12, 15].includes(i) ? "var(--brand)" : "var(--line-strong)"}
          />
        ))
      ) : category === "Profile & records" ? (
        <>
          <circle cx="21" cy="34" r="12" fill="var(--brand-wash)" stroke="var(--brand)" />
          <path d="m15 34 4 4 8-8" stroke="var(--brand)" strokeWidth="2" fill="none" />
          <path d="M40 30h34m-34 8h24" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        </>
      ) : (
        [23, 34, 45].map((y, i) => (
          <g key={y}>
            <rect x="7" y={y - 3} width="7" height="7" rx="2" fill={i === 0 ? "var(--ok)" : "var(--line-strong)"} />
            <rect x="20" y={y - 1} width={[44, 55, 31][i]} height="3" rx="1.5" fill="currentColor" opacity=".6" />
          </g>
        ))
      )}
    </svg>
  );
}

export function WidgetLibrary({ entries, ids, spans, auto, defaults, demo, available, apply }: Props) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [prior, setPrior] = useState<Layout | null>(null);
  const { widget } = useSearch({ strict: false }) as { widget?: string };
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const target = entries.find((e) => e.id === widget);
  const targetAvailable = target && available(target);
  useEffect(() => {
    if (!target) return;
    setPrior(null);
    setQuery(target.name);
    setFilter(targetAvailable ? "All" : "Unavailable");
    setOpen(true);
  }, [target, targetAvailable]);
  const change = (next: Layout) => {
    setPrior({ ids, spans, auto });
    apply(next);
  };
  const recommended = (e: CatalogEntry) => defaults.includes(e.id) && available(e);
  const filters = ["All", "Recommended", "On home", ...new Set(entries.map((e) => group(e.id))), "Unavailable"];
  const list = entries
    .filter((e) => {
      if (!e.name.toLowerCase().includes(query.trim().toLowerCase())) return false;
      if (filter === "Unavailable") return !available(e);
      if (filter === "On home") return available(e) && ids.includes(e.id);
      if (!available(e)) return false;
      return filter === "All" || (filter === "Recommended" ? recommended(e) : group(e.id) === filter);
    })
    .sort((a, b) => Number(recommended(b)) - Number(recommended(a)));
  return (
    <Sheet
      open={open}
      onOpenChange={(open) => {
        setOpen(open);
        if (!open && widget) void navigate({ to: ".", replace: true, search: (prev) => ({ ...prev, widget: undefined }) as never });
        if (open) {
          setPrior(null);
          setQuery("");
          setFilter("All");
        }
      }}
    >
      <SheetTrigger render={<Button size="sm" variant="ghost" aria-label="Add widget" />}>
        <Plus />
        <span className="hidden sm:inline">Add widget</span>
      </SheetTrigger>
      <SheetPopup side="right" initialFocus={(event) => event !== "touch"} className="w-full max-w-[490px]">
        <SheetHeader className="gap-2 border-b border-line">
          <SheetTitle>Widget library</SheetTitle>
          <SheetDescription>{ids.length} on Home. Choose a width for larger screens. Widgets stack on phones.</SheetDescription>
          <label className="mt-1 flex items-center gap-2 rounded-xl border border-line-strong bg-paper px-3 focus-within:ring-2 focus-within:ring-brand/30">
            <Search size={16} className="text-ink-3" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find a widget"
              aria-label="Find a widget"
              className="h-10 w-full bg-transparent text-base outline-none sm:text-sm"
            />
          </label>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Filter widgets">
            {filters.map((f) => (
              <button
                type="button"
                key={f}
                onClick={() => setFilter(f)}
                aria-pressed={filter === f}
                className="rounded-full px-2.5 py-1.5 text-xs text-ink-2 hover:bg-sunken aria-pressed:bg-ink aria-pressed:text-paper"
              >
                {f}
              </button>
            ))}
          </div>
        </SheetHeader>
        <SheetPanel key={filter} className="bg-paper">
          <ul className="grid gap-2">
            {list.map((e) => {
              const added = ids.includes(e.id);
              const ready = available(e);
              const size = spans[e.id] ?? e.span;
              return (
                <li
                  key={e.id}
                  className={cn("flex items-center gap-3 rounded-2xl border bg-surface p-3 shadow-card", added ? "border-brand/35" : "border-line")}
                >
                  <Miniature category={group(e.id)} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-semibold leading-tight">{e.name}</p>
                    <p className="mt-1 text-[11px] text-ink-3">
                      {!ready
                        ? e.live === "edition"
                          ? "Needs a live edition"
                          : "Unavailable"
                        : demo
                          ? "Sample"
                          : e.id === "agents" && added ? "Shows when you run a check" : recommended(e)
                            ? "Recommended"
                            : "Available"}
                    </p>
                    {ready && (
                      <div className="mt-1.5 inline-flex gap-1" role="group" aria-label={e.name + " width"}>
                        {([1, 2, 3] as const).map((n) => (
                          <button
                            type="button"
                            key={n}
                            aria-pressed={n === size}
                            title={["Small", "Medium", "Wide"][n - 1]}
                            aria-label={["Small", "Medium", "Wide"][n - 1]}
                            onClick={() => change({ ids, spans: { ...spans, [e.id]: n }, auto })}
                            className="min-h-7 min-w-8 rounded-md bg-paper px-1.5 text-[11px] font-medium text-ink-2 hover:bg-sunken aria-pressed:bg-brand-wash aria-pressed:text-brand-ink"
                          >
                            {["S", "M", "Wide"][n - 1]}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  {(ready || added) && (
                    <button
                      type="button"
                      aria-label={e.name}
                      aria-pressed={added}
                      onClick={() => change({ ids: added ? ids.filter((id) => id !== e.id) : [...ids, e.id], spans, auto })}
                      className="grid size-9 shrink-0 place-items-center rounded-full border border-line-strong text-ink hover:bg-paper aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper"
                    >
                      {added ? <Check size={16} /> : <Plus size={16} />}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {!list.length && (
            <p role="status" className="my-10 text-center text-sm text-ink-2">
              No widgets match this filter.
            </p>
          )}
        </SheetPanel>
        <div className="flex shrink-0 justify-between gap-2 border-t border-line p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Button variant="ghost" size="sm" onClick={() => change({ ids: defaults, spans: {}, auto: true })}>
            <RotateCcw />
            Reset layout
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!prior}
            onClick={() => {
              if (prior) apply(prior);
              setPrior(null);
            }}
          >
            <Undo2 />
            Undo
          </Button>
        </div>
      </SheetPopup>
    </Sheet>
  );
}
