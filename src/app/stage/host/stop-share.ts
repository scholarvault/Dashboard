/**
 * A host stopping someone else's presentation. RealtimeKit 2.2 lets a host mute someone or turn
 * their camera off, but has no call to end another person's screen share. So the host's client
 * asks over the room's broadcast ("sv-stop-share"), and the presenter's own client stops it,
 * only when the ask comes from a host or co-host, and says who stopped it.
 */
import { useEffect } from "react";
import type { useRealtimeKitClient } from "@cloudflare/realtimekit-react";
import { sendNotification } from "@cloudflare/realtimekit-react-ui";

type Meeting = NonNullable<ReturnType<typeof useRealtimeKitClient>[0]>;
type Record_ = { customParticipantId?: string; presetName?: string };

const TYPE = "sv-stop-share";

/** A host's record: the organizer who joined as host, or anyone a host made co-host (HostPanel.roleOf). */
const hosts = (p: Record_ | undefined) => !!p && (p.customParticipantId?.endsWith(":host") || p.presetName === "sv_stage_host");

/** Hosts: ask `peerId`'s client to stop presenting. */
export function askToStop(meeting: Meeting, peerId: string) {
  return meeting.participants.broadcastMessage(TYPE, { peerId, by: meeting.self.name }).catch(() => {});
}

/** Everyone: stop presenting when a host asks. */
export function useStopRequests(meeting: Meeting) {
  useEffect(() => {
    const heard = ({ type, payload, peerId }: { type: string; payload: Record<string, unknown>; peerId?: string }) => {
      if (type !== TYPE || payload.peerId !== meeting.self.id || !meeting.self.screenShareEnabled) return;
      const from = peerId ? meeting.participants.joined.get(peerId) : undefined;
      if (!hosts(from as Record_ | undefined)) return;
      void meeting.self.disableScreenShare();
      sendNotification({ id: `stopped-${Date.now()}`, message: `${String(payload.by || "A host").slice(0, 40)} stopped your presentation`, duration: 6000 }, undefined, meeting as never);
    };
    meeting.participants.on("broadcastedMessage", heard);
    return () => void meeting.participants.removeListener("broadcastedMessage", heard);
  }, [meeting]);
}
