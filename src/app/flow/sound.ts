/**
 * Interface sounds: off until the person turns them on in Settings, and never
 * the only sign that something happened. Each cue maps a moment to a short
 * sound in the spirit of bencho.dev/sounds, made with Hairline's synth
 * (ui-sounds) plus a soft two-note chime for notifications, so there are no
 * audio files to load or license.
 *
 *   paid      a payment went through          (bencho "Paid")
 *   copied    a link or number was copied     (bencho "Copied")
 *   card      a certificate arrives           (bencho "Card place")
 *   chime     a notification for you          (bencho "Chime")
 *   sent      something went to the other side
 *   error     something didn't work
 */
import { useSyncExternalStore } from "react";
import { playSound } from "@/components/hairline/ui-sounds";

export type Cue = "paid" | "copied" | "card" | "chime" | "sent" | "error";
const KEY = "sv:sounds";
const listeners = new Set<() => void>();

export const soundsOn = () => typeof localStorage !== "undefined" && localStorage.getItem(KEY) === "on";

export function setSounds(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}

export function useSounds(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      const storage = (e: StorageEvent) => e.key === KEY && l();
      window.addEventListener("storage", storage);
      return () => {
        listeners.delete(l);
        window.removeEventListener("storage", storage);
      };
    },
    soundsOn,
    () => false,
  );
  return [on, setSounds];
}

/** Plays a cue if sounds are on. `force` plays it anyway (the Settings preview). */
export function cue(name: Cue, force = false) {
  if (!force && !soundsOn()) return;
  switch (name) {
    case "paid":
      return playSound("success", 0.55);
    case "copied":
      return playSound("tick", 0.5);
    case "card":
      playSound("drop", 0.5);
      return setTimeout(() => playSound("unfold", 0.35), 90);
    case "sent":
      return playSound("pop", 0.5);
    case "error":
      return playSound("error", 0.45);
    case "chime":
      return chime();
  }
}

let ctx: AudioContext | null = null;
function chime() {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  ctx ??= new Ctx();
  if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  const t = ctx.currentTime + 0.01;
  // Two soft bell partials, a fifth apart, the second a beat later.
  for (const [freq, at, level] of [
    [1046.5, 0, 0.16],
    [1568, 0.11, 0.12],
  ] as const) {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t + at);
    gain.gain.exponentialRampToValueAtTime(level, t + at + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.9);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t + at);
    osc.stop(t + at + 0.95);
  }
}
