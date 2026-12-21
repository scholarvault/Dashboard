import { getDisplay } from "@/app/display";

export type Haptic = "tap" | "select" | "success" | "warning" | "error" | "heavy";

/** Android vibration patterns, in ms (vibrate, pause, vibrate…). Short: a tap, not a buzz. */
const PATTERN: Record<Haptic, number | number[]> = {
  select: 4,
  tap: 8,
  heavy: 18,
  success: [8, 60, 12],
  warning: [14, 80, 14],
  error: [16, 50, 16, 50, 16],
};

const touch = () => typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;

export function hapticSupport() {
  return touch() && typeof navigator !== "undefined" && typeof navigator.vibrate === "function" ? "vibration" : "unavailable";
}

let last = 0;
export function haptic(kind: Haptic = "tap") {
  if (typeof window === "undefined" || hapticSupport() === "unavailable" || getDisplay().noHaptics) return;
  // Two in one gesture (a tap, then the success it caused) would blur together.
  const now = performance.now();
  if (kind === "tap" || kind === "select") {
    if (now - last < 40) return;
  }
  last = now;
  navigator.vibrate?.(PATTERN[kind]);
}

const INTERACTIVE = '[role="tab"], [role="switch"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="option"], [role="radio"], [role="checkbox"], input[type="checkbox"], input[type="radio"], summary, select';

function kindFor(path: EventTarget[]): Haptic | "off" | null {
  let target: Element | null = null;
  for (const node of path) {
    if (!(node instanceof Element)) continue;
    const set = node.getAttribute("data-haptic");
    if (set) return set as Haptic | "off";
    if (!target && node.matches(INTERACTIVE)) {
      if (node.matches(":disabled, [aria-disabled='true']")) return "off";
      target = node;
    }
  }
  return target ? "tap" : null;
}

let installed = false;
export function installHaptics() {
  if (installed || hapticSupport() === "unavailable" || typeof document === "undefined") return;
  installed = true;
  document.addEventListener(
    "click",
    (e) => {
      if (!e.isTrusted) return;
      const kind = kindFor(e.composedPath());
      if (kind && kind !== "off") haptic(kind);
    },
    { capture: true, passive: true },
  );
}
