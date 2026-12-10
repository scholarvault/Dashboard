/**
 * When the meeting sounds play (sounds.ts has what each one sounds like). One hook for the
 * live room: it listens to the call and to the room's store and plays the matching sound.
 * The kit's own notification sounds are muted (StageRoom), so nothing plays twice.
 */
import { useEffect, useRef } from "react";
import type { useRealtimeKitClient } from "@cloudflare/realtimekit-react";
import { sendNotification } from "@cloudflare/realtimekit-react-ui";
import type { StageStore } from "../host/HostPanel";
import { loweredBySelf } from "../dock/Engage";
import { play } from "./sounds";

type Meeting = NonNullable<ReturnType<typeof useRealtimeKitClient>[0]>;

/** Lucide's hand, as the kit's notifications take an SVG string. */
const HAND_ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2"/><path d="M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2"/><path d="M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/></svg>';

/** Rooms bigger than this stay quiet when people come and go: a conference isn't a doorbell. */
const QUIET_ABOVE = 12;

export function useMeetingCues({ meeting, stage, waiting, canHost, chatOpen }: { meeting: Meeting; stage: StageStore; waiting: number; canHost: boolean; chatOpen: boolean }) {
  // You're in.
  useEffect(() => play("admitted"), []);

  // People coming and going. Not in the first moments (the people already here arrive as
  // "joined" events), at most one every 3 s, and not in big rooms.
  useEffect(() => {
    const since = Date.now();
    let last = 0;
    const map = meeting.participants.joined as unknown as { on(e: string, f: () => void): void; removeListener(e: string, f: () => void): void };
    const cue = (name: "joined" | "left") => () => {
      const now = Date.now();
      if (now - since < 2500 || now - last < 3000 || meeting.participants.joined.size > QUIET_ABOVE) return;
      last = now;
      play(name);
    };
    const joined = cue("joined");
    const left = cue("left");
    map.on("participantJoined", joined);
    map.on("participantLeft", left);
    return () => {
      map.removeListener("participantJoined", joined);
      map.removeListener("participantLeft", left);
    };
  }, [meeting]);

  // Hosts: a knock when someone starts waiting, a ping when a hand goes up (not your own).
  const seenWaiting = useRef(waiting);
  useEffect(() => {
    if (canHost && waiting > seenWaiting.current) play("knock");
    seenWaiting.current = waiting;
  }, [waiting, canHost]);
  // Hosts also get a notice per new hand, with Lower right on it.
  const others = stage.hands.filter((h) => h.userId !== meeting.self.userId);
  const seenHands = useRef(new Set(others.map((h) => h.userId)));
  const del = useRef(stage.del);
  del.current = stage.del;
  const handKey = others.map((h) => h.userId).join(",");
  useEffect(() => {
    const fresh = others.filter((h) => !seenHands.current.has(h.userId));
    seenHands.current = new Set(others.map((h) => h.userId));
    if (!canHost || !fresh.length) return;
    play("hand");
    for (const h of fresh)
      sendNotification(
        { id: `hand-${h.userId}-${h.at}`, message: `${h.name.slice(0, 40)} raised a hand`, icon: HAND_ICON, duration: 8000, button: { text: "Lower", variant: "secondary", onClick: () => void del.current([`hand:${h.userId}`]) } },
        undefined,
        meeting as never,
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- handKey stands for the list
  }, [handKey, canHost]);

  // Your own hand going down when you didn't lower it: a host did.
  const mine = stage.hands.some((h) => h.userId === meeting.self.userId);
  const wasUp = useRef(mine);
  useEffect(() => {
    if (wasUp.current && !mine && !loweredBySelf()) sendNotification({ id: `lowered-${Date.now()}`, message: "A host lowered your hand", icon: HAND_ICON, duration: 5000 }, undefined, meeting as never);
    wasUp.current = mine;
  }, [mine, meeting]);

  // A chat message from someone else while the chat is closed.
  const open = useRef(chatOpen);
  open.current = chatOpen;
  useEffect(() => {
    const heard = ({ action, message }: { action: string; message: { userId: string } }) => {
      if (action === "add" && message.userId !== meeting.self.userId && !open.current) play("message");
    };
    meeting.chat.on("chatUpdate", heard);
    return () => void meeting.chat.removeListener("chatUpdate", heard);
  }, [meeting]);

  // Your own screen share starting and stopping.
  useEffect(() => {
    const share = ({ screenShareEnabled }: { screenShareEnabled: boolean }) => play(screenShareEnabled ? "shareOn" : "shareOff");
    meeting.self.on("screenShareUpdate", share);
    return () => void meeting.self.removeListener("screenShareUpdate", share);
  }, [meeting]);

  // Recording: everyone hears it start, so no one is recorded without knowing.
  useEffect(() => {
    const rec = (state: string) => state === "RECORDING" && play("recording");
    meeting.recording.on("recordingUpdate", rec);
    return () => void meeting.recording.removeListener("recordingUpdate", rec);
  }, [meeting]);

  // The timer: a nudge at one minute left (for timers longer than that), three ticks at ten
  // seconds (as the pill turns red), and a bell at zero.
  const endsAt = stage.timer?.endsAt;
  const minutes = stage.timer?.minutes ?? 0;
  useEffect(() => {
    if (!endsAt) return;
    const left = endsAt - Date.now();
    const ids: number[] = [];
    if (minutes > 1 && left > 60_000) ids.push(window.setTimeout(() => play("warn"), left - 60_000));
    if (left > 10_000) ids.push(window.setTimeout(() => play("final"), left - 10_000));
    if (left > 0) ids.push(window.setTimeout(() => play("timeUp"), left));
    return () => ids.forEach(clearTimeout);
  }, [endsAt, minutes]);
}
