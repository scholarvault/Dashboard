import { useCallback, useSyncExternalStore } from "react";
import { useMe } from "./api";
import { useDemo } from "./demo";

export function useLocalScope() {
  const me = useMe();
  const [demo] = useDemo();
  return demo ? "demo" : (me.data?.userId ?? "preview");
}

// Separate from saved account layouts. Never publish personal reading history.
const fallback = new Map<string, string>();
const event = "sv:local-choice";
function subscribe(refresh: () => void) {
  window.addEventListener(event, refresh);
  window.addEventListener("storage", refresh);
  return () => {
    window.removeEventListener(event, refresh);
    window.removeEventListener("storage", refresh);
  };
}
export function useLocalChoice<T>(name: string, initial: T) {
  const scope = useLocalScope();
  const key = "sv:local:" + scope + ":" + name;
  const raw = useSyncExternalStore(subscribe, () => {
    try {
      return fallback.get(key) ?? localStorage.getItem(key);
    } catch {
      return fallback.get(key) ?? null;
    }
  });
  const save = useCallback(
    (value: T) => {
      const text = JSON.stringify(value);
      try {
        localStorage.setItem(key, text);
        fallback.delete(key);
      } catch {
        fallback.set(key, text);
      }
      window.dispatchEvent(new Event(event));
    },
    [key],
  );
  let value = initial;
  if (raw)
    try {
      value = JSON.parse(raw) as T;
    } catch {
      /* use default */
    }
  return [value, save] as const;
}
