import {useState,useRef,useEffect} from "react";
import {Video,LockKeyhole} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Rehearsal} from "./Rehearsal";

export function RecordTalk(){
 const [stream,setStream]=useState<MediaStream|null>(null);
 const [busy,setBusy]=useState(false),[pending,setPending]=useState(false);
 const [error,setError]=useState("");
 const video=useRef<HTMLVideoElement>(null),alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
 useEffect(()=>{
   if(video.current)video.current.srcObject=stream;
   return()=>stream?.getTracks().forEach(t=>t.stop());
 },[stream]);
 async function open(){
   setPending(true);setError("");
   try{
     const media=await navigator.mediaDevices.getUserMedia({video:{facingMode:"user",width:{ideal:7680},height:{ideal:4320},frameRate:{ideal:30,max:30}},audio:{echoCancellation:true}});
     const camera=media.getVideoTracks()[0];
     const cap=camera.getCapabilities?.();
     if(cap?.width?.max&&cap.height?.max){
       await camera.applyConstraints({width:{ideal:cap.width.max},height:{ideal:cap.height.max},frameRate:{ideal:30}}).catch(()=>{});
     }
     if(alive.current)setStream(media);else media.getTracks().forEach(t=>t.stop());
   }catch{setError("Allow camera and microphone access in your browser, close other camera apps and try again.")}
   finally{setPending(false)}
 }
 return <main className="mx-auto flex min-h-dvh max-w-5xl flex-col justify-center gap-5 px-4 py-12 text-ink">
   <div className="flex items-center gap-2 text-sm font-semibold"><Video className="size-5 text-brand"/>ScholarVault · Virtual Stage</div>
   <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">Record your talk</h1>
   <p className="max-w-xl text-sm leading-relaxed text-ink-2">Rehearse in private. Save the finished recording and send it to your organizer using the method they provided.</p>
   <div className="grid items-start gap-4 md:grid-cols-[1.65fr_1fr]">
    <div className="relative grid aspect-video place-items-center overflow-hidden rounded-3xl bg-[#151616] bg-[radial-gradient(ellipse_at_top,#363737,transparent_80%)]">
      {stream?<video ref={video} className="absolute size-full -scale-x-100 object-contain" autoPlay playsInline muted/>:
       <Button className="!bg-white !text-black" disabled={pending} onClick={()=>void open()}><Video/>{pending?"Waiting for permission…":"Enable camera and mic"}</Button>}
    </div>
    <div className="grid gap-3">
     {stream&&<><Rehearsal self={{videoEnabled:true,audioEnabled:true,videoTrack:stream.getVideoTracks()[0],audioTrack:stream.getAudioTracks()[0]}} onBusy={setBusy}/>
      <Button disabled={busy} variant="outline" onClick={()=>{if(window.confirm("Close the camera and discard any unsaved take?"))setStream(null)}}>Close camera</Button></>}
     <div className="rounded-2xl border border-line p-4 text-sm"><p className="flex items-center gap-2 font-semibold"><LockKeyhole className="size-4"/>Private recording</p>
      <p className="mt-2 leading-relaxed text-ink-2">No live audience. No recording is sent to ScholarVault. Keep this tab open until you have saved your file.</p></div>
     {!stream&&<div className="space-y-2 rounded-2xl border border-line bg-surface p-4 text-sm"><b>Before you record</b>
       <p className="text-ink-2">Use headphones and check your lighting. The recorder requests your camera’s highest available resolution and shows the result before you start.</p>
     </div>}
     {error&&<p role="alert" className="text-sm text-bad">{error}</p>}
    </div>
   </div>
 </main>;
}
