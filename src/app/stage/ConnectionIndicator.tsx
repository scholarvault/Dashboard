/**
 * Live diagnostics from RealtimeKit, with actual media-track and playback states.
 * No polling provider APIs, capturing microphones, or sending diagnostics.
 * The SDK's native Network Indicator only appears on weak video scores; the
 * accessible summary is independent so audio failures are never hidden.
 */
import { useEffect, useRef, useState, type RefObject } from "react";
import type { useRealtimeKitClient } from "@cloudflare/realtimekit-react";
import { RtkNetworkIndicator } from "@cloudflare/realtimekit-react-ui";
import { AudioLines, AlertTriangle, Signal, WifiOff, Video, MonitorUp, Mic, Volume2 } from "lucide-react";
import { Popover, PopoverPopup, PopoverTrigger, PopoverTitle } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { useShared } from "./present/share";
import {
  connectionHealth, freshMetric, keyFor, metricFrom, metricsText, playbackLabel,
  trackLabel, trackState, type MediaMetric, type PlaybackIssue, type ScoreEvent, type StreamRow,
  type StreamKind, type Direction,
} from "./connection-health";

type Meeting = NonNullable<ReturnType<typeof useRealtimeKitClient>[0]>;
type Row = StreamRow & { label: string; explanation?: string; localTrack?: MediaStreamTrack };
type Peer = { id:string; name?:string; audioEnabled:boolean; videoEnabled:boolean; screenShareEnabled:boolean;
  audioTrack?:MediaStreamTrack; videoTrack?:MediaStreamTrack;
  screenShareTracks?: {audio?:MediaStreamTrack;video?:MediaStreamTrack} };
type CaptureKind = "audio" | "video" | "screenshare";
const permissionMessage = (message: string) =>
  message === "DENIED" || message === "SYSTEM_DENIED" ? "Permission denied" :
    message === "COULD_NOT_START" ? "Device could not start" : "Capture failed";

function rowsFor(meeting: Meeting, captured?: MediaStreamTrack | null): Row[] {
  const result: Row[] = [];
  const add = (peer: Peer, direction: Direction, kind: StreamKind, active: boolean,
    track: MediaStreamTrack|undefined|null, share = false, explanation?:string) => {
    const own = direction==="send";
    const label = share ? kind==="audio" ? "Shared audio" : "Screen share" :
      kind==="audio" ? "Microphone" : "Camera";
    result.push({key:keyFor(direction,peer.id,kind,share),owner:own?"You":peer.name||"Participant",
      direction,kind,active,track,share,label:direction==="send" ? "Your " + label.toLowerCase() : label,
      explanation,localTrack:own?track??undefined:undefined});
  };
  const self:Peer = meeting.self;
  add(self,"send","audio",self.audioEnabled,self.audioTrack);
  add(self,"send","video",self.videoEnabled,self.videoTrack);
  if(self.screenShareEnabled || captured) {
    add(self,"send","video",self.screenShareEnabled,self.screenShareTracks?.video,true);
    const track = self.screenShareTracks?.audio;
    const wanted = !!(track || captured);
    const sourceMuted = captured && (captured.muted || captured.readyState==="ended" || !captured.enabled);
    add(self,"send","audio",wanted,sourceMuted ? captured : track,true,
      !wanted ? "Video-only share; no audio was captured." :
        !track ? "Audio was captured but is not published." :
          sourceMuted ? "The captured source is muted or ended." : undefined);
  }
  for(const p of meeting.participants.joined.toArray() as Peer[]) {
    if(p.id===self.id)continue;
    if(p.audioEnabled)add(p,"receive","audio",true,p.audioTrack);
    // Video quality is measured only when the SDK supplies a subscribed track.
    if(p.videoEnabled)add(p,"receive","video",!!p.videoTrack,p.videoTrack,false,!p.videoTrack?"Camera on; not currently subscribed.":undefined);
    if(p.screenShareEnabled){
      add(p,"receive","video",!!p.screenShareTracks?.video,p.screenShareTracks?.video,true,
        !p.screenShareTracks?.video?"Share on; not currently subscribed.":undefined);
      add(p,"receive","audio",!!p.screenShareTracks?.audio,p.screenShareTracks?.audio,true,
        !p.screenShareTracks?.audio?"No shared-audio track published.":undefined);
    }
  }
  return result;
}

function TransportRow({ label, state }: {label:string;state?:string}) {
  const tone=state==="connected"?"text-green-400":state==="failed"||state==="disconnected"||state==="closed"?"text-red-300":
    state==="connecting"||state==="reconnecting"?"text-amber-300":"text-white/60";
  return <div className="flex items-center justify-between gap-2"><span className="text-white/70">{label}</span><span className={cn("capitalize",tone)}>{state||"Unknown"}</span></div>;
}

function StreamDetails({row,metric,error}:{row:Row;metric?:MediaMetric;error?:string}) {
  const Icon=row.share?row.kind==="audio"?AudioLines:MonitorUp:row.kind==="audio"?Mic:Video;
  const state=trackState(row.active,row.track);
  const settings = row.localTrack && row.kind==="video" && state==="live" ? row.localTrack.getSettings?.():undefined;
  return <li className="flex items-start gap-2.5 rounded-xl border border-white/10 px-3 py-2.5">
    <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-white/60"/>
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <span className="text-xs font-medium text-white">{row.direction==="receive" ? row.owner+" · "+row.label : row.label}</span>
        <span className={cn("text-[11px]",error||state==="ended"||state==="absent"||state==="disabled"||state==="muted"?"text-amber-300":"text-white/60")}>
          {error || (row.explanation&&!row.active ? "Not available" : trackLabel[state])}
        </span>
      </div>
      {row.explanation&&<p className="mt-0.5 text-[11px] leading-relaxed text-white/65">{row.explanation}</p>}
      {state==="live"&&<p className="mt-0.5 break-words text-[11px] leading-relaxed text-white/75">{metricsText(metric,row.kind)}</p>}
      {settings?.width && settings.height && <p className="text-[11px] text-white/55">Local source: {settings.width} × {settings.height}{settings.frameRate? " · "+Math.round(settings.frameRate)+" fps":""}</p>}
    </div>
  </li>;
}

export function ConnectionIndicator({meeting,audioIssue,retryAudio,container}: {
  meeting: Meeting; audioIssue: PlaybackIssue; retryAudio:()=>void; container?:RefObject<HTMLElement|null>;
}) {
  const [open,setOpen]=useState(false);
  const [now,setNow]=useState(Date.now);
  const [errors,setErrors]=useState<Partial<Record<CaptureKind,string>>>({});
  const scores=useRef<Record<string,MediaMetric>>({});
  const shared=useShared();
  const shareRef=useRef(shared.audioTrack);
  shareRef.current=shared.audioTrack;
  useEffect(()=>{
    scores.current={}; setErrors({}); setNow(Date.now());
    const tick=()=>setNow(Date.now());
    const save=(direction:Direction,event:ScoreEvent)=>{
      if(event.kind!=="audio" && event.kind!=="video")return;
      const peerId=direction==="send"?meeting.self.id:event.participantId;
      if(!peerId)return;
      const key=keyFor(direction,peerId,event.kind,event.isScreenshare);
      const row=rowsFor(meeting,shareRef.current).find(row=>row.key===key);
      if(!row?.active||row.track?.readyState!=="live")return;
      scores.current[key]=metricFrom(event,row.track.id,Date.now());tick();
    };
    const outgoing=(event:ScoreEvent)=>save("send",event);
    // Core 2.2 types emit (participant, payload); tolerate the documented one-payload form as well.
    const incoming=(peer:Peer,event?:ScoreEvent)=>{
      const payload=event??(peer as unknown as ScoreEvent);
      save("receive",{...payload,participantId:payload.participantId??peer.id});
    };
    const permission=(event:{kind:CaptureKind;message:string})=>{
      setErrors(last=>({...last,[event.kind]:permissionMessage(event.message)}));tick();
    };
    function clearError(kind:CaptureKind,enabled:boolean) {
      if(enabled)setErrors(last=>last[kind]?{...last,[kind]:undefined}:last);
      tick();
    }
    const audioUpdate=()=>clearError("audio",meeting.self.audioEnabled);
    const videoUpdate=()=>clearError("video",meeting.self.videoEnabled);
    const shareUpdate=()=>clearError("screenshare",meeting.self.screenShareEnabled);
    meeting.self.on("mediaScoreUpdate",outgoing);
    meeting.participants.joined.on("mediaScoreUpdate",incoming);
    meeting.self.on("mediaPermissionError",permission);
    meeting.self.on("audioUpdate",audioUpdate);
    meeting.self.on("videoUpdate",videoUpdate);
    meeting.self.on("screenShareUpdate",shareUpdate);
    meeting.meta.on("socketConnectionUpdate",tick);
    meeting.meta.on("mediaConnectionUpdate",tick);
    window.addEventListener("offline",tick);window.addEventListener("online",tick);
    const timer=window.setInterval(()=>{
      // Expire disconnected participants and old track samples rather than showing old stats forever.
      const rows=rowsFor(meeting,shareRef.current);
      const currentTime=Date.now();
      for(const key of Object.keys(scores.current)){
        const row=rows.find(row=>row.key===key);
        if(!row||!freshMetric(row,scores.current[key],currentTime))delete scores.current[key];
      }
      tick();
    },1000);
    return()=>{
      clearInterval(timer);
      meeting.self.off("mediaScoreUpdate",outgoing);
      meeting.participants.joined.off("mediaScoreUpdate",incoming);
      meeting.self.off("mediaPermissionError",permission);
      meeting.self.off("audioUpdate",audioUpdate);
      meeting.self.off("videoUpdate",videoUpdate);
      meeting.self.off("screenShareUpdate",shareUpdate);
      meeting.meta.off("socketConnectionUpdate",tick);
      meeting.meta.off("mediaConnectionUpdate",tick);
      window.removeEventListener("offline",tick);window.removeEventListener("online",tick);
    };
  },[meeting]);
  const rows=rowsFor(meeting,shared.audioTrack);
  const socket=meeting.meta?.socketState?.state;
  const send=meeting.meta?.mediaState?.send?.state;
  const receive=meeting.meta?.mediaState?.recv?.state;
  const remote=rows.filter(row=>row.direction==="receive");
  const local=rows.filter(row=>row.direction==="send");
  const health=connectionHealth({online:navigator.onLine, socket,send,receive,rows,metrics:scores.current,now,issue:audioIssue,
    captureFailed:Object.values(errors).some(Boolean)});
  const colour=health.tone==="good"?"text-green-400":health.tone==="warn"?"text-amber-300":
    health.tone==="bad"?"text-red-300":"text-white/70";
  const HealthIcon=health.tone==="bad"?WifiOff:health.tone==="warn"?AlertTriangle:Signal;
  const errorFor=(row:Row)=>row.direction==="send"?errors[row.share?"screenshare":row.kind]:undefined;
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger render={<button type="button" aria-label={"Connection details: "+health.label} title={health.label+" · View connection details"}
      className={cn("relative flex size-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-[var(--sv-stage-accent)]",colour)}/>}>
      <HealthIcon aria-hidden="true" className="size-[18px]"/>
    </PopoverTrigger>
    <PopoverPopup side="bottom" align="end" sideOffset={7} portalProps={container?{container}:undefined}
      className="w-[min(24rem,calc(100vw-1rem))] rounded-2xl border-white/15 bg-[var(--sv-stage-surface,#111)] text-white shadow-2xl">
      <div className="max-h-[65dvh] space-y-3 overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch]">
        <div className="flex items-center justify-between gap-2">
          <div><PopoverTitle className="text-sm tracking-tight">Connection details</PopoverTitle><p className="mt-1 text-[11px] text-white/60">Measured on your device · updates live</p></div>
          <span className={cn("flex items-center gap-1.5 text-xs font-semibold",colour)}><HealthIcon aria-hidden="true" className="size-4"/>{health.label}</span>
        </div>
        <p className="text-xs leading-relaxed text-white/70">{health.detail}</p>
          <div className={cn("flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs",
            audioIssue?"border-amber-400/30 text-amber-200":"border-white/10 text-white/70")}>
            <span className="flex items-center gap-2"><Volume2 aria-hidden="true" className="size-4"/>{
              audioIssue?playbackLabel[audioIssue]:remote.some(row=>row.active&&row.kind==="audio")?
                "No playback error detected":"No incoming audio active"
            }</span>
            {audioIssue&&<button type="button" onClick={retryAudio} className="rounded-full border border-current px-3 py-1.5 font-medium">Retry audio</button>}
          </div>
        <div className="rounded-xl border border-white/10 bg-white/[.035] px-3 py-2 text-xs space-y-1.5">
          <TransportRow label="Signaling" state={socket}/>
          <TransportRow label="Sending media" state={send}/>
          <TransportRow label="Receiving media" state={receive}/>
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-white/60">Outgoing streams</h3>
            {/* SDK indicator reports weak camera video only; summary covers all media. */}
            {meeting.self.videoEnabled && <RtkNetworkIndicator meeting={meeting} participant={meeting.self} isScreenShare={false}
              className="!size-5" aria-hidden="true"/>}
          </div>
          <ul className="space-y-1.5">{local.map(row=><StreamDetails key={row.key} row={row} metric={freshMetric(row,scores.current[row.key],now)} error={errorFor(row)}/>)}</ul>
        </div>
        <div className="space-y-1.5">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-white/60">Incoming streams</h3>
          {remote.length?<ul className="space-y-1.5">{remote.map(row=><StreamDetails key={row.key} row={row} metric={freshMetric(row,scores.current[row.key],now)}/>)}</ul>:
            <p className="text-xs text-white/60">No incoming streams are currently active.</p>}

        </div>
        <p className="text-[11px] leading-relaxed text-white/55">Packet loss, bitrate, resolution and frame rate are shown only when RealtimeKit reports fresh per-stream measurements. A connected transport is not a guarantee of sound or picture quality.</p>
      </div>
    </PopoverPopup>
  </Popover>;
}
