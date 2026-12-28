/**
 * Calls to the Worker. Each request carries the Clerk session token, and
 * TanStack Query caches the answer. In preview mode (no Clerk key) nothing
 * is fetched.
 */
import { createContext, createElement, useContext, type ReactNode } from "react";
import { useAuth } from "@clerk/react";
import { useQuery } from "@tanstack/react-query";
import type { WidgetState } from "@/widgets/kit";
import { CLERK_ON, LOCAL_NO_SIGN_IN } from "./clerk";
import { useDemo } from "./demo";

/**
 * Real data is on by default (11 Dec 2026). Set VITE_REAL_DATA=off to go back
 * to samples only. The Demo switch still wins: with it on, nothing is fetched
 * and every widget shows its sample, which is what the screenshots need.
 */
export const REAL_DATA = import.meta.env.VITE_REAL_DATA !== "off";

export type Me = {
  goldCheckout?: Record<"INR" | "USD", Record<"monthly" | "yearly", boolean>>;
  userId: string;
  name: string | null;
  email: string | null;
  plan: string | null;
  orcid: string | null;
  onboarded: boolean;
  hasProfile: boolean;
  /** When the account was created, for "member since". */
  since: string | null;
  /** Checks run on this account, all time. */
  checks: number;
  founding: boolean;
  currency: string;
  workspaces: { researcher: boolean; reviewer: boolean; organizer: boolean };
  canCreateConference?: boolean;
  /** Runs the platform (Money, WhatsApp engine, AI usage). The Worker enforces it; this only tidies the screens. */
  admin?: boolean;
};

async function get<T>(path: string, token: string | null): Promise<T> {
  const res = await fetch(`/api${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? `${res.status}`);
  return res.json() as Promise<T>;
}

export type Stage = "draft" | "submitted" | "review" | "revision" | "accepted" | "certificate" | "declined" | "withdrawn" | "linked_coauthor";

export type Research = {
  submissions: { id: string; title: string; number: string | null; conference: string; stage: Stage; updatedAt: string }[];
  credentials: { id: string; number: string; type: string; title: string | null; conference: string; issuedAt: string | null }[];
  registrations: number;
  vault: { count: number; usedBytes: number; limitBytes: number; recent: { name: string; updatedAt: string }[] };
};

/**
 * OpenAlex numbers for the profile's ORCID. `name` is whose record it is; `matches` false means that name doesn't
 * match the profile, so screens say "not you?" instead of calling the numbers yours (13 Dec 2026). `example` on
 * no-orcid: the profile held one of ORCID's documentation examples, which the Worker refuses.
 */
export type OpenAlex =
  | { status: "ok"; orcid: string; author: string; name?: string; matches?: boolean | null; works: number; citations: number; h: number | null; i10: number | null; years?: { year: number; works: number; citations: number }[] }
  | { status: "no-orcid"; example?: boolean }
  | { status: "unavailable" }
  | { status: "not-found"; orcid: string };
/** Numbers you can call yours: an OpenAlex record whose name doesn't clash with your profile name. */
export const ownNumbers = (d: OpenAlex | undefined | null): d is Extract<OpenAlex, { status: "ok" }> => Boolean(d && d.status === "ok" && d.matches !== false);

export type Wallet = { periodStart: string; granted: number; used: number; purchased: number; remaining: number };

export type CreditPack = { id: string; credits: number; priceInr: number; price?:number; currency?:"INR"|"USD"; label: string; note: string; ready: boolean };

export type Credits = {
  wallet: Wallet;
  freePerMonth: number;
  packs: CreditPack[];
  paymentsReady: boolean;
};

export type CreditUsage = {
  today: { date: string; credits: number; paise: number };
  thisMonth: { credits: number; paise: number; turns: number };
  lastMonth: { credits: number; paise: number; turns: number };
  days: { date: string; credits: number; paise: number }[];
  modes: { mode: string; credits: number; paise: number; turns: number }[];
  tools: { slug: string; opened: number; used: number; lastAt: string }[];
  turns: number;
};

/**
 * A signed-in read from the Worker. `live` is false in preview mode, where
 * widgets keep their samples and nothing is fetched.
 */
export type Live<T> = { live: false; data: undefined; isLoading: false; error: null } | { live: true; data: T | undefined; isLoading: boolean; error: Error | null };
const PREVIEW = { live: false, data: undefined, isLoading: false, error: null } as const;

/** Local dev or a local preview with sign-in off: the Worker trusts localhost, so read without a token. */
const LOCAL_LIVE = LOCAL_NO_SIGN_IN;
const CAN_READ = REAL_DATA && (CLERK_ON || LOCAL_LIVE);

const Samples = createContext(false);

/** Everything inside shows samples and fetches nothing (the design preview). */
export function SamplesOnly({ children }: { children: ReactNode }) {
  return createElement(Samples.Provider, { value: true }, children);
}

function useClerkRead<T>(key: string, path: string, off: boolean): Live<T> {
  // CLERK_ON is fixed for the life of the app, so the hook order is stable.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const { getToken, isSignedIn, userId } = useAuth();
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const q = useQuery({ queryKey: [key, userId], enabled: !off && Boolean(isSignedIn && userId), queryFn: async () => get<T>(path, await getToken()),
    ...(key === "me" ? { staleTime: 0, refetchInterval: 30_000, refetchOnWindowFocus: "always" as const } : {}) });
  if (off || !isSignedIn) return PREVIEW;
  return { live: true, data: q.data, isLoading: q.isLoading, error: q.error };
}

/** Local dev with sign-in off: the Worker trusts localhost, so read without a token. */
function useLocalRead<T>(key: string, path: string, off: boolean): Live<T> {
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const q = useQuery({ queryKey: [key], enabled: !off, queryFn: () => get<T>(path, null) });
  if (off) return PREVIEW;
  return { live: true, data: q.data, isLoading: q.isLoading, error: q.error };
}

/**
 * One reader per endpoint, chosen once at module load: no Clerk key and no
 * local bypass means nothing is read, and the widget keeps its sample.
 */
function makeReader<T>(key: string, path: string): (enabled?: boolean) => Live<T> {
  if (!CAN_READ) return () => PREVIEW as Live<T>;
  if (CLERK_ON) return (enabled = true) => useClerkRead<T>(key, path, useSamplesOnly() || !enabled);
  return (enabled = true) => useLocalRead<T>(key, path, useSamplesOnly() || !enabled);
}

/** Demo on, or the design preview: samples only, and no request leaves the page. */
function useSamplesOnly(): boolean {
  const samples = useContext(Samples);
  const [demo] = useDemo();
  return samples || demo;
}

/** The signed-in person, from Clerk and Supabase. `undefined` in preview mode. */
export const useMe = makeReader<Me>("me", "/me");
/**
 * Whether to show the platform admin's screens. `undefined` while it loads, so nothing flashes in and out.
 * Without a live read (samples, the design preview) it is true only in development: there is no account to ask.
 */
export function useIsAdmin(): boolean | undefined {
  const me = useMe();
  if (!me.live) return import.meta.env.DEV;
  if (me.isLoading) return undefined;
  return !me.error && Boolean(me.data?.admin);
}
/** The conferences they run, with numbers counted from the real tables (worker: GET /organizer/editions). */
export const useOrganizerEditions = makeReader<{ editions: import("./organizer/conferences").Conference[]; unmeasured: string[] }>("org-editions", "/organizer/editions");
export type EditionDetail = {
  funnel: { submitted: number; screened: number; inReview: number; decided: number; accepted: number; registered: number };
  queue: { id: string; number: string | null; title: string; track: string | null; step: "screen" | "assign" | "decide"; at: string | null }[];
  registrations: { total: number; confirmed: number; paid: number; waived: number; pending: number; failed: number; collected: number; collectedByCurrency: Record<string, number>; currency: string; byType: Record<string, number>; recent: { number: string | null; type: string; payment: string; amount: number; currency: string; at: string }[]; recentPending: EditionDetail["registrations"]["recent"]; days: Record<string, number> };
  credentials: { issued: number; byType: Record<string, number>; revoked: number };
  outbox: { sent: number; queued: number; failed: number; byTemplate: Record<string, number>; last: string | null };
  reviewers: { invited: number; accepted: number; pending: number; declined: number; load: number; assigned: number; done: number; overdue: number };
  people: { name: string; institution: string | null; role: string; status: string }[];
  requests: { applications: { name: string; role: string }[]; enquiries: { name: string; source: string; at: string }[]; waivers: { number: string | null; title: string }[]; decidedWaivers: number; leadsTotal: number };
  duplicates: { number: string | null; title: string }[][];
  sessions: { id: string; name: string; type: string; status: string; at: string | null; end: string | null; host: string | null; main: boolean; peak: number | null }[];
  banners: { id: string; title: string; body: string | null; tone: string; audience: string; active: boolean; starts: string | null; ends: string | null }[];
};
/**
 * One real edition's lists for its Home widgets (worker: GET /organizer/edition/:slug). Off for samples and local
 * drafts: pass null and nothing is fetched.
 */
export function useEditionDetail(slug: string | null): Live<EditionDetail> {
  return useEditionReader(slug);
}
const useEditionReader: (slug: string | null) => Live<EditionDetail> = !CAN_READ
  ? () => PREVIEW as Live<EditionDetail>
  : CLERK_ON
    ? (slug) => useClerkRead<EditionDetail>(`edition:${slug}`, `/organizer/edition/${encodeURIComponent(slug ?? "")}`, useSamplesOnly() || !slug)
    : (slug) => useLocalRead<EditionDetail>(`edition:${slug}`, `/organizer/edition/${encodeURIComponent(slug ?? "")}`, useSamplesOnly() || !slug);

export type ReviewHome = {
  items: { id: string; number: string | null; title: string; conference: string; status: "open" | "draft" | "done"; conflict: string; dueAt: string | null; overdue: boolean; completedAt: string | null }[];
  stats: { assigned: number; inProgress: number; completed: number; overdue: number };
};
/** Papers assigned to them as a reviewer (worker: GET /review/home). */
export const useReviewHome = makeReader<ReviewHome>("review-home", "/review/home");
/** Their papers, certificates, registrations and Vault. */
export const useResearch = makeReader<Research>("research", "/research");
/** Public OpenAlex numbers for the ORCID iD on their profile. */
export const useOpenAlex = makeReader<OpenAlex>("openalex", "/research/openalex");
/** The credit wallet, the packs on sale, and whether payments are on. */
export const useCredits = makeReader<Credits>("credits", "/credits");
/** What the credits were spent on: per day, per mode, and tool activity. */
export const useCreditUsage = makeReader<CreditUsage>("credit-usage", "/credits/usage");

/** A reviewer's rating of a conference's review process (1 to 5 each). */
export type ReviewerRating = {
  process_quality: number;
  timeliness: number;
  communication: number;
  decisions_followed_reviews: boolean | null;
  would_review_again: boolean | null;
  comment: string | null;
  updated_at: string;
};
/** A conference edition the reviewer finished at least one review for. */
export type ReviewedEdition = { editionId: string; name: string; fullName: string; year: number | null; place: string | null; reviews: number; rating: ReviewerRating | null };
/** Conferences this reviewer can rate, with their own rating if given. */
export const useReviewRatings = makeReader<{ editions: ReviewedEdition[] }>("review-ratings", "/review/ratings");

async function postJson<T>(path: string, body: unknown, token: string | null): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `The server answered ${res.status}`);
  return json;
}

export type Post = <T>(path: string, body: unknown) => Promise<T>;

function useClerkPost(): Post {
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const { getToken } = useAuth();
  return async <T,>(path: string, body: unknown) => postJson<T>(path, body, await getToken());
}

function useLocalPost(): Post {
  return async <T,>(path: string, body: unknown) => postJson<T>(path, body, null);
}

/** A signed-in write to the Worker. CLERK_ON never changes while the app runs. */
export const usePost: () => Post = CLERK_ON ? useClerkPost : useLocalPost;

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

/** A certificate on this account, as GET /api/research/certificates returns it (src/app/public/records.ts shape). */
export type MyCredential = import("./public/records").Credential & { hasPdf?: boolean; corrections?: { request_type: string; message: string; status: string; resolution_note: string | null; created_at: string; resolved_at: string | null }[] };
/** Every certificate issued to this account, by account, linked person or verified email (production's rule). */
export const useMyCertificates = makeReader<{ items: MyCredential[] }>("my-certificates", "/research/certificates");

/** A signed-in binary read (a certificate PDF). */
export type GetBytes = (path: string) => Promise<ArrayBuffer>;
async function getBytes(path: string, token: string | null): Promise<ArrayBuffer> {
  const res = await fetch(`/api${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(j.error ?? `The server answered ${res.status}`);
  }
  return res.arrayBuffer();
}
function useClerkBytes(): GetBytes {
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const { getToken } = useAuth();
  return async (path) => getBytes(path, await getToken());
}
export const useGetBytes: () => GetBytes = CLERK_ON ? useClerkBytes : () => (path) => getBytes(path, null);

/** A conference notification for the signed-in person (conference_notifications, worker: GET /api/me/notifications). */
export type FeedItem = { id: string; notification_type: string; title: string; body: string | null; action_url: string | null; action_label: string | null; severity: string; read_at: string | null; created_at: string; edition: { name: string; short_name: string | null; slug: string } | null };

/** The bell's feed, refreshed every minute and when the tab comes back. Off with Demo data or without an account. */
export function useNotificationFeed() {
  const [demo] = useDemo();
  const token = useTokenGetter();
  const account = useAccountScope();
  const off = demo || !CAN_READ || (CLERK_ON && account === "signed-out");
  const q = useQuery({
    queryKey: ["me-notifications", account],
    enabled: !off,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    queryFn: async () => get<{ items: FeedItem[]; unread: number }>("/me/notifications", await token()),
  });
  return { live: !off, items: q.data?.items ?? [], unread: q.data?.unread ?? 0, isLoading: q.isLoading };
}

function useClerkAccountScope() {
  return useAuth().userId ?? "signed-out";
}
/** Identity key for query cache isolation. Never use a mutable profile email as the cache key. */
export const useAccountScope: () => string = CLERK_ON ? useClerkAccountScope : () => "local";
function useClerkToken() {
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const { getToken } = useAuth();
  return () => getToken();
}
/** A function that returns the current request token (null without Clerk). */
export const useTokenGetter: () => () => Promise<string | null> = CLERK_ON ? useClerkToken : () => async () => null;
