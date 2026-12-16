/**
 * Permissions and arrivals (16 Dec 2026).
 *   Permissions: notifications, microphone (voice questions) and camera (the Virtual Stage), each with its state and
 *   a way to ask, for Settings → Install and permissions.
 *   A new notification arriving: a soft sound (on by default in the installed app, off in a browser tab, a switch in
 *   Settings), a haptic, the unread count on the app icon, and a system notification only when the app isn't on
 *   screen (so nothing doubles up while you're looking at it).
 */
import { useEffect, useState } from "react";
import { cue } from "@/app/flow/sound";
import { haptic } from "@/lib/haptics";
import { getInstall, setBadge } from "./pwa";

export type PermState = "granted" | "denied" | "prompt" | "unsupported";
export type PermName = "notifications" | "microphone" | "camera";

async function query(name: PermName): Promise<PermState> {
  if (name === "notifications") {
    if (typeof Notification === "undefined") return "unsupported";
    return Notification.permission === "default" ? "prompt" : (Notification.permission as PermState);
  }
  if (!navigator.mediaDevices?.getUserMedia) return "unsupported";
  try {
    const r = await navigator.permissions.query({ name: name as PermissionName });
    return r.state as PermState;
  } catch {
    return "prompt"; // Safari doesn't answer for camera/microphone until asked
  }
}

export function usePermissions(): Record<PermName, PermState> & { refresh: () => void } {
  const [s, set] = useState<Record<PermName, PermState>>({ notifications: "prompt", microphone: "prompt", camera: "prompt" });
  const refresh = () => void Promise.all((["notifications", "microphone", "camera"] as PermName[]).map(query)).then(([notifications, microphone, camera]) => set({ notifications, microphone, camera }));
  useEffect(refresh, []);
  return { ...s, refresh };
}

/** Ask for notifications; when allowed, show a first one so the person sees what they'll look like. */
export async function askNotifications(token?: string | null): Promise<PermState> {
  if (typeof Notification === "undefined") return "unsupported";
  const r = await Notification.requestPermission();
  if (r === "granted") {
    void showSystem("Alerts are on", "You'll hear from ScholarVault when something needs you.", "/research/inbox");
    void subscribePush(token);
  }
  return r === "default" ? "prompt" : (r as PermState);
}

/* ── push: alerts with the app closed ───────────────────── */
function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(s.length));
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export type PushState = "on" | "off" | "unsupported" | "needs-install";

/** Whether this device gets pushes. iPhone and iPad only once installed to the Home Screen (iOS 16.4+). */
export async function pushState(): Promise<PushState> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return getInstall().os === "ios" && !getInstall().installed ? "needs-install" : "unsupported";
  const reg = await navigator.serviceWorker.getRegistration().catch(() => undefined);
  const sub = await reg?.pushManager.getSubscription().catch(() => null);
  return sub ? "on" : "off";
}

/**
 * Subscribes this device and tells the server (POST /api/push/subscribe). Needs the service worker, so only in
 * the built app; quietly does nothing where push isn't available. `token` is the signed-in token when Clerk is on.
 */
export async function subscribePush(token?: string | null): Promise<boolean> {
  try {
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return false;
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return false;
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return false;
    const headers: Record<string, string> = { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) };
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const k = (await fetch("/api/push/key").then((r) => (r.ok ? r.json() : null)).catch(() => null)) as { key?: string } | null;
      if (!k?.key) return false;
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(k.key) });
    }
    const j = sub.toJSON();
    const r = await fetch("/api/push/subscribe", { method: "POST", headers, body: JSON.stringify({ endpoint: j.endpoint, keys: j.keys, platform: getInstall().os }) });
    window.dispatchEvent(new Event("sv:push-changed"));
    return r.ok;
  } catch {
    return false;
  }
}

/** Sends a test push to this account's devices. */
export async function testPush(token?: string | null): Promise<{ ok: boolean; message: string }> {
  const r = await fetch("/api/push/test", { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {} }).catch(() => null);
  const j = (await r?.json().catch(() => ({}))) as { sent?: number; error?: string };
  return r?.ok ? { ok: true, message: `Sent to ${j.sent} device${j.sent === 1 ? "" : "s"}` } : { ok: false, message: j.error ?? "It didn't send." };
}

/** Ask for the microphone or camera, then let go of it at once. */
export async function askDevice(kind: "microphone" | "camera"): Promise<PermState> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia(kind === "microphone" ? { audio: true } : { video: true });
    stream.getTracks().forEach((t) => t.stop());
    return "granted";
  } catch {
    return "denied";
  }
}

async function showSystem(title: string, body: string, url: string) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const reg = await navigator.serviceWorker?.getRegistration?.().catch(() => undefined);
  if (reg) await reg.showNotification(title, { body, icon: "/icons/icon-192.png", badge: "/icons/favicon-48.png", data: { url } }).catch(() => {});
  else new Notification(title, { body, icon: "/icons/icon-192.png" });
}

/* ── notification sound: its own switch ─────────────────── */
const SOUND_KEY = "sv:notify-sound";
/** On by default in the installed app, off in a browser tab, until the person chooses. */
export function notifySoundOn(): boolean {
  try {
    const v = localStorage.getItem(SOUND_KEY);
    if (v) return v === "on";
  } catch {
    /* private mode */
  }
  return getInstall().installed;
}
export function setNotifySound(on: boolean) {
  try {
    localStorage.setItem(SOUND_KEY, on ? "on" : "off");
  } catch {
    /* private mode */
  }
}

/**
 * Something new arrived (called by the notification bell with how many are unread now and the newest one).
 * Sound and haptic once per arrival; the badge always; a system notification only when the app is in the background.
 */
export function onArrival(unread: number, newest?: { title: string; body?: string; url?: string }) {
  setBadge(unread);
  if (!newest) return;
  if (notifySoundOn()) cue("chime", true);
  haptic("success");
  if (document.visibilityState !== "visible") void showSystem(newest.title, newest.body ?? "", newest.url ?? "/research/inbox");
}
