/**
 * Meeting sounds for the Virtual Stage, made in the browser (Web Audio), so there are no files
 * to load or license. Soft, short, bell-like: a sine with a quiet inharmonic partial (a small
 * marimba or glass), a few milliseconds of attack and a natural decay. Rising phrases mean
 * something started or someone arrived; falling ones mean it stopped or they left.
 *
 *   admitted   you're in the room (after the green room, or once a host lets you in)
 *   joined     someone came in (quiet; not in big rooms, at most one every 3 s)
 *   left       someone went
 *   knock      someone is waiting to come in (hosts only)
 *   hand       a hand went up (hosts only)
 *   message    a chat message while the chat is closed
 *   shareOn    you started presenting
 *   shareOff   you stopped
 *   warn       one minute left on the timer
 *   timeUp     the timer ran out
 *   ended      the call ended for you
 *   recording  recording started (everyone hears it: people should know)
 *
 * On by default inside a call, as in any call app; the room's menu turns them off for this
 * browser. Separate from the app's interface sounds (Settings), which are on by default.
 * Never the only sign: each sound sits beside something you can see.
 */
import { TAP_EVENTS, whenAudible } from "@/components/hairline/ui-sounds";
import { useSyncExternalStore } from "react";

export type CallSound = "admitted" | "joined" | "left" | "knock" | "hand" | "message" | "shareOn" | "shareOff" | "warn" | "final" | "timeUp" | "ended" | "recording";

const KEY = "sv:call-sounds";
const listeners = new Set<() => void>();
const callSoundsOn = () => typeof localStorage === "undefined" || localStorage.getItem(KEY) !== "off";

export function useCallSounds(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    callSoundsOn,
    () => true,
  );
  const set = (next: boolean) => {
    try {
      localStorage.setItem(KEY, next ? "on" : "off");
    } catch {
      /* private mode: stays as it is */
    }
    listeners.forEach((l) => l());
    if (next) play("joined", true);
  };
  return [on, set];
}

let ctx: AudioContext | null = null;
function audio() {
  if (typeof window === "undefined") return null;
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  try {
    if (!ctx || ctx.state === "closed") ctx = new Ctx();
    if (ctx.state !== "running") void ctx.resume().catch(() => {});
    return ctx;
  } catch { return null; }
}

// Stage has a separate output device. Prime it in the room's first interaction.
if (typeof window !== "undefined") {
  const unlockRoom = () => {
    if (ctx?.state !== "running" && callSoundsOn() && (ctx || location.pathname.includes("stage"))) audio();
  };
  for (const event of TAP_EVENTS) window.addEventListener(event, unlockRoom, { capture: true, passive: true });
}

/** One bell note at `at` seconds from now. */
function bell(c: AudioContext, out: AudioNode, at: number, freq: number, { level = 0.22, decay = 0.9, bright = 0.18 } = {}) {
  const t = c.currentTime + 0.01 + at;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(level, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  g.connect(out);
  // Fundamental, plus a quiet partial at ~2.76x (a struck bar) that dies away faster.
  const f = c.createOscillator();
  f.type = "sine";
  f.frequency.value = freq;
  f.connect(g);
  const p = c.createOscillator();
  p.type = "sine";
  p.frequency.value = freq * 2.76;
  const pg = c.createGain();
  pg.gain.setValueAtTime(bright, t);
  pg.gain.exponentialRampToValueAtTime(0.0001, t + decay * 0.35);
  p.connect(pg).connect(g);
  for (const o of [f, p]) {
    o.start(t);
    o.stop(t + decay + 0.05);
  }
}

/** A soft knock: two muffled taps. */
function tap(c: AudioContext, out: AudioNode, at: number, level = 0.35) {
  const t = c.currentTime + 0.01 + at;
  const o = c.createOscillator();
  o.type = "triangle";
  o.frequency.setValueAtTime(240, t);
  o.frequency.exponentialRampToValueAtTime(120, t + 0.09);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(level, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + 0.15);
}

// Notes (Hz). A major pentatonic around C5 keeps any two sounds pleasant together.
const C5 = 523.25, D5 = 587.33, E5 = 659.25, G5 = 783.99, A5 = 880, C6 = 1046.5, E6 = 1318.5, G4 = 392, A4 = 440;

/** Plays a meeting sound if they are on. `force`: the menu's preview. */
export function play(name: CallSound, force = false) {
  if (!force && !callSoundsOn()) return;
  whenAudible(audio(), c => playInRoom(c, name));
}

function playInRoom(c: AudioContext, name: CallSound) {
  const out = c.createGain();
  out.gain.value = 0.7;
  out.connect(c.destination);
  switch (name) {
    case "admitted":
      bell(c, out, 0, C5);
      bell(c, out, 0.09, E5);
      bell(c, out, 0.18, G5);
      bell(c, out, 0.27, C6, { decay: 1.4 });
      break;
    case "joined":
      bell(c, out, 0, G5, { level: 0.13 });
      bell(c, out, 0.1, C6, { level: 0.13, decay: 1 });
      break;
    case "left":
      bell(c, out, 0, C6, { level: 0.11 });
      bell(c, out, 0.12, G5, { level: 0.11, decay: 1 });
      break;
    case "knock":
      tap(c, out, 0);
      tap(c, out, 0.16);
      bell(c, out, 0.38, E6, { level: 0.1, decay: 0.8 });
      break;
    case "hand":
      bell(c, out, 0, A5, { level: 0.16, decay: 0.6, bright: 0.3 });
      break;
    case "message":
      bell(c, out, 0, E6, { level: 0.08, decay: 0.35, bright: 0.25 });
      break;
    case "shareOn":
      bell(c, out, 0, D5, { level: 0.16 });
      bell(c, out, 0.08, A5, { level: 0.16, decay: 1 });
      break;
    case "shareOff":
      bell(c, out, 0, A5, { level: 0.14 });
      bell(c, out, 0.1, D5, { level: 0.14, decay: 1 });
      break;
    case "warn":
      bell(c, out, 0, E5, { level: 0.16 });
      bell(c, out, 0.22, E5, { level: 0.16, decay: 1 });
      break;
    case "final":
      // Ten seconds left: three quick, quiet ticks. Enough to glance up, not enough to startle.
      for (const at of [0, 0.16, 0.32]) bell(c, out, at, G5, { level: 0.1, decay: 0.25, bright: 0.35 });
      break;
    case "timeUp":
      bell(c, out, 0, C6);
      bell(c, out, 0.16, A5);
      bell(c, out, 0.32, E5);
      bell(c, out, 0.48, C5, { decay: 1.6 });
      break;
    case "ended":
      bell(c, out, 0, G5, { level: 0.18 });
      bell(c, out, 0.14, E5, { level: 0.18 });
      bell(c, out, 0.28, C5, { level: 0.18, decay: 1.2 });
      bell(c, out, 0.42, G4, { level: 0.14, decay: 1.6 });
      break;
    case "recording":
      bell(c, out, 0, A4, { level: 0.18, bright: 0.05 });
      bell(c, out, 0.18, A4, { level: 0.18, bright: 0.05, decay: 1 });
      break;
  }
  window.setTimeout(() => out.disconnect(), 2500);
  // Says which sound played, for anything that wants to follow along (the end-to-end test listens).
  window.dispatchEvent(new CustomEvent("sv:call-sound", { detail: name }));
}

/** Meeting sounds follow the speaker chosen in this room (with browser-supported routing). */
type RoutedContext = AudioContext & { setSinkId?: (id: string) => Promise<void>; sinkId?: string };
async function setContextOutput(c: RoutedContext, deviceId: string) {
  const id = deviceId === "default" ? "" : deviceId;
  if (!c.setSinkId) {
    if (id) throw new Error("This browser manages the speaker through system settings.");
    return;
  }
  if (c.sinkId !== id) await c.setSinkId(id);
}
export async function setSoundOutput(deviceId: string) {
  const c=audio() as RoutedContext|null;
  if (!c) throw new Error("Audio output is unavailable in this browser.");
  await setContextOutput(c,deviceId);
}

function withTimeout<T>(work: Promise<T>, milliseconds: number, message: string): Promise<T> {
  return new Promise((resolve,reject)=>{
    const timer=window.setTimeout(()=>reject(new Error(message)),milliseconds);
    work.then(value=>{window.clearTimeout(timer);resolve(value);},error=>{window.clearTimeout(timer);reject(error);});
  });
}

/** Explicit speaker test runs independently of notification preferences. A running
 * output clock confirms submission to the audio engine, not audibility at the ear. */
export async function testSpeaker(deviceId: string): Promise<void> {
  const c=audio() as RoutedContext|null;
  if(!c) throw new Error("Audio output is unavailable in this browser.");
  try {
    // Must be called in the click handler, before waiting for any other promise.
    if(c.state!=="running") await withTimeout(c.resume(),2500,"Audio playback could not start. Tap Test speaker again.");
    if(c.state!=="running") throw new Error("Audio playback is suspended. Check browser sound settings.");
    await withTimeout(setContextOutput(c,deviceId),2500,"Could not connect to the selected speaker.");
    if(c.state!=="running") await withTimeout(c.resume(),1500,"The selected speaker could not start.");
    if(c.state!=="running") throw new Error("The selected speaker is not playing audio.");
    const at=c.currentTime;
    playInRoom(c,"admitted");
    const deadline=performance.now()+1500;
    // Advancing time is observable in real WebAudio even when the physical output is muted.
    while(c.currentTime-at<0.35 && performance.now()<deadline) {
      await new Promise(resolve=>window.setTimeout(resolve,80));
      if(c.state!=="running") break;
    }
    if(c.state!=="running"||c.currentTime-at<0.35) throw new Error("The audio output is not advancing. Check the speaker, Bluetooth connection, and system sound.");
  }catch(e){
    if(e instanceof Error && (e.name==="NotAllowedError"||e.name==="NotFoundError"||e.name==="AbortError")) throw new Error("Could not use this speaker. Check the browser and system sound settings, then retry.");
    throw e;
  }
}
