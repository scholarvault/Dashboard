import { useEffect, useState, type RefObject, type ReactNode } from "react";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Mic, MicOff, Video, VideoOff, PhoneOff, LogOut, Power, Loader2 } from "lucide-react";
import type { useRealtimeKitClient } from "@cloudflare/realtimekit-react";
import { Toggle } from "@/components/ui/toggle";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toast } from "@/components/hairline/toast-stack";

type Meeting = NonNullable<ReturnType<typeof useRealtimeKitClient>[0]>;
export const stageActionClass="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-[14px] text-left text-sm font-normal text-ink transition-colors hover:bg-[var(--sv-stage-control)] active:bg-[var(--sv-stage-control)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sv-stage-accent)] disabled:opacity-40";
export const greenActionClass="flex h-14 min-w-14 flex-col items-center justify-center gap-1 rounded-xl px-2 text-xs text-ink transition-colors hover:bg-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sv-stage-accent)]";
export function StageMediaToggle({meeting,kind}:{meeting:Meeting;kind:"audio"|"video"}) {
  const isMic=kind==="audio";
  const read=()=>({enabled:isMic?meeting.self.audioEnabled:meeting.self.videoEnabled,allowed:(isMic?meeting.self.permissions.canProduceAudio:meeting.self.permissions.canProduceVideo)==="ALLOWED"});
  const [status,setStatus]=useState(read);
  const [working,setWorking]=useState(false);
  useEffect(()=>{
    const sync=()=>setStatus(read());
    sync();
    meeting.self.on("audioUpdate",sync);
    meeting.self.on("videoUpdate",sync);
    meeting.self.permissions.on("permissionsUpdate",sync);
    return ()=>{meeting.self.removeListener("audioUpdate",sync);meeting.self.removeListener("videoUpdate",sync);meeting.self.permissions.removeListener("permissionsUpdate",sync);};
  },[meeting,kind]);
  const label=isMic?"Mic":"Video";
  const Icon=isMic?(status.enabled?Mic:MicOff):(status.enabled?Video:VideoOff);
  async function toggle(on:boolean) {
    if(working||(!status.allowed&&on))return;
    setWorking(true);
    try {
      if(isMic) await (on?meeting.self.enableAudio():meeting.self.disableAudio());
      else await (on?meeting.self.enableVideo():meeting.self.disableVideo());
      if(on&&!read().enabled)toast.error(`${isMic?"Microphone":"Camera"} is off`,{description:"Check browser and device permissions, then try again."});
    }catch{toast.error(`Couldn't change ${isMic?"microphone":"camera"}`,{description:"Check browser and device permissions."});}
    finally{setStatus(read());setWorking(false);}
  }
  return <Toggle pressed={status.enabled} onPressedChange={on=>void toggle(on)} disabled={working||(!status.allowed&&!status.enabled)} aria-label={`${label} ${status.enabled?"On":"Off"}`} className={cn(greenActionClass,"h-14 w-[4.3rem] border-transparent bg-transparent whitespace-normal data-pressed:bg-transparent data-pressed:text-ink",!status.enabled&&"text-bad bg-bad-wash/35 hover:bg-bad-wash data-pressed:text-bad")}>
    {working?<Loader2 className="size-5 animate-spin motion-reduce:animate-none"/>:<Icon className="size-5"/>}
    <span className="text-[11px] font-medium">{label} {status.enabled?"On":"Off"}</span>
  </Toggle>;
}
/** Existing role and SDK determine who can end a call; never confuse leaving with ending. */
export function LeaveStageButton({meeting,canEnd,onEnd,onOpenChange,container}:{meeting:Meeting;canEnd:boolean;onEnd:()=>Promise<unknown>;onOpenChange:(open:boolean)=>void;container:RefObject<HTMLElement|null>}) {
  const [open,setOpen]=useState(false);
  const [busy,setBusy]=useState<"leave"|"end"|null>(null);
  const [error,setError]=useState("");
  function change(next:boolean){if(busy)return;setOpen(next);onOpenChange(next);if(next)setError("");}
  async function action(end:boolean) {
    if(busy||(end&&!canEnd))return;
    setBusy(end?"end":"leave");setError("");
    try {
      if(end)await onEnd();else await meeting.leave();
      setOpen(false);onOpenChange(false);
    }catch(e){setError(e instanceof Error?e.message:"The action failed. Please try again.");}
    finally{setBusy(null);}
  }
  const loader=<Loader2 className="size-4 animate-spin motion-reduce:animate-none"/>;
  return <AlertDialog.Root open={open} onOpenChange={change}>
    <AlertDialog.Trigger render={<button type="button" aria-label="Leave call" className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-bad transition-colors hover:bg-bad-wash focus-visible:outline-2 focus-visible:outline-bad sm:h-11 sm:w-11"/>}><PhoneOff className="size-6"/></AlertDialog.Trigger>
    <AlertDialog.Portal container={container}>
      <AlertDialog.Backdrop className="fixed inset-0 z-[70] bg-black/65 transition-opacity duration-200 data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none"/>
      <AlertDialog.Viewport className="fixed inset-0 z-[71] grid place-items-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <AlertDialog.Popup className="relative w-full max-w-sm rounded-3xl border border-line bg-[var(--sv-stage-surface)] p-5 text-ink shadow-float outline-none transition-[opacity,transform] duration-200 data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:scale-95 data-ending-style:opacity-0 motion-reduce:transition-none">
          <span className="mb-3 grid size-10 place-items-center rounded-xl bg-bad-wash text-bad"><PhoneOff className="size-5"/></span>
          <AlertDialog.Title className="text-xl font-semibold">Leave meeting?</AlertDialog.Title>
          <AlertDialog.Description className="mt-1.5 text-sm leading-relaxed text-ink-2">{canEnd?"You can leave without ending the call, or end it for every participant.":"You can rejoin while the meeting is still open."}</AlertDialog.Description>
          {error&&<p role="alert" className="mt-3 text-sm text-bad">{error}</p>}
          <div className="mt-5 grid gap-2">
            <Button type="button" variant="outline" className="min-h-11 justify-center rounded-xl text-ink" disabled={!!busy} onClick={()=>void action(false)}>{busy==="leave"?loader:<LogOut/>} {busy==="leave"?"Leaving…":"Leave meeting"}</Button>
            {canEnd&&<Button type="button" className="min-h-11 justify-center rounded-xl border border-bad/25 bg-bad-wash text-bad hover:bg-bad-wash/80" disabled={!!busy} onClick={()=>void action(true)}>{busy==="end"?loader:<Power/>} {busy==="end"?"Ending…":"End meeting for all"}</Button>}
            <AlertDialog.Close render={<Button type="button" variant="ghost" className="min-h-11 justify-center rounded-xl text-ink-2" disabled={!!busy}/>}>Cancel</AlertDialog.Close>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Viewport>
    </AlertDialog.Portal>
  </AlertDialog.Root>;
}
export function StageAction({children,onClick,active=false,disabled=false,label}:{children:ReactNode;onClick:()=>void;active?:boolean;disabled?:boolean;label?:string}){
  return <button type="button" aria-label={label} aria-pressed={active||undefined} disabled={disabled} className={cn(stageActionClass,active&&"text-[var(--sv-stage-accent)]")} onClick={onClick}>{children}</button>;
}
