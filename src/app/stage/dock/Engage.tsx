/**
 * Raise hand and reactions. Wide screens: a hand button of its own and a
 * reactions tray. Phones: one button whose tray holds both.
 *
 *  - Hands live in the room's synced store (HostPanel.useStageStore), one key
 *    per person ("hand:<userId>"), so they survive a refresh, late joiners see
 *    them, and hosts answer them in order (and can lower them all).
 *  - Reactions are a broadcast ("sv-react"): they float up over the video for
 *    a few seconds and are not kept. Sending is limited to one every 700 ms.
 *
 * Built on RealtimeKit's store and broadcast rather than
 * @cloudflare/realtimekit-ui-addons, whose hand-raise plugs into the kit's
 * all-in-one meeting UI, not a room composed like ours.
 */
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Hand, SmilePlus, X } from "lucide-react";
import type { useRealtimeKitClient } from "@cloudflare/realtimekit-react";
import { Popover, PopoverPopup, PopoverTrigger } from "@/components/ui/popover";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import type { Hand as RaisedHand, StageStore } from "../host/HostPanel";

type Meeting = NonNullable<ReturnType<typeof useRealtimeKitClient>[0]>;

export const REACTIONS = [
  { emoji: "👏", label: "Applause" },
  { emoji: "👍", label: "Agree" },
  { emoji: "❤️", label: "Love it" },
  { emoji: "😂", label: "Laugh" },
  { emoji: "🎉", label: "Celebrate" },
  { emoji: "🤔", label: "Thinking" },
] as const;

type Floating = { id: number; emoji: string; name: string; x: number };

/** Reactions from everyone (and our own), each shown for a few seconds. */
export function useReactions(meeting: Meeting) {
  const [items, setItems] = useState<Floating[]>([]);
  const next = useRef(0);
  const last = useRef(0);
  const show = (emoji: string, name: string) => {
    const id = next.current++;
    setItems((list) => [...list.slice(-11), { id, emoji, name, x: Math.random() * 56 }]);
    setTimeout(() => setItems((list) => list.filter((f) => f.id !== id)), 3200);
  };
  useEffect(() => {
    const heard = ({ type, payload, peerId }: { type: string; payload: Record<string, unknown>; peerId?: string }) => {
      // The broadcast comes back to the sender too; ours is already showing as "You".
      if (type !== "sv-react" || peerId === meeting.self.id || !REACTIONS.some((r) => r.emoji === payload.emoji)) return;
      show(String(payload.emoji), String(payload.name ?? "Someone").slice(0, 40));
    };
    meeting.participants.on("broadcastedMessage", heard);
    return () => void meeting.participants.removeListener("broadcastedMessage", heard);
  }, [meeting]);
  const send = (emoji: string) => {
    const now = Date.now();
    if (now - last.current < 700) return;
    last.current = now;
    show(emoji, "You");
    void meeting.participants.broadcastMessage("sv-react", { emoji, name: meeting.self.name }).catch(() => {});
  };
  return { items, send };
}

/** Floating reactions, bottom left of the video, rising and fading. */
export function ReactionLayer({ items }: { items: Floating[] }) {
  const still = useReducedMotion();
  return (
    <div className="pointer-events-none absolute bottom-3 right-3 max-sm:bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-10 h-64 w-36 overflow-hidden" aria-live="polite">
      <AnimatePresence>
        {items.map((f) => (
          <motion.div
            key={f.id}
            initial={{ opacity: 0, y: 0, scale: 0.6 }}
            animate={still ? { opacity: [0, 1, 1, 0] } : { opacity: [0, 1, 1, 0], y: -200, scale: 1 }}
            transition={{ duration: 3, ease: "easeOut" }}
            className="absolute bottom-0 flex flex-col items-center gap-0.5"
            style={{ right: f.x }}
          >
            <span className="text-3xl leading-none drop-shadow">{f.emoji}</span>
            <span className="max-w-32 truncate whitespace-nowrap rounded-full bg-ink/80 px-1.5 py-0.5 text-[10px] font-medium text-paper">{f.name}</span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

/**
 * Who has a hand up, in order, over the top left of the video. Hosts (`onLower`) can lower
 * one hand from its pill, or every hand at once.
 */
export function HandsStrip({ hands, selfId, onLower }: { hands: RaisedHand[]; selfId: string; onLower?: (userIds: string[]) => void }) {
  if (!hands.length) return null;
  const shown = hands.slice(0, 3);
  return (
    <div className="absolute left-3 top-3 max-sm:top-[calc(3.75rem+env(safe-area-inset-top))] z-10 flex max-w-[calc(100%-1.5rem)] flex-wrap gap-1.5" role="group" aria-label={`${hands.length} ${hands.length === 1 ? "hand" : "hands"} up`}>
      {shown.map((h, i) => {
        const name = h.userId === selfId ? "You" : h.name;
        return (
          <span key={h.userId} className={cn("inline-flex h-7 items-center gap-1.5 rounded-full bg-surface/95 pl-1.5 text-xs font-medium text-ink shadow-float", onLower ? "pr-1" : "pr-2.5")}>
            <span className="grid size-5 place-items-center rounded-full bg-brand-wash text-brand-ink">
              <Hand className="size-3" />
            </span>
            <span className="max-w-32 truncate">{name}</span>
            {hands.length > 1 && <span className="font-mono text-[10px] text-ink-3">{i + 1}</span>}
            {onLower && (
              <button type="button" onClick={() => onLower([h.userId])} aria-label={`Lower ${h.userId === selfId ? "your" : `${h.name}'s`} hand`} title="Lower hand" className="grid size-5 place-items-center rounded-full text-ink-3 hover:bg-line hover:text-ink">
                <X className="size-3" />
              </button>
            )}
          </span>
        );
      })}
      {hands.length > 3 && <span className="inline-flex h-7 items-center rounded-full bg-surface/95 px-2.5 text-xs text-ink-2 shadow-float">+{hands.length - 3}</span>}
      {onLower && hands.length > 1 && (
        <button type="button" onClick={() => onLower(hands.map((h) => h.userId))} className="inline-flex h-7 items-center rounded-full border border-white/10 bg-[#151412]/80 px-2.5 text-xs font-medium text-ink backdrop-blur-xl hover:bg-white/10">
          Lower all
        </button>
      )}
    </div>
  );
}

/** When you last lowered your own hand: a hand that goes down without this was lowered by a host. */
let selfLoweredAt = 0;
export const loweredBySelf = () => Date.now() - selfLoweredAt < 3000;

/** Raise or lower your hand (the store keeps one key per person). */
function useHand(meeting: Meeting, stage: StageStore) {
  const key = `hand:${meeting.self.userId}`;
  const up = stage.hands.some((h) => h.userId === meeting.self.userId);
  const toggle = async () => {
    if (up) {
      selfLoweredAt = Date.now();
      await stage.del([key]);
    }
    else await stage.put(key, { userId: meeting.self.userId, name: meeting.self.name, at: Date.now() } satisfies RaisedHand);
    haptic(up ? "select" : "success");
  };
  return { up, toggle };
}

/** The hand on its own button (wide screens): one tap up, one tap down, lit while up. */
export function HandButton({ meeting, stage, className }: { meeting: Meeting; stage: StageStore; className?: string }) {
  const { up, toggle } = useHand(meeting, stage);
  return (
    <button
      type="button"
      disabled={!stage.ready}
      aria-pressed={up}
      aria-label={up ? "Lower your hand" : "Raise your hand"}
      title={up ? "Lower your hand" : "Raise your hand"}
      onClick={() => void toggle()}
      className={cn("grid h-9 w-9 place-items-center rounded-xl text-ink transition hover:bg-white/10 disabled:opacity-50 sm:h-10 sm:w-11", up && "bg-[#F1EDE5] text-[#151412] hover:bg-[#F1EDE5]", className)}
    >
      <Hand className="size-6" />
    </button>
  );
}

/**
 * Reactions. On phones the tray also holds Raise hand (the dock has no room for both);
 * on wider screens the hand has its own button and this is reactions only.
 */
export function ReactButton({ meeting, stage, onReact, container, withHand = false, className }: { meeting: Meeting; stage: StageStore; onReact?: (emoji: string) => void; container: React.RefObject<HTMLElement | null>; withHand?: boolean; className?: string }) {
  const [open, setOpen] = useState(false);
  const { up, toggle } = useHand(meeting, stage);
  const handUp = withHand && up;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={handUp ? "Hand raised. Reactions and hand" : withHand ? "Reactions and raise hand" : "Send a reaction"}
            title="Reactions"
            className={cn("relative grid h-9 w-9 place-items-center rounded-xl text-ink hover:bg-white/10 sm:h-10 sm:w-11", (open || handUp) && "bg-white/15", className)}
          />
        }
      >
        {handUp ? <Hand className="size-6 text-brand-ink" /> : <SmilePlus className="size-6" />}
      </PopoverTrigger>
      <PopoverPopup side="top" sideOffset={12} portalProps={{ container }} className="w-auto rounded-full border-white/15 bg-[#2E2B26] sm:bg-[#2E2B26]/95 p-1.5 shadow-[0_16px_48px_-12px_rgb(0_0_0/0.8)] sm:backdrop-blur-xl">
        <div className="flex items-center gap-1">
          {withHand && (
            <>
              <button
                type="button"
                disabled={!stage.ready}
                aria-pressed={up}
                aria-label={up ? "Lower your hand" : "Raise your hand"}
                onClick={() => void toggle().then(() => setOpen(false))}
                className={cn("grid size-9 place-items-center rounded-full disabled:opacity-50 sm:size-10", up ? "bg-[#F1EDE5] text-[#151412]" : "text-ink hover:bg-white/10")}
              >
                <Hand className="size-5" />
              </button>
              {onReact && <span className="mx-0.5 h-6 w-px bg-white/15" />}
            </>
          )}
          {onReact && (
            <div className="flex gap-0.5" role="group" aria-label="Reactions">
              {REACTIONS.map((r) => (
                <button key={r.emoji} type="button" aria-label={r.label} title={r.label} onClick={() => onReact(r.emoji)} className="grid size-9 place-items-center rounded-full text-xl transition sm:size-10 sm:text-2xl hover:-translate-y-0.5 hover:bg-white/10 active:scale-90">
                  {r.emoji}
                </button>
              ))}
            </div>
          )}
        </div>
      </PopoverPopup>
    </Popover>
  );
}
