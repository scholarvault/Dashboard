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
 *  - Participants: one shared role-aware panel for the roster and admission queue.
 *  - Session: recording, and end the meeting for everyone (hold to confirm).
 *
 * Screen sharing follows the role, as in the presets: hosts and speakers may
 * share (up to 3 screens at once); an attendee shares once brought on stage.
 */
import { useEffect, useRef, useState } from "react";
import type { useRealtimeKitClient } from "@cloudflare/realtimekit-react";
import { RtkParticipantsStageQueue } from "@cloudflare/realtimekit-react-ui";
import { ClipboardList, Crown, Download, Hand, Loader2, Lock, LockOpen, MessageSquare, MessageSquareOff, MicOff, Power, SmilePlus, Timer, Users, VideoOff, X } from "lucide-react";
import { HoldToConfirm } from "@/components/hairline/hold-to-confirm";
import { Switch } from "@/components/ui/switch";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { BreakoutPanel } from "./BreakoutPanel";
import type { BreakoutPresets,BreakoutRole } from "./breakout-actions";
import { RecordingPanel } from "./RecordingPanel";
import { acceptPolicyMessage, isPolicyKey, mergePolicy, policyValues, validPolicyValue, type RoomPolicy, type Board } from "./room-policy";
import { setAttendeePublicChat } from "./chat-authority";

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
  type Binding = { meeting: Meeting; store: Store | null; policy: RoomPolicy; hands: Record<string,unknown>; error: string };
  const binding=useRef<Binding|null>(null);
  const [state,setState]=useState<Binding|null>(null);
  useEffect(()=>{
    if(!meeting){binding.current=null;setState(null);return;}
    const scope:Binding={meeting,store:null,policy:{},hands:{},error:""};
    binding.current=scope;setState({...scope});
    let disposed=false,unsubscribe: (()=>void)|undefined,snapshotTimer:ReturnType<typeof setTimeout>|undefined;
    const current=()=>!disposed&&binding.current===scope;
    const refresh=()=>{if(current())setState({...scope})};
    const isHost=()=>meeting.self.presetName==="sv_stage_host"&&meeting.self.permissions.kickParticipant;
    const roster=meeting.participants.joined;
    const findPeer=(id:string)=>roster.toArray().find(p=>p.id===id);
    const syncHands=(store:Store)=>{
      if(!current())return;
      scope.hands=Object.fromEntries(Object.entries(store.getAll() as Record<string,unknown>).filter(([k,v])=>{
        if(!k.startsWith("hand:")||!v||typeof v!=="object")return false;
        const hand=v as Hand;
        return typeof hand.userId==="string"&&k==="hand:"+hand.userId&&typeof hand.name==="string"&&Number.isFinite(hand.at)&&hand.name.length<=180;
      }));refresh();
    };
    const sendSnapshot=()=>{
      if(!current()||!isHost()||snapshotTimer)return;
      snapshotTimer=setTimeout(()=>{
        snapshotTimer=undefined;
        if(current()&&isHost())void meeting.participants.broadcastMessage("sv-stage-policy-snapshot",{json:JSON.stringify({policy:scope.policy})}).catch(()=>{});
      },250);
    };
    const onMessage=(event:{type:string;payload:unknown;peerId:string;timestamp:number})=>{
      if(!current())return;
      if(event.type==="sv-stage-policy-request"){sendSnapshot();return;}
      const stamp=event.timestamp<1e12?event.timestamp*1000:event.timestamp;
      const next=acceptPolicyMessage(scope.policy,{...event,timestamp:stamp},findPeer);
      if(next!==scope.policy){scope.policy=next;refresh();}
    };
    meeting.participants.on("broadcastedMessage",onMessage);
    const onJoin=(peer:ReturnType<typeof roster.toArray>[number])=>{
      sendSnapshot();
      if(current()&&isHost()&&scope.policy.chat?.value==="hosts"&&peer.presetName==="sv_stage_attendee"&&meeting.self.permissions.canChangeParticipantPermissions){
        void setAttendeePublicChat(meeting,[peer],false).catch(()=>{if(current()){scope.error="Could not apply the chat restriction to a new attendee. Retry the chat control.";refresh();}});
      }
    };
    roster.on("participantJoined",onJoin);
    // Do not accept the old shared store's host-control keys: any attendee can
    // write them. Current hosts provide a verified room-scoped snapshot.
    void meeting.participants.broadcastMessage("sv-stage-policy-request",{}).catch(()=>{});
    openStage(meeting).then((store)=>{
      if(!current())return;
      scope.store=store;syncHands(store);
      const sync=()=>syncHands(store);
      store.subscribe("*",sync);unsubscribe=()=>store.unsubscribe("*",sync);
    }).catch(()=>{if(current()){scope.error="Could not load room controls. Rejoin to retry.";refresh();}});
    return()=>{
      disposed=true;clearTimeout(snapshotTimer);unsubscribe?.();
      roster.removeListener("participantJoined",onJoin);
      meeting.participants.removeListener("broadcastedMessage",onMessage);
      if(binding.current===scope)binding.current=null;
    };
  },[meeting]);
  // Never display or mutate the parent room's store while the provider is
  // changing its active client (e.g. entering or returning from a breakout).
  const active=state?.meeting===meeting?state:null;
  const doAction=async(action:(scope:Binding)=>Promise<void>)=>{
    const scope=binding.current;
    if(!scope||scope.meeting!==meeting)return;
    scope.error="";setState({...scope});
    try{await action(scope);}
    catch(e){if(binding.current===scope){scope.error=e instanceof Error?e.message:"The room action failed.";}}
    finally{if(binding.current===scope)setState({...scope});}
  };
  const put=(key:string,value:unknown)=>doAction(async scope=>{
    const m=scope.meeting;
    const host=m.self.presetName==="sv_stage_host"&&m.self.permissions.kickParticipant;
    if(isPolicyKey(key)){
      if(!host)throw Error("Only this room's host or co-host can change these controls.");
      if(!validPolicyValue(key,value))throw Error("Invalid room control.");
      // Native chat permission changes are real provider-enforced actions, not
      // merely a CSS hiding of the chat input. Never modify speaker/host or private chat.
      if(key==="chat"){
        if(!m.self.permissions.canChangeParticipantPermissions)throw Error("This host preset cannot change chat permissions.");
        const guests=m.participants.joined.toArray().filter(p=>p.presetName==="sv_stage_attendee");
        if(guests.length)await setAttendeePublicChat(m,guests,value==="everyone");
      }
      const stamp=Date.now();
      await m.participants.broadcastMessage("sv-stage-policy",{json:JSON.stringify({key,value})});
      if(binding.current===scope)scope.policy=mergePolicy(scope.policy,key,value,stamp,m.self.id);
      return;
    }
    if(key!=="hand:"+m.self.userId)throw Error("You can only raise your own hand.");
    if(!scope.store)throw Error("Room controls are still loading.");
    await scope.store.set(key,value);
    if(binding.current===scope)scope.hands={...scope.hands,[key]:value};
  });
  const del=(keys:string[])=>doAction(async scope=>{
    const m=scope.meeting,host=m.self.presetName==="sv_stage_host"&&m.self.permissions.kickParticipant;
    if(keys.some(key=>!key.startsWith("hand:")||(!host&&key!=="hand:"+m.self.userId)))throw Error("Only a host can lower another person's hand.");
    if(!scope.store)throw Error("Room controls are still loading.");
    await Promise.all(keys.map(key=>scope.store!.delete(key)));
    if(binding.current===scope)scope.hands=Object.fromEntries(Object.entries(scope.hands).filter(([k])=>!keys.includes(k)));
  });
  const data=active?policyValues(active.policy):{};
  const hands=Object.values(active?.hands??{}).map(v=>v as Hand).sort((a,b)=>a.at-b.at);
  return {ready:!!active?.store,put,del,error:active?.error??"",timer:(data.timer as StageTimer)??null,locked:data.locked===true,chatOff:data.chat==="hosts",reactOff:data.react==="off",handsOff:data.hands==="off",hands,board:(data.board as Board|null)??null,slides:data.slides===true,pinShare:(data.pinShare as PinnedShare|null)??null};
}
export type StageStore = ReturnType<typeof useStageStore>;

/**
 * Who someone is, from their participant record: "<user>:host" joined as host (an organizer);
 * any other record on the host preset was made co-host by a host (POST /api/stage/role).
 * Read from the preset itself, so it is right for everyone, after any reconnect.
 */
export function roleOf(p: { customParticipantId?: string; presetName?: string }) {
  if (p.presetName === "sv_stage_host") return p.customParticipantId?.endsWith(":host") ? "Host" : "Co-host";
  if (p.presetName === "sv_stage_speaker" || p.presetName === "sv_breakout_speaker") return "Speaker";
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

export function HostPanel({ meeting, room, post, stage, onClose,onPeople,onEnd,inBreakout=false,devGuest,breakoutPresets }: { meeting: Meeting; room: string;breakoutPresets?:BreakoutPresets|null;inBreakout?:boolean;devGuest?:string; post: Post; stage: StageStore; onClose: () => void;onPeople:()=>void;onEnd:()=>Promise<void> }) {
  const { ready, put, del, timer, locked, chatOff, reactOff, handsOff, hands } = stage;
  const people = useRoster(meeting);
  const [showAttendance, setShowAttendance] = useState(false);

  const waiting = useWaiting(meeting);
  const now = useNow(!!timer);
  const [allowUnmute, setAllowUnmute] = useState(true);
  const asking = people.filter((p) => p.stageStatus === "REQUESTED_TO_JOIN_STAGE").length;

  const startTimer = (minutes: number) => put("timer", { endsAt: Date.now() + minutes * 60_000, minutes });
  const addMinute = () => timer && put("timer", { ...timer, endsAt: Math.max(timer.endsAt, Date.now()) + 60_000 });
  const stopTimer = () => put("timer", null);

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
        {stage.error && <p role="alert" className="rounded-xl border border-bad/30 bg-bad/10 p-3 text-xs text-bad">{stage.error}</p>}
        <section className="rounded-xl border border-line p-3">
          <label className="flex items-center justify-between gap-2 text-sm font-medium">Speaker slide builder
            <Switch disabled={!ready} checked={stage.slides} onCheckedChange={value=>void put("slides",value)}/>
          </label>
          <p className="mt-1 text-xs text-ink-2">Let on-stage presenters create and show new slides. Existing file and screen sharing permissions still apply.</p>
          <p className="mt-2 text-xs text-ink-2">Open More → Workshop to collect ideas, run a vote or lock the board.</p>
        </section>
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
          <p className="text-xs text-ink-3">Everyone sees it next to the title. Room controls reset if all hosts leave.</p>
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
                <span className="block text-xs text-ink-3">{locked ? "No one new gets in. Returning admitted moderators keep access." : "People who open the link wait for you to let them in."}</span>
              </span>
              <Switch checked={locked} disabled={!ready} onCheckedChange={(on) => void put("locked", on)} />
            </label>
            <label className="flex min-w-0 items-start justify-between gap-3 px-3 py-2.5 [&>span:first-child]:min-w-0 [&>span:first-child]:flex-1 [&>*:last-child]:shrink-0">
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-[13px] font-medium">
                  {chatOff ? <MessageSquareOff className="size-3.5" /> : <MessageSquare className="size-3.5 text-ink-3" />} Attendees can chat
                </span>
                <span className="block text-xs text-ink-3">{chatOff ? "Connected attendees cannot send chat messages. Hosts and speakers still can." : "Everyone can write in the chat."}</span>
              </span>
              <Switch checked={!chatOff} disabled={!ready || !meeting.self.permissions.canChangeParticipantPermissions} onCheckedChange={(on) => void put("chat", on ? "everyone" : "hosts")} />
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

        {/* A single roster and waiting queue lives in Participants for all roles. */}
        <section>
          <button type="button" onClick={onPeople} className="flex w-full items-center gap-3 rounded-2xl border border-line px-3 py-3 text-left text-sm hover:bg-sunken">
            <Users className="size-5 shrink-0 text-ink-2"/>
            <span className="min-w-0 flex-1"><span className="block font-medium">Participants</span><span className="block text-xs text-ink-3">Manage people and waiting room</span></span>
            {waiting.length>0&&<span className="rounded-full bg-bad px-2 py-1 text-xs font-semibold text-white">{waiting.length} waiting</span>}
          </button>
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

        {/* Session */}
        <section className="space-y-2">
          <Label>Session</Label>
          {inBreakout?<p className="rounded-xl border border-line p-3 text-xs text-ink-2">Return to the main meeting to manage room-wide recordings and end the session.</p>:<RecordingPanel meeting={meeting} room={room} post={post} devGuest={devGuest}/>}
          <BreakoutPanel meeting={meeting} presets={breakoutPresets} resolveRoles={async participantIds=>(await post<{roles:Record<string,BreakoutRole>}>('/stage/breakout-roles',{room,participantIds})).roles}/>
          <button type="button" onClick={() => setShowAttendance((o) => !o)} aria-expanded={showAttendance} className="flex w-full items-center justify-between rounded-2xl border border-line px-3 py-2.5 text-left text-[13px] hover:bg-sunken">
            <span className="flex items-center gap-2">
              <ClipboardList className="size-4 text-ink-3" /> Who came
            </span>
            <span className="text-xs text-ink-3">{showAttendance ? "Hide" : "Show"}</span>
          </button>
          {showAttendance && <Attendance room={room} post={post} />}
          {!inBreakout&&<HoldToConfirm className="w-full" duration={1200} icon={<Power />} labels={{ idle: "Hold to end for everyone", holding: "Keep holding", pending: "Ending", success: "Ended" }} onConfirm={onEnd} />}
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
