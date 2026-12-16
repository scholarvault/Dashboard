/**
 * Real-data hooks and mappers for the organizer area: they turn API answers into the designed components' own data
 * shapes. Owned by the organizer rework. Read docs/13-real-data-rework-brief.md first.
 *
 * Every hook here is off (returns `live: false`) with Demo data on, or when the open conference is a local draft, so
 * the designed pages keep their samples there and switch to the conference's real records everywhere else.
 */
import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTokenGetter } from "@/app/api";
import { useDemo } from "@/app/demo";
import { useCurrentConference } from "@/app/organizer/conferences";

/** fetch for /api with the session token; throws the server's own words on failure. */
export function useOrgApi() {
  const token = useTokenGetter();
  return useCallback(
    async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
      const t = await token();
      const res = await fetch(`/api${path}`, { ...init, headers: { "Content-Type": "application/json", ...init.headers, ...(t ? { Authorization: `Bearer ${t}` } : {}) } });
      const json = (await res.json().catch(() => ({}))) as T & { error?: string };
      if (!res.ok) throw new Error(json.error ?? `The server answered ${res.status}`);
      return json;
    },
    [token],
  );
}

/** The open conference's slug when its pages should read real records; null with Demo data on or on a local draft. */
export function useRealSlug(): string | null {
  const [demo] = useDemo();
  const c = useCurrentConference();
  return !demo && c?.live ? c.id : null;
}

/** Real mode for a page: true when Demo data is off (whether or not a real conference is open). */
export function useRealMode(): boolean {
  const [demo] = useDemo();
  return !demo;
}

export function useOrgQuery<T>(key: string, path: ((slug: string) => string) | null) {
  const slug = useRealSlug();
  const api = useOrgApi();
  const q = useQuery({ queryKey: [key, slug], enabled: Boolean(slug && path), queryFn: () => api<T>(path!(slug!)), staleTime: 20_000 });
  return { slug, ...q };
}

/** After a write: refetch this page's lists and the conference numbers on Home. */
export function useRefreshOrg() {
  const qc = useQueryClient();
  return (...keys: string[]) => {
    for (const k of keys) void qc.invalidateQueries({ queryKey: [k] });
    void qc.invalidateQueries({ queryKey: ["org-editions"] });
    void qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith("edition:") });
  };
}

/* ── shared formatting ─────────────────────────────────── */

export const shortDay = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "");
export const longDay = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");
export const isoDay = (iso?: string | null) => (iso ? iso.slice(0, 10) : "");
export const humanize = (x: string) => x.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/** Open a signed-in file (a paper, a letter) in a new tab: fetched with the session token, shown as a blob. */
export function useOpenAuthed() {
  const token = useTokenGetter();
  return useCallback(
    async (path: string) => {
      const w = window.open("", "_blank");
      try {
        const t = await token();
        const res = await fetch(`/api${path}`, { headers: t ? { Authorization: `Bearer ${t}` } : {} });
        if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `The server answered ${res.status}`);
        // Some routes (the paper's file) answer with a short-lived signed link rather than the bytes: open that link.
        const signed = (res.headers.get("content-type") ?? "").includes("application/json") ? ((await res.json()) as { url?: string }).url : undefined;
        const url = signed ?? URL.createObjectURL(await res.blob());
        if (w) w.location.href = url;
        else window.open(url, "_blank", "noopener");
      } catch (e) {
        w?.close();
        const { toast } = await import("@/components/hairline/toast-stack");
        toast.error("Couldn't open it", { description: e instanceof Error ? e.message : undefined });
      }
    },
    [token],
  );
}
