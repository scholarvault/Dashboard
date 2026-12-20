/**
 * Which organizer overlay is open (switcher, search, New conference), and the
 * small pieces the shell shows before any overlay loads: the conference tile
 * and the header's "ICDS 2027 ▾" crumb. The overlays themselves are in
 * OrganizerLayer.tsx, loaded only in the organizer workspace.
 */
import { useSyncExternalStore } from "react";
import { ChevronsUpDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCurrentConference, type Conference, type Mode } from "./conferences";

export type Prefill = { name: string; short: string; mode: Mode; city?: string; starts: string; ends: string };
export type Ui = { switcher: boolean; search: boolean; create: Prefill | null | false };

let ui: Ui = { switcher: false, search: false, create: false };
const listeners = new Set<() => void>();
export const setUi = (next: Partial<Ui>) => ((ui = { ...ui, ...next }), listeners.forEach((l) => l()));
export const useUi = () => useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), () => ui);

export const openSwitcher = () => setUi({ switcher: true });
export const openSearch = () => setUi({ search: true });
/** Opens New conference, empty or filled from last year ("Run it again"). */
export const openNewConference = (from?: Conference) => setUi({ create: from ? nextYear(from) : null, switcher: false, search: false });

function nextYear(c: Conference): Prefill {
  const bump = (s: string) => s.replace(/(\d{4})(?!.*\d{4})/, (y) => String(Number(y) + 1));
  const plus = (iso: string) => {
    if (!iso) return "";
    const d = new Date(`${iso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 364); // same weekday, a year on
    return d.toISOString().slice(0, 10);
  };
  return { name: bump(c.name), short: bump(c.short), mode: c.mode, city: c.city, starts: plus(c.starts), ends: plus(c.ends) };
}

const TONE = ["", "bg-[var(--chart-1)]", "bg-[var(--chart-2)]", "bg-[var(--chart-3)]", "bg-[var(--chart-4)]", "bg-[var(--chart-5)]"];

export function ConferenceTile({ c, size = "sm", className }: { c: Pick<Conference, "series" | "tone">; size?: "sm" | "md" | "lg"; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid shrink-0 place-items-center font-semibold tracking-wide text-white",
        size === "sm" ? "size-5 rounded-md text-[8.5px]" : size === "md" ? "size-8 rounded-lg text-[10.5px]" : "size-10 rounded-xl text-[12px]",
        TONE[c.tone],
        className,
      )}
    >
      {c.series.slice(0, 2).toUpperCase()}
    </span>
  );
}

/** The header's "ICDS 2027 ▾": which conference this page is about, and the way to another. */
export function ConferenceCrumb({ fallback }: { fallback: string }) {
  const c = useCurrentConference();
  if (!c) return <p className="truncate text-[11px] text-ink-3">{fallback}</p>;
  return (
    <button
      type="button"
      onClick={openSwitcher}
      className="tap relative -mx-1 flex max-w-full items-center gap-1.5 rounded-md px-1 text-[11px] leading-4 text-ink-3 transition-colors hover:bg-sunken hover:text-ink"
      title={c.name}
      aria-label={`${c.short}, ${c.name}: switch conference`}
    >
      <ConferenceTile c={c} className="size-3 rounded-[3px] text-[0px]" />
      <span className="min-w-0 truncate">{c.short}</span>
      <ChevronsUpDown className="size-3 shrink-0" />
    </button>
  );
}
