/**
 * Real-data hooks and mappers for the researcher area: they turn API answers into the designed components' own data
 * shapes. Owned by the researcher rework. Read docs/13-real-data-rework-brief.md first.
 *
 * Every hook here is off with Demo data on (the designed samples show instead) and reads
 * worker/prod/real/researcher.ts with it off.
 */
import { useQuery } from "@tanstack/react-query";
import { REAL_DATA, useAccountScope, useTokenGetter, type Live } from "@/app/api";
import { CLERK_ON, LOCAL_NO_SIGN_IN } from "@/app/clerk";
import { useDemo } from "@/app/demo";
import type { Report } from "@/app/research/venues";
import type { Verdict } from "@/widgets/kit";

const CAN_READ = REAL_DATA && (CLERK_ON || LOCAL_NO_SIGN_IN);

async function getJson<T>(path: string, token: string | null): Promise<T> {
  const res = await fetch(`/api${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  const j = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !j) throw new Error(j?.error ?? `The server answered ${res.status}`);
  return j;
}

/** One read, the Live shape the widgets already understand. Off (live: false) with Demo data on. */
export function useRealRead<T>(key: unknown[], path: string | null): Live<T> {
  const [demo] = useDemo();
  const token = useTokenGetter();
  const off = demo || !CAN_READ || !path;
  const q = useQuery({ queryKey: ["real-researcher", ...key], enabled: !off, queryFn: async () => getJson<T>(path!, await token()) });
  if (off) return { live: false, data: undefined, isLoading: false, error: null };
  return { live: true, data: q.data, isLoading: q.isLoading, error: q.error };
}

/* ── overview: Home widgets and My conferences ───────────── */

export type RealEdition = {
  id: string;
  slug: string;
  name: string;
  fullName: string;
  mark: string;
  startsAt: string | null;
  endsAt: string | null;
  closesAt: string | null;
  registrationClosesAt: string | null;
  mode: string | null;
  place: string | null;
  website: string | null;
};
export type RealCall = { id: string; name: string; closes: string; starts: string | null; ends: string | null; place: string | null; mode: string | null; url: string | null; evidence: string | null; field: string | null };
export type RealCheckRow = { id: string; url: string | null; domain: string; title: string | null; verdict: Verdict; score: number; at: string };
export type RealDraft = { id: string; kind: "submission" | "abstract" | "manuscript"; title: string | null; step?: string | null; words?: number | null; format?: string | null; updatedAt: string; edition: RealEdition | null };
export type ResearcherOverview = {
  saved: { at: string; edition: RealEdition }[];
  submissions: { linkedReference?: string|null; id: string; number: string | null; title: string; type: string | null; screening: string | null; decision: string | null; revisionDue: string | null; updatedAt: string; edition: RealEdition | null }[];
  registrations: { id: string; number: string | null; payment: string | null; status: string | null; amount: number; currency: string; at: string; edition: RealEdition | null }[];
  roles: { role: string; edition: RealEdition }[];
  drafts: RealDraft[];
  checks: { total: number; recent: RealCheckRow[] };
  calls: RealCall[];
  savedItems: { starts?:string|null;closes?:string|null; id: string; name: string; type: string | null; url: string | null; domain: string | null; at: string }[];
  /** ScholarVault-run conferences with their call open. */
  open: RealEdition[];
};
export const useResearcherOverview = () => useRealRead<ResearcherOverview>(["overview"], "/real/researcher/overview");

/** "6–7 Feb 2027" from two ISO dates. */
export function dateRange(start: string | null, end: string | null) {
  if (!start) return "Dates to be announced";
  const s = new Date(start);
  const e = end ? new Date(end) : s;
  const month = (d: Date) => d.toLocaleDateString("en-IN", { month: "short" });
  if (s.toDateString() === e.toDateString()) return `${s.getDate()} ${month(s)} ${s.getFullYear()}`;
  if (s.getMonth() === e.getMonth() && s.getFullYear() === e.getFullYear()) return `${s.getDate()}–${e.getDate()} ${month(s)} ${s.getFullYear()}`;
  return `${s.getDate()} ${month(s)} – ${e.getDate()} ${month(e)} ${e.getFullYear()}`;
}

export const modeLabel = (m: string | null) => (m ? (m === "in_person" || m === "physical" ? "In person" : m.replace(/[_-]/g, " ").replace(/^./, (x) => x.toUpperCase())) : "Mode to be announced");

/** conference_index evidence → the pill every call shows. */
export const callVerdict = (evidence: string | null): Verdict => (!evidence || /^unverified|not confirm/i.test(evidence) ? "pending" : /flag|risk|predatory/i.test(evidence) ? "risk" : /confirm|verified|matched/i.test(evidence) ? "verified" : "pending");
/** The evidence line, short. */
export const callEvidence = (evidence: string | null) => (!evidence ? "Not checked yet" : /openalex/i.test(evidence) ? "A series OpenAlex lists" : /institution|college/i.test(evidence) ? "On an institution's own site" : /date unconfirmed/i.test(evidence) ? "Official page found; dates not confirmed" : /confirm|matched/i.test(evidence) ? "Official page found and confirmed" : "The official page didn't confirm it");

export async function saveRealCall(body: { editionId?: string; url?: string; name?: string; starts?:string|null; closes?: string }, token: string | null) {
  const res = await fetch("/api/real/researcher/saved", { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  const j = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(j.error ?? `The server answered ${res.status}`);
}
export async function unsaveRealCall(q: { editionId?: string; id?: string }, token: string | null) {
  const qs = q.editionId ? `editionId=${q.editionId}` : `id=${q.id}`;
  const res = await fetch(`/api/real/researcher/saved?${qs}`, { method: "DELETE", headers: token ? { Authorization: `Bearer ${token}` } : {} });
  const j = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(j.error ?? `The server answered ${res.status}`);
}

/* ── conference checks ───────────────────────────────────── */

export type RealReport = Report & { identity?:string|null; url: string | null; at: string };
export const useMyChecks = (limit = 20, offset = 0) => useRealRead<{ total: number; items: RealReport[] }>(offset ? ["checks", limit, offset] : ["checks", limit], `/real/researcher/checks?limit=${limit}${offset ? `&offset=${offset}` : ""}`);

export async function lookupCheck(q: string, token: string | null) {
  return getJson<{ report: RealReport | null; domain?: string | null; reason?: "not-a-site" }>(`/real/researcher/checks/lookup?q=${encodeURIComponent(q)}`, token);
}

/* ── Activity ───────────────────────────────────────────── */

/** Your research activity by day, last 26 weeks (worker/activity.ts): Home's widget and the profile card read it. */
export const useResearchActivity = () => useRealRead<{ days: Record<string, number>; total: number }>(["activity"], "/real/researcher/activity");

/** A day-count map as the heatmap's days, ending today. */
export function heatmapDays(days: Record<string, number> | undefined, span = 182): { date: string; value: number }[] {
  const out: { date: string; value: number }[] = [];
  const end = new Date();
  for (let i = span - 1; i >= 0; i--) {
    const d = new Date(end);
    d.setDate(end.getDate() - i);
    const k = d.toISOString().slice(0, 10);
    out.push({ date: k, value: days?.[k] ?? 0 });
  }
  return out;
}

/* ── Coming up picks ─────────────────────────────────────── */

export type ComingPick = { editionId?:string; id: string; title: string; discipline?:string|null; country?:string|null; startsOn: string | null; endsOn: string | null; deadline: string | null; place: string | null; online: boolean; url: string | null; href: string | null; evidence: string | null; badge: string | null; note: string | null };
/** Conferences for you: the team's featured ones, then matches to your research areas (worker/coming-up.ts). */
export const useComingUp = () => useRealRead<{ areas: string[]; disciplines: string[]; featured: ComingPick[]; picks: ComingPick[] }>(["coming-up"], "/real/researcher/coming-up");

/* ── Vault ───────────────────────────────────────────────── */

export type RealVault = {
  limitBytes: number;
  usedBytes?: number;
  sentUnavailable?: boolean;
  documents: { id: string; name: string; type: string | null; category: string | null; size: number; sha: string | null; folder: string | null; createdAt: string; updatedAt: string; sent?: { reference: string; edition: string; version: number } }[];
  items: { id: string; type: string; title: string; url: string | null; domain: string | null; at: string; report: { id: string; verdict: Verdict; score: number; at: string } | null }[];
};
export function useRealVault(){ const account=useAccountScope(); return useRealRead<RealVault>(["vault",account],CLERK_ON&&account==="signed-out"?null:"/real/researcher/vault"); }

export async function uploadToVault(file: File, token: string | null) {
  const f = new FormData();
  f.set("file", file);
  const res = await fetch("/api/real/researcher/vault", { method: "POST", body: f, headers: token ? { Authorization: `Bearer ${token}` } : {} });
  const j = (await res.json().catch(() => ({}))) as { id?: string; sha?: string; at?: string; error?: string };
  if (!res.ok) throw new Error(j.error ?? `The server answered ${res.status}`);
  return j as { id: string; sha: string; at: string };
}

/* ── CV (production's dossier_resumes) ───────────────────── */

export type DossierResume = {
  id: string;
  document_name: string | null;
  template_id: string | null;
  target_role: string | null;
  profile: Record<string, unknown> | null;
  sections: { id: string; title: string; visible?: boolean; entries?: Record<string, unknown>[] }[] | null;
  ats_score: number | null;
  updated_at: string;
  created_at: string;
};
export const useDossierResumes = () => useRealRead<{ items: DossierResume[] }>(["cv"], "/real/researcher/cv");

/* ── expert reviews (conference_doubts) ──────────────────── */

export type ExpertReview = { id: string; url: string; name: string; message: string; status: string; at: string };
export const useExpertReviews = () => useRealRead<{ items: ExpertReview[] }>(["expert-reviews"], "/real/researcher/expert-reviews");

export async function askExpert(body: { url: string; name: string; message: string }, token: string | null) {
  const res = await fetch("/api/real/researcher/expert-reviews", { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  const j = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(j.error ?? `The server answered ${res.status}`);
  return j;
}

/* ── papers ──────────────────────────────────────────────── */

/** Write to the organizers about one of your papers (their notice + your receipt). */
export async function messageOrganizers(ref: string, topic: string, text: string, token: string | null) {
  const res = await fetch(`/api/real/researcher/papers/${encodeURIComponent(ref)}/message`, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ topic, text }) });
  const j = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(j.error ?? `The server answered ${res.status}`);
}

/* ── citation map (OpenAlex) ─────────────────────────────── */

export type MapPaper = { id: string; title: string; authors: string; year: number; venue: string; cites: number; mine?: boolean; refs: string[] };
export type RealMap =
  | { status: "ok"; orcid: string; seed: string; center: string; papers: MapPaper[]; mine: { id: string; title: string; year: number | null; cites: number }[] }
  | { status: "no-orcid" | "no-works" | "unavailable"; orcid?: string };
export const useRealMap = (work: string | null) => useRealRead<RealMap>(["map", work ?? "seed"], `/real/researcher/map${work ? `?work=${work}` : ""}`);

/* ── your works (OpenAlex, for Research in numbers) ──────── */

export type RealWorks =
  | { status: "ok"; orcid: string; total: number; works: import("@/app/research/works").Work[] }
  | { status: "no-orcid" | "unavailable" };
export const useRealWorks = () => useRealRead<RealWorks>(["works"], "/real/researcher/works");
