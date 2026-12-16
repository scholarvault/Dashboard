/**
 * "Ask AI about this" (13 Dec 2026): a widget hands its title and what it shows to the assistant.
 * Desktop (768 px and up): the board's right-side assistant opens with the widget attached.
 * Phones: the dock's Ask sheet opens, about that widget; sending hands the question to Ask AI, which picks the
 * widget's text up from here as an attachment. Nothing is sent until the person presses send (a turn costs a credit).
 */
import { useSyncExternalStore } from "react";

export type AskAbout = { title: string; context: string; at: number; target: "panel" | "dock" };

let current: AskAbout | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Open the assistant about one widget. `context` is the widget's visible text (trimmed to keep a turn cheap). */
export function askAbout(title: string, context: string) {
  const wide = typeof window !== "undefined" && window.matchMedia("(min-width: 768px)").matches;
  const text = context.replace(/\s+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 4000);
  current = { title, context: text, at: Date.now(), target: wide ? "panel" : "dock" };
  emit();
}

export function useAskAbout(): AskAbout | null {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => current,
    () => null,
  );
}

/** Ask AI reads the hand-over once, then it's gone. */
export function takeAskAbout(): AskAbout | null {
  const x = current;
  current = null;
  emit();
  return x;
}

export const clearAskAbout = () => {
  current = null;
  emit();
};

/** The starter question for a widget. */
export const aboutQuestion = (title: string) => `What does "${title}" tell me, and what should I do next?`;
