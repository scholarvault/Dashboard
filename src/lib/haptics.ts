/**
 * Haptics on phones: a small tap under the finger when a button is pressed,
 * and a distinct feel for success, warnings and errors.
 *
 *   Android (Chrome, Samsung, Firefox): the Vibration API, short patterns.
 *   iPhone (Safari 18+, and every iOS browser, which all use WebKit): there is
 *   no vibration API. Toggling a native <input type="checkbox" switch> plays
 *   the system's selection haptic, so we keep one hidden switch and click its
 *   label. It only works inside a real tap, which is when we call it.
 *   Desktop and older iPhones: nothing happens.
 *
 * installHaptics() adds one listener for the whole app: any button, link,
 * tab, switch, menu item or option gives a "tap", including those inside
 * RealtimeKit's web components (found through the event's composed path).
 * An element, or any parent, can change it with data-haptic:
 *   data-haptic="success" | "warning" | "error" | "heavy" | "select" | "off"
 * Code calls haptic("success") etc. when a result lands (a hold completes,
 * a confirm succeeds, a toast reports success or an error, a sheet is
 * swiped shut, the dock lens moves to another icon).
 *
 * Settings > Display > "No vibration" turns it all off.
 */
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

/** iPhone: how many switch ticks each kind gets, and the gap between them. */
const TICKS: Record<Haptic, number> = { select: 1, tap: 1, heavy: 1, success: 2, warning: 2, error: 3 };
const TICK_GAP = 70;

const isIOS = () => typeof navigator !== "undefined" && (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
const touch = () => typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;

/**
 * iOS 26.5 and later (17 Dec 2026): Apple closed the switch trick for websites; a scripted click on the switch no
 * longer plays the haptic (ios-haptics notes it works on 17.4 to 26.4). Nothing to do there, so we don't try, and
 * Settings says so instead of offering a switch that does nothing.
 */
export function iosHapticsBlocked() {
  if (!isIOS()) return false;
  const m = /OS (\d+)[_.](\d+)/.exec(navigator.userAgent);
  if (!m) return false;
  const [major, minor] = [Number(m[1]), Number(m[2])];
  return major > 26 || (major === 26 && minor >= 5);
}

/** A browser can offer an API without guaranteeing a physical response. */
export function hapticSupport() {
  if (!touch() || typeof navigator === "undefined") return "unavailable";
  if (isIOS()) return !iosHapticsBlocked() && "switch" in document.createElement("input") ? "switch" : "unavailable";
  return typeof navigator.vibrate === "function" ? "vibration" : "unavailable";
}

let label: HTMLLabelElement | null = null;
function iosSwitch() {
  if (label?.isConnected) return label;
  label = document.createElement("label");
  label.setAttribute("aria-hidden", "true");
  label.dataset.haptic = "off";
  label.style.display = "none";
  const input = document.createElement("input");
  input.type = "checkbox";
  input.setAttribute("switch", "");
  input.tabIndex = -1;
  label.append(input);
  document.body.append(label);
  return label;
}

let last = 0;
export function haptic(kind: Haptic = "tap") {
  if (typeof window === "undefined" || !touch() || getDisplay().noHaptics) return;
  // Two in one gesture (a tap, then the success it caused) would blur together.
  const now = performance.now();
  if (kind === "tap" || kind === "select") {
    if (now - last < 40) return;
  }
  last = now;
  if (isIOS()) {
    if (iosHapticsBlocked()) return;
    const l = iosSwitch();
    l.click();
    for (let i = 1; i < TICKS[kind]; i++) setTimeout(() => l.click(), i * TICK_GAP);
    return;
  }
  navigator.vibrate?.(PATTERN[kind]);
}

const INTERACTIVE = 'button, a[href], [role="button"], [role="tab"], [role="switch"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="option"], [role="radio"], [role="checkbox"], input[type="checkbox"], input[type="radio"], summary, select';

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
  if (installed || typeof document === "undefined") return;
  installed = true;
  document.addEventListener(
    "click",
    (e) => {
      if (!e.isTrusted) return; // our own label.click() on iPhone, and scripted clicks
      const kind = kindFor(e.composedPath());
      if (kind && kind !== "off") haptic(kind);
    },
    { capture: true, passive: true },
  );
}
