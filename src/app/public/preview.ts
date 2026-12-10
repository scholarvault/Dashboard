/**
 * Sample-only preview controls for the public pages: who is looking (signed in
 * or a guest) and which state a page shows (an expired link, a revoked
 * certificate…). Lives in sessionStorage so a reload keeps it. Never read
 * when real sign-in is on: then Clerk decides who is looking.
 */
import { useSyncExternalStore } from "react";

export type Preview = {
  /** Locally, with sign-in off: show the page as a signed-in researcher or as a guest. */
  as: "member" | "guest";
  /** Per page: a named state to preview, e.g. passport → "expired". */
  state: Record<string, string>;
};

const KEY = "sv:preview";
const DEFAULT: Preview = { as: "member", state: {} };
let current: Preview = read();
const listeners = new Set<() => void>();

function read(): Preview {
  try {
    const raw = typeof sessionStorage === "undefined" ? null : sessionStorage.getItem(KEY);
    return raw ? { ...DEFAULT, ...(JSON.parse(raw) as Partial<Preview>) } : DEFAULT;
  } catch {
    return DEFAULT;
  }
}

export function setPreview(patch: Partial<Preview> | ((p: Preview) => Partial<Preview>)) {
  const next = typeof patch === "function" ? patch(current) : patch;
  current = { ...current, ...next, state: { ...current.state, ...(next.state ?? {}) } };
  try {
    sessionStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* private mode: keep it in memory */
  }
  listeners.forEach((l) => l());
}

export function usePreview(): Preview {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => current,
    () => DEFAULT,
  );
}

/** The previewed state for one page, or its default. */
export function usePageState<T extends string>(page: string, fallback: T): [T, (s: T) => void] {
  const p = usePreview();
  return [(p.state[page] as T) ?? fallback, (s: T) => setPreview({ state: { [page]: s } })];
}
