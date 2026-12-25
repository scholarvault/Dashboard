/**
 * Real-data hooks and mappers for the platform area: they turn API answers into the designed components' own data
 * shapes. Owned by the platform rework. Read docs/13-real-data-rework-brief.md first.
 *
 * Messages (MessagesStudio's composer and EmailLog), Virtual Stage (StagesPage, MeetingsPanel).
 * Worker side: worker/prod/real/platform.ts.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useDemo } from "@/app/demo";
import { useTokenGetter } from "@/app/api";

async function call<T>(token: string | null, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/real/platform${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `The server answered ${res.status}`);
  return json;
}

/** A GET under /api/real/platform, off with Demo data on (samples show then). */
function useRead<T>(key: unknown[], path: string | null) {
  const [demo] = useDemo();
  const token = useTokenGetter();
  return useQuery({ queryKey: ["real-platform", ...key], enabled: !demo && Boolean(path), queryFn: async () => call<T>(await token(), path as string), staleTime: 30_000 });
}

/** A POST under /api/real/platform. */
export function usePlatformPost() {
  const token = useTokenGetter();
  const qc = useQueryClient();
  return async <T,>(path: string, body: unknown): Promise<T> => {
    const out = await call<T>(await token(), path, body);
    void qc.invalidateQueries({ queryKey: ["real-platform"] });
    return out;
  };
}

/* ── Messages ────────────────────────────────────────────── */

export type Audience = { id: string; label: string; d: string; n: number };
export type AudienceAnswer = {
  directory?: {id:string;name:string;hint:string}[];
  scope: { slug: string; name: string; short: string } | null;
  audiences: Audience[];
  picked: { count: number; emails: number; accounts: number; phones: number; skipped: number; names: string[]; first: { name: string; firstName: string } | null };
  sent: { id: string; subject: string; n: number; at: string }[];
};
/** Counts per audience for a conference (slug) or every app user ("all"), and who the picked ones reach. */
export function useAudiences(scope: string | null, pick: string[], directory = false) {
  const p = [...pick].sort().join(",");
  return useRead<AudienceAnswer>(["audiences", scope, p, directory], scope ? `/messages/audiences?scope=${encodeURIComponent(scope)}&pick=${encodeURIComponent(p)}${directory ? "&directory=1" : ""}` : null);
}

export type Channels = { email: { ok: boolean; detail: string }; whatsapp: { connected: boolean; state: string; detail: string }; inapp: { ok: boolean }; admin: boolean };
export function useChannels() {
  return useRead<Channels>(["channels"], "/messages/channels");
}

export type SendResult = { broadcastId: string; test: boolean; recipients: number; email: { sent: number; failed: number }; inapp: number; whatsapp: { sent: number; failed: number; skipped: number } };

/** One line that says what went where. */
export function sentLine(r: SendResult) {
  const parts: string[] = [];
  if (r.email.sent || r.email.failed) parts.push(`${r.email.sent} email${r.email.sent === 1 ? "" : "s"}${r.email.failed ? ` (${r.email.failed} failed)` : ""}`);
  if (r.inapp) parts.push(`${r.inapp} in-app`);
  if (r.whatsapp.sent || r.whatsapp.failed) parts.push(`${r.whatsapp.sent} WhatsApp${r.whatsapp.failed ? ` (${r.whatsapp.failed} failed)` : ""}`);
  return parts.length ? parts.join(" · ") : "Nothing was sent";
}

export type OutboxItem = {
  id: string;
  conf: string;
  template: string;
  subject: string | null;
  to: string;
  name: string;
  paper: string | null;
  at: string;
  status: "Queued" | "Sent" | "Delivered" | "Opened" | "Bounced" | "Failed";
  message: string;
  events: { what: string; at: string; tone?: "bad" | "ok" }[];
  error: string | null;
};
/** The email log for one conference, or all you run. */
export function useOutbox(scope: string) {
  return useRead<{ items: OutboxItem[] }>(["outbox", scope], `/messages/outbox?scope=${encodeURIComponent(scope)}`);
}

/* ── Virtual Stage ───────────────────────────────────────── */

export type StageEdition = { slug: string; short: string; name: string; starts: string | null; ends: string | null; sessions: number; live: number; scheduled: number; recorded: number; peak: number; host: string | null; room: string | null; rooms?: {room:string;main:boolean;scheduledAt:string|null}[] };
export type StageMeetingRow = { id: string; name: string; room_key: string; status: string; created_at: string; ended_at: string | null; metadata: { start?: string; mins?: number; guests?: { name: string }[] } };
export function useStage() {
  return useRead<{ editions: StageEdition[]; meetings: StageMeetingRow[] }>(["stage"], "/stage");
}

/** Where an edition's stage stands today: live, coming, or over. */
export function stagePhase(e: StageEdition): "live" | "upcoming" | "done" {
  if (e.live > 0) return "live";
  if (e.ends && Date.parse(e.ends) > Date.now()) return "upcoming";
  return "done";
}
