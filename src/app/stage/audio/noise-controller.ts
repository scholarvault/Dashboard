import type { useRealtimeKitClient } from "@cloudflare/realtimekit-react";

export type StageMeeting = NonNullable<ReturnType<typeof useRealtimeKitClient>[0]>;
export type NoiseMode = "unavailable" | "off" | "waiting" | "loading" | "active" | "error";
export type NoiseView = { mode: NoiseMode; selected: boolean; micOn: boolean; message: string };
export type NoiseInstance = { enabled: boolean; enable(): Promise<void>; dispose(): Promise<void> };
export type NoiseFactory = (meeting: StageMeeting, signal: AbortSignal, onError: (error: Error) => void) => Promise<NoiseInstance>;
const defaultFactory: NoiseFactory = async (meeting, signal, onError) => {
  const { RealtimeKitNoiseCancellation } = await import("@cloudflare/realtimekit-noise-cancellation");
  return RealtimeKitNoiseCancellation.init({ meeting, signal, onError, autoManage: false });
};
export function hasLocalNoiseSupport(meeting: StageMeeting): boolean {
  return typeof window !== "undefined" && window.isSecureContext && typeof AudioContext !== "undefined" &&
    typeof AudioWorkletNode !== "undefined" && typeof meeting.self.addAudioMiddleware === "function" &&
    typeof meeting.self.removeAudioMiddleware === "function";
}

/** Opt-in only. Owns one SDK middleware per meeting, serializes startup/cleanup,
 * and never opens, unmutes, or replaces a microphone itself. */
export class LocalNoiseController {
  private selected = false;
  private dead = false;
  private instance: NoiseInstance | null = null;
  private abort: AbortController | null = null;
  private serial = Promise.resolve();
  private current: NoiseView;
  private error = "";
  private leaving = false;
  private supported: boolean;
  private meeting: StageMeeting; private publish: (view: NoiseView) => void; private factory: NoiseFactory;
  constructor(meeting: StageMeeting, publish: (view: NoiseView) => void,
    factory: NoiseFactory = defaultFactory, supported = hasLocalNoiseSupport(meeting)) {
    this.meeting=meeting;this.publish=publish;this.factory=factory;this.supported = supported;
    this.current = this.snapshot();
  }
  private permitted = () => this.meeting.self.permissions.canProduceAudio === "ALLOWED";
  private micOn = () => !!(this.meeting.self.audioEnabled && this.meeting.self.rawAudioTrack?.enabled && this.meeting.self.rawAudioTrack.readyState === "live");
  private snapshot = (): NoiseView => {
    const micOn=this.micOn();
    if (!this.supported || !this.permitted() || this.leaving) return {mode:"unavailable",selected:false,micOn,message:!this.supported ? "Enhanced noise control is not supported by this browser." : "Noise cancellation is available when you can speak on stage."};
    if (this.error) return {mode:"error",selected:false,micOn,message:this.error};
    if (!this.selected) return {mode:"off",selected:false,micOn,message:"Filter background noise from your microphone on this device."};
    if (!micOn) return {mode:"waiting",selected:true,micOn,message:"Ready when you turn on your microphone. Your microphone stays muted."};
    if (this.instance?.enabled) return {mode:"active",selected:true,micOn,message:"Enhanced noise cancellation is active on your microphone."};
    return {mode:"loading",selected:true,micOn,message:"Preparing local noise cancellation…"};
  };
  private emit = () => { this.current=this.snapshot(); if(!this.dead)this.publish(this.current); };
  get view() { return this.current; }
  start() {
    this.meeting.self.on("audioUpdate", this.sync);
    this.meeting.self.on("roomLeft", this.onLeave);
    this.meeting.self.permissions.on("permissionsUpdate", this.sync);
    this.emit();
  }
  /** SDK documents auto-disposal on all definitive leave events but reconnection is temporary. */
  private onLeave = ({state}: {state:string}) => {
    if(state==="disconnected")return;
    this.leaving=true;this.selected=false;this.abort?.abort();this.emit();void this.schedule();
  };
  setEnabled(selected: boolean) {
    if(this.dead || this.leaving || (selected && (!this.supported || !this.permitted())))return;
    this.error="";this.selected=selected;
    if(!selected)this.abort?.abort();
    this.emit();void this.schedule();
  }
  private sync = () => {
    if(!this.permitted()){this.selected=false;this.error="";this.abort?.abort();}
    this.emit();void this.schedule();
  };
  private schedule = () => {
    // One queue, including teardown after rapid off/on and effect disposal.
    const pending=this.serial.then(()=>this.reconcile());
    this.serial=pending.catch(()=>{});
    return pending;
  };
  private async release() {
    const instance=this.instance;this.instance=null;
    this.abort?.abort();this.abort=null;
    if(instance)await instance.dispose();
  }
  private async reconcile() {
    if(this.dead || this.leaving || !this.selected || !this.permitted()){
      try{await this.release();}catch{this.error="Noise cancellation could not fully reset. Check your mic and rejoin if needed.";}
      this.emit();return;
    }
    // Cloudflare maintains the middleware through mute/unmute and device changes.
    // Await an explicitly active RAW microphone before initializing anything.
    if(this.abort?.signal.aborted && this.instance){try{await this.release();}catch{this.selected=false;this.error="Noise cancellation could not reset. Check your mic and rejoin if needed.";this.emit();return;}}
    if(!this.micOn() || this.instance?.enabled){this.emit();return;}
    if(this.instance){try{await this.release();}catch{this.selected=false;this.error="Noise cancellation could not reset. Check your mic and rejoin if needed.";this.emit();return;}}
    if(this.dead || !this.selected || !this.micOn() || !this.permitted()){this.emit();return;}
    const abort=new AbortController();this.abort=abort;this.emit();
    const fail=(_error:Error)=>{
      if(this.dead || this.abort!==abort || abort.signal.aborted)return;
      this.selected=false;this.error="Noise cancellation stopped. Check your microphone; turn the filter on again to retry.";
      abort.abort();this.emit();void this.schedule();
    };
    try{
      this.instance=await this.factory(this.meeting,abort.signal,fail);
      if(abort.signal.aborted || this.dead || !this.selected || !this.permitted()){
        await this.release();return;
      }
      if(!this.micOn()){await this.release();this.emit();return;}
      await this.instance.enable();
      if(abort.signal.aborted || this.dead || !this.selected || !this.permitted()){await this.release();return;}
      if(!this.instance.enabled)throw new Error("Processor not active");
      this.emit();
    }catch{
      const cancelled=abort.signal.aborted || this.dead || !this.selected;
      try{await this.release();}catch{if(!this.dead){this.error="Noise cancellation could not fully reset. Check your mic and rejoin if needed.";this.selected=false;}}
      if(!cancelled&&!this.error){this.selected=false;this.error="Noise cancellation could not start. Check your microphone or network and try again.";}
      this.emit();
    }
  }
  dispose() {
    this.dead=true;this.selected=false;this.abort?.abort();
    this.meeting.self.off("audioUpdate",this.sync);
    this.meeting.self.off("roomLeft",this.onLeave);
    this.meeting.self.permissions.off("permissionsUpdate",this.sync);
    return this.schedule();
  }
}
