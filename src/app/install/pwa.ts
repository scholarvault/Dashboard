/**
 * ScholarVault as an installed app (16 Dec 2026). One module for everything the install needs:
 *   - which device and browser this is, and how it installs there (Chrome/Edge/Samsung's own prompt, iPhone's Share →
 *     Add to Home Screen, Safari on a Mac's Add to Dock, or not at all in Firefox on a computer);
 *   - whether it already runs installed (display-mode standalone, or iOS's navigator.standalone);
 *   - the browser's install prompt, kept until the person presses Install;
 *   - the service worker (production builds only; public/sw.js);
 *   - the app icon's badge (unread count) where the system supports it;
 *   - the gentle reminder: at most three times, a few days apart, never once installed or after "Don't ask again".
 */
import { useSyncExternalStore } from "react";

export type OS = "ios" | "android" | "windows" | "mac" | "linux" | "other";
export type Browser = "safari" | "chrome" | "edge" | "samsung" | "firefox" | "opera" | "other";
/** How this device installs: the browser's prompt, the iPhone share sheet, Safari's Add to Dock, or not at all. */
export type Method = "prompt" | "ios-share" | "mac-dock" | "android-menu" | "desktop-menu" | "unsupported";

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

export type InstallState = {
  os: OS;
  browser: Browser;
  mobile: boolean;
  /** Running as the installed app. */
  installed: boolean;
  /** The browser has offered its own install prompt (Chrome, Edge, Samsung, Opera). */
  canPrompt: boolean;
  method: Method;
};

function detect(): Omit<InstallState, "installed" | "canPrompt" | "method"> {
  if (typeof navigator === "undefined") return { os: "other", browser: "other", mobile: false };
  const ua = navigator.userAgent;
  const iPadOS = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  const os: OS = /iPhone|iPad|iPod/.test(ua) || iPadOS ? "ios" : /Android/.test(ua) ? "android" : /Windows/.test(ua) ? "windows" : /Mac OS X|Macintosh/.test(ua) ? "mac" : /Linux/.test(ua) ? "linux" : "other";
  const browser: Browser = /SamsungBrowser/.test(ua)
    ? "samsung"
    : /EdgiOS|EdgA|Edg\//.test(ua)
      ? "edge"
      : /OPR\/|OPiOS/.test(ua)
        ? "opera"
        : /FxiOS|Firefox\//.test(ua)
          ? "firefox"
          : /CriOS|Chrome\//.test(ua)
            ? "chrome"
            : /Safari\//.test(ua)
              ? "safari"
              : "other";
  return { os, browser, mobile: os === "ios" || os === "android" };
}

const standalone = () =>
  typeof window !== "undefined" && (window.matchMedia?.("(display-mode: standalone)").matches || window.matchMedia?.("(display-mode: minimal-ui)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);

let deferred: BIPEvent | null = null;
let state: InstallState = { ...detect(), installed: false, canPrompt: false, method: "unsupported" };
const listeners = new Set<() => void>();

function methodFor(s: Omit<InstallState, "method">): Method {
  if (s.canPrompt) return "prompt";
  if (s.os === "ios") return "ios-share"; // Safari, and Chrome/Edge on iOS 16.4+, all add from the Share sheet
  if (s.os === "mac" && s.browser === "safari") return "mac-dock"; // Safari 17+: File → Add to Dock
  if (s.os === "android") return "android-menu"; // the browser's menu → Install app / Add to Home screen
  // Chrome, Edge or Opera on a computer before (or after a dismissed) prompt: the address-bar install icon or the menu.
  if (["chrome", "edge", "opera"].includes(s.browser)) return "desktop-menu";
  return "unsupported"; // Firefox on a computer has no install
}

function update(patch: Partial<InstallState> = {}) {
  const next = { ...state, ...patch, installed: standalone() || Boolean(patch.installed) };
  state = { ...next, method: methodFor(next) };
  listeners.forEach((l) => l());
}

export const getInstall = () => state;
export function useInstall(): InstallState {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
    () => state,
  );
}

/** Show the browser's own install prompt. Resolves true when they installed. */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  await deferred.prompt();
  const choice = await deferred.userChoice.catch(() => ({ outcome: "dismissed" as const }));
  deferred = null;
  update({ canPrompt: false });
  if (choice.outcome === "accepted") {
    remember({ installedAt: Date.now() });
    return true;
  }
  return false;
}

/* ── the reminder ─────────────────────────────────────────── */

const NUDGE_KEY = "sv:install-nudge";
type Nudge = { shown: number; lastAt: number; never?: boolean; installedAt?: number; visits: number; firstAt: number };
const MAX_NUDGES = 3;
const GAP_DAYS = 3;

function read(): Nudge {
  try {
    return { shown: 0, lastAt: 0, visits: 0, firstAt: Date.now(), ...(JSON.parse(localStorage.getItem(NUDGE_KEY) ?? "{}") as Partial<Nudge>) };
  } catch {
    return { shown: 0, lastAt: 0, visits: 0, firstAt: Date.now() };
  }
}
function remember(patch: Partial<Nudge>) {
  try {
    localStorage.setItem(NUDGE_KEY, JSON.stringify({ ...read(), ...patch }));
  } catch {
    /* private mode */
  }
}
export const neverAskInstall = () => remember({ never: true });
export const noteNudgeShown = () => {
  const n = read();
  remember({ shown: n.shown + 1, lastAt: Date.now() });
};
/** Whether to show the reminder now: second visit or later, not installed, under three, three days apart. */
export function shouldNudge(): boolean {
  const s = getInstall();
  if (s.installed || s.method === "unsupported") return false;
  const n = read();
  if (n.never || n.installedAt || n.shown >= MAX_NUDGES) return false;
  if (n.visits < 2) return false;
  return Date.now() - n.lastAt > GAP_DAYS * 86_400_000;
}
export const nudgesLeft = () => Math.max(0, MAX_NUDGES - read().shown);

/* ── the app icon's badge ─────────────────────────────────── */

/** The unread count on the installed app's icon (Chrome, Edge, Safari 17 on a Mac, iOS 16.4+ home-screen apps). */
export function setBadge(n: number) {
  const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  if (!nav.setAppBadge) return;
  (n > 0 ? nav.setAppBadge(n) : (nav.clearAppBadge?.() ?? Promise.resolve())).catch(() => {});
}

/* ── start ───────────────────────────────────────────────── */

let started = false;
/** Called once from main.tsx: listens for the install prompt and install, counts the visit, registers the worker. */
export function startPwa() {
  if (started || typeof window === "undefined") return;
  started = true;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // we show our own Install button, with the right words for this device
    deferred = e as BIPEvent;
    update({ canPrompt: true });
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    remember({ installedAt: Date.now() });
    update({ installed: true, canPrompt: false });
  });
  window.matchMedia?.("(display-mode: standalone)").addEventListener?.("change", () => update());
  // One visit per day counts toward "second visit".
  const n = read();
  const today = new Date().toDateString();
  if (localStorage.getItem("sv:visit-day") !== today) {
    localStorage.setItem("sv:visit-day", today);
    remember({ visits: n.visits + 1 });
  }
  update();
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    window.addEventListener("load", () => void navigator.serviceWorker.register("/sw.js").catch(() => {}));
  }
}
