/**
 * Display and reading preferences, saved on this device (like the reading
 * panel on scholarvault.in). Size scales the whole app with CSS zoom, so
 * widgets, text and icons stay in proportion; the shell divides its viewport
 * height by the same factor so it still fills the screen.
 */
import { useSyncExternalStore } from "react";

export type UiSize = "compact" | "default" | "large" | "largest";
export type Display = { size: UiSize; contrast: boolean; spacing: boolean; links: boolean; motion: boolean; headerClearance: boolean; noHaptics: boolean };

export const SIZES: { id: UiSize; label: string; hint: string; zoom: number }[] = [
  { id: "compact", label: "Compact", hint: "More on screen", zoom: 0.9 },
  { id: "default", label: "Default", hint: "As designed", zoom: 1 },
  { id: "large", label: "Large", hint: "Easier to read", zoom: 1.1 },
  { id: "largest", label: "Largest", hint: "Biggest text and controls", zoom: 1.2 },
];

const KEY = "sv:display";
const DEFAULT: Display = { size: "default", contrast: false, spacing: false, links: false, motion: false, headerClearance: false, noHaptics: false };
const listeners = new Set<() => void>();
let current: Display = read();

function read(): Display {
  try {
    return { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return DEFAULT;
  }
}

export function applyDisplay(d: Display = current) {
  const root = document.documentElement;
  root.classList.toggle("sv-header-clearance", d.headerClearance);
  const zoom = SIZES.find((s) => s.id === d.size)?.zoom ?? 1;
  root.style.zoom = zoom === 1 ? "" : String(zoom);
  root.style.setProperty("--ui-zoom", String(zoom));
  for (const k of ["contrast", "spacing", "links", "motion"] as const) root.toggleAttribute(`data-a11y-${k}`, d[k]);
}

export function setDisplay(patch: Partial<Display>) {
  current = patch === DEFAULT ? DEFAULT : { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* private mode: still applies for this visit */
  }
  applyDisplay();
  listeners.forEach((l) => l());
}

export const resetDisplay = () => setDisplay(DEFAULT);

/** The saved preferences, outside React (haptics reads this on every tap). */
export const getDisplay = (): Display => current;

export function useDisplay(): Display {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => current,
    () => DEFAULT,
  );
}
