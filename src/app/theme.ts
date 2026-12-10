/**
 * Light (the default), dark, or follow the system. Saved on this device and shared by
 * every workspace. index.html applies the saved choice before the first
 * paint so a dark page never flashes cream; this module keeps it in step
 * after that (the menu's "Switch theme", Settings, and system changes).
 */
import { useSyncExternalStore } from "react";

export type ThemePref = "light" | "dark" | "system";

const KEY = "sv:theme";
const listeners = new Set<() => void>();
const media = typeof window !== "undefined" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
let pref: ThemePref = read();

function read(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return v === "dark" || v === "system" ? v : "light";
  } catch {
    return "light";
  }
}

export const resolvedTheme = (p: ThemePref = pref): "light" | "dark" => (p === "system" ? (media?.matches ? "dark" : "light") : p);

export function applyTheme() {
  const dark = resolvedTheme() === "dark";
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#151412" : "#f7f5f0");
}

export function setTheme(p: ThemePref) {
  pref = p;
  try {
    if (p === "light") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, p);
  } catch {
    /* private mode: still applies for this visit */
  }
  applyTheme();
  listeners.forEach((l) => l());
}

/** The menu's one-click switch: whatever shows now, the other one. */
export const toggleTheme = () => setTheme(resolvedTheme() === "dark" ? "light" : "dark");

media?.addEventListener("change", () => {
  if (pref !== "system") return;
  applyTheme();
  listeners.forEach((l) => l());
});

export function useTheme(): { pref: ThemePref; shown: "light" | "dark" } {
  // One string, so a system switch (pref unchanged) still re-renders.
  const snap = useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => `${pref}:${resolvedTheme()}`,
    () => "light:light",
  );
  const [p, shown] = snap.split(":") as [ThemePref, "light" | "dark"];
  return { pref: p, shown };
}
