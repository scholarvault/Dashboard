/**
 * Parts shared by the sign-in screens (11 Dec 2026 redesign).
 *
 *  AccessSwitch  The three workspaces are not equals: almost everyone signs in as a researcher; faculty review when a
 *                conference invites them; a few people run conferences. So the other two are "special access", a
 *                quiet switch (coss Popover on Base UI) instead of three tabs across the top.
 *  LiveStats     Real counts from /api/public/stats (Hairline `number-roll`). A count that does not load is left out;
 *                nothing is typed in.
 */
import { useEffect, useState } from "react";
import { ArrowUpRight, Check, ChevronDown, GraduationCap, KeyRound, Presentation, UserRound } from "lucide-react";
import { Popover, PopoverPopup, PopoverTrigger } from "@/components/ui/popover";
import { NumberRoll } from "@/components/hairline/number-roll";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";

export type Space = "researcher" | "reviewer" | "organizer";

const SPACES: { id: Space; href: string; name: string; who: string; how: string; icon: typeof UserRound }[] = [
  { id: "researcher", href: "/sign-in", name: "Researcher", who: "Everyone. Your papers, checks and certificates.", how: "Open to all", icon: UserRound },
  { id: "reviewer", href: "/review/sign-in", name: "Reviewer", who: "Faculty a conference has invited to review.", how: "By invitation or application", icon: GraduationCap },
  { id: "organizer", href: "/organize/sign-in", name: "Organizer", who: "You run a conference or a series.", how: "Apply, then we verify you", icon: Presentation },
];

export function AccessSwitch({ here, dark }: { here: Space; dark?: boolean }) {
  const current = SPACES.find((s) => s.id === here)!;
  const label = here === "researcher" ? "Reviewer or organizer?" : `${current.name} access`;
  return (
    <Popover>
      <PopoverTrigger
        onClick={() => haptic("tap")}
        className={cn(
          "tap relative inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition-colors pointer-coarse:h-10",
          dark ? "border-white/12 bg-white/[0.06] text-white/80 hover:bg-white/10" : "border-line bg-surface/80 text-ink-2 backdrop-blur hover:text-ink",
        )}
      >
        {here === "researcher" ? <KeyRound className="size-3.5" /> : <current.icon className="size-3.5" />}
        {label}
        <ChevronDown className="size-3.5 opacity-60" />
      </PopoverTrigger>
      <PopoverPopup align="end" sideOffset={8} className="w-[320px] p-1.5">
        <p className="px-2.5 pt-1.5 pb-2 text-[11px] text-ink-3">Most people sign in as a researcher. The other two are special access.</p>
        <ul className="flex flex-col gap-1">
          {SPACES.map((s) => {
            const on = s.id === here;
            return (
              <li key={s.id}>
                <a
                  href={s.href}
                  aria-current={on ? "page" : undefined}
                  onClick={() => haptic("select")}
                  className={cn("group flex items-start gap-2.5 rounded-xl px-2.5 py-2 transition-colors", on ? "bg-sunken" : "hover:bg-sunken/70")}
                >
                  <span className={cn("mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg", on ? "bg-ink text-paper" : "bg-sunken text-ink-2 group-hover:bg-surface")}>
                    <s.icon className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-[13px] font-medium text-ink">
                      {s.name}
                      {on && <Check className="size-3.5 text-ok" />}
                    </span>
                    <span className="block text-[11.5px] leading-snug text-ink-3">{s.who}</span>
                    <span className="mt-0.5 block text-[10.5px] font-medium text-ink-2">{s.how}</span>
                  </span>
                  {!on && <ArrowUpRight className="mt-1 size-3.5 shrink-0 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100" />}
                </a>
              </li>
            );
          })}
        </ul>
      </PopoverPopup>
    </Popover>
  );
}

export type PublicStats = Partial<Record<"conferences" | "checks" | "certificates" | "flagged", number>>;

/** One read per page load; the Worker caches it for ten minutes. */
export function usePublicStats() {
  const [stats, setStats] = useState<PublicStats | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/public/stats")
      .then((r) => (r.ok ? r.json() : {}))
      .then((j: PublicStats) => live && setStats(j))
      .catch(() => live && setStats({}));
    return () => {
      live = false;
    };
  }, []);
  return stats;
}

const STAT_LABEL: Record<keyof PublicStats, string> = {
  conferences: "conferences indexed",
  checks: "conference checks run",
  flagged: "venues flagged",
  certificates: "certificates issued",
};

export function LiveStats({ stats, keys, dark, className }: { stats: PublicStats | null; keys: (keyof PublicStats)[]; dark?: boolean; className?: string }) {
  const shown = keys.filter((k) => typeof stats?.[k] === "number");
  if (!stats || !shown.length) return <div className={cn("h-[58px]", className)} aria-hidden />;
  return (
    <div className={cn("flex flex-col items-center gap-2", className)}>
      <p className={cn("flex items-center gap-1.5 text-[10.5px] font-medium uppercase tracking-[0.12em]", dark ? "text-white/45" : "text-ink-3")}>
        <span className="relative flex size-1.5">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-ok opacity-60 motion-reduce:animate-none" />
          <span className="relative inline-flex size-1.5 rounded-full bg-ok" />
        </span>
        Live on ScholarVault
      </p>
      <dl className={cn("grid w-full divide-x rounded-2xl border", dark ? "divide-white/10 border-white/10 bg-white/[0.04]" : "divide-line border-line bg-surface/80 backdrop-blur")} style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }}>
        {shown.map((k) => (
          <div key={k} className="min-w-0 px-2 py-2.5 text-center">
            <dt className="sr-only">{STAT_LABEL[k]}</dt>
            <dd className={cn("text-[19px] font-semibold leading-none tracking-tight", dark ? "text-white" : "text-ink")}>
              <NumberRoll value={stats[k] as number} from={0} locales="en-IN" className="num" />
            </dd>
            <p className={cn("mt-1 truncate text-[10.5px]", dark ? "text-white/50" : "text-ink-3")}>{STAT_LABEL[k]}</p>
          </div>
        ))}
      </dl>
    </div>
  );
}
