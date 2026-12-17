/**
 * Text you were typing, kept (17 Dec 2026). A long box (the Ask AI composer, an abstract to polish, references to
 * audit, a manuscript paste, a message to authors) keeps what you typed on this device, per account, so leaving the
 * page, a reload, a release or the phone closing the app doesn't lose it. Cleared when the thing is sent or done,
 * and forgotten after 14 days. Nothing is kept with Demo data on, and nothing leaves the device.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useMe } from "@/app/api";
import { useDemo } from "@/app/demo";

const TTL = 14 * 86_400_000;
const PREFIX = "sv:kept:";

function read(k: string): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(k) ?? "null") as { t: string; at: number } | null;
    if (!v) return null;
    if (Date.now() - v.at > TTL) {
      localStorage.removeItem(k);
      return null;
    }
    return v.t;
  } catch {
    return null;
  }
}

/** Old kept text from any account, past its 14 days: swept once per load. */
let swept = false;
function sweep() {
  if (swept) return;
  swept = true;
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith(PREFIX)) read(k);
    }
  } catch {
    /* private mode */
  }
}

/** Like useState for a text box, but kept. `clear()` forgets it (after sending). */
export function useKeptText(name: string, initial = ""): [string, (v: string | ((prev: string) => string)) => void, () => void] {
  const [demo] = useDemo();
  const user = useMe().data?.userId;
  const k = !demo && user ? `${PREFIX}${user}:${name}` : null;
  const [value, setValue] = useState(() => (k ? (read(k) ?? initial) : initial));
  // The account answers after the first render: pick up the kept text then, once, unless typing has started.
  const typed = useRef(false);
  const loaded = useRef<string | null>(k);
  useEffect(() => {
    sweep();
    if (!k || loaded.current === k) return;
    loaded.current = k;
    const v = read(k);
    if (v != null && !typed.current) setValue(v);
  }, [k]);
  const set = useCallback(
    (v: string | ((prev: string) => string)) => {
      typed.current = true;
      setValue((prev) => {
        const next = typeof v === "function" ? v(prev) : v;
        if (k) {
          try {
            if (next.trim() && next !== initial) localStorage.setItem(k, JSON.stringify({ t: next, at: Date.now() }));
            else localStorage.removeItem(k);
          } catch {
            /* private mode or full */
          }
        }
        return next;
      });
    },
    [k, initial],
  );
  const clear = useCallback(() => {
    if (k) {
      try {
        localStorage.removeItem(k);
      } catch {
        /* private mode */
      }
    }
  }, [k]);
  return [value, set, clear];
}
