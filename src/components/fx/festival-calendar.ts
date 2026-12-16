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

/** Today's festival for this visitor: null when none, undefined while it loads. Cached (refetched every 30 minutes). */
export function useFestival(): Festival | null | undefined {
  const profile = useProfile();
  const region = regionOf(profile.country);
  const preview = useFestivalPreview();
  const q = useQuery({
    queryKey: ["festival", region, preview],
    staleTime: 30 * 60_000,
    queryFn: async () => {
      const u = new URL("/api/public/festival", location.origin);
      u.searchParams.set("region", region);
      if (preview) u.searchParams.set("preview", preview);
      const res = await fetch(u);
      if (!res.ok) return null;
      return ((await res.json()) as { festival: Festival | null }).festival;
    },
  });
  return q.isLoading ? undefined : (q.data ?? null);
}
