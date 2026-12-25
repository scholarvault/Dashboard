/**
 * Audio is independent of the camera gallery: one real, attached media element
 * per subscribed remote microphone or screen-audio track. Never include self,
 * combine unrelated tracks in an element, or stop SDK-owned tracks.
 */
import {useEffect,useRef,useState} from "react";
import type {useRealtimeKitClient} from "@cloudflare/realtimekit-react";
import {selectedSpeakerId} from "./Devices";
type Meeting=NonNullable<ReturnType<typeof useRealtimeKitClient>[0]>;
type Emitter={on:(event:string,fn:()=>void)=>void;removeListener:(event:string,fn:()=>void)=>void};
type AudioKind="microphone"|"presentation";
type Issue="blocked"|"stalled"|"speaker"|"waiting";
type SinkAudio=HTMLAudioElement & {sinkId?:string;setSinkId?:(id:string)=>Promise<void>};
type Entry={track:MediaStreamTrack;kind:AudioKind;audio:SinkAudio;stream:MediaStream;issue:Issue|null;lastTime:number;lastProgress:number;generation:number;route:string|null;pending:boolean;stop:()=>void};
const live=(track:MediaStreamTrack|null|undefined):track is MediaStreamTrack=>!!track&&track.kind==="audio"&&track.readyState==="live";

export function useStageAudio(meeting:Meeting,active:boolean=true){
  const root=useRef<HTMLDivElement|null>(null);
  const engine=useRef<{retry:()=>void}|null>(null);
  const [issue,setIssue]=useState<Issue|null>(null);
  useEffect(()=>{
    const host=root.current;
    if(!active||!host){setIssue(null);return;}
    let disposed=false,missingSince=0,lastIssue:Issue|null=null;
    const entries=new Map<string,Entry>();
    const publish=()=>{
      if(disposed)return;
      const order:Issue[]=["speaker","blocked","stalled","waiting"];
      const issues=[...entries.values()].map(e=>e.issue);
      const next=order.find(s=>issues.includes(s))??(missingSince&&Date.now()-missingSince>5000?"waiting":null);
      if(next!==lastIssue){lastIssue=next;setIssue(next);}
    };
    const sink=()=>{try{return selectedSpeakerId(meeting)||"default";}catch{return "default";}};
    const play=(entry:Entry)=>{
      if(disposed||entry.pending||entry.route===null||entry.issue==="speaker"||!live(entry.track))return;
      const generation=entry.generation;
      entry.pending=true;
      // Call in this task (important on iOS for an explicit Retry audio gesture).
      let task:Promise<void>;
      try{task=Promise.resolve(entry.audio.play());}catch(e){task=Promise.reject(e);}
      void task.then(()=>{
        if(disposed||entry.generation!==generation)return;
        entry.issue=null;entry.lastProgress=Date.now();entry.lastTime=entry.audio.currentTime;publish();
      },error=>{
        if(disposed||entry.generation!==generation)return;
        entry.issue=error?.name==="NotAllowedError"?"blocked":"stalled";publish();
      }).finally(()=>{if(entry.generation===generation)entry.pending=false;});
    };
    function route(entry:Entry,deviceId:string){
      const target=deviceId==="default"?"":deviceId;
      // Browsers without output selection (iOS) follow the OS. A stale selected
      // device is not silently swapped to a different audible sink.
      const hasSink=typeof (entry.audio as unknown as {setSinkId?:unknown}).setSinkId==="function";
      const actual=hasSink?target:"";
      if(entry.route===actual&&entry.issue!=="speaker")return;
      entry.generation++;entry.pending=false;const generation=entry.generation;
      entry.route=null;entry.issue=null;entry.audio.pause();
      const ready=()=>{
        if(disposed||generation!==entry.generation)return;
        entry.route=actual;entry.issue=null;play(entry);publish();
      };
      if(!hasSink||(entry.audio.sinkId??"")===actual){ready();return;}
      void entry.audio.setSinkId(actual).then(ready,()=>{
        if(disposed||generation!==entry.generation)return;
        entry.issue="speaker";entry.route=null;publish();
      });
    }
    function make(key:string,track:MediaStreamTrack,kind:AudioKind){
      const audio=document.createElement("audio") as SinkAudio;
      audio.autoplay=false;audio.setAttribute("playsinline","");audio.muted=false;audio.volume=1;
      audio.dataset.stageAudioKind=kind;audio.dataset.stageRemoteAudio="true";
      const stream=new MediaStream([track]);
      audio.srcObject=stream;host!.appendChild(audio);
      const entry:Entry={track,kind,audio,stream,issue:null,lastTime:0,lastProgress:Date.now(),route:null,generation:0,pending:false,stop:()=>{}};
      const changed=()=>{if(disposed)return;sync();if(!track.muted&&entry.audio.paused)play(entry);};
      const error=()=>{if(disposed)return;entry.issue="stalled";publish();};
      track.addEventListener("mute",changed);track.addEventListener("unmute",changed);track.addEventListener("ended",changed);
      audio.addEventListener("error",error);
      entry.stop=()=>{
        entry.generation++;entry.pending=false;
        track.removeEventListener("mute",changed);track.removeEventListener("unmute",changed);track.removeEventListener("ended",changed);
        audio.removeEventListener("error",error);audio.pause();audio.srcObject=null;audio.remove();
      };
      entries.set(key,entry);route(entry,sink());
    }
    function sync(){
      if(disposed)return;
      const next=new Map<string,{track:MediaStreamTrack;kind:AudioKind}>();
      const seen=new Set<string>();
      let missing=false;
      for(const peer of meeting.participants.joined.toArray()){
        if(peer.id===meeting.self.id)continue;
        const add=(kind:AudioKind,enabled:boolean,track:MediaStreamTrack|null|undefined)=>{
          if(!enabled)return;
          if(!live(track)){missing=true;return;}
          if(seen.has(track.id))return;seen.add(track.id);
          next.set(peer.id+":"+kind,{track,kind});
        };
        add("microphone",peer.audioEnabled,peer.audioTrack);
        // Video-only shares deliberately have no audio and must not create a warning.
        if(peer.screenShareEnabled&&peer.screenShareTracks?.audio)add("presentation",true,peer.screenShareTracks.audio);
      }
      missingSince=missing?(missingSince||Date.now()):0;
      for(const [key,entry] of entries){if(next.get(key)?.track!==entry.track){entry.stop();entries.delete(key);}}
      for(const [key,desc] of next){const existing=entries.get(key);if(!existing)make(key,desc.track,desc.kind);else if(existing.route!==null&&existing.audio.paused&&!existing.issue&&!existing.pending)play(existing);}
      publish();
    }
    const onDevice=()=>{for(const entry of entries.values())route(entry,sink());};
    const explicit=(event:Event)=>{const detail=(event as CustomEvent<{meeting?:Meeting;deviceId?:string}>).detail;if(detail?.meeting!==meeting)return;for(const entry of entries.values())route(entry,detail.deviceId||sink());};
    const joined=meeting.participants.joined as unknown as Emitter;
    const participants=meeting.participants as unknown as Emitter;
    const self=meeting.self as unknown as Emitter;
    const events=["participantJoined","participantLeft","participantsCleared","participantsUpdate","audioUpdate","screenShareUpdate","participantUpdated","stageStatusUpdate"];
    events.forEach(e=>joined.on(e,sync));
    participants.on("participantsUpdate",sync);self.on("deviceUpdate",onDevice);
    navigator.mediaDevices?.addEventListener("devicechange",onDevice);
    window.addEventListener("sv:stage-speaker",explicit);
    const tick=()=>{
      sync();const now=Date.now();
      if(document.visibilityState!=="visible"){for(const e of entries.values())e.lastProgress=now;return;}
      for(const e of entries.values()){
        if(e.pending||e.route===null||e.track.muted||!e.track.enabled){e.lastProgress=now;continue;}
        const t=e.audio.currentTime;
        if(t>e.lastTime+0.015){e.lastProgress=now;e.lastTime=t;if(e.issue==="stalled")e.issue=null;}
        else if(!e.issue&&now-e.lastProgress>3500){e.issue="stalled";}
      }
      publish();
    };
    const timer=window.setInterval(tick,1000);
    const retry=()=>{
      sync();
      for(const e of entries.values()){
        if(e.issue==="speaker"||e.route===null){route(e,sink());continue;}
        // Reattach the same remote track; the SDK owns it and stays connected.
        e.generation++;e.pending=false;e.issue=null;e.audio.pause();
        e.audio.srcObject=null;e.stream=new MediaStream([e.track]);e.audio.srcObject=e.stream;
        e.lastTime=0;e.lastProgress=Date.now();play(e);
      }
      missingSince=missingSince?Date.now():0;publish();
    };
    engine.current={retry};sync();
    return ()=>{
      disposed=true;engine.current=null;clearInterval(timer);
      events.forEach(e=>joined.removeListener(e,sync));participants.removeListener("participantsUpdate",sync);self.removeListener("deviceUpdate",onDevice);
      navigator.mediaDevices?.removeEventListener("devicechange",onDevice);window.removeEventListener("sv:stage-speaker",explicit);
      for(const e of entries.values())e.stop();entries.clear();
    };
  },[meeting,active]);
  return {root,issue,retry:()=>engine.current?.retry()};
}
export const audioIssueText:Record<Issue,string>={
  blocked:"Your browser blocked meeting audio.",
  stalled:"Meeting audio is not playing. Check your speaker or retry audio.",
  speaker:"The selected speaker is unavailable. Choose another output in audio settings.",
  waiting:"Waiting for a participant's audio track.",
};
