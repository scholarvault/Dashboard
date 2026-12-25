import { useEffect, useRef, useState } from "react";
import type { useRealtimeKitClient } from "@cloudflare/realtimekit-react";
import { MicOff, X } from "lucide-react";
import { toast } from "@/components/hairline/toast-stack";

type Meeting = NonNullable<ReturnType<typeof useRealtimeKitClient>[0]>;

// This does not enable or publish an SDK track. A distinct local stream exists only
// while an explicitly opted-in user is muted, able to speak, and viewing this room.
export function useMutedReminder(meeting: Meeting | null, active: boolean) {
  const [enabled,setEnabled]=useState(false);
  const [hint,setHint]=useState(false);
  const [available,setAvailable]=useState(false);
  const context=useRef<AudioContext|null>(null);
  const [failure,setFailure]=useState("");
  const lastDevice=useRef<string|undefined>(undefined);
  const dismiss=()=>setHint(false);
  function toggle() {
    if(enabled){setEnabled(false);setHint(false);return;}
    if(!navigator.mediaDevices?.getUserMedia||!window.AudioContext) {
      toast.info("Muted mic alerts are not supported in this browser.");return;
    }
    try{
      context.current??=new AudioContext();
      void context.current.resume().catch(()=>{});
      setFailure("");setEnabled(true);
    }catch{toast.info("Muted mic alerts are not supported in this browser.");}
  }
  useEffect(()=>{
    if(!enabled&&context.current){void context.current.close().catch(()=>{});context.current=null;}
  },[enabled]);
  useEffect(()=>()=>{if(context.current){void context.current.close().catch(()=>{});context.current=null;}},[]);
  // A permission change or SDK audio toggle immediately releases the local-only stream.
  useEffect(()=>{
    if(!meeting||!active){setAvailable(false);setHint(false);return;}
    let disposed=false, revision=0, stream:MediaStream|null=null, source:MediaStreamAudioSourceNode|null=null;
    let analyser:AnalyserNode|null=null, timer=0, hide=0, pending=false;
    let frames=0, quiet=0, armed=true, lastHint=0;
    const stop=()=>{
      revision++;pending=false;
      window.clearInterval(timer);window.clearTimeout(hide);
      source?.disconnect();source=null;analyser?.disconnect();analyser=null;
      stream?.getTracks().forEach(t=>t.stop());stream=null;
      frames=0;quiet=0;armed=true;setHint(false);
    };
    const permitted=()=>meeting.self.permissions.canProduceAudio==="ALLOWED";
    const shouldListen=()=>!disposed&&active&&enabled&&permitted()&&!meeting.self.audioEnabled&&document.visibilityState==="visible";
    const sync=()=>{
      const allowed=permitted();setAvailable(allowed);
      const device=meeting.self.audioTrack?.getSettings().deviceId;
      if(meeting.self.audioEnabled&&device)lastDevice.current=device;
      if(!shouldListen()){stop();return;}
      if(stream||pending)return;
      const ac=context.current;
      if(!ac||ac.state==="closed")return;
      pending=true; const attempt=++revision;
      const current=()=>attempt===revision&&shouldListen();
      const audio:MediaTrackConstraints={echoCancellation:true,noiseSuppression:true,autoGainControl:false,...(lastDevice.current?{deviceId:{ideal:lastDevice.current}}:{})};
      void navigator.mediaDevices.getUserMedia({audio,video:false}).then(s=>{
        if(!current()){s.getTracks().forEach(t=>t.stop());return;}
        pending=false;stream=s;
        try {
          source=ac.createMediaStreamSource(s);analyser=ac.createAnalyser();
          analyser.fftSize=1024;source.connect(analyser); // no destination or recording
          const samples=new Float32Array(analyser.fftSize);
          timer=window.setInterval(()=>{
            if(!shouldListen()){stop();return;}
            if(!analyser||ac.state!=="running")return;
            analyser.getFloatTimeDomainData(samples);
            let sum=0;for(const x of samples)sum+=x*x;
            const loud=Math.sqrt(sum/samples.length)>0.024;
            if(loud){frames++;quiet=0;}else{quiet++;frames=Math.max(0,frames-2);if(quiet>=6)armed=true;}
            const now=Date.now();
            if(frames>=5&&armed&&now-lastHint>12000){
              armed=false;lastHint=now;setHint(true);window.clearTimeout(hide);
              hide=window.setTimeout(()=>setHint(false),4500);
            }
          },100);
          s.getAudioTracks().forEach(t=>t.addEventListener("ended",()=>{
            if(current()){stop();setFailure("Microphone access ended");setEnabled(false);}
          },{once:true}));
        }catch{stop();setFailure("Could not check the microphone");setEnabled(false);}
      }).catch(()=>{
        if(current()){pending=false;setFailure("Allow microphone access to use muted mic alerts");setEnabled(false);}
      });
    };
    sync();
    meeting.self.on("audioUpdate",sync);
    meeting.self.permissions.on("permissionsUpdate",sync);
    document.addEventListener("visibilitychange",sync);
    return ()=>{
      disposed=true;stop();
      meeting.self.removeListener("audioUpdate",sync);
      meeting.self.permissions.removeListener("permissionsUpdate",sync);
      document.removeEventListener("visibilitychange",sync);
    };
  },[meeting,active,enabled]);
  useEffect(()=>{if(failure)toast.info(failure);},[failure]);
  return {enabled,available,hint,toggle,dismiss};
}
export type MutedReminder = ReturnType<typeof useMutedReminder>;
export function MutedReminderHint({reminder}:{reminder:MutedReminder}) {
  if(!reminder.hint)return null;
  return <div role="status" className="flex max-w-full items-center gap-2 rounded-xl border border-line bg-[var(--sv-stage-surface)] px-3 py-2 text-sm text-ink shadow-float">
    <MicOff className="size-4 shrink-0 text-bad"/>
    <span className="min-w-0 flex-1">Trying to speak? Your microphone is muted.</span>
    <button type="button" aria-label="Dismiss microphone reminder" className="grid size-8 shrink-0 place-items-center rounded-lg text-ink-3 hover:bg-sunken" onClick={reminder.dismiss}><X className="size-4"/></button>
  </div>;
}
