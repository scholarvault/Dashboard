/**
 * Client-side connector state for organizer setup & testing.
 * Keeps only non-secret configuration metadata (status, chosen WhatsApp
 * engine, masked hint, last check latency) so Explore, Connected, and
 * Conference settings -> Connections stay synchronized across the workspace.
 */
import { useSyncExternalStore } from "react";
import type { ConnStatus } from "./connectors";
import type { SourceId } from "./sources";

export type WhatsAppEngine = "evolution" | "openwa" | "meta";

export interface ConnectorStateOverride {
  status?: ConnStatus;
  whatsappEngine?: WhatsAppEngine;
  baseUrl?: string;
  instance?: string;
  lastCheckedAt?: string;
  lastLatencyMs?: number;
  summary?: string;
  feeds?: string[];
}

const KEY = "sv:connectors:v1";
const listeners = new Set<() => void>();

let cacheRaw: string | null | undefined;
let cacheParsed: Partial<Record<SourceId, ConnectorStateOverride>> = {};

function readStore(): Partial<Record<SourceId, ConnectorStateOverride>> {
  if (typeof localStorage === "undefined") return {};
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === cacheRaw) return cacheParsed;
    cacheRaw = raw;
    cacheParsed = raw ? (JSON.parse(raw) as Partial<Record<SourceId, ConnectorStateOverride>>) : {};
    return cacheParsed;
  } catch {
    return {};
  }
}

function writeStore(next: Partial<Record<SourceId, ConnectorStateOverride>>) {
  cacheParsed = next;
  try {
    const raw = JSON.stringify(next);
    cacheRaw = raw;
    localStorage.setItem(KEY, raw);
  } catch {
    /* ignore storage quota errors */
  }
  listeners.forEach((l) => l());
}

export function setConnectorOverride(id: SourceId, patch: ConnectorStateOverride) {
  const cur = readStore();
  writeStore({
    ...cur,
    [id]: {
      ...cur[id],
      ...patch,
    },
  });
}

export function clearConnectorOverride(id: SourceId) {
  const cur = { ...readStore() };
  delete cur[id];
  writeStore(cur);
}

export function useConnectorOverrides(): Partial<Record<SourceId, ConnectorStateOverride>> {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      const onStorage = (e: StorageEvent) => {
        if (e.key === KEY) l();
      };
      if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(l);
        if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
      };
    },
    readStore,
    () => ({}),
  );
}

/* ── live connections ────────────────────────────────────────────────────────
 * The database is the only source of truth for "connected". A row means the
 * person connected it; last_check_ok means a real probe reached the service.
 * No row is grey, never green.
 */

export type LiveConnection = {
  connector_id: string;
  status: string;
  last_check_ok: boolean | null;
  last_check_note: string | null;
  last_checked_at: string | null;
};

let liveCache: Record<string, LiveConnection> | null = null;
let liveInFlight: Promise<void> | null = null;
const liveListeners = new Set<() => void>();

function loadLive() {
  if (liveCache || liveInFlight) return;
  liveInFlight = fetch("/api/connectors")
    .then((r) => (r.ok ? r.json() : null))
    .then((d: { connections?: LiveConnection[] } | null) => {
      const map: Record<string, LiveConnection> = {};
      for (const c of d?.connections ?? []) map[c.connector_id] = c;
      liveCache = map;
    })
    .catch(() => {
      liveCache = {};
    })
    .finally(() => {
      liveInFlight = null;
      liveListeners.forEach((l) => l());
    });
}

/** Re-read after connecting, disconnecting or running a check. */
export function refreshLiveConnections() {
  liveCache = null;
  liveInFlight = null;
  liveListeners.forEach((l) => l());
  loadLive();
}

export function useLiveConnections(): Record<string, LiveConnection> {
  return useSyncExternalStore(
    (l) => {
      liveListeners.add(l);
      loadLive();
      return () => liveListeners.delete(l);
    },
    () => liveCache ?? EMPTY_LIVE,
    () => EMPTY_LIVE,
  );
}

const EMPTY_LIVE: Record<string, LiveConnection> = {};

/** A row with a passed probe is green; a row without one is amber; no row is grey. */
export function liveStatus(c: LiveConnection | undefined): "connected" | "failed" | "unverified" | "off" {
  if (!c) return "off";
  if (c.last_check_ok === true) return "connected";
  if (c.last_check_ok === false) return "failed";
  return "unverified";
}
