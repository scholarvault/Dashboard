/**
 * The workspace's "Demo data" switch. On: widgets show their samples, to see
 * how a busy account looks. Off (the default): every widget shows its empty
 * state, as a new account would. Kept in this browser only.
 *
 * Development only. A deployed build always shows empty states and the
 * connect prompts, so a real account never sees sample numbers.
 */
import { useSyncExternalStore } from "react";

const KEY = "sv:demo";
const listeners = new Set<() => void>();

/** Sample data is a development tool; production always shows empty states. */
export const DEMO_ALLOWED = import.meta.env.DEV;

function read() {
  if (!DEMO_ALLOWED) return false;
  try {
    return localStorage.getItem(KEY) === "on";
  } catch {
    return false;
  }
}

export function setDemo(on: boolean) {
  if (!DEMO_ALLOWED) return;
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* private mode: the switch still works until reload */
  }
  current = on;
  listeners.forEach((l) => l());
}

let current = read();

export function useDemo(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
  return [on, setDemo];
}
