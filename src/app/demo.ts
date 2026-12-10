/**
 * The workspace's "Demo data" switch. On: widgets show their samples, to see
 * how a busy account looks. Off (the default): every widget shows its empty
 * state, as a new account would. Kept in this browser only.
 */
import { useSyncExternalStore } from "react";

const KEY = "sv:demo";
const listeners = new Set<() => void>();

function read() {
  try {
    return localStorage.getItem(KEY) === "on";
  } catch {
    return false;
  }
}

export function setDemo(on: boolean) {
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
