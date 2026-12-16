/**
 * Host controls for the Virtual Stage, for the host and any co-host.
 *
 * Who sees it: anyone whose RealtimeKit permissions let them remove people
 * (the sv_stage_host preset, or a co-host promoted in the call). Everything
 * here is the SDK's own moderation, not ours:
 *  - Timer: a countdown everyone sees in the header, kept in a RealtimeKit
 *    store ("stage") so it survives a refresh and syncs to late joiners.
 *  - Everyone: mute all (optionally letting people unmute), cameras off.
 *  - Stage requests: RealtimeKit's own queue (approve or deny raised hands).
 *  - People: pin to the stage, mute, camera off, bring on or take off stage,
 *    make co-host, remove. Co-host = the host's moderation permissions
 *    granted live with updatePermissions; the list of co-hosts sits in the
 *    store so every host sees the same labels.
 *  - Session: recording, and end the meeting for everyone (hold to confirm).
 *
 * Screen sharing follows the role, as in the presets: hosts and speakers may
 * share (up to 3 screens at once); an attendee shares once brought on stage.
 */
import { useEffect, useMemo, useState } from "react";
import type { useRealtimeKitClient } from "@cloudflare/realtimekit-react";
import { RtkBreakoutRoomsToggle, RtkParticipantsStageQueue, RtkRecordingToggle } from "@cloudflare/realtimekit-react-ui";
import { Check, ClipboardList, Crown, Download, Hand, Loader2, Lock, LockOpen, MessageSquare, MessageSquareOff, Mic, MicOff, PenLine, Pin, PinOff, Power, Presentation, ScreenShareOff, SmilePlus, Timer, UserMinus, VideoOff, X } from "lucide-react";
import { ConfirmAction } from "@/components/hairline/confirm-action";
import { HoldToConfirm } from "@/components/hairline/hold-to-confirm";
import { Switch } from "@/components/ui/switch";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { askToStop } from "./stop-share";

type Meeting = NonNullable<ReturnType<typeof useRealtimeKitClient>[0]>;
type Store = Awaited<ReturnType<Meeting["stores"]["create"]>>;

export type PinnedShare = { peerId: string; by: string; byId?: string; role?: string };
export type StageTimer = { endsAt: number; minutes: number } | null;


/* ── shared state ────────────────────────────────────────── */

/**
 * The room's store, opened once per meeting. stores.create() makes a new object on every call
 * and only the latest one hears other people's changes, so two calls (React runs effects twice
 * in dev) could leave us holding a deaf copy. We keep one promise per meeting and then use the
 * copy RealtimeKit has registered.
 */
const opening = new WeakMap<object, Promise<Store>>();
function openStage(meeting: Meeting): Promise<Store> {
  let p = opening.get(meeting);
  if (!p) {
    // create() gives up after 3 s if the socket is busy (e.g. right after joining): try once more.
    p = meeting.stores.create("stage").catch(() => meeting.stores.create("stage"));
    opening.set(meeting, p);
    p.catch(() => opening.delete(meeting));
  }
  return p.then((made) => (meeting.stores.stores.get("stage") as Store | undefined) ?? made);
}

/** A raised hand: who, and when (hands are answered in the order they went up). */
export type Hand = { userId: string; name: string; at: number };

/**
 * The room's synced store (a RealtimeKit store: everyone in the room shares it, and it
 * outlives a refresh). Keys:
 *   timer            the countdown beside the title
 *   locked           no one new gets in: people arriving at the waiting room are turned away
 *   chat             "hosts": attendees can read the chat but not write
 *   react            "off": attendees can't send reactions
 *   hands            "off": attendees can't raise a hand
 *   hand:<userId>    one key per raised hand, so two hands going up at once can't overwrite each other
 *   pinShare         the screen share a host or co-host pinned to the centre for everyone (Stage.tsx),
 *                    with who pinned it: their name, user id and role, as they were when they pinned
 */
export function useStageStore(meeting: Meeting | undefined) {
  const [store, setStore] = useState<Store | null>(null);
  const [data, setData] = useState<Record<string, unknown>>({});
  useEffect(() => {
    if (!meeting) return;
    let gone = false;
    const sync = (s: Store) => () => !gone && setData({ ...(s.getAll() as Record<string, unknown>) });
    openStage(meeting)
      .then((made) => {
        if (gone) return;
        setStore(made);
        sync(made)();
        made.subscribe("*", sync(made));
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [meeting]);
  // subscribe() hears other people's changes, not our own: update our state too.
  const put = async (key: string, value: unknown) => {
    setData((d) => ({ ...d, [key]: value }));
    await store?.set(key, value);
  };
  const del = async (keys: string[]) => {
    setData((d) => Object.fromEntries(Object.entries(d).filter(([k]) => !keys.includes(k))));
    await Promise.all(keys.map((k) => store?.delete(k)));
  };
  const hands = Object.entries(data)
    .filter(([k, v]) => k.startsWith("hand:") && v)
    .map(([, v]) => v as Hand)
    .sort((a, b) => a.at - b.at);
  return { ready: !!store, put, del, timer: (data.timer as StageTimer) ?? null, locked: data.locked === true, chatOff: data.chat === "hosts", reactOff: data.react === "off", handsOff: data.hands === "off", hands, pinShare: (data.pinShare as PinnedShare | null) ?? null };
}

export type StageStore = ReturnType<typeof useStageStore>;

/**
 * Who someone is, from their participant record: "<user>:host" joined as host (an organizer);
 * any other record on the host preset was made co-host by a host (POST /api/stage/role).
 * Read from the preset itself, so it is right for everyone, after any reconnect.
 */
export function roleOf(p: { customParticipantId?: string; presetName?: string }) {
  if (p.customParticipantId?.endsWith(":host")) return "Host";
  if (p.presetName === "sv_stage_host") return "Co-host";
  if (p.presetName === "sv_stage_speaker") return "Speaker";
  return null;
}

/** Re-renders when anyone joins, leaves, mutes, pins or moves on or off stage. */
function useRoster(meeting: Meeting) {
  const [, bump] = useState(0);
  useEffect(() => {
    // The map's event names are typed per payload; one tick for all of them.
    const map = meeting.participants.joined as unknown as { on(e: string, f: () => void): void; removeListener(e: string, f: () => void): void };
    const tick = () => bump((n) => n + 1);
    const events = ["participantJoined", "participantLeft", "audioUpdate", "videoUpdate", "screenShareUpdate", "pinned", "unpinned", "stageStatusUpdate"];
    events.forEach((e) => map.on(e, tick));
    meeting.self.permissions.on("permissionsUpdate", tick);
    return () => {
      events.forEach((e) => map.removeListener(e, tick));
      meeting.self.permissions.removeListener("permissionsUpdate", tick);
    };
  }, [meeting]);
  return meeting.participants.joined.toArray();
}

/** People held in the waiting room (attendees who opened a shared link), newest last. */
export function useWaiting(meeting: Meeting | undefined) {
  const [, bump] = useState(0);
  useEffect(() => {
    if (!meeting) return;
    const map = meeting.participants.waitlisted as unknown as { on(e: string, f: () => void): void; removeListener(e: string, f: () => void): void };
    const tick = () => bump((n) => n + 1);
    ["participantJoined", "participantLeft", "participantsCleared"].forEach((e) => map.on(e, tick));
    return () => ["participantJoined", "participantLeft", "participantsCleared"].forEach((e) => map.removeListener(e, tick));
  }, [meeting]);
  return meeting ? meeting.participants.waitlisted.toArray() : [];
}

/** Whether this person may moderate: the host preset, or a co-host. */
export function useCanHost(meeting: Meeting | undefined) {
  const [can, setCan] = useState(false);
  useEffect(() => {
    if (!meeting) return;
    const read = () => setCan(meeting.self.permissions.kickParticipant);
    read();
    meeting.self.permissions.on("permissionsUpdate", read);
    return () => void meeting.self.permissions.removeListener("permissionsUpdate", read);
  }, [meeting]);
  return can;
}

/* ── the timer pill in the header ────────────────────────── */

const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

export function TimerPill({ timer }: { timer: StageTimer }) {
  const now = useNow(!!timer);
  if (!timer) return null;
  const left = timer.endsAt - now;
  if (left < -60_000) return null; // "Time's up" shows for a minute, then the pill goes
  const over = left <= 0;
  // The last ten seconds turn red and pulse once a second; the last minute is amber.
  const final = !over && left <= 10_000;
  const close = !over && left < 60_000;
  return (
    <span
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 font-mono text-[13px] tabular-nums transition-colors",
        over || final ? "bg-bad text-white" : close ? "bg-brand-wash text-brand-ink" : "bg-sunken text-ink",
        final && "animate-[sv-urgent_1s_ease-in-out_infinite] motion-reduce:animate-none",
      )}
      data-state={over ? "over" : final ? "final" : close ? "close" : "running"}
      aria-live={final || over ? "polite" : "off"}
      aria-label={over ? "Time's up" : `Timer, ${clock(left)} left`}
    >
      <Timer className="size-3.5" /> {over ? "Time's up" : clock(left)}
    </span>
  );
}

/* ── the panel ───────────────────────────────────────────── */

type Post = <T>(path: string, body: unknown) => Promise<T>;

export function HostPanel({ meeting, room, post, stage, onClose }: { meeting: Meeting; room: string; post: Post; stage: StageStore; onClose: () => void }) {
  const { ready, put, del, timer, locked, chatOff, reactOff, handsOff, hands } = stage;
  const people = useRoster(meeting);
  const [showAttendance, setShowAttendance] = useState(false);
  const canBreakout = meeting.self.permissions.connectedMeetings?.canAlterConnectedMeetings;
  const waiting = useWaiting(meeting);
  const [renaming, setRenaming] = useState<string | null>(null);
  const now = useNow(!!timer);
  const [allowUnmute, setAllowUnmute] = useState(true);
  const canPromote = meeting.self.permissions.canChangeParticipantPermissions;
  const asking = people.filter((p) => p.stageStatus === "REQUESTED_TO_JOIN_STAGE").length;

  const startTimer = (minutes: number) => put("timer", { endsAt: Date.now() + minutes * 60_000, minutes });
  const addMinute = () => timer && put("timer", { ...timer, endsAt: Math.max(timer.endsAt, Date.now()) + 60_000 });
  const stopTimer = () => put("timer", null);

  // Co-host = the host preset on that person's record (Worker: POST /api/stage/role), then a
  // broadcast tells their page to reconnect and pick it up. RealtimeKit's live updatePermissions
  // never reached the other person in testing, so it is not used.
  // A speaker: on stage with mic and camera, without the host's powers (sv_stage_speaker). Same path.
  const setRole = async (who: { customParticipantId?: string }, role: "host" | "speaker" | "audience") => {
    await post("/stage/role", { room, participant: who.customParticipantId, role });
    await meeting.participants.broadcastMessage("sv-role", { participant: who.customParticipantId ?? "", role });
  };

  // The name lives on the person's record (Worker: POST /api/stage/rename); their page reconnects to show it.
  const rename = async (who: { customParticipantId?: string }, name: string) => {
    await post("/stage/rename", { room, participant: who.customParticipantId, name });
    await meeting.participants.broadcastMessage("sv-rename", { participant: who.customParticipantId ?? "", name });
    setRenaming(null);
  };

  const sorted = useMemo(
    () => [...people].sort((a, b) => Number(b.stageStatus === "ON_STAGE") - Number(a.stageStatus === "ON_STAGE") || a.name.localeCompare(b.name)),
    [people],
  );

  return (
    <aside className="flex h-full min-w-0 flex-col overflow-x-hidden bg-surface" aria-label="Host controls">
      <header className="flex items-center gap-2 border-b border-line px-4 py-3">
        <Crown className="size-4 text-ink-2" />
        <h2 className="flex-1 text-sm font-semibold">Host controls</h2>
        <button type="button" aria-label="Close host controls" onClick={onClose} className="grid size-8 place-items-center rounded-full text-ink-3 hover:bg-sunken hover:text-ink">
          <X className="size-4" />
        </button>
      </header>

      {/* relative: hidden screen-reader text (Hold to confirm) is positioned inside this scroller, not against the page. */}
      <div className="relative min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
        {/* Timer */}
        <section className="space-y-2">
          <Label>Timer</Label>
          {timer ? (
            <div className="flex items-center gap-2 rounded-2xl bg-sunken p-2 pl-3">
              <span className={cn("flex-1 font-mono text-lg tabular-nums", timer.endsAt - now <= 10_000 && "text-bad")}>{timer.endsAt - now > 0 ? clock(timer.endsAt - now) : "Time's up"}</span>
              <Chip onClick={addMinute}>+1 min</Chip>
              <Chip onClick={stopTimer}>Stop</Chip>
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {[1, 2, 5, 10, 15, 30].map((m) => (
                <Chip key={m} disabled={!ready} onClick={() => startTimer(m)}>
                  {m} min
                </Chip>
              ))}
            </div>
          )}
          <p className="text-xs text-ink-3">Everyone sees it next to the title.</p>
        </section>

        {/* Everyone */}
        <section className="space-y-2">
          <Label>Everyone</Label>
          {/* No confirm step: both are easy to undo (people turn their mic or camera back on). */}
          <div className="grid grid-cols-2 gap-2">
            <Big icon={<MicOff />} done="Everyone muted" run={() => meeting.participants.disableAllAudio(allowUnmute)}>
              Mute everyone
            </Big>
            <Big icon={<VideoOff />} done="Cameras off" run={() => meeting.participants.disableAllVideo()}>
              Cameras off
            </Big>
          </div>
          <label className="flex items-center justify-between gap-3 text-[13px] text-ink-2">
            Let people unmute themselves
            <Switch checked={allowUnmute} onCheckedChange={setAllowUnmute} />
          </label>
        </section>

        {/* The room: who may come in, and what attendees may do. Synced to every host; attendees' pages follow it. */}
        <section className="space-y-2">
          <Label>Room</Label>
          <div className="divide-y divide-line rounded-2xl border border-line">
            <label className="flex min-w-0 items-start justify-between gap-3 px-3 py-2.5 [&>span:first-child]:min-w-0 [&>span:first-child]:flex-1 [&>*:last-child]:shrink-0">
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-[13px] font-medium">
                  {locked ? <Lock className="size-3.5" /> : <LockOpen className="size-3.5 text-ink-3" />} Lock the room
                </span>
                <span className="block text-xs text-ink-3">{locked ? "No one new gets in. Anyone arriving is turned away; organizers can still join." : "People who open the link wait for you to let them in."}</span>
              </span>
              <Switch checked={locked} disabled={!ready} onCheckedChange={(on) => void put("locked", on)} />
            </label>
            <label className="flex min-w-0 items-start justify-between gap-3 px-3 py-2.5 [&>span:first-child]:min-w-0 [&>span:first-child]:flex-1 [&>*:last-child]:shrink-0">
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-[13px] font-medium">
                  {chatOff ? <MessageSquareOff className="size-3.5" /> : <MessageSquare className="size-3.5 text-ink-3" />} Attendees can chat
                </span>
                <span className="block text-xs text-ink-3">{chatOff ? "Attendees read the chat but can't write. Hosts and speakers still can." : "Everyone can write in the chat."}</span>
              </span>
              <Switch checked={!chatOff} disabled={!ready} onCheckedChange={(on) => void put("chat", on ? "everyone" : "hosts")} />
            </label>
            <label className="flex min-w-0 items-start justify-between gap-3 px-3 py-2.5 [&>span:first-child]:min-w-0 [&>span:first-child]:flex-1 [&>*:last-child]:shrink-0">
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-[13px] font-medium">
                  <SmilePlus className={cn("size-3.5", !reactOff && "text-ink-3")} /> Attendees can react
                </span>
                <span className="block text-xs text-ink-3">{reactOff ? "Only hosts and speakers can send reactions." : "Everyone can send reactions over the video."}</span>
              </span>
              <Switch checked={!reactOff} disabled={!ready} onCheckedChange={(on) => void put("react", on ? "on" : "off")} />
            </label>
            <label className="flex min-w-0 items-start justify-between gap-3 px-3 py-2.5 [&>span:first-child]:min-w-0 [&>span:first-child]:flex-1 [&>*:last-child]:shrink-0">
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-[13px] font-medium">
                  <Hand className={cn("size-3.5", !handsOff && "text-ink-3")} /> Attendees can raise a hand
                </span>
                <span className="block text-xs text-ink-3">{handsOff ? "Hands are off. Hands already up stay until you lower them." : "Hands show here in the order they went up."}</span>
              </span>
              <Switch checked={!handsOff} disabled={!ready} onCheckedChange={(on) => void put("hands", on ? "on" : "off")} />
            </label>
          </div>
        </section>

        {/* Hands, in the order they went up. */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>Hands up{hands.length ? ` · ${hands.length}` : ""}</Label>
            {hands.length > 1 && (
              <button type="button" onClick={() => void del(hands.map((h) => `hand:${h.userId}`))} className="text-xs font-medium text-ink underline-offset-2 hover:underline">
                Lower all hands
              </button>
            )}
          </div>
          {hands.length ? (
            <ol className="divide-y divide-line rounded-2xl border border-line">
              {hands.map((h, i) => (
                <li key={h.userId} className="flex items-center gap-2 px-3 py-2 text-[13px]">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-wash font-mono text-[11px] text-brand-ink">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate font-medium">{h.name}</span>
                  <span className="shrink-0 text-xs text-ink-3">{ago(h.at)}</span>
                  <Act onClick={() => del([`hand:${h.userId}`])} icon={<Hand />}>
                    Lower
                  </Act>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-xs text-ink-3">No hands up. Anyone can raise one with the hand button in the dock.</p>
          )}
        </section>

        {/* The waiting room: attendees from a shared link wait here until a host lets them in. */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>Waiting to come in{waiting.length ? ` · ${waiting.length}` : ""}</Label>
            {waiting.length > 1 && (
              <button type="button" onClick={() => void meeting.participants.acceptAllWaitingRoomRequest(waiting.map((w) => w.id))} className="text-xs font-medium text-ink underline-offset-2 hover:underline">
                Let everyone in
              </button>
            )}
          </div>
          {waiting.length ? (
            <ul className="divide-y divide-line rounded-2xl border border-line">
              {waiting.map((w) => (
                <li key={w.id} className="flex items-center gap-2 px-3 py-2 text-[13px]">
                  <Face name={w.name} picture={w.picture} />
                  <span className="min-w-0 flex-1 truncate font-medium">{w.name}</span>
                  <button type="button" aria-label={`Turn ${w.name} away`} title="Turn away" onClick={() => void meeting.participants.rejectWaitingRoomRequest(w.id)} className="grid size-7 shrink-0 place-items-center rounded-full bg-sunken text-ink-2 hover:bg-line hover:text-ink">
                    <X className="size-3.5" />
                  </button>
                  <button type="button" onClick={() => meeting.participants.acceptWaitingRoomRequest(w.id)} className="inline-flex h-7 items-center gap-1 rounded-full bg-ink px-3 text-xs font-medium text-primary-foreground hover:bg-ink/90 [&_svg]:size-3.5">
                    <Check /> Let in
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-ink-3">No one is waiting. People who open the link sign in, then wait here for you.</p>
          )}
        </section>

        {/* Stage requests: RealtimeKit's own queue */}
        <section className="space-y-2">
          <Label>Asking to join the stage</Label>
          {asking > 0 ? (
            <div className="overflow-hidden rounded-2xl border border-line">
              <RtkParticipantsStageQueue />
            </div>
          ) : (
            <p className="text-xs text-ink-3">No one is asking. Attendees ask from the stage button in their dock.</p>
          )}
        </section>

        {/* People */}
        <section className="space-y-2">
          <Label>People · {people.length + 1}</Label>
          <ul className="divide-y divide-line rounded-2xl border border-line">
            <li className="flex items-center gap-2 px-3 py-2.5 text-[13px]">
              <Face name={meeting.self.name} picture={meeting.self.picture} />
              <span className="flex-1 truncate font-medium">{meeting.self.name} (you)</span>
              <Role tag={roleOf(meeting.self) ?? "Host"} />
              <Act onClick={() => (meeting.self.isPinned ? meeting.self.unpin() : meeting.self.pin())} icon={meeting.self.isPinned ? <PinOff /> : <Pin />}>
                {meeting.self.isPinned ? "End spotlight" : "Spotlight me"}
              </Act>
            </li>
            {sorted.map((p) => {
              const onStage = p.stageStatus === "ON_STAGE";
              const role = roleOf(p);
              const isCohost = role === "Co-host";
              return (
                <li key={p.id} className="space-y-2 px-3 py-2.5">
                  <div className="flex items-center gap-2 text-[13px]">
                    <Face name={p.name} picture={p.picture} />
                    <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
                    {hands.some((h) => h.userId === p.userId) && <Hand className="size-3.5 shrink-0 text-brand-ink" aria-label="Hand up" />}
                    <Role tag={role ?? (onStage ? "On stage" : p.stageStatus === "REQUESTED_TO_JOIN_STAGE" ? "Asking" : "Audience")} />
                  </div>
                  {renaming === p.id && <RenameForm name={p.name} onCancel={() => setRenaming(null)} onSave={(n) => rename(p, n)} />}
                  <div className="flex flex-wrap gap-1">
                    {/* A host's pin is everyone's: the person fills the stage on every screen. */}
                    {onStage && (
                      <Act onClick={() => (p.isPinned ? p.unpin() : p.pin())} icon={p.isPinned ? <PinOff /> : <Pin />}>
                        {p.isPinned ? "End spotlight" : "Spotlight"}
                      </Act>
                    )}
                    {p.audioEnabled && (
                      <Act onClick={() => p.disableAudio()} icon={<MicOff />}>
                        Mute
                      </Act>
                    )}
                    {p.videoEnabled && (
                      <Act onClick={() => p.disableVideo()} icon={<VideoOff />}>
                        Camera off
                      </Act>
                    )}
                    {p.screenShareEnabled && (
                      <Act onClick={() => void askToStop(meeting, p.id)} icon={<ScreenShareOff />}>
                        Stop presenting
                      </Act>
                    )}
                    {/* Inviting someone already on stage resets them to "invited": only offer what fits. */}
                    {onStage ? (
                      <Act onClick={() => meeting.stage.kick([p.userId])} icon={<Presentation />}>
                        Off stage
                      </Act>
                    ) : p.stageStatus === "ACCEPTED_TO_JOIN_STAGE" ? (
                      <span className="inline-flex h-7 items-center px-1 text-xs text-ink-3">Invited, joining…</span>
                    ) : (
                      <Act onClick={() => meeting.stage.grantAccess([p.userId])} icon={<Presentation />}>
                        {p.stageStatus === "REQUESTED_TO_JOIN_STAGE" ? "Let on stage" : "Invite on stage"}
                      </Act>
                    )}
                    {canPromote && p.customParticipantId && role !== "Host" && (
                      <>
                        {!isCohost && (
                          <Act onClick={() => setRole(p, role === "Speaker" ? "audience" : "speaker")} icon={<Mic />}>
                            {role === "Speaker" ? "Back to audience" : "Make speaker"}
                          </Act>
                        )}
                        <Act onClick={() => setRole(p, isCohost ? "audience" : "host")} icon={<Crown />}>
                          {isCohost ? "Remove co-host" : "Make co-host"}
                        </Act>
                      </>
                    )}
                    {p.customParticipantId && role !== "Host" && renaming !== p.id && (
                      <Act onClick={() => setRenaming(p.id)} icon={<PenLine />}>
                        Rename
                      </Act>
                    )}
                    <ConfirmAction icon={<UserMinus />} label={`Remove ${p.name}`} tone="danger" labels={{ idle: "Remove", pending: "Removing", success: "Removed" }} onConfirm={() => p.kick()} />
                  </div>
                </li>
              );
            })}
          </ul>
          {people.length === 0 && <p className="text-xs text-ink-3">No one else is here yet.</p>}
        </section>

        {/* Session */}
        <section className="space-y-2">
          <Label>Session</Label>
          {meeting.self.permissions.canRecord && (
            <div className="flex items-center justify-between rounded-2xl border border-line px-3 py-1.5 text-[13px]">
              Recording
              <RtkRecordingToggle size="sm" variant="horizontal" />
            </div>
          )}
          {canBreakout && (
            <div className="flex items-center justify-between rounded-2xl border border-line px-3 py-1.5 text-[13px]">
              <span>
                Breakout rooms
                <span className="block text-xs text-ink-3">Split people into rooms, e.g. one per poster</span>
              </span>
              <RtkBreakoutRoomsToggle size="sm" variant="horizontal" />
            </div>
          )}
          <button type="button" onClick={() => setShowAttendance((o) => !o)} aria-expanded={showAttendance} className="flex w-full items-center justify-between rounded-2xl border border-line px-3 py-2.5 text-left text-[13px] hover:bg-sunken">
            <span className="flex items-center gap-2">
              <ClipboardList className="size-4 text-ink-3" /> Who came
            </span>
            <span className="text-xs text-ink-3">{showAttendance ? "Hide" : "Show"}</span>
          </button>
          {showAttendance && <Attendance room={room} post={post} />}
          <HoldToConfirm className="w-full" duration={1200} icon={<Power />} labels={{ idle: "Hold to end for everyone", holding: "Keep holding", pending: "Ending", success: "Ended" }} onConfirm={() => meeting.participants.kickAll()} />
        </section>
      </div>
    </aside>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">{children}</h3>;
}

function Chip({ children, onClick, disabled }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className="h-8 rounded-full border border-line bg-surface px-3 text-xs font-medium text-ink hover:bg-sunken disabled:opacity-50">
      {children}
    </button>
  );
}

/** A labelled whole-width action that says what it did for a moment. */
function Big({ children, icon, done, run }: { children: React.ReactNode; icon: React.ReactNode; done: string; run: () => Promise<unknown> }) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const go = async () => {
    setState("busy");
    try {
      await run();
      setState("done");
    } catch {
      setState("error");
    }
    setTimeout(() => setState("idle"), 1800);
  };
  return (
    <button type="button" disabled={state === "busy"} onClick={go} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-[13px] font-medium text-ink hover:bg-sunken disabled:opacity-60 [&_svg]:size-4">
      {icon}
      {state === "done" ? done : state === "error" ? "Try again" : children}
    </button>
  );
}

/** A small row action. Shows it is working, and says so when it failed instead of failing silently. */
function Act({ children, icon, onClick }: { children: React.ReactNode; icon: React.ReactNode; onClick: () => unknown }) {
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");
  const go = async () => {
    setState("busy");
    try {
      await onClick();
      setState("idle");
    } catch {
      haptic("error");
      setState("error");
      setTimeout(() => setState("idle"), 2200);
    }
  };
  return (
    <button
      type="button"
      disabled={state === "busy"}
      aria-busy={state === "busy"}
      onClick={go}
      className={cn("inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs [&_svg]:size-3.5 disabled:opacity-60", state === "error" ? "bg-bad/10 text-bad" : "bg-sunken text-ink-2 hover:bg-line hover:text-ink")}
    >
      {state === "busy" ? <Loader2 className="animate-spin" /> : icon}
      {state === "error" ? "Didn't work, try again" : children}
    </button>
  );
}

const ago = (at: number) => {
  const s = Math.max(0, Math.round((Date.now() - at) / 1000));
  return s < 60 ? "just now" : `${Math.round(s / 60)} min`;
};

type AttendanceReply = { sessions: { id: string; startedAt: string; endedAt: string | null; live: boolean; people: { name: string; role: string; joinedAt: string | null; leftAt: string | null; minutes: number; here: boolean }[] }[] };

const hhmm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace(/\s?([AP]M)$/i, (_, m: string) => m.toLowerCase()) : "");

/** Who came to each session of this room (from RealtimeKit's records), with a CSV for the organizers. */
function Attendance({ room, post }: { room: string; post: Post }) {
  const [state, setState] = useState<{ data?: AttendanceReply; error?: string }>({});
  useEffect(() => {
    post<AttendanceReply>("/stage/attendance", { room }).then((data) => setState({ data }), (e: Error) => setState({ error: e.message }));
    // Once per opening: post is a new function each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room]);
  if (state.error) return <p className="rounded-xl bg-bad-wash/60 px-3 py-2 text-xs text-bad">{state.error}</p>;
  if (!state.data) return <p className="flex items-center gap-1.5 px-1 text-xs text-ink-3"><Loader2 className="size-3 animate-spin" /> Reading the attendance…</p>;
  const sessions = state.data.sessions;
  if (!sessions.length) return <p className="px-1 text-xs text-ink-3">No sessions yet.</p>;
  const csv = () => {
    const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const rows = [["Session started", "Name", "Role", "Joined", "Left", "Minutes"], ...sessions.flatMap((s) => s.people.map((p) => [s.startedAt, p.name, p.role, p.joinedAt ?? "", p.leftAt ?? "still here", p.minutes]))];
    const url = URL.createObjectURL(new Blob([rows.map((r) => r.map(q).join(",")).join("\n")], { type: "text/csv" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `attendance-${room}.csv` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div className="space-y-2">
      {sessions.slice(0, 3).map((s) => (
        <div key={s.id} className="overflow-hidden rounded-2xl border border-line">
          <p className="flex items-center justify-between bg-sunken px-3 py-1.5 text-[11px] text-ink-3">
            <span>
              {new Date(s.startedAt).toLocaleDateString([], { day: "numeric", month: "short" })} · {hhmm(s.startedAt)}
              {s.endedAt ? `–${hhmm(s.endedAt)}` : ""}
            </span>
            <span>{s.live ? "Live now" : `${s.people.length} came`}</span>
          </p>
          <ul className="divide-y divide-line">
            {s.people.map((p, i) => (
              <li key={i} className="flex items-center gap-2 px-3 py-1.5 text-xs">
                <span className="min-w-0 flex-1 truncate font-medium text-ink">{p.name}</span>
                <span className="shrink-0 text-ink-3 max-sm:hidden">{p.role}</span>
                <span className="shrink-0 whitespace-nowrap text-right font-mono text-[11px] text-ink-2">{p.here ? `${hhmm(p.joinedAt)}, here` : `${hhmm(p.joinedAt)}–${hhmm(p.leftAt)}`}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <button type="button" onClick={csv} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line px-3 text-xs font-medium text-ink hover:bg-sunken">
        <Download className="size-3.5" /> Download CSV
      </button>
    </div>
  );
}

/** The person's photo (from their account) or initials. */
function Face({ name, picture }: { name: string; picture?: string }) {
  if (picture) return <img src={picture} alt="" className="size-6 shrink-0 rounded-full object-cover" />;
  const initials = name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  return <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-wash text-[10px] font-semibold text-brand-ink">{initials}</span>;
}

/** Renames someone in place. Their page reconnects for a second to show the new name everywhere. */
function RenameForm({ name, onSave, onCancel }: { name: string; onSave: (name: string) => Promise<void>; onCancel: () => void }) {
  const [value, setValue] = useState(name);
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");
  const clean = value.replace(/\s+/g, " ").trim();
  return (
    <form
      className="flex items-center gap-1.5"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!clean || clean === name) return onCancel();
        setState("busy");
        try {
          await onSave(clean);
          haptic("success");
        } catch {
          haptic("error");
          setState("error");
        }
      }}
    >
      <input
        autoFocus
        aria-label={`New name for ${name}`}
        value={value}
        maxLength={60}
        onChange={(e) => (setValue(e.target.value), setState("idle"))}
        onKeyDown={(e) => e.key === "Escape" && onCancel()}
        className={cn("h-8 min-w-0 flex-1 rounded-lg border bg-paper px-2.5 text-[13px] pointer-coarse:text-base outline-none focus:border-ink", state === "error" ? "border-bad" : "border-line")}
      />
      <button type="submit" disabled={state === "busy" || !clean} className="inline-flex h-8 items-center gap-1 rounded-lg bg-ink px-3 text-xs font-medium text-primary-foreground disabled:opacity-60">
        {state === "busy" ? <Loader2 className="size-3.5 animate-spin" /> : "Save"}
      </button>
      <button type="button" onClick={onCancel} aria-label="Cancel renaming" className="grid size-8 place-items-center rounded-lg text-ink-3 hover:bg-sunken">
        <X className="size-3.5" />
      </button>
    </form>
  );
}

function Role({ tag }: { tag: string }) {
  const strong = tag === "Host" || tag === "Co-host";
  return <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", strong ? "bg-ink text-primary-foreground" : tag === "Asking" ? "bg-brand-wash text-brand-ink" : "bg-sunken text-ink-3")}>{tag}</span>;
}
