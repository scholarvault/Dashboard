/**
 * Which festival is live for this visitor (13 Dec 2026). The calendar is the admin's (platform_festivals, edited in
 * src/app/admin/FestivalCalendar.tsx); this reads today's festival for the visitor's region from
 * GET /api/public/festival. Region: the profile's country, else the browser's time zone, else everyone.
 * The admin's "Preview" shows one festival on their own screen only (kept on this device).
 * festive.tsx turns the festival's `theme` into the look (snow, confetti, kolam, diyas, ...).
 */
import { useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { useProfile } from "@/app/profile/profile";

export type Festival = { key: string; name: string; regions: string[]; starts_on: string; ends_on: string; theme: string; greeting: string; greeting_local: string | null; sound: string | null };

const COUNTRY: Record<string, string> = {
  india: "IN", bharat: "IN", "united states": "US", usa: "US", us: "US", america: "US", "united kingdom": "GB", uk: "GB", england: "GB", scotland: "GB", wales: "GB", britain: "GB", malaysia: "MY", indonesia: "ID",
};
const ZONE: [RegExp, string][] = [
  [/^Asia\/(Kolkata|Calcutta)$/, "IN"],
  [/^Asia\/(Kuala_Lumpur|Kuching)$/, "MY"],
  [/^Asia\/(Jakarta|Makassar|Jayapura|Pontianak)$/, "ID"],
  [/^Europe\/(London|Belfast)$/, "GB"],
  [/^America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit|Indiana|Boise)|^Pacific\/Honolulu$/, "US"],
];

/** The visitor's region: profile country first, then the time zone. */
export function regionOf(country?: string): string {
  const c = (country ?? "").trim().toLowerCase();
  if (c && COUNTRY[c]) return COUNTRY[c];
  if (/^[a-z]{2}$/.test(c)) return c.toUpperCase();
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    for (const [re, code] of ZONE) if (re.test(tz)) return code;
  } catch {
    /* no Intl time zone */
  }
  return "ALL";
}

/* ── The admin's preview, on this device only ── */
const PREVIEW_KEY = "sv:festival-preview";
const listeners = new Set<() => void>();
const readPreview = () => {
  try {
    return localStorage.getItem(PREVIEW_KEY);
  } catch {
    return null;
  }
};
export function setFestivalPreview(key: string | null) {
  try {
    if (key) localStorage.setItem(PREVIEW_KEY, key);
    else localStorage.removeItem(PREVIEW_KEY);
  } catch {
    /* private mode */
  }
  listeners.forEach((l) => l());
}
export function useFestivalPreview(): string | null {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    readPreview,
    () => null,
  );
}

/*
 * The last answer, kept on this device (17 Dec 2026), so the first screens (the loading screen above all) show the
 * festival straight away instead of the plain logo while the calendar is fetched. Used only while it is still that
 * festival's dates; the fresh answer replaces it a moment later.
 */
const LAST_KEY = "sv:festival-last";
export const today = () => new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
function subscribeDay(update:()=>void){
 let timer:number;
 function schedule(){
  clearTimeout(timer);
  const next=new Date();
  next.setHours(24,0,0,0);
  timer=window.setTimeout(schedule,Math.max(100,next.getTime()-Date.now()+50));
  update();
 }
 schedule();
 document.addEventListener("visibilitychange",schedule);
 return ()=>{clearTimeout(timer);document.removeEventListener("visibilitychange",schedule)};
}
export function useLocalDay(){return useSyncExternalStore(subscribeDay,today,today)}
function readLast(region: string, preview: string | null): Festival | null | undefined {
  try {
    const v = JSON.parse(localStorage.getItem(LAST_KEY) ?? "null") as { key: string; festival: Festival | null; on: string } | null;
    if (!v || v.key !== `${region}|${preview ?? ""}`) return undefined;
    if (!v.festival) return v.on === today() ? null : undefined;
    return v.festival.starts_on <= today() && today() <= v.festival.ends_on ? v.festival : undefined;
  } catch {
    return undefined;
  }
}
function saveLast(region: string, preview: string | null, festival: Festival | null) {
  try {
    localStorage.setItem(LAST_KEY, JSON.stringify({ key: `${region}|${preview ?? ""}`, festival, on: today() }));
  } catch {
    /* private mode */
  }
}

/** Today's festival for this visitor: null when none, undefined while it loads. Cached (refetched every 30 minutes). */
export function useFestival(): Festival | null | undefined {
  const profile = useProfile();
  const region = regionOf(profile.country);
  const preview = useFestivalPreview();
  const day=useLocalDay();
  const q = useQuery({
    queryKey: ["festival", region, preview, day],
    staleTime: 30 * 60_000,
    queryFn: async () => {
      const u = new URL("/api/public/festival", location.origin);
      u.searchParams.set("region", region);
      u.searchParams.set("offset",String(-new Date().getTimezoneOffset()));
      if (preview) u.searchParams.set("preview", preview);
      const res = await fetch(u);
      if (!res.ok) return null;
      const f = ((await res.json()) as { festival: Festival | null }).festival;
      saveLast(region, preview, f);
      return f;
    },
    initialData: () => readLast(region, preview),
    initialDataUpdatedAt: 0, // shown at once, still fetched fresh
  });
  return q.isLoading ? undefined : (q.data ?? null);
}
