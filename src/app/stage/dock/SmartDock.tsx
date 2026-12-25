/**
 * The phone dock, smart: few buttons at rest, and the right one appears when it's needed.
 *
 * At rest the phone dock holds what you use every minute (mic, camera, react, More, Leave, and
 * the crown for hosts). Between camera and react are up to two smart slots, filled by what is
 * happening now, most urgent first:
 *   1. Present  while you present a file (so the page sheet is one tap away)
 *   2. Chat     when a message comes in, for 12 seconds (and while chat is open)
 *   3. Poll     when a new poll starts, until you open it or vote (and while polls are open)
 *   4. Recent   the last thing you opened from More (Present, Polls, People), for this call
 * Each slides in and out with a spring. Above the dock, a live island previews what just
 * happened ("Priya: can you go back a slide?", "New poll: …"): tap it to open, or it tucks itself
 * away into its slot after a few seconds. More gets a dot while anything unread is inside it.
 * Laptops keep the full dock; this is for phones only (StageRoom renders it below 640 px).
 */
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { useRealtimeKitClient } from "@cloudflare/realtimekit-react";
import { ChartColumn, FileUp, MessageCircle, Users, X } from "lucide-react";
import { cn } from "@/lib/utils";

type Meeting = NonNullable<ReturnType<typeof useRealtimeKitClient>[0]>;

export type Slot = "present" | "chat" | "polls" | "people";
type Island = { id: string; kind: "chat" | "polls"; who: string; text: string };

const CHAT_HOLD = 12_000;
const POLL_HOLD = 45_000;
const ISLAND_HOLD = 5_000;
const RECENT_KEY = "sv:dock-recent";
export const PRESENT_HOLD = 120_000;

/** Start the two-minute grace period only when an actual file presentation ends.
 * A new presentation cancels the previous expiry. No saved timestamps leak across rooms. */
export function usePresentDockRetention(active: boolean, allowed: boolean) {
  const [held,setHeld]=useState(false);
  const wasActive=useRef(false);
  useEffect(()=>{
    if (!allowed) { wasActive.current=false;setHeld(false);return; }
    if (active) { wasActive.current=true;setHeld(true);return; }
    if(!wasActive.current) return;
    wasActive.current=false;
    const timeout=window.setTimeout(()=>setHeld(false),PRESENT_HOLD);
    return()=>window.clearTimeout(timeout);
  },[active,allowed]);
  return allowed&&(active||held);
}

/**
 * What is happening that deserves a button: unread chat, a new poll, and the island's preview.
 * open says which side panel is showing, so what you're already looking at doesn't call for you.
 */
export function useDockSignals(meeting: Meeting, open: { chat: boolean; polls: boolean }, chatAllowed: boolean) {
  const [unread, setUnread] = useState(0);
  const [chatHot, setChatHot] = useState(false);
  const [pollHot, setPollHot] = useState(false);
  const [island, setIsland] = useState<Island | null>(null);
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const later = (key: string, ms: number, f: () => void) => {
    clearTimeout(timers.current[key]);
    timers.current[key] = setTimeout(f, ms);
  };
  const openRef = useRef(open);
  openRef.current = open;

  useEffect(() => {
    const t = timers.current;
    return () => Object.values(t).forEach(clearTimeout);
  }, []);

  // Seen: opening the panel clears what it holds.
  useEffect(() => {
    if (open.chat) {
      setUnread(0);
      setIsland((i) => (i?.kind === "chat" ? null : i));
    }
    if (open.polls) {
      setPollHot(false);
      setIsland((i) => (i?.kind === "polls" ? null : i));
    }
  }, [open.chat, open.polls]);

  useEffect(() => {
    const heard = ({ action, message }: { action: string; message: { id: string; userId: string; displayName: string; type: string; message?: string } }) => {
      if (action !== "add" || message.userId === meeting.self.userId || openRef.current.chat || !chatAllowed) return;
      setUnread((n) => n + 1);
      setChatHot(true);
      later("chat", CHAT_HOLD, () => setChatHot(false));
      const text = message.type === "text" ? (message.message ?? "") : message.type === "image" ? "Sent a photo" : "Sent a file";
      setIsland({ id: message.id, kind: "chat", who: message.displayName.split(/\s+/)[0] || "Someone", text });
      later("island", ISLAND_HOLD, () => setIsland(null));
    };
    const polled = ({ polls, newPoll }: { polls: { id: string; question: string; createdBy: string; createdByUserId: string; voted: string[] }[]; newPoll: boolean }) => {
      const mine = (p: { voted: string[] }) => p.voted.includes(meeting.self.userId) || p.voted.includes(meeting.self.id);
      if (newPoll) {
        const p = polls[polls.length - 1];
        if (!p || p.createdByUserId === meeting.self.userId || openRef.current.polls) return;
        setPollHot(true);
        later("poll", POLL_HOLD, () => setPollHot(false));
        setIsland({ id: p.id, kind: "polls", who: "New poll", text: p.question });
        later("island", ISLAND_HOLD + 1500, () => setIsland(null));
      } else if (polls.length && polls.every(mine)) {
        // Voted on everything: nothing left to call you for.
        setPollHot(false);
      }
    };
    meeting.chat?.on("chatUpdate", heard);
    meeting.polls?.on("pollsUpdate", polled as never);
    return () => {
      meeting.chat?.removeListener("chatUpdate", heard);
      meeting.polls?.removeListener("pollsUpdate", polled as never);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meeting, chatAllowed]);

  return { unread, chatHot, pollHot, island, dismiss: () => setIsland(null) };
}

export type DockSignals = ReturnType<typeof useDockSignals>;

/** Phone width (below Tailwind's sm, 640 px), where the smart dock and island take over. */
export function usePhone() {
  const q = "(max-width: 639px)";
  const [on, setOn] = useState(() => typeof matchMedia !== "undefined" && matchMedia(q).matches);
  useEffect(() => {
    const m = matchMedia(q);
    const sync = () => setOn(m.matches);
    m.addEventListener("change", sync);
    return () => m.removeEventListener("change", sync);
  }, []);
  return on;
}

/** On phones the island tells you about chat and polls, so the kit's own pop-ups for them stay quiet. */
export const PHONE_NOTIFICATIONS = { config: { notifications: { chat_new_message: false, polls_new_poll: false } } };

/** The last thing opened from More, kept for this call (this tab) so it's one tap next time. */
export function useRecentSlot() {
  const [recent, setRecent] = useState<Slot | null>(() => {
    try {
      const stored=sessionStorage.getItem(RECENT_KEY) as Slot | null;
      return stored==="present"?null:stored;
    } catch {
      return null;
    }
  });
  const remember = (s: Slot) => {
    if(s==="present")return;
    setRecent(s);
    try {
      sessionStorage.setItem(RECENT_KEY, s);
    } catch {
      /* private mode: remembered until the page closes */
    }
  };
  return [recent, remember] as const;
}

const SLOT: Record<Slot, { icon: typeof MessageCircle; label: string }> = {
  present: { icon: FileUp, label: "Present a file" },
  chat: { icon: MessageCircle, label: "Chat" },
  polls: { icon: ChartColumn, label: "Polls" },
  people: { icon: Users, label: "People" },
};

/** Which slots show now: most urgent first, two at most. */
export function pickSlots(s: { presenting: boolean; chat: boolean; polls: boolean; recent: Slot | null; canPresent: boolean }): Slot[] {
  const out: Slot[] = [];
  if (s.presenting && s.canPresent) out.push("present");
  if (s.chat) out.push("chat");
  if (s.polls) out.push("polls");
  if (s.recent && s.recent !== "present" && !out.includes(s.recent)) out.push(s.recent);
  return out.slice(0, 2);
}

/** The smart slots, sliding in and out of the dock. */
export function SmartSlots({ slots, active, badge, onOpen, btn }: { slots: Slot[]; active: Partial<Record<Slot, boolean>>; badge: Partial<Record<Slot, number | boolean>>; onOpen: (s: Slot) => void; btn: string }) {
  const still = useReducedMotion();
  return (
    <AnimatePresence initial={false} mode="popLayout">
      {slots.map((s) => {
        const { icon: Icon, label } = SLOT[s];
        const b = badge[s];
        return (
          <motion.span
            key={s}
            layout
            initial={still ? false : { opacity: 0, scale: 0.4, width: 0 }}
            animate={{ opacity: 1, scale: 1, width: "auto" }}
            exit={still ? { opacity: 0 } : { opacity: 0, scale: 0.4, width: 0 }}
            transition={{ type: "spring", stiffness: 520, damping: 34 }}
            className="flex shrink-0"
          >
            <button type="button" aria-label={typeof b === "number" && b > 0 ? `${label}, ${b} new` : label} aria-pressed={!!active[s]} onClick={() => onOpen(s)} className={cn("relative", btn, active[s] && (s === "present" ? "bg-[#6CC08F]/20 text-[#9BD8B3]" : "bg-white/15"))}>
              <Icon className="size-[18px]" />
              {b ? (
                <span className="absolute right-0.5 top-0.5 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-[#E0A145] px-0.5 text-[9px] font-semibold text-[#151412]">{typeof b === "number" ? (b > 9 ? "9+" : b) : ""}</span>
              ) : null}
            </button>
          </motion.span>
        );
      })}
    </AnimatePresence>
  );
}

/** The live island: a glass pill above the dock with what just happened. Tap to open it. */
export function LiveIsland({ island, onOpen, onDismiss }: { island: Island | null; onOpen: (k: "chat" | "polls") => void; onDismiss: () => void }) {
  const still = useReducedMotion();
  return (
    <div className="pointer-events-none flex w-full justify-center px-2 empty:hidden" aria-live="polite">
      <AnimatePresence>
        {island && (
          <motion.div
            key={island.id}
            initial={still ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.85 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            // Tucks back down into the dock, where its slot is.
            exit={still ? { opacity: 0 } : { opacity: 0, y: 22, scale: 0.6 }}
            transition={{ type: "spring", stiffness: 420, damping: 30 }}
            className="pointer-events-auto flex max-w-full items-center gap-1 rounded-full border border-white/10 bg-[#1C1A17] p-1 pr-1 text-xs text-ink shadow-[0_12px_40px_-12px_rgb(0_0_0/0.8)]"
          >
            <button type="button" onClick={() => onOpen(island.kind)} className="flex min-w-0 items-center gap-2 rounded-full py-0.5 pl-0.5 pr-2 text-left">
              <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold", island.kind === "chat" ? "bg-[#3A3630] text-[#E0A145]" : "bg-[#E0A145] text-[#151412]")}>
                {island.kind === "chat" ? island.who.slice(0, 1).toUpperCase() : <ChartColumn className="size-3.5" />}
              </span>
              <span className="min-w-0 truncate">
                <span className="font-semibold">{island.who}</span>
                <span className="text-ink-2"> {island.kind === "chat" ? "· " : ": "}{island.text}</span>
              </span>
            </button>
            <button type="button" aria-label="Dismiss" onClick={onDismiss} className="grid size-6 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-white/10 hover:text-ink">
              <X className="size-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
