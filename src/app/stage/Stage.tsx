/**
 * The stage: what fills the room between the header and the dock.
 *
 * Four views, picked from the ⋯ menu (Adjust view), each person for themselves, kept per browser:
 *   auto     when someone shares, the newest share fills the stage and earlier ones wait in a
 *            stack in the corner (a host's welcome slides give way to the speaker's talk, and
 *            come back with a click). People sit in a rail beside it. With no share: the grid.
 *   side     every share the same size, side by side (one share: as auto).
 *   speaker  whoever is talking fills the stage; everyone else in a strip. Shares wait in the stack.
 *   gallery  everyone the same size. Shares wait in the stack.
 *
 * A host can pin a share for everyone (the room's store, key "pinShare"): it fills every screen,
 * in every view, until a host unpins it or it ends. So a host can put the welcome slides back in
 * front while the speaker wraps up, then stop the speaker's share without the room seeing it go.
 * Anyone can still bring another share forward for themselves from the stack.
 *
 * Built from the kit's own tiles and screen share view; the kit's grid would keep the first share
 * in front and has no way to choose another, so the arrangement is ours.
 */
import { useEffect, useMemo, useRef, useState,type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import "./stage-polish.css";
import {PresentationCameraRail,PresentationCameraPicker,type PresentationCameraMode} from "./PresentationCameraRail";
import { Mic, Columns2, LayoutGrid, MicOff, MonitorUp, Pin, PinOff, Presentation, ScreenShareOff, UserRound } from "lucide-react";
import { roleOf, TimerPill, type StageTimer } from "./host/HostPanel";
import { askToStop } from "./host/stop-share";
import { CameraStrip, CameraGallery, CameraFocus, galleryCapacity, useCompactStage, useStageSize } from "./CameraLayout";
import { configureSdkPage, changeSdkPage } from "./kit/pagination";
import { PresentTools, PresentationViewport } from "./present/Presenting";
import { stopDocPresentation, useDocShow } from "./present/doc-present";
import type { useRealtimeKitClient } from "@cloudflare/realtimekit-react";
import { RtkAudioVisualizer, RtkAvatar, RtkParticipantTile, RtkScreenshareView } from "@cloudflare/realtimekit-react-ui";
import { cn } from "@/lib/utils";
import { Tooltip,TooltipPopup,TooltipTrigger } from "@/components/ui/tooltip";
import { PhotoSelfPreview } from "./backgrounds/PhotoSelfPreview";

type Meeting = NonNullable<ReturnType<typeof useRealtimeKitClient>[0]>;
type Peer = Meeting["self"] | ReturnType<Meeting["participants"]["joined"]["toArray"]>[number];

export type View = "auto" | "side" | "speaker" | "gallery";
export const VIEWS: { id: View; label: string; line: string; icon: React.ElementType }[] = [
  { id: "auto", label: "Adaptive", line: "Adapts to presentations and active speakers", icon: Presentation },
  { id: "side", label: "Side by side", line: "Two people or presentations, equally sized", icon: Columns2 },
  { id: "speaker", label: "Speaker", line: "Whoever is talking, large", icon: UserRound },
  { id: "gallery", label: "Gallery", line: "Everyone the same size", icon: LayoutGrid },
];

/** Arrow keys move through the radio group; touch selects and returns to the room. */
export function StageViewPicker({view,onChange}:{view:View;onChange:(v:View)=>void}) {
  const buttons=useRef<Array<HTMLButtonElement|null>>([]);
  return <div className="mb-1 space-y-1">
    <div className="grid grid-cols-4 gap-1 rounded-2xl border border-line p-1" role="radiogroup" aria-label="View">
      {VIEWS.map((v,i)=><button key={v.id} ref={el=>{buttons.current[i]=el}} type="button" role="radio" aria-checked={view===v.id} tabIndex={view===v.id?0:-1}
        onClick={()=>onChange(v.id)} onKeyDown={event=>{
          const rtl=getComputedStyle(event.currentTarget).direction==="rtl";
          const next=event.key==="Home"?0:event.key==="End"?VIEWS.length-1:event.key==="ArrowRight"?(i+(rtl?-1:1)+VIEWS.length)%VIEWS.length:event.key==="ArrowLeft"?(i+(rtl?1:-1)+VIEWS.length)%VIEWS.length:event.key==="ArrowDown"?(i+1)%VIEWS.length:event.key==="ArrowUp"?(i-1+VIEWS.length)%VIEWS.length:-1;
          if(next<0)return;event.preventDefault();event.stopPropagation();onChange(VIEWS[next].id);buttons.current[next]?.focus();
        }} className={cn("flex h-14 flex-col items-center justify-center gap-1 rounded-xl px-1 text-center text-[11px] font-medium leading-tight focus-visible:outline-2 focus-visible:outline-[var(--sv-stage-accent)]",view===v.id?"text-[var(--sv-stage-accent)] bg-[var(--sv-stage-control)]":"text-ink-2")}>
        <v.icon className="size-4 shrink-0"/>{v.label}
      </button>)}
    </div>
    <p className="px-1 text-[11px] leading-snug text-ink-3" aria-live="polite">{VIEWS.find(v=>v.id===view)?.line}. Views may look alike when only one person is on stage.</p>
  </div>;
}
const KEY = "sv:stage-view";
export function useView(): [View, (v: View) => void] {
  const [view, setView] = useState<View>(() => {
    const v = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
    return v === "side" || v === "speaker" || v === "gallery" ? v : "auto";
  });
  const set = (v: View) => {
    setView(v);
    try {
      localStorage.setItem(KEY, v);
    } catch {
      /* private mode */
    }
  };
  return [view, set];
}

/** Who is on stage, who is sharing (newest first), and who is talking. */
function useStageRoster(meeting: Meeting) {
  const [, bump] = useState(0);
  const since = useRef(new Map<string, number>());
  useEffect(() => {
    const tick = () => bump((n) => n + 1);
    const maps = [meeting.participants.joined, meeting.participants.active] as unknown as { on(e: string, f: () => void): void; removeListener(e: string, f: () => void): void }[];
    const events = ["participantJoined", "participantLeft", "participantsUpdate", "screenShareUpdate", "stageStatusUpdate", "videoUpdate", "audioUpdate"];
    maps.forEach((m) => events.forEach((e) => m.on(e, tick)));
    const parts = meeting.participants as unknown as { on(e: string, f: () => void): void; removeListener(e: string, f: () => void): void };
    parts.on("activeSpeaker", tick);
    parts.on("viewModeChanged", tick);
    parts.on("pageChanged", tick);
    meeting.self.on("screenShareUpdate", tick);
    meeting.self.on("videoUpdate", tick);
    meeting.self.on("audioUpdate", tick);
    const stage = meeting.stage as unknown as { on(e: string, f: () => void): void; removeListener(e: string, f: () => void): void } | undefined;
    stage?.on("stageStatusUpdate", tick);
    return () => {
      maps.forEach((m) => events.forEach((e) => m.removeListener(e, tick)));
      parts.removeListener("activeSpeaker", tick);
      parts.removeListener("viewModeChanged", tick);
      parts.removeListener("pageChanged", tick);
      meeting.self.removeListener("screenShareUpdate", tick);
      meeting.self.removeListener("videoUpdate", tick);
      meeting.self.removeListener("audioUpdate", tick);
      stage?.removeListener("stageStatusUpdate", tick);
    };
  }, [meeting]);

  const selfOnStage = meeting.stage?.status === "ON_STAGE" || meeting.self.screenShareEnabled;
  const others = meeting.participants.active.toArray() as Peer[];
  const people: Peer[] = selfOnStage ? [...others.filter((p) => p.id !== meeting.self.id), meeting.self] : others;

  // Sharing: everyone joined plus me. Each new share is stamped when we first see it.
  const sharing = [...(meeting.participants.joined.toArray() as Peer[]).filter((p) => p.screenShareEnabled), ...(meeting.self.screenShareEnabled ? [meeting.self] : [])];
  const ids = new Set(sharing.map((p) => p.id));
  for (const id of [...since.current.keys()]) if (!ids.has(id)) since.current.delete(id);
  sharing.forEach((p, i) => !since.current.has(p.id) && since.current.set(p.id, Date.now() + i));
  const shares = sharing.sort((a, b) => (since.current.get(b.id) ?? 0) - (since.current.get(a.id) ?? 0));

  const speakerId = meeting.participants.lastActiveSpeaker;
  const speaker = people.find((p) => p.id === speakerId) ?? people.find((p) => p.id !== meeting.self.id) ?? people[0] ?? null;
  const total = meeting.participants.joined.toArray().filter(p => p.stageStatus === "ON_STAGE").length + Number(selfOnStage);
  return { people, shares, speaker, selfOnStage, total };
}

function MicState({meeting,peer}:{meeting:Meeting;peer:Peer}){
 const [talking,update]=useState(false);
 const enabled=peer.audioEnabled;
 useEffect(()=>{
   update(false);
   if(!enabled)return;
   let idle=0;
   const active=({peerId}:{peerId:string})=>{
     window.clearTimeout(idle);
     update(peerId===peer.id);
     if(peerId===peer.id)idle=window.setTimeout(()=>update(false),1200);
   };
   meeting.participants.on("activeSpeaker",active);
   return()=>{window.clearTimeout(idle);meeting.participants.removeListener("activeSpeaker",active)};
 },[meeting,peer.id,enabled]);
 return <span className="sv-mic" role="img" aria-label={!enabled?"Muted":talking?"Speaking":"Microphone on"}>
  {enabled?<Mic size={15} color={talking?"#59efaa":"#c3c5c9"}/>:<MicOff size={15} color="#ff7777"/>}
 </span>;
}

/** One person's tile, as the kit's grids draw it. */
function Tile({ p, meeting, unmirrorSelf = false, photoPreview,contain = false }: { p: Peer; meeting: Meeting; unmirrorSelf?: boolean; photoPreview?: HTMLCanvasElement|null;contain?:boolean }) {
  const localPreview=p.id===meeting.self.id?photoPreview:null;
  return (
    <>
    <RtkParticipantTile participant={p} meeting={meeting} nameTagPosition="bottom-left" className={cn("sv-fit-camera !h-full !w-full",contain&&"sv-camera-contain",localPreview && "sv-photo-preview",unmirrorSelf && p.id === meeting.self.id && !localPreview && "sv-unmirror-camera")}>
      <RtkAvatar participant={p} size="sm" />
      <PhotoSelfPreview canvas={localPreview}/>
    </RtkParticipantTile>
    <MicState meeting={meeting} peer={p}/>
    </>
  );
}

const screenOf = (p: Peer, meeting: Meeting) => (p.id === meeting.self.id ? "Your screen" : `${p.name}'s screen`);

/** What a host can do to a share: pin it for everyone (or unpin), and stop it (not your own: that's on your presenting bar). */
export type ShareControl = { pinned: string | null; pinnedBy?: { name: string; role?: string; mine: boolean }; canHost: boolean; onPin?: (peerId: string | null) => void };

/** "Pinned by Asha Rao · Co-host": whoever pinned it, host or co-host, by name. */
function PinnedBy({ by }: { by?: ShareControl["pinnedBy"] }) {
  const who = by?.name || "a host";
  return (
    <span className={cn(pill, "max-w-72 text-ink-2")} title={`Pinned for everyone by ${who}${by?.role ? ` (${by.role.toLowerCase()})` : ""}`}>
      <Pin className="size-3.5 shrink-0" />
      <span className="truncate">Pinned by {who}</span>
      {by?.role && <span className="shrink-0 text-ink-3">· {by.role}</span>}
    </span>
  );
}

// Smaller on phones, where the stage is narrow.
const pill = "inline-flex h-7 items-center gap-1 rounded-full border border-white/10 bg-[var(--sv-stage-surface,#000)]/80 px-2.5 text-[11px] font-medium text-ink backdrop-blur-xl sm:h-8 sm:gap-1.5 sm:px-3 sm:text-xs";

export function ShareActions({ p, meeting, control }: { p: Peer; meeting: Meeting; control: ShareControl }) {
  const isPinned=control.pinned===p.id, mine=p.id===meeting.self.id;
  const pinLabel=isPinned?"Unpin for everyone":"Pin for everyone";
  const pinButton=useRef<HTMLButtonElement>(null);
  const [container,setContainer]=useState<HTMLElement|null>(null);
  useEffect(()=>{setContainer(pinButton.current?.closest<HTMLElement>("[data-present-frame]")??null);},[control.canHost]);
  const iconClass="grid size-9 shrink-0 place-items-center rounded-full border border-line bg-[var(--sv-stage-control,#101012)] text-ink hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-[var(--sv-stage-accent)]";
  if(!control.canHost)return isPinned?<PinnedBy by={control.pinnedBy}/>:null;
  return <>
    {isPinned&&control.pinnedBy&&!control.pinnedBy.mine&&<PinnedBy by={control.pinnedBy}/>}
    <Tooltip>
      <TooltipTrigger ref={pinButton} delay={200} render={<button type="button" onClick={()=>control.onPin?.(isPinned?null:p.id)} aria-label={pinLabel} aria-pressed={isPinned} className={cn(iconClass,isPinned&&"border-[var(--sv-stage-accent)] text-[var(--sv-stage-accent)]")}/>}>
        {isPinned?<PinOff className="size-4" aria-hidden="true"/>:<Pin className="size-4" aria-hidden="true"/>}
      </TooltipTrigger>
      <TooltipPopup portalProps={{container:container??undefined}} side="top" sideOffset={6} className="rounded-lg border-line bg-[var(--sv-stage-control,#101012)] text-ink">{pinLabel}</TooltipPopup>
    </Tooltip>
    {!mine&&<button type="button" onClick={()=>void askToStop(meeting,p.id)} aria-label={`Stop ${p.name}'s presentation`} title={`Stop ${p.name}'s presentation`} className={cn(iconClass,"hover:bg-bad hover:text-white")}><ScreenShareOff className="size-4" aria-hidden="true"/></button>}
  </>;
}

/** Shares not in front, stacked like slides on a desk. Click one to bring it forward (for you). */
function ShareStack({ shares, meeting, onPick, control }: { shares: Peer[]; meeting: Meeting; onPick: (id: string) => void; control: ShareControl }) {
  if (!shares.length) return null;
  const top = shares[0];
  return (
    <div className="pointer-events-none absolute bottom-3 left-3 z-10">
      <div className="relative" style={{ paddingTop: Math.min(shares.length - 1, 2) * 8 }}>
        {shares
          .slice(0, 3)
          .reverse()
          .map((p, i, arr) => {
            const depth = arr.length - 1 - i; // 0 = front
            return (
              <motion.div
                key={p.id}
                layout
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: -depth * 8, scale: 1 - depth * 0.05 }}
                transition={{ type: "spring", stiffness: 400, damping: 30 }}
                className={cn("pointer-events-auto relative w-40 overflow-hidden rounded-xl border border-white/15 bg-[#23211D] shadow-[0_12px_32px_-12px_rgb(0_0_0/0.8)] sm:w-48", depth > 0 && "absolute inset-x-0 bottom-0")}
                style={{ zIndex: 10 - depth }}
              >
                <button type="button" onClick={() => onPick(p.id)} aria-label={`Show ${p.id === meeting.self.id ? "your" : `${p.name}'s`} presentation`} className="group block w-full text-left">
                  <div className="relative aspect-video">
                    {depth === 0 && p.id !== meeting.self.id ? (
                      <RtkScreenshareView participant={p} meeting={meeting} hideFullScreenButton nameTagPosition="bottom-left" className="pointer-events-none !h-full !w-full" />
                    ) : (
                      <span className="grid h-full place-items-center text-ink-3">
                        <MonitorUp className="size-6" />
                      </span>
                    )}
                    <span className="absolute inset-0 grid place-items-center bg-black/0 text-xs font-semibold text-transparent transition group-hover:bg-black/50 group-hover:text-white">Show</span>
                  </div>
                  {depth === 0 && (
                    <span className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-ink-2">
                      {control.pinned === p.id ? <Pin className="size-3 shrink-0 text-brand-ink" /> : <MonitorUp className="size-3 shrink-0" />}
                      <span className="truncate">{screenOf(p, meeting)}</span>
                      {p.id === top.id && shares.length > 1 && <span className="shrink-0 text-ink-3">+{shares.length - 1}</span>}
                    </span>
                  )}
                </button>
                {/* Hosts can end a waiting share without bringing it forward first. */}
                {depth === 0 && control.canHost && p.id !== meeting.self.id && (
                  <button type="button" onClick={() => void askToStop(meeting, p.id)} aria-label={`Stop ${p.name}'s presentation`} title="Stop this presentation" className="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-full bg-[var(--sv-stage-surface,#000)]/85 text-ink hover:bg-bad hover:text-white">
                    <ScreenShareOff className="size-3.5" />
                  </button>
                )}
              </motion.div>
            );
          })}
      </div>
    </div>
  );
}

/** People beside a presentation: a column on wide screens, a row on phones. */
function PeopleRail({ people, meeting, unmirrorSelf = false, photoPreview,featured }: { people: Peer[]; meeting: Meeting; unmirrorSelf?: boolean;photoPreview?: HTMLCanvasElement|null;featured?:string }) {
  return <CameraStrip people={people} self={meeting.self.id} featured={featured} tile={p => <Tile p={p} meeting={meeting} unmirrorSelf={unmirrorSelf} photoPreview={photoPreview} contain />} />;
}

const BACK: Record<View, string> = { auto: "auto", side: "side by side", speaker: "speaker", gallery: "gallery" };

/** Serialise mode/size/page changes; fast viewport and view changes cannot race the subscription update. */
function useStagePagination(meeting: Meeting, paginated: boolean, remoteLimit: number) {
  const p = meeting.participants;
  const queue = useRef(Promise.resolve());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const desired = useRef(paginated);
  desired.current = paginated;
  useEffect(() => {
    let active = true;
    setBusy(true);
    setError("");
    queue.current = queue.current.catch(() => {}).then(async () => {
      if (!active) return;
      await configureSdkPage(p, paginated, remoteLimit);
    }).then(() => { if (active) setBusy(false); }).catch(() => {
      if (active) { setBusy(false); setError("Camera pages unavailable. Try the Speaker view or reopen Gallery."); }
    });
    return () => { active = false; };
  }, [p, paginated, remoteLimit]);
  const change = (page: number) => {
    if (busy || !paginated) return;
    setBusy(true);
    setError("");
    queue.current = queue.current.catch(() => {}).then(async () => {
      if (desired.current) await changeSdkPage(p,page);
    }).then(() => setBusy(false)).catch(() => { setBusy(false); setError("Could not change camera page. Try again."); });
  };
  // Join/leave or a resized grid can remove the last page. SDK usually clamps itself; never request an invalid page.
  const count = Math.max(1, p.pageCount);
  const current = Math.max(1, Math.min(p.currentPage || 1, count));
  useEffect(() => {
    if (paginated && !busy && p.viewMode === "PAGINATED" && p.pageCount > 0 && p.currentPage !== current) change(current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, p.currentPage, count, paginated, busy]);
  return { current, count, busy, error, change };
}
/** Leave the kit's participant tile mounted. The linework is decorative.
 * Only the audio visualizer responds to sound from the current participant. */
function AudioSpotlight({ person, title, timer }: { person: Peer; title: string; timer: StageTimer }) {
  const role = roleOf(person);
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl [container-type:size]">
      <div className="sv-audio-spotlight absolute inset-0 flex flex-col items-center justify-center bg-[radial-gradient(ellipse_at_center,#21352f,#111513_70%)] text-center text-[#f9f5e9]">
        <svg viewBox="0 0 400 400" aria-hidden className="absolute size-[min(112cqw,86cqh)]" fill="none" stroke="var(--sv-stage-accent,#e7c589)">
          {Array.from({ length: 30 }, (_, i) => (
            <ellipse key={i} cx="200" cy="200" rx={134 + i * 1.65} ry={112 + i * 0.88} transform={`rotate(${i * 5.8} 200 200)`} opacity={0.12 + i / 140} strokeWidth=".65" />
          ))}
        </svg>
        <div className="relative flex w-[min(70cqw,43cqh)] flex-col items-center">
          <div className="mb-[2cqh] flex items-center gap-2 text-[var(--sv-stage-accent,#f1d298)]">
            {person.audioEnabled ? <RtkAudioVisualizer participant={person} size="sm" /> : <MicOff className="size-4" aria-label="Muted" />}
            <span className="text-[11px] font-semibold uppercase tracking-[.15em]">{role ?? "On stage"}</span>
          </div>
          <p className="line-clamp-2 text-balance text-[clamp(18px,4cqh,36px)] font-semibold leading-tight tracking-tight [overflow-wrap:anywhere]">{person.name}</p>
          <p className="mt-2 line-clamp-2 text-balance text-[clamp(12px,2cqh,16px)] text-white/75 [overflow-wrap:anywhere]">{title}</p>
          {timer && <div className="mt-[2cqh]" aria-hidden><TimerPill timer={timer} /></div>}
        </div>
      </div>
    </div>
  );
}

export function Stage({ meeting, view, control, title, timer, unmirrorSelf = false, photoPreview,presentingActions,onOwnPresentationVisible }: { meeting: Meeting; view: View; control: ShareControl; title: string; timer: StageTimer; unmirrorSelf?: boolean;photoPreview?: HTMLCanvasElement|null;presentingActions?:ReactNode;onOwnPresentationVisible?:(visible:boolean)=>void }) {
  const compact = useCompactStage();
  const doc=useDocShow();
  const stopOwn=()=>void (doc.status==="presenting"?stopDocPresentation(meeting):meeting.self.disableScreenShare()).catch(()=>{});
  const { ref: frame, width, height } = useStageSize();
  const { people, shares, speaker, selfOnStage, total } = useStageRoster(meeting);
  const capacity = Math.min(view==="gallery"?20:12,galleryCapacity(width, height, compact));
  const [picked, setPicked] = useState<string | null>(null);
  const [cameraMode,setCameraMode]=useState<PresentationCameraMode|null>(null);
  const newest = shares[0]?.id ?? null;
  const pinned = shares.find((s) => s.id === control.pinned) ? control.pinned : null;
  // A new share, a new pin, or a new view each start fresh: a pick lasts until one of them changes.
  useEffect(() => {setPicked(null);setCameraMode(null)}, [newest, view, pinned]);

  // A pinned share that ends unpins itself (a host's client clears the key).
  const shareIds = shares.map((s) => s.id).join(",");
  const seen = useRef(new Set<string>());
  useEffect(() => {
    const now = new Set(shares.map((s) => s.id));
    if (control.canHost && control.pinned && seen.current.has(control.pinned) && !now.has(control.pinned)) control.onPin?.(null);
    seen.current = now;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- shareIds stands for the list
  }, [shareIds, control.pinned, control.canHost]);

  const front = shares.find((s) => s.id === picked) ?? shares.find((s) => s.id === pinned) ?? shares[0] ?? null;
  const sideBySide = view === "side" && shares.length > 1 && !pinned && !picked;
  const presenting = !!front && !sideBySide && (view === "auto" || view === "side" || !!picked || !!pinned);
  const ownVisible=sideBySide?shares.slice(0,4).some(p=>p.id===meeting.self.id):presenting&&front?.id===meeting.self.id;
  useEffect(()=>{onOwnPresentationVisible?.(!!ownVisible);return()=>onOwnPresentationVisible?.(false)},[ownVisible,onOwnPresentationVisible]);
  const waiting = useMemo(() => shares.filter((s) => !presenting || s.id !== front?.id), [shares, presenting, front]);
  // Keep SDK active-speaker priority while presenting or using Speaker view. Gallery pages are subscribed by the
  // SDK (including off-page audio). Reserve one of the phone's six places for the local on-stage card.
  const paginated = !sideBySide && !presenting && view !== "speaker" && view !== "side";
  const pagination = useStagePagination(meeting, paginated, capacity - Number(selfOnStage));
  const pageIds = paginated && meeting.participants.viewMode === "PAGINATED" ? new Set(meeting.participants.getPeerIdsForCurrentPage()) : null;
  const pagePeople = pageIds ? people.filter(p => p.id === meeting.self.id || pageIds.has(p.id)) : people;
  const tile = (p: Peer) => <Tile p={p} meeting={meeting} unmirrorSelf={unmirrorSelf} photoPreview={photoPreview} />;
  const pick = (id: string) => setPicked(id);


  if (sideBySide)
    return (
      <div ref={frame} className="flex h-full min-h-0 gap-2 max-sm:flex-col">
        <div className={cn("grid min-h-0 min-w-0 flex-1 gap-2", shares.length === 2 ? "sm:grid-cols-2" : "grid-cols-2")}>
          {shares.slice(0, 4).map((p) => (
            <div key={p.id} data-present-frame className="relative min-h-0 overflow-hidden rounded-2xl bg-[var(--sv-stage-surface,#000)]">
              <PresentationViewport identity={p.id} tools={p.id===meeting.self.id?<PresentTools inline/>:undefined} actions={<ShareActions p={p} meeting={meeting} control={control}/>} ownActions={p.id===meeting.self.id?presentingActions:undefined} onStop={p.id===meeting.self.id?stopOwn:undefined}><RtkScreenshareView participant={p} meeting={meeting} nameTagPosition="bottom-left" className="!h-full !w-full" /></PresentationViewport>
            </div>
          ))}
        </div>
        <PeopleRail people={people} meeting={meeting} unmirrorSelf={unmirrorSelf} photoPreview={photoPreview} />
      </div>
    );

  const mode:PresentationCameraMode=cameraMode??(view==="side"||people.length>1?"side":"float");
  if (presenting && front)
    return (
      <div ref={frame} data-presentation-layout={mode} className="relative flex h-full min-h-0 gap-2 max-sm:flex-col">
        <div data-present-frame className="relative min-h-0 min-w-0 flex-1 overflow-hidden rounded-2xl bg-[var(--sv-stage-surface,#000)]">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={front.id} initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} className="h-full w-full">
              <PresentationViewport identity={front.id} tools={front.id===meeting.self.id?<PresentTools inline/>:undefined} onStop={front.id===meeting.self.id?stopOwn:undefined} ownActions={front.id===meeting.self.id?presentingActions:undefined} actions={<>
                {picked&&(picked!==(pinned??newest)||view!=="auto")&&<button type="button" onClick={()=>setPicked(null)} className={cn(pill,"hover:bg-white/10")} title={pinned?"Back to the pinned presentation":view==="auto"?"Back to the newest":`Back to ${BACK[view]}`}>Back</button>}
                {people.length>0&&<PresentationCameraPicker mode={mode} change={setCameraMode}/>}
                <ShareActions p={front} meeting={meeting} control={control}/>
              </>}><RtkScreenshareView participant={front} meeting={meeting} nameTagPosition="bottom-left" className="!h-full !w-full" /></PresentationViewport>
            </motion.div>
          </AnimatePresence>
          <ShareStack shares={waiting} meeting={meeting} onPick={pick} control={control} />
        </div>
        {people.length>0&&<PresentationCameraRail mode={mode} compact={compact}>
          <PeopleRail people={people} meeting={meeting} featured={front.id} unmirrorSelf={unmirrorSelf} photoPreview={photoPreview}/>
        </PresentationCameraRail>}
      </div>
    );

  return (
    <div ref={frame} className="relative h-full min-h-0 w-full">
      {(view === "speaker" || view === "side") && people.length > 1 && speaker ? (
        <CameraFocus people={people} primary={speaker} paired={view==="side"} self={meeting.self.id} tile={tile}/>
      ) : (
        <CameraGallery people={pagePeople} self={meeting.self.id} tile={tile} width={width} height={height} compact={compact}
          featured={view==="auto" ? (pagePeople.find(p=>p.id===speaker?.id) ?? pagePeople[0])?.id : null}
          page={paginated ? { current: pagination.current, count: pagination.count, total, busy: pagination.busy, error: pagination.error, onChange: pagination.change } : undefined} />
      )}
      {shares.length === 0 && people.length === 1 && speaker?.videoEnabled === false && (
        <AudioSpotlight person={speaker} title={title} timer={timer} />
      )}
      <ShareStack shares={waiting} meeting={meeting} onPick={pick} control={control} />
    </div>
  );
}
