import { useEffect, useRef, useState } from "react";
import { AudioLines, Check, ChevronRight, LoaderCircle, MicOff, Settings2 } from "lucide-react";
import type { MutedReminder } from "../muted-reminder";
import { LocalNoiseController, type NoiseView, type StageMeeting } from "./noise-controller";

const disabledNoise: NoiseView={mode:"off",selected:false,micOn:false,message:"Reduces background noise while you speak."};

export function useStageAudioAccessibility(meeting: StageMeeting | null | undefined) {
  const control=useRef<LocalNoiseController|null>(null);
  const [noise,setNoise]=useState<NoiseView>(disabledNoise);
  useEffect(()=>{
    if(!meeting){setNoise(disabledNoise);return;}
    let live=true;const instance=new LocalNoiseController(meeting,next=>{if(live)setNoise(next);});control.current=instance;
    instance.start();
    return()=>{live=false;if(control.current===instance)control.current=null;void instance.dispose();};
  },[meeting]);
  return {noise,setNoiseEnabled:(on:boolean)=>control.current?.setEnabled(on)};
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
export function StageAudioAccessibilityPanel({access,reminder,onDeviceSettings}:{access:StageAudioAccess;reminder?:MutedReminder;onDeviceSettings?:()=>void}) {
  const {noise}=access;
  return <div className="space-y-3 text-ink" data-stage-interactive>
    <h2 className="text-base font-semibold">Settings</h2>
    {onDeviceSettings&&<button type="button" onClick={onDeviceSettings} className="flex w-full items-center gap-3 rounded-2xl border border-line bg-surface p-3 text-left hover:bg-sunken focus-visible:outline-2 focus-visible:outline-[var(--sv-stage-accent)]"><span className="grid size-9 shrink-0 place-items-center rounded-xl border border-line bg-sunken"><Settings2 className="size-5"/></span><span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Microphone and camera</span><span className="text-xs text-ink-2">Choose your devices and test your audio.</span></span><ChevronRight className="size-4 shrink-0 text-ink-3"/></button>}
    <section className="rounded-2xl border border-line bg-[var(--sv-stage-surface,#151515)] p-3 space-y-2" aria-label="Microphone noise cancellation">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-line bg-sunken"><AudioLines className="size-5"/></span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold">Noise cancellation</h3>
          <p className="text-xs text-ink-2 leading-relaxed">Reduces background noise while you speak.</p>
        </div>
        <Toggle checked={noise.selected} disabled={noise.mode==="unavailable"} label="Noise cancellation" onChange={access.setNoiseEnabled}/>
      </div>
      {noise.mode!=="off"&&<div role="status" className={`flex items-start gap-2 text-xs leading-relaxed ${noise.mode==="error"?"text-bad":"text-ink-2"}`}>
        {noise.mode==="loading"?<LoaderCircle className="mt-px size-4 shrink-0 animate-spin motion-reduce:animate-none"/>:noise.mode==="active"?<Check className="size-4 shrink-0 text-[var(--sv-stage-accent)]"/>:noise.mode==="waiting"?<MicOff className="size-4 shrink-0"/>:null}
        <span>{noise.message}</span>
      </div>}
    </section>
    {reminder?.available&&<section className="rounded-2xl border border-line bg-[var(--sv-stage-surface,#151515)] p-3 space-y-2" aria-label="Muted mic alert"><div className="flex items-start gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-xl border border-line bg-sunken"><MicOff className="size-5"/></span><div className="min-w-0 flex-1"><h3 className="text-sm font-semibold">Muted mic alert</h3><p className="text-xs text-ink-2 leading-relaxed">Warns you if you try to speak while muted.</p></div><Toggle checked={reminder.enabled} label="Muted mic alert" onChange={reminder.toggle}/></div><p className="text-xs text-ink-3 leading-relaxed pl-12">Checks your microphone while muted. No audio is shared or saved.</p></section>}
  </div>;
}
