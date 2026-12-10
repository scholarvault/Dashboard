/**
 * Who can see you: the visibility choices in Settings → Privacy and data.
 *
 *   showcase   your public Showcase (/s/<slug>) answers; off, the address says there is no
 *              showcase there, the same as a mistyped link, so a private one can't be told apart
 *   indexing   search engines may list the Showcase; off (the default), the page asks them not to
 *
 * Saved on this device for now. With real data on: columns on production's user_profiles,
 * read by the public page on the server.
 */
import { useSyncExternalStore } from "react";

export type Privacy = { showcase: boolean; indexing: boolean };
const DEFAULTS: Privacy = { showcase: true, indexing: false };

const KEY = "sv:privacy:v1";
const listeners = new Set<() => void>();
let current: Privacy = read();

function read(): Privacy {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

export function setPrivacy(patch: Partial<Privacy>) {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* private mode: holds for this visit */
  }
  listeners.forEach((l) => l());
}

export function usePrivacy(): Privacy {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => current,
    () => DEFAULTS,
  );
}
