/**
 * Calls to the Worker. Each request carries the Clerk session token, and
 * TanStack Query caches the answer. In preview mode (no Clerk key) nothing
 * is fetched.
 */
import { createContext, createElement, useContext, type ReactNode } from "react";
import { useAuth } from "@clerk/react";
import { useQuery } from "@tanstack/react-query";
import type { WidgetState } from "@/widgets/kit";
import { CLERK_ON } from "./clerk";

/**
 * Real data is switched off for now (5 Dec 2026): every widget shows samples
 * and nothing is read from Supabase. Set VITE_REAL_DATA=on to read the
 * signed-in person's own records through the Worker again.
 */
export const REAL_DATA = import.meta.env.VITE_REAL_DATA === "on";

export type Me = {
  userId: string;
  name: string | null;
  email: string | null;
  plan: string | null;
  orcid: string | null;
  onboarded: boolean;
  hasProfile: boolean;
  workspaces: { researcher: boolean; reviewer: boolean; organizer: boolean };
};

async function get<T>(path: string, token: string | null): Promise<T> {
  const res = await fetch(`/api${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? `${res.status}`);
  return res.json() as Promise<T>;
}

export type Stage = "draft" | "submitted" | "review" | "revision" | "accepted" | "certificate" | "declined" | "withdrawn";

export type Research = {
  submissions: { id: string; title: string; number: string | null; conference: string; stage: Stage; updatedAt: string }[];
  credentials: { id: string; number: string; type: string; title: string | null; conference: string; issuedAt: string | null }[];
  registrations: number;
  vault: { count: number; usedBytes: number; limitBytes: number; recent: { name: string; updatedAt: string }[] };
};

export type OpenAlex =
  | { status: "ok"; orcid: string; author: string; works: number; citations: number; h: number | null; i10: number | null }
  | { status: "no-orcid" | "unavailable" }
  | { status: "not-found"; orcid: string };

/**
 * A signed-in read from the Worker. `live` is false in preview mode, where
 * widgets keep their samples and nothing is fetched.
 */
type Live<T> = { live: false; data: undefined; isLoading: false; error: null } | { live: true; data: T | undefined; isLoading: boolean; error: Error | null };
const PREVIEW = { live: false, data: undefined, isLoading: false, error: null } as const;

const Samples = createContext(false);

/** Everything inside shows samples and fetches nothing (the design preview). */
export function SamplesOnly({ children }: { children: ReactNode }) {
  return createElement(Samples.Provider, { value: true }, children);
}

function useWorker<T>(key: string, path: string): Live<T> {
  const samples = useContext(Samples);
  if (!CLERK_ON || !REAL_DATA) return PREVIEW;
  // CLERK_ON is fixed for the life of the app, so the hook order is stable.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const { getToken, isSignedIn } = useAuth();
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const q = useQuery({ queryKey: [key], enabled: Boolean(isSignedIn) && !samples, queryFn: async () => get<T>(path, await getToken()) });
  if (samples || !isSignedIn) return PREVIEW;
  return { live: true, data: q.data, isLoading: q.isLoading, error: q.error };
}

/** The signed-in person, from Clerk and Supabase. `undefined` in preview mode. */
export const useMe = () => useWorker<Me>("me", "/me");
/** Their papers, certificates, registrations and Vault. */
export const useResearch = () => useWorker<Research>("research", "/research");
/** Public OpenAlex numbers for the ORCID iD on their profile. */
export const useOpenAlex = () => useWorker<OpenAlex>("openalex", "/research/openalex");

/**
 * The widget state a live read implies: loading, error, or empty when
 * `isEmpty` says so. `undefined` leaves the state to the widget frame
 * (active, or whatever the preview sets).
 */
export function liveState<T>(q: Live<T>, isEmpty: (d: T) => boolean): WidgetState | undefined {
  if (!q.live) return undefined;
  if (q.error) return "error";
  if (q.isLoading || q.data === undefined) return "loading";
  return isEmpty(q.data) ? "empty" : "active";
}

/** "2h ago", "yesterday", "3 Dec". */
export function ago(iso: string) {
  const d = new Date(iso);
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 60) return `${Math.max(1, mins)}m ago`;
  if (mins < 24 * 60) return `${Math.round(mins / 60)}h ago`;
  if (mins < 48 * 60) return "yesterday";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

/** Where certificates are verified (the beta's public page). */
export const VERIFY_BASE = `${(import.meta.env.NEXT_PUBLIC_APP_URL as string | undefined) ?? "https://app.scholarvault.in"}/credentials/`;
