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
 *   chime     a notification for you          (bencho "Chime"; sleigh bells at Christmas, a sparkle at New Year)
 *   sent      something went to the other side
 *   error     something didn't work
 *   gift      the festival gift rises and shakes (a little bell shimmer)
 *   unwrap    the lid pops and today's day is ticked (a pop, then a bright two-note)
 */
import { useSyncExternalStore } from "react";
import { audio, playSound } from "@/components/hairline/ui-sounds";

export type Cue = "paid" | "copied" | "card" | "chime" | "sent" | "error" | "gift" | "unwrap";
const KEY = "sv:sounds";
const listeners = new Set<() => void>();

export const soundsOn = () => typeof localStorage !== "undefined" && localStorage.getItem(KEY) !== "off";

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
    () => true,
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
    case "gift":
      return notes(CHIMES.gift);
    case "unwrap":
      playSound("pop", 0.55);
      return setTimeout(() => notes(CHIMES.unwrap), 120);
  }
}

/**
 * The season now, as the app last heard it (17 Dec 2026): the festival the calendar sent (festival-calendar.ts keeps
 * it on the device), unless decorations are off. Christmas rings sleigh bells, New Year a rising sparkle; any other
 * time the usual two notes.
 */
function season(): "christmas" | "newyear" | null {
  try {
    if (localStorage.getItem("sv:festive") === "off") return null;
    const f = JSON.parse(localStorage.getItem("sv:festival-last") ?? "null")?.festival as { theme?: string; starts_on?: string; ends_on?: string } | null;
    const today = new Date().toISOString().slice(0, 10);
    if (!f || !f.starts_on || !f.ends_on || f.starts_on > today || today > f.ends_on) return null;
    return f.theme === "snow" ? "christmas" : f.theme === "confetti" ? "newyear" : null;
  } catch {
    return null;
  }
}

/** The notes of each chime: frequency, when, loudness, how long it rings. */
const CHIMES: Record<"normal" | "christmas" | "newyear" | "gift" | "unwrap", [number, number, number, number][]> = {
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
  // Sleigh bells: a quick shimmer of high bells, then the first notes of a carol-like fall (E E E).
  christmas: [
    [2637, 0, 0.05, 0.25],
    [3136, 0.04, 0.045, 0.25],
    [2637, 0.08, 0.04, 0.25],
    [1318.5, 0.16, 0.14, 0.7],
    [1318.5, 0.36, 0.12, 0.7],
    [1318.5, 0.62, 0.14, 1.1],
  ],
  // New Year: a rising sparkle.
  newyear: [
    [1046.5, 0, 0.1, 0.5],
    [1318.5, 0.07, 0.1, 0.5],
    [1568, 0.14, 0.1, 0.5],
    [2093, 0.21, 0.12, 0.9],
  ],
};

function chime() {
  notes(CHIMES[season() ?? "normal"]);
}

function notes(list: [number, number, number, number][]) {
  // The shared, already unlocked context (ui-sounds.ts): a second one would start locked on an iPhone.
  const ctx = audio();
  if (!ctx) return;
  const t = ctx.currentTime + 0.01;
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
