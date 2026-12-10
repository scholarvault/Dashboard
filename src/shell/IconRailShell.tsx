/**
 * Layout B, the icon rail. A 60 px rail holds the workspaces (top) and the
 * categories of the current workspace as icons. Clicking a category opens
 * its list in a 232 px panel next to the rail; clicking Home or a page with
 * no list closes it, so the board gets the full width. Pin keeps the panel
 * open while you move between pages.
 *
 * Same data as layout A (navFor / FOOTER / WORKSPACES), so the two can be
 * compared one to one.
 */
import { LogoMark } from "@/components/brand/logo";
import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronsLeft, Pin, PinOff, Search } from "lucide-react";
import type { SidebarItem, SidebarSection } from "@/components/hairline/sidebar";
import { Kbd } from "@/components/ui/kbd";
import { Tooltip, TooltipPopup, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export type RailWorkspace = { id: string; name: string; detail?: string; initials: string; tone: string };

export function IconRailShell({
  sections,
  footer,
  workspaces,
  workspace,
  onWorkspaceChange,
  value,
  onValueChange,
  user,
  children,
}: {
  sections: SidebarSection[];
  footer: SidebarItem[];
  workspaces: RailWorkspace[];
  workspace: string;
  onWorkspaceChange: (id: string) => void;
  value: string;
  onValueChange: (id: string) => void;
  user: { name: string; initials: string };
  children: ReactNode;
}) {
  const top = sections.flatMap((s) => s.items);
  const groupOf = (id: string) => top.find((i) => i.items?.some((c) => c.id === id))?.id;
  const [open, setOpen] = useState<string | null>(groupOf(value) ?? null);
  const [pinned, setPinned] = useState(false);
  const group = top.find((i) => i.id === open && i.items);
  const activeTop = groupOf(value) ?? value;

  function pickTop(item: SidebarItem) {
    if (item.items) {
      setOpen((o) => (o === item.id ? null : item.id));
      return;
    }
    onValueChange(item.id);
    if (!pinned) setOpen(null);
  }

  return (
    <div className="flex h-full min-w-0">
      <nav aria-label="Workspaces and sections" className="flex w-[60px] shrink-0 flex-col items-center gap-1 border-r border-line bg-surface py-3">
        <LogoMark size={36} className="mb-2" />

        {workspaces.map((w) => (
          <RailTip key={w.id} label={w.name} sub={w.detail}>
            <button
              type="button"
              onClick={() => onWorkspaceChange(w.id)}
              aria-current={w.id === workspace ? "true" : undefined}
              className={cn(
                "relative grid size-9 place-items-center rounded-xl text-[11px] font-bold transition",
                w.id === workspace ? "ring-2 ring-ink ring-offset-2 ring-offset-surface" : "opacity-70 hover:opacity-100",
                w.tone,
              )}
            >
              {w.initials}
            </button>
          </RailTip>
        ))}

        <span className="my-2 h-px w-7 bg-line" />

        {top.map((item) => {
          const Icon = item.icon;
          const isOpen = open === item.id;
          const active = activeTop === item.id;
          const count = item.badge ?? item.items?.reduce((n, c) => n + (c.badge ?? 0), 0) ?? 0;
          return (
            <RailTip key={item.id} label={item.label} sub={item.items ? `${item.items.length} pages` : undefined}>
              <button
                type="button"
                onClick={() => pickTop(item)}
                aria-label={item.label}
                aria-expanded={item.items ? isOpen : undefined}
                className={cn(
                  "relative grid size-10 place-items-center rounded-xl text-ink-2 transition hover:bg-sunken hover:text-ink",
                  (active || isOpen) && "bg-sunken text-ink",
                )}
              >
                {active && <span className="absolute -left-[10px] top-2 h-6 w-[3px] rounded-r-full bg-brand" />}
                {Icon && <Icon className="size-[18px]" strokeWidth={1.75} />}
                {count > 0 && <span className="num absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-brand px-1 text-[9px] font-semibold text-white">{count}</span>}
                {item.dot && <span className="absolute right-1.5 top-1.5 size-2 animate-pulse rounded-full bg-bad" />}
              </button>
            </RailTip>
          );
        })}

        <div className="flex-1" />

        <RailTip label="Search or ask" sub="Ctrl K">
          <button type="button" aria-label="Search" className="grid size-10 place-items-center rounded-xl text-ink-2 hover:bg-sunken hover:text-ink">
            <Search className="size-[18px]" strokeWidth={1.75} />
          </button>
        </RailTip>
        {footer.map((f) => {
          const Icon = f.icon;
          return (
            <RailTip key={f.id} label={f.label}>
              <button type="button" aria-label={f.label} onClick={() => onValueChange(f.id)} className={cn("relative grid size-10 place-items-center rounded-xl text-ink-2 hover:bg-sunken hover:text-ink", value === f.id && "bg-sunken text-ink")}>
                {Icon && <Icon className="size-[18px]" strokeWidth={1.75} />}
                {f.dot && <span className="absolute right-2 top-2 size-1.5 rounded-full bg-brand" />}
              </button>
            </RailTip>
          );
        })}
        <RailTip label={user.name} sub="Profile, plan, sign out">
          <button type="button" className="mt-1 grid size-9 place-items-center rounded-full bg-brand-wash text-[11px] font-semibold text-brand-ink">{user.initials}</button>
        </RailTip>
      </nav>

      <AnimatePresence initial={false}>
        {group && (
          <motion.aside
            key="panel"
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 232, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
            className="shrink-0 overflow-hidden border-r border-line bg-surface"
            aria-label={`${group.label} pages`}
          >
            <div className="flex w-[232px] flex-col">
              <div className="flex h-14 items-center gap-1 border-b border-line px-3">
                <p className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{group.label}</p>
                <button type="button" aria-label={pinned ? "Unpin list" : "Pin list"} onClick={() => setPinned((p) => !p)} className="grid size-7 place-items-center rounded-md text-ink-3 hover:bg-sunken hover:text-ink">
                  {pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
                </button>
                <button type="button" aria-label="Close list" onClick={() => setOpen(null)} className="grid size-7 place-items-center rounded-md text-ink-3 hover:bg-sunken hover:text-ink">
                  <ChevronsLeft className="size-4" />
                </button>
              </div>
              <ul className="flex flex-col gap-0.5 p-2">
                {group.items!.map((c, i) => {
                  const Icon = c.icon;
                  return (
                    <motion.li key={c.id} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.04 * i, duration: 0.18 }}>
                      <button
                        type="button"
                        onClick={() => {
                          onValueChange(c.id);
                          if (!pinned) setOpen(null);
                        }}
                        className={cn("flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] text-ink-2 hover:bg-sunken hover:text-ink", value === c.id && "bg-sunken font-medium text-ink")}
                      >
                        {Icon && <Icon className="size-4 shrink-0 text-ink-3" />}
                        <span className="min-w-0 flex-1 truncate">{c.label}</span>
                        {c.badge ? <span className="num rounded-full bg-sunken px-1.5 text-[10px] font-semibold text-ink-2">{c.badge}</span> : null}
                        {c.dot && <span className="size-2 animate-pulse rounded-full bg-bad" />}
                      </button>
                    </motion.li>
                  );
                })}
              </ul>
              <p className="mx-3 mt-1 rounded-lg bg-sunken px-2.5 py-2 text-[11px] leading-relaxed text-ink-3">
                {pinned ? "Pinned: the list stays open as you move between pages." : "Picks close the list so the board gets the full width. Pin to keep it open."}
              </p>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      <div className="relative flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}

function RailTip({ label, sub, children }: { label: string; sub?: string; children: React.ReactElement }) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipPopup side="right" sideOffset={10}>
        <span className="font-medium">{label}</span>
        {sub && (sub === "Ctrl K" ? <Kbd className="ml-2">Ctrl K</Kbd> : <span className="ml-1.5 opacity-70">{sub}</span>)}
      </TooltipPopup>
    </Tooltip>
  );
}
