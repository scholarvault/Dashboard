/**
 * Interface sounds: on unless the person turns them off in Settings (17 Dec 2026, the founder's call; they were
 * opt-in before), and never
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
 *   gift      the festival gift rises and shakes (a little bell shimmer)
 *   unwrap    the lid pops and today's day is ticked (a pop, then a bright two-note)
 */
import { useSyncExternalStore } from "react";
import { playHoliday } from "@/components/hairline/holiday-music";
import { audio, playSound, soundEnabled, stopSounds, whenAudible } from "@/components/hairline/ui-sounds";

export type Cue = "christmas" | "paid" | "copied" | "card" | "chime" | "sent" | "error" | "gift" | "unwrap";
const KEY = "sv:sounds";
const listeners = new Set<() => void>();

export const soundsOn = soundEnabled;

export function setSounds(on: boolean) {
  if (!on) stopSounds();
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
    () => true,
  );
  return [on, setSounds];
}

/** Plays a cue if sounds are on. `force` plays it anyway (the Settings preview). */
export function cue(name: Cue, force = false) {
  if (!force && !soundsOn()) return;
  switch (name) {
    case "christmas":
      return whenAudible(audio(), ctx => playHoliday(ctx, "christmas"));
    case "paid":
      return playSound("success", 0.55, force);
    case "copied":
      return playSound("tick", 0.5, force);
    case "card":
      playSound("drop", 0.5, force);
      return playSound("unfold", 0.35, force, 0.09);
    case "sent":
      return playSound("pop", 0.5, force);
    case "error":
      return playSound("error", 0.45, force);
    case "chime":
      return notes(CHIMES.normal);
    case "gift":
      return notes(CHIMES.gift);
    case "unwrap":
      playSound("pop", 0.55, force);
      return notes(CHIMES.unwrap, 0.12);
  }
}

/** The notes of each chime: frequency, when, loudness, how long it rings. */
const CHIMES: Record<"normal" | "gift" | "unwrap", [number, number, number, number][]> = {
  // The festival gift (17 Dec 2026): bells shimmering as the box shakes, then a bright opening.
  gift: [
    [2349, 0, 0.04, 0.2],
    [2637, 0.06, 0.04, 0.2],
    [2349, 0.12, 0.04, 0.2],
    [2637, 0.18, 0.04, 0.2],
    [3136, 0.26, 0.05, 0.4],
  ],
  unwrap: [
    [1318.5, 0, 0.12, 0.5],
    [1975.5, 0.09, 0.12, 0.9],
  ],
  normal: [
    [1046.5, 0, 0.16, 0.9],
    [1568, 0.11, 0.12, 0.9],
  ],
};

function notes(list: [number, number, number, number][], delay = 0) {
  whenAudible(audio(), ctx => playNotes(ctx, list, delay));
}

function playNotes(ctx: AudioContext, list: [number, number, number, number][], delay: number) {
  const t = ctx.currentTime + 0.01 + delay;
  for (const [freq, at, level, ring] of list) {
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t + at);
    gain.gain.exponentialRampToValueAtTime(level, t + at + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + at + ring);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t + at);
    osc.stop(t + at + ring + 0.05);
  }
}
