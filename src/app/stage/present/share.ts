/**
 * Screen sharing that keeps you in the room.
 *
 * By default, when you share a tab or window, Chrome-family browsers switch to it, so you lose the
 * room the moment you start presenting. The Conditional Focus API lets the page say "stay here":
 * a CaptureController passed to getDisplayMedia, then setFocusBehavior("no-focus-change") as soon
 * as the share starts. The kit calls navigator.mediaDevices.getDisplayMedia itself on its Share
 * button, so while the room is open we wrap that one function and add the controller.
 *
 * The same controller drives Captured Surface Control (Chrome 136+, tab shares only; the browser
 * asks the person once): zooming the shared tab from the room, and scrolling it by scrolling over
 * your own preview of it, which forwardWheel() hands to the browser.
 *
 * Also asked of the picker: leave this tab out (sharing the room into itself makes a hall of
 * mirrors), and offer the tab's audio.
 */
import { useEffect, useState } from "react";

/** CaptureController (Chrome 109+), not yet in TypeScript's DOM types. */
type Controller = EventTarget & {
  setFocusBehavior?: (b: "focus-captured-surface" | "no-focus-change") => void;
  increaseZoomLevel?: () => Promise<void>;
  decreaseZoomLevel?: () => Promise<void>;
  resetZoomLevel?: () => Promise<void>;
  zoomLevel?: number;
  onzoomlevelchange?: ((this: Controller, ev: Event) => unknown) | null;
  forwardWheel?: (el: HTMLElement | null) => Promise<void>;
};

export type Shared = {
  controller: Controller | null;
  /** "browser" (a tab), "window" or "monitor" (a whole screen). */
  surface: string | null;
  label: string;
  /** Track actually granted by the picker; null means no captured audio. */
  audioTrack: MediaStreamTrack | null;
};

const emptyShare = (): Shared => ({ controller: null, surface: null, label: "", audioTrack: null });
let current: Shared = emptyShare();
const listeners = new Set<(s: Shared) => void>();
const publish = (s: Shared) => {
  current = s;
  listeners.forEach((f) => f(s));
};

const ControllerCtor = typeof window !== "undefined" ? (window as unknown as { CaptureController?: new () => Controller }).CaptureController : undefined;

/** Browser controls the actual picker permission and may return video only.
 * If the SDK asks for audio, keep the captured tab audible locally where the
 * browser supports that constraint. Never turn false/omitted audio into true
 * (RealtimeKit retries failed captures with video only).
 */
export function shareOptions(constraints: DisplayMediaStreamOptions, controller: Controller | null, supported?: MediaTrackSupportedConstraints): DisplayMediaStreamOptions {
  const localPlayback = (supported as (MediaTrackSupportedConstraints & { suppressLocalAudioPlayback?: boolean }) | undefined)?.suppressLocalAudioPlayback;
  const audio = constraints.audio && localPlayback
    ? { ...(typeof constraints.audio === "object" ? constraints.audio : {}), suppressLocalAudioPlayback: false }
    : constraints.audio;
  return {
    selfBrowserSurface: "exclude",
    surfaceSwitching: "include",
    systemAudio: "include",
    ...constraints,
    ...(audio === undefined ? {} : { audio }),
    ...(controller ? { controller } : {}),
  } as DisplayMediaStreamOptions;
}

/** Wraps getDisplayMedia while mounted; restores the browser's own on unmount. */
export function useShareStaysHere() {
  useEffect(() => {
    const md = navigator.mediaDevices;
    if (!md?.getDisplayMedia) return;
    const original = md.getDisplayMedia;
    let disposed = false;
    let clean = () => {};
    const wrapped = async (constraints: DisplayMediaStreamOptions = {}) => {
      const controller = ControllerCtor ? new ControllerCtor() : null;
      const stream = await original.call(md, shareOptions(constraints, controller, md.getSupportedConstraints?.()));
      if (disposed) return stream;
      // Must run right after the share starts, before the browser moves focus.
      const track = stream.getVideoTracks()[0];
      const surface = (track?.getSettings() as { displaySurface?: string } | undefined)?.displaySurface ?? null;
      if (controller?.setFocusBehavior && (surface === "browser" || surface === "window")) {
        try {
          controller.setFocusBehavior("no-focus-change");
        } catch {
          /* too late or not allowed: normal browser focus behavior wins */
        }
      }
      // A replaced share can emit ended after the new share has started.
      // Unsubscribe the old track instead of clearing the new share's state.
      clean();
      const share = { controller, surface, label: track?.label ?? "", audioTrack: stream.getAudioTracks()[0] ?? null };
      const ended = () => { if (current === share) publish(emptyShare()); };
      track?.addEventListener("ended", ended);
      clean = () => track?.removeEventListener("ended", ended);
      publish(share);
      return stream;
    };
    md.getDisplayMedia = wrapped;
    return () => {
      disposed = true;
      clean();
      if (md.getDisplayMedia === wrapped) md.getDisplayMedia = original;
      publish(emptyShare());
    };
  }, []);
}

/** What is being shared right now from this page (null controller when nothing is). */
export function useShared() {
  const [s, set] = useState(current);
  useEffect(() => {
    listeners.add(set);
    set(current);
    return () => void listeners.delete(set);
  }, []);
  return s;
}

/** Zoom for a shared tab, where the browser offers it. */
export function useSharedZoom(shared: Shared) {
  const c = shared.controller;
  const can = !!c && shared.surface === "browser" && typeof c.increaseZoomLevel === "function";
  const [level, setLevel] = useState<number | null>(null);
  useEffect(() => {
    if (!can || !c) return setLevel(null);
    const read = () => setLevel(typeof c.zoomLevel === "number" ? c.zoomLevel : null);
    read();
    c.onzoomlevelchange = read;
    return () => {
      c.onzoomlevelchange = null;
    };
  }, [c, can]);
  const run = (f?: () => Promise<void>) => () => void f?.call(c).catch(() => {});
  return { can, level, zoomIn: run(c?.increaseZoomLevel), zoomOut: run(c?.decreaseZoomLevel), reset: run(c?.resetZoomLevel) };
}

/**
 * Your own preview of the share: the kit's screen share view for you (class "isSelf"), its video.
 * The biggest one on the page, as the stage may show it in a stack card or side by side too.
 */
function selfPreview(): HTMLVideoElement | null {
  let best: HTMLVideoElement | null = null;
  let area = 0;
  document.querySelectorAll("rtk-screenshare-view.isSelf").forEach((view) => {
    const v = view.shadowRoot?.querySelector("video");
    if (!v) return;
    const r = v.getBoundingClientRect();
    if (r.width * r.height > area) {
      area = r.width * r.height;
      best = v;
    }
  });
  return best;
}

export type ScrollState = "off" | "on" | "click" | "blocked";

/** The browser's answer for this site ("granted", "prompt", "denied"), where it will say. */
const cscPermission = () =>
  navigator.permissions
    .query({ name: "captured-surface-control" as PermissionName })
    .then((p) => p.state)
    .catch(() => "prompt" as PermissionState);

/**
 * Scrolling a shared tab from the room: the wheel over your preview scrolls the tab itself.
 * Where the browser hasn't been allowed yet, forwardWheel needs a click (a user gesture) first:
 * "click" means one click on the preview turns it on. The preview can be swapped out as the stage
 * changes, so this keeps looking for the current one while you share.
 */
export function useSharedScroll(shared: Shared): ScrollState {
  const c = shared.controller;
  const can = !!c && shared.surface === "browser" && typeof c.forwardWheel === "function";
  const [state, setState] = useState<ScrollState>("off");
  useEffect(() => {
    if (!can || !c?.forwardWheel) return setState("off");
    let el: HTMLVideoElement | null = null;
    let arm: (() => void) | null = null;
    const disarm = () => {
      if (el && arm) el.removeEventListener("pointerdown", arm);
      arm = null;
    };
    const attach = (next: HTMLVideoElement) => {
      disarm();
      el = next;
      c.forwardWheel!(next)
        .then(() => el === next && setState("on"))
        .catch(async () => {
          if (el !== next) return;
          // Blocked for this site: a click can't change that, only the site's settings can.
          if ((await cscPermission()) === "denied") return el === next && setState("blocked");
          // Not allowed without a gesture yet: the next click on the preview asks again.
          setState("click");
          arm = () => {
            disarm();
            void c.forwardWheel!(next)
              .then(() => el === next && setState("on"))
              .catch(async () => el === next && setState((await cscPermission()) === "denied" ? "blocked" : "click"));
          };
          next.addEventListener("pointerdown", arm);
        });
    };
    const look = () => {
      const next = selfPreview();
      if (next && next !== el) attach(next);
    };
    look();
    const id = window.setInterval(look, 1000);
    return () => {
      window.clearInterval(id);
      disarm();
      void c.forwardWheel?.(null).catch(() => {});
      setState("off");
    };
  }, [c, can]);
  return state;
}
