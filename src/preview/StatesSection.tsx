/**
 * The state system: one widget shown in all seven states side by side, the
 * rule for each, and the page-level states every route must handle.
 */
import type { ReactNode } from "react";
import { CloudOff, FileQuestion, Loader2, Lock, Sparkles, WifiOff } from "lucide-react";
import { CitationHealthWidget } from "@/widgets/researcher";
import { WIDGET_STATES, WidgetStateProvider } from "@/widgets/kit";
import { cn } from "@/lib/utils";

export function StatesSection() {
  return (
    <div className="flex flex-col gap-12">
      <div>
        <div className="mb-6 max-w-3xl">
          <h2 className="text-xl font-semibold tracking-tight text-ink">Widget states</h2>
          <p className="mt-1 text-sm leading-relaxed text-ink-2">
            Every widget has the same seven states. The widget only writes its content and what its Empty state says; the shared frame draws Loading, Working, Stale, Error and
            Locked the same way everywhere, so the board never looks half-built. Below is Citation health in each state. In the galleries, every widget has its own picker.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-x-4 gap-y-6 md:grid-cols-2 xl:grid-cols-4">
          {WIDGET_STATES.map((s, i) => (
            <div key={s.id} className="flex flex-col gap-2">
              <div className="flex items-baseline gap-2 px-0.5">
                <span className="num text-[11px] text-ink-3">{String(i + 1).padStart(2, "0")}</span>
                <span className="text-[13px] font-semibold text-ink">{s.label}</span>
              </div>
              <p className="min-h-8 px-0.5 text-xs leading-relaxed text-ink-3">{s.when}</p>
              <WidgetStateProvider state={s.id}>
                <div className="flex flex-1 flex-col [&>*]:flex-1">
                  <CitationHealthWidget />
                </div>
              </WidgetStateProvider>
            </div>
          ))}
          <div className="flex flex-col justify-center rounded-xl border border-dashed border-line-strong p-5 text-xs leading-relaxed text-ink-2">
            <p className="text-[13px] font-semibold text-ink">Also covered</p>
            <ul className="mt-2 flex list-disc flex-col gap-1 pl-4">
              <li>Hidden: a one-line stub with Undo, from the widget menu</li>
              <li>Resized: Small, Medium, Full from the menu</li>
              <li>Dark mode: the moon in the header</li>
              <li>Phones: the Mobile page</li>
              <li>Keyboard: every control is a real button or radio</li>
              <li>Reduced motion: Hairline parts respect it</li>
            </ul>
          </div>
        </div>
      </div>

      <div>
        <div className="mb-6 max-w-3xl">
          <h2 className="text-xl font-semibold tracking-tight text-ink">Page states</h2>
          <p className="mt-1 text-sm leading-relaxed text-ink-2">
            Pages have states too. A brand-new account, a first load, a lost connection, a failed route, a page you are not allowed to see, and a page that does not exist. Each one
            keeps the shell (sidebar and top bar) so you are never stranded.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <PageState title="First run" note="New account. The hero asks one question; Get set up sits beside it. No zero-filled charts.">
            <div className="flex flex-col gap-2">
              <div className="rounded-md border border-brand/40 bg-brand-wash/60 p-2">
                <div className="h-2 w-3/5 rounded bg-brand/50" />
                <div className="mt-2 h-5 rounded bg-surface" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <Box className="h-16 border-brand/30" />
                <Box className="h-16 border-dashed" />
                <Box className="h-16 border-dashed" />
              </div>
            </div>
          </PageState>
          <PageState title="Loading" note="Skeletons in the final layout, so nothing jumps when data lands. Never a full-page spinner.">
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-3 h-12 animate-pulse rounded-md bg-sunken" />
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded-md bg-sunken" />
              ))}
            </div>
          </PageState>
          <PageState title="Offline" note="A quiet bar under the top bar. Widgets switch to Stale and keep what they had. Actions queue.">
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-1.5 rounded-md bg-warn-wash px-2 py-1 text-[10px] text-warn">
                <WifiOff className="size-3" /> Offline · changes will sync
              </div>
              <div className="grid grid-cols-3 gap-2 opacity-70">
                <Box className="h-14" />
                <Box className="h-14" />
                <Box className="h-14" />
              </div>
            </div>
          </PageState>
          <PageState title="Route failed" note="The page body only: what failed, that nothing was lost, Retry and a link to status. The shell stays.">
            <Center icon={<CloudOff className="size-4" />} tone="bg-bad-wash text-bad" line="This page did not load" />
          </PageState>
          <PageState title="No access" note="Organizer pages for someone who is not on the team. Say whose workspace it is and how to ask for access.">
            <Center icon={<Lock className="size-4" />} tone="bg-brand-wash text-brand" line="Ask the owner for access" />
          </PageState>
          <PageState title="Not found" note="A wrong link. Offer search and the last place you were.">
            <Center icon={<FileQuestion className="size-4" />} tone="bg-sunken text-ink-3" line="Nothing at this address" />
          </PageState>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <PageState title="Working, app-wide" note="When an agent runs, the island at the bottom of the board says so. You can keep working.">
            <div className="flex justify-center">
              <span className="inline-flex items-center gap-2 rounded-full bg-ink px-3 py-1.5 text-[11px] text-primary-foreground">
                <Loader2 className="size-3 animate-spin" /> Literature review · 34%
              </span>
            </div>
          </PageState>
          <PageState title="Assistant has context" note="Ask AI from any widget opens the assistant with that widget attached as context.">
            <div className="flex items-center justify-center gap-2 text-[11px]">
              <span className="rounded-md border border-line bg-surface px-2 py-1">Citation health</span>
              <Sparkles className="size-3.5 text-brand" />
              <span className="rounded-md bg-brand-wash px-2 py-1 text-brand-ink">Why is ref [17] retracted?</span>
            </div>
          </PageState>
        </div>
      </div>
    </div>
  );
}

function PageState({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-card">
      <div className="flex h-40 gap-2 border-b border-line bg-paper p-3">
        <div className="flex w-10 shrink-0 flex-col gap-1.5 rounded-md border border-line bg-surface p-1.5">
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} className={cn("h-1.5 rounded-full", i === 0 ? "bg-ink/70" : "bg-line-strong")} />
          ))}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="h-3 rounded bg-surface ring-1 ring-line" />
          <div className="min-h-0 flex-1">{children}</div>
        </div>
      </div>
      <div className="p-3.5">
        <p className="text-[13px] font-semibold text-ink">{title}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-ink-3">{note}</p>
      </div>
    </div>
  );
}

function Box({ className }: { className?: string }) {
  return <div className={cn("rounded-md border border-line bg-surface", className)} />;
}

function Center({ icon, tone, line }: { icon: ReactNode; tone: string; line: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 rounded-md border border-line bg-surface">
      <span className={cn("grid size-7 place-items-center rounded-md", tone)}>{icon}</span>
      <span className="text-[11px] font-medium text-ink-2">{line}</span>
      <span className="h-4 w-14 rounded bg-ink/80" />
    </div>
  );
}
