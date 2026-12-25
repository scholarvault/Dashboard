import { useEffect, useRef, useState } from "react";
import { AudioLines, Captions, Check, LoaderCircle, MicOff, X } from "lucide-react";
import { LocalNoiseController, type NoiseView, type StageMeeting } from "./noise-controller";

export type CaptionLine = { peer: string; name: string; id: string; text: string; partial: boolean; expiresAt: number; seen: number };
type Transcript = { peerId: string; id: string; name: string; transcript: string; isPartialTranscript: boolean };
/** Bounded, ephemeral live text only. Interim provider updates replace their
 * speaker's current line; we never fetch, persist or export transcripts. */
export function updateCaptionLines(previous: CaptionLine[], transcript: Transcript, now: number): CaptionLine[] {
  if (typeof transcript?.transcript !== "string" || typeof transcript.peerId !== "string") return previous;
  const text=transcript.transcript.trim().slice(-500);
  if (!text) return previous;
  const partial=!!transcript.isPartialTranscript;
  const line={peer:transcript.peerId,id:String(transcript.id??""),name:String(transcript.name||"Speaker").slice(0,100),text,partial,
    seen:now,expiresAt:now+Math.max(8000,Math.min(18000,4500+text.length*65))};
  // In the installed SDK, the final update may reuse/modify a partial ID.
  // One live line per speaker avoids duplicated interim speech.
  return [...previous.filter(v=>v.peer!==line.peer&&v.expiresAt>now),line].slice(-2);
}
const disabledNoise: NoiseView={mode:"off",selected:false,micOn:false,message:"Filter background noise from your microphone on this device."};

export function useStageAudioAccessibility(meeting: StageMeeting) {
  const control=useRef<LocalNoiseController|null>(null);
  const [noise,setNoise]=useState<NoiseView>(disabledNoise);
  const [captions,setCaptions]=useState(false);
  const [transcriptionEnabled,setTranscriptionEnabled]=useState(false);
  const [lines,setLines]=useState<CaptionLine[]>([]);
  const [screenReader,setScreenReader]=useState("");
  const [received,setReceived]=useState(false);
  const captionsSupported=!!meeting.ai && typeof meeting.ai.on==="function" && typeof meeting.ai.off==="function";
  useEffect(()=>{
    let live=true;const instance=new LocalNoiseController(meeting,next=>{if(live)setNoise(next);});control.current=instance;
    instance.start();
    const report=()=>{if(live)setTranscriptionEnabled(meeting.self.permissions.transcriptionEnabled===true);};
    const leave=({state}:{state:string})=>{if(state!=="disconnected"&&live)setCaptions(false);};
    report();setCaptions(false);setLines([]);setScreenReader("");setReceived(false);
    meeting.self.permissions.on("permissionsUpdate",report);
    meeting.self.on("roomLeft",leave);
    return()=>{live=false;if(control.current===instance)control.current=null;
      meeting.self.permissions.off("permissionsUpdate",report);meeting.self.off("roomLeft",leave);void instance.dispose();};
  },[meeting]);
  useEffect(()=>{
    setLines([]);setScreenReader("");setReceived(false);
    if(!captions || !captionsSupported)return;
    let active=true;const ai=meeting.ai;
    const onTranscript=(entry:Transcript)=>{
      if(!active || typeof entry?.transcript!=="string" || !entry.transcript.trim())return;
      setReceived(true);setLines(current=>updateCaptionLines(current,entry,Date.now()));
      // Assistive announcements contain only final updates, not every interim word.
      if(!entry.isPartialTranscript)setScreenReader(`${entry.name||"Speaker"}: ${entry.transcript.trim().slice(-500)}`);
    };
    ai.on("transcript",onTranscript);
    const timer=window.setInterval(()=>{const now=Date.now();setLines(current=>{
      const next=current.filter(v=>v.expiresAt>now);return next.length===current.length?current:next;
    });},500);
    return()=>{active=false;window.clearInterval(timer);ai.off("transcript",onTranscript);};
  },[meeting,captions,captionsSupported]);
  return {noise,setNoiseEnabled:(on:boolean)=>control.current?.setEnabled(on),captions,captionsSupported,transcriptionEnabled,
    setCaptionsEnabled:(on:boolean)=>setCaptions(on&&captionsSupported),lines,screenReader,received};
}
export type StageAudioAccess=ReturnType<typeof useStageAudioAccessibility>;

function Toggle({checked,disabled,onChange,label}:{checked:boolean;disabled?:boolean;onChange:(on:boolean)=>void;label:string}) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled}
    onClick={()=>onChange(!checked)} className={`relative flex h-7 w-12 shrink-0 items-center rounded-full border p-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sv-stage-accent)] disabled:opacity-40 ${checked?"border-[var(--sv-stage-accent)] bg-[var(--sv-stage-accent)] text-black":"border-line bg-sunken text-ink-2"}`}>
    <span className={`grid size-5 place-items-center rounded-full bg-current transition-transform motion-reduce:transition-none ${checked?"translate-x-5":"translate-x-0"}`}>
      {checked&&<Check className="size-3 text-[var(--sv-stage-accent)]"/>}
    </span>
  </button>;
}
export function StageAudioAccessibilityPanel({access}:{access:StageAudioAccess}) {
  const {noise}=access;
  return <div className="space-y-3 text-ink" data-stage-interactive>
    <h2 className="text-base font-semibold">Audio &amp; captions</h2>
    <section className="rounded-2xl border border-line bg-[var(--sv-stage-surface,#151515)] p-3 space-y-2" aria-label="Microphone noise cancellation">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-line bg-sunken"><AudioLines className="size-5"/></span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold">Noise cancellation</h3>
          <p className="text-xs text-ink-2 leading-relaxed">Local AI microphone filter; no transcription or recording.</p>
        </div>
        <Toggle checked={noise.selected} disabled={noise.mode==="unavailable"} label="Noise cancellation" onChange={access.setNoiseEnabled}/>
      </div>
      <div role="status" className={`flex items-start gap-2 text-xs leading-relaxed ${noise.mode==="error"?"text-bad":"text-ink-2"}`}>
        {noise.mode==="loading"?<LoaderCircle className="mt-px size-4 shrink-0 animate-spin motion-reduce:animate-none"/>:noise.mode==="active"?<Check className="size-4 shrink-0 text-[var(--sv-stage-accent)]"/>:noise.mode==="waiting"?<MicOff className="size-4 shrink-0"/>:null}
        <span>{noise.message}</span>
      </div>
    </section>
    <section className="rounded-2xl border border-line bg-[var(--sv-stage-surface,#151515)] p-3 space-y-2" aria-label="Live captions">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-line bg-sunken"><Captions className="size-5"/></span>
        <div className="min-w-0 flex-1"><h3 className="text-sm font-semibold">Live captions</h3><p className="text-xs text-ink-2 leading-relaxed">Show received captions on your own screen.</p></div>
        <Toggle checked={access.captions} disabled={!access.captionsSupported} label="Show live captions" onChange={access.setCaptionsEnabled}/>
      </div>
      <p role="status" className="text-xs text-ink-2 leading-relaxed">
        {!access.captionsSupported?"Captions are unavailable in this meeting client.":access.captions&&access.received?"Receiving live captions.":access.transcriptionEnabled?"Your speaker preset has transcription enabled by the organizer. Hiding captions does not stop provider transcription.":"Your preset has no transcription enabled. Captions appear only if the organizer has enabled transcription for speakers and Cloudflare sends them."}
      </p>
      <p className="text-[11px] text-ink-3 leading-relaxed">This switch never activates cloud transcription. Organizer-enabled transcription uses Cloudflare Workers AI model pricing and can incur account charges. <a href="https://developers.cloudflare.com/realtime/realtimekit/ai/transcription/#billing-and-free-plan-limits" target="_blank" rel="noreferrer" className="underline underline-offset-2">Pricing &amp; languages</a></p>
    </section>
  </div>;
}

export function StageLiveCaptions({access}:{access:StageAudioAccess}) {
  if(!access.captions)return null;
  return <div className="pointer-events-none absolute inset-x-2 bottom-2 z-40 flex justify-center sm:inset-x-4 sm:bottom-4" data-stage-interactive>
    <div className="pointer-events-auto flex max-w-[min(100%,48rem)] min-w-0 items-start gap-2 rounded-xl border border-white/15 bg-black/90 px-3 py-2 text-sm text-white shadow-float sm:px-4" aria-label="Live captions" role="region">
      <div className="min-w-0 flex-1 space-y-1.5">
        {access.lines.length?access.lines.map(line=><p key={`${line.peer}:${line.id}`} className="break-words leading-snug"><span className="font-semibold text-[var(--sv-stage-accent,#E0A145)]">{line.name}: </span>{line.text}</p>):<p role="status" className="text-xs text-white/75">{access.received?"Waiting for the next speaker…":access.transcriptionEnabled?"Listening for captions…":"Waiting for organizer-enabled captions…"}</p>}
        <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">{access.screenReader}</span>
      </div>
      <button type="button" onClick={()=>access.setCaptionsEnabled(false)} aria-label="Hide live captions" title="Hide live captions" className="grid size-8 shrink-0 place-items-center rounded-lg text-white/70 hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white"><X className="size-4"/></button>
    </div>
  </div>;
}
