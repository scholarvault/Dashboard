/**
 * Seasonal decorations, for the platform admin (13 Dec 2026). The calendar lives in Supabase (platform_festivals and
 * platform_festival_settings, new tables); every visitor gets the festival that is live today for their region
 * (GET /api/public/festival). Here the admin can:
 *   - switch all decorations on or off for everyone (people can still turn them off for themselves in Settings);
 *   - choose whether only festivals with a confirmed date go live (lunar and regional dates move every year);
 *   - edit each festival's dates, confirm its date, switch it off, and preview it on this screen.
 * Pieces: coss Switch, Input, Button and Sheet; Hairline toast; own layout.
 *
 * 17 Dec 2026: the long list of dates pushed the rest of Settings far down. Settings now shows the two switches and a
 * one-line summary (live now, next up, dates to check); the dates open in a sheet (from the bottom on phones).
 */
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarCheck2, CalendarDays, ChevronRight, Eye, TriangleAlert } from "lucide-react";
import { Sheet, SheetPopup, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/hairline/toast-stack";
import { useTokenGetter } from "@/app/api";
import { cn } from "@/lib/utils";
import { setFestivalPreview, useFestivalPreview } from "@/components/fx/festival-calendar";

export type FestivalRow = {
  key: string;
  name: string;
  regions: string[];
  starts_on: string;
  ends_on: string;
  theme: string;
  greeting: string;
  greeting_local: string | null;
  enabled: boolean;
  confirmed: boolean;
  note: string | null;
};
type Settings = { enabled: boolean; require_confirmed: boolean };

const REGION: Record<string, string> = { ALL: "Everyone", IN: "India", US: "US", GB: "UK", MY: "Malaysia", ID: "Indonesia" };

function useFestivalAdmin() {
  const token = useTokenGetter();
  const qc = useQueryClient();
  const call = async <T,>(path: string, body?: unknown): Promise<T> => {
    const t = await token();
    const res = await fetch(`/api/real/platform${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...(t ? { Authorization: `Bearer ${t}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const j = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) throw new Error(j.error ?? `The server answered ${res.status}`);
    return j;
  };
  const q = useQuery({ queryKey: ["festivals-admin"], queryFn: () => call<{ festivals: FestivalRow[]; settings: Settings }>("/festivals"), staleTime: 30_000 });
  const save = async (path: string, body: unknown) => {
    await call(path, body);
    await qc.invalidateQueries({ queryKey: ["festivals-admin"] });
  };
  return { q, save };
}

export function FestivalCalendar() {
  const { q, save } = useFestivalAdmin();
  const preview = useFestivalPreview();
  const [onlyUpcoming, setOnlyUpcoming] = useState(true);
  const [open, setOpen] = useState(false);
  const narrow = typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches;
  const today = new Date().toISOString().slice(0, 10);
  const list = useMemo(() => (q.data?.festivals ?? []).filter((f) => !onlyUpcoming || f.ends_on >= today), [q.data, onlyUpcoming, today]);
  const unconfirmed = list.filter((f) => !f.confirmed && f.enabled).length;
  const s = q.data?.settings;
  const all = q.data?.festivals ?? [];
  const isLive = (f: FestivalRow) => f.enabled && f.starts_on <= today && f.ends_on >= today && (f.confirmed || s?.require_confirmed === false);
  const liveNow = all.filter(isLive);
  const next = all.filter((f) => f.enabled && f.starts_on > today).sort((a, b) => a.starts_on.localeCompare(b.starts_on))[0];
  const short = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

  const run = async (label: string, path: string, body: unknown) => {
    try {
      await save(path, body);
      toast.success(label);
    } catch (e) {
      toast.error("Not saved", { description: e instanceof Error ? e.message : String(e) });
    }
  };

  if (q.isLoading) return <div className="h-40 animate-pulse rounded-2xl border border-line bg-surface" aria-busy />;
  if (q.error) return <p className="rounded-xl bg-sunken px-3 py-2 text-xs text-ink-2">{q.error instanceof Error ? q.error.message : "Couldn't load the festival calendar."}</p>;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="flex items-start gap-3 rounded-xl border border-line bg-surface px-3 py-2.5">
          <Switch checked={s?.enabled !== false} onCheckedChange={(v) => run(v ? "Decorations on for everyone" : "Decorations off for everyone", "/festivals/settings", { enabled: v })} className="mt-0.5" />
          <span className="min-w-0">
            <span className="block text-[13px] font-medium text-ink">Decorations for everyone</span>
            <span className="block text-[11.5px] text-ink-3">The master switch. People can still turn them off for themselves in Settings.</span>
          </span>
        </label>
        <label className="flex items-start gap-3 rounded-xl border border-line bg-surface px-3 py-2.5">
          <Switch checked={s?.require_confirmed !== false} onCheckedChange={(v) => run(v ? "Only confirmed dates go live" : "All enabled festivals go live", "/festivals/settings", { require_confirmed: v })} className="mt-0.5" />
          <span className="min-w-0">
            <span className="block text-[13px] font-medium text-ink">Confirmed dates only</span>
            <span className="block text-[11.5px] text-ink-3">Lunar and regional dates move each year: a festival goes live once you confirm its date.</span>
          </span>
        </label>
      </div>

      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5 text-left transition-colors hover:bg-sunken/50"
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-sunken text-ink-2">
          <CalendarDays className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-medium text-ink">Manage festival dates</span>
          <span className="block truncate text-[11.5px] text-ink-3">
            {[liveNow.length ? `Live now: ${liveNow.map((f) => f.name).join(", ")}` : "Nothing live today", next ? `Next: ${next.name}, ${short(next.starts_on)}` : null].filter(Boolean).join(" · ")}
          </span>
        </span>
        {unconfirmed > 0 && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-warn-wash px-2 py-0.5 text-[11px] font-medium text-warn">
            <TriangleAlert className="size-3" /> {unconfirmed}
          </span>
        )}
        <ChevronRight className="size-4 shrink-0 text-ink-3" />
      </button>
      {preview && (
        <Button size="xs" variant="outline" className="self-start" onClick={() => setFestivalPreview(null)}>
          Stop preview
        </Button>
      )}

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetPopup side={narrow ? "bottom" : "right"} className={cn(narrow ? "max-h-[88dvh] rounded-t-2xl" : "max-w-xl")}>
          <div className="flex min-h-0 flex-col gap-3 overflow-y-auto p-4 sm:p-5">
            <SheetTitle className="text-[15px] font-semibold text-ink">Festival dates</SheetTitle>
      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-3">
              {unconfirmed > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-warn-wash px-2.5 py-1 font-medium text-warn">
                  <TriangleAlert className="size-3.5" /> {unconfirmed} {unconfirmed === 1 ? "date needs" : "dates need"} checking
                </span>
              )}
              <label className="ml-auto inline-flex items-center gap-2">
                <Switch checked={onlyUpcoming} onCheckedChange={setOnlyUpcoming} /> Upcoming only
              </label>
              {preview && (
                <Button size="xs" variant="outline" onClick={() => setFestivalPreview(null)}>
                  Stop preview
                </Button>
              )}
            </div>

            <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
              {list.map((f) => {
                const live = isLive(f);
                return (
                  <li key={f.key} className={cn("flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:gap-3", !f.enabled && "opacity-60")}>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-1.5 text-[13px] font-medium text-ink">
                        {f.name}
                        {live && <span className="rounded-full bg-ok-wash px-1.5 py-px text-[10.5px] font-semibold text-ok">Live now</span>}
                        {!f.confirmed && <span className="rounded-full bg-warn-wash px-1.5 py-px text-[10.5px] font-semibold text-warn">Check date</span>}
                        <span className="text-[11px] font-normal text-ink-3">{f.regions.map((r) => REGION[r] ?? r).join(", ")}</span>
                      </p>
                      <p className="truncate text-[11.5px] text-ink-3">
                        {f.greeting}
                        {f.greeting_local ? ` · ${f.greeting_local}` : ""}
                        {f.note ? ` · ${f.note}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Input type="date" aria-label={`${f.name} starts`} defaultValue={f.starts_on} className="h-8 w-[138px] text-xs" onBlur={(e) => e.target.value && e.target.value !== f.starts_on && run(`${f.name}: dates saved`, `/festivals/${f.key}`, { starts_on: e.target.value })} />
                      <span className="text-xs text-ink-3">to</span>
                      <Input type="date" aria-label={`${f.name} ends`} defaultValue={f.ends_on} className="h-8 w-[138px] text-xs" onBlur={(e) => e.target.value && e.target.value !== f.ends_on && run(`${f.name}: dates saved`, `/festivals/${f.key}`, { ends_on: e.target.value })} />
                      {!f.confirmed && (
                        <Button size="xs" variant="outline" onClick={() => run(`${f.name}: date confirmed`, `/festivals/${f.key}`, { confirmed: true })}>
                          <CalendarCheck2 /> Confirm date
                        </Button>
                      )}
                      <Button size="xs" variant={preview === f.key ? "secondary" : "ghost"} onClick={() => setFestivalPreview(preview === f.key ? null : f.key)} aria-pressed={preview === f.key}>
                        <Eye /> Preview
                      </Button>
                      <Switch checked={f.enabled} onCheckedChange={(v) => run(`${f.name} ${v ? "on" : "off"}`, `/festivals/${f.key}`, { enabled: v })} aria-label={`${f.name} on`} />
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="text-[11px] text-ink-3">Each visitor sees the festival for their region (their profile's country, or else their time zone). Changes reach everyone within five minutes.</p>
          </div>
        </SheetPopup>
      </Sheet>
    </div>
  );
}
