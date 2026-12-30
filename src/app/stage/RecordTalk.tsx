import {useEffect,useRef,useState} from "react";
import {Video,Mic,MonitorUp,Images,ChevronLeft,ChevronRight,LockKeyhole,ScanFace,Upload,PanelsTopLeft} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Rehearsal,studioSupports4K} from "./Rehearsal";
import {canShareScreen,openLocalDeck,renderPage,type Deck} from "./present/doc-present";
import type {portrait} from "./Portrait";

type Background="blur"|ImageBitmap|null;
type Source={deck:Deck;page:number;image:HTMLCanvasElement;title:string};
const control="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/20 px-3 text-sm font-medium hover:bg-white/10 disabled:opacity-40 [&_svg]:size-4 aria-pressed:border-amber-300 aria-pressed:bg-amber-300/10 aria-pressed:text-amber-200";
const card="space-y-3 rounded-2xl border border-white/10 bg-white/[.04] p-4";
function fit(ctx:CanvasRenderingContext2D,src:HTMLVideoElement|HTMLCanvasElement,x:number,y:number,w:number,h:number){
 const sw=src instanceof HTMLVideoElement?src.videoWidth:src.width,sh=src instanceof HTMLVideoElement?src.videoHeight:src.height;
 if(!sw||!sh)return;
 const s=Math.min(w/sw,h/sh);
 ctx.drawImage(src,x+(w-sw*s)/2,y+(h-sh*s)/2,sw*s,sh*s);
}
export function RecordTalk(){
 const camera=useRef<HTMLVideoElement>(null),display=useRef<HTMLVideoElement>(null),stage=useRef<HTMLCanvasElement>(null);
 const [media,setMedia]=useState<MediaStream|null>(null),[screen,setScreen]=useState<MediaStream|null>(null);
 const [slides,setSlides]=useState<Source|null>(null),[layout,choose]=useState("Side by side");
 const [height,size]=useState(1080),[out,output]=useState<MediaStreamTrack|null>(null);
 const [busy,setBusy]=useState(false),[pending,loading]=useState(false),[error,warn]=useState("");
 const [bg,change]=useState<Background>(null),[fault,failed]=useState(false),[muted,mute]=useState(false);
 const effect=useRef<Awaited<ReturnType<typeof portrait>>|null>(null),alive=useRef(true);
 const width=height*16/9,deck=slides?.deck,presenting=!!(screen||slides),ultraAvailable=studioSupports4K();
 useEffect(()=>{if(!presenting&&!busy)choose("Side by side")},[presenting,busy]);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;effect.current?.close()}},[]);
 useEffect(()=>()=>deck?.destroy?.(),[deck]);
 useEffect(()=>()=>{if(bg&&bg!=="blur")bg.close()},[bg]);
 useEffect(()=>{
   if(!media)return;
   camera.current!.srcObject=media;
   const lost=()=>{warn("Camera or microphone disconnected. Check the recording before continuing.");setMedia(null)};
   media.getTracks().forEach(t=>t.addEventListener("ended",lost));
   return()=>media.getTracks().forEach(t=>{t.removeEventListener("ended",lost);t.stop()});
 },[media]);
 useEffect(()=>{
   if(!screen)return;
   display.current!.srcObject=screen;
   const ended=()=>setScreen(null);
   screen.getVideoTracks()[0].addEventListener("ended",ended);
   return()=>{screen.getTracks().forEach(t=>t.stop());screen.getVideoTracks()[0].removeEventListener("ended",ended)};
 },[screen]);
 useEffect(()=>{
   const c=stage.current!;
   if(!c.captureStream){warn("This browser cannot record a presentation. Try a current desktop browser.");return}
   const track=c.captureStream(30).getVideoTracks()[0];
   output(track);
   return()=>track.stop();
 },[height]);
 useEffect(()=>{
   const ctx=stage.current!.getContext("2d",{alpha:false})!;
   function paint(){
    ctx.fillStyle="#101216";ctx.fillRect(0,0,width,height);
    const source=screen?display.current:slides?.image;
    const split=presenting&&layout==="Side by side";
    if(source)fit(ctx,source,0,0,split?width*.75:width,height);
    const v=camera.current;
    if(layout==="Slides only"&&!presenting&&busy){
     ctx.fillStyle="#e2e8f0";ctx.textAlign="center";ctx.font="500 "+Math.round(width/36)+"px sans-serif";
     ctx.fillText("Presentation paused",width/2,height/2);
    }
    if(!media||!v||v.readyState<2||fault||((presenting||busy)&&layout==="Slides only"))return;
    try{
     const face=bg?effect.current!.draw(v,bg):v;
     if(!presenting)fit(ctx,face,0,0,width,height);
     else if(split)fit(ctx,face,width*.76,0,width*.23,height);
     else fit(ctx,face,width*.766,height*.63,width*.22,height*.34);
    }catch{failed(true);warn("Camera hidden because the background stopped. Choose Original to restore the camera.")}
   }
   paint();const id=setInterval(paint,1000/30);return()=>clearInterval(id);
 },[media,slides,screen,layout,width,height,presenting,bg,fault,busy]);
 async function task(work:()=>Promise<void>,message:string){
   loading(true);warn("");
   try{await work()}catch(e){if(!(e instanceof DOMException&&e.name==="AbortError"))warn(message)}
   finally{loading(false)}
 }
 const open=()=>task(async()=>{
   const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:"user",width:{ideal:3840},height:{ideal:2160},frameRate:{ideal:30,max:30}},audio:{echoCancellation:true}});
   if(!alive.current){stream.getTracks().forEach(t=>t.stop());return}
   mute(false);setMedia(stream);
 },"Allow camera and microphone access, then try again.");
 const share=()=>task(async()=>{
   const stream=await navigator.mediaDevices.getDisplayMedia({video:true,audio:false});
   if(!alive.current){stream.getTracks().forEach(t=>t.stop());return}
   setScreen(stream);
 },"Screen sharing didn’t start. Select a window or present a file.");
 const upload=(files:File[])=>task(async()=>{
   const d=await openLocalDeck(files);
   try{
    const image=await renderPage(d,0,true);
    if(!alive.current){d.destroy?.();return}
    setScreen(null);setSlides({deck:d,page:0,image,title:files[0].name});
   }catch(e){d.destroy?.();throw e}
 },"Could not open this presentation. Try exporting it as a PDF or select images up to 100 MB total.");
 const go=(page:number)=>task(async()=>{
   if(slides)setSlides({...slides,page,image:await renderPage(slides.deck,page,true)});
 },"Could not display that slide. The previous slide is still visible.");
 const background=(file?:File)=>task(async()=>{
   if(!effect.current){
    const model=await (await import("./Portrait")).portrait();
    if(!alive.current){model.close();return}
    effect.current=model;
   }
   const next=file?await createImageBitmap(file):"blur";
   if(!alive.current){if(next!=="blur")next.close();return}
   change(next);failed(false);
 },"Background unavailable. Check your connection or choose a smaller photo. Your existing view is unchanged.");
 const fileButton=(photo=false)=><label className={control+" relative overflow-hidden focus-within:ring-2"}>
   {photo?<Upload/>:<Images/>}{photo?"Photo":"Present file"}
   <input type="file" aria-label={photo?"Background photo":"Presentation file"} className="absolute inset-0 size-full cursor-pointer opacity-0" multiple={!photo}
   accept={photo?"image/*":".pdf,.pptx,.ppsx,.docx,image/*"} disabled={pending||(photo&&busy)} onChange={e=>{
    const files=Array.from(e.target.files??[]);e.target.value="";
    if(files.length)void (photo?background(files[0]):upload(files));
   }}/>
 </label>;
 return <main className="min-h-dvh bg-[#101113] px-3 pt-[max(16px,env(safe-area-inset-top))] pb-[max(60px,env(safe-area-inset-bottom))] text-white sm:px-7">
  <div className="mx-auto max-w-[1500px]">
   <header className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
    <div className="flex items-center gap-3"><span className="rounded-xl bg-amber-200 p-2 text-black"><Video/></span>
     <div><p className="text-xs text-white/60">ScholarVault · Virtual Stage</p><h1 className="text-lg font-semibold">Recording studio</h1></div></div>
    <span className="flex items-center gap-2 text-xs text-white/70"><LockKeyhole size={14}/>Private · Saved on your device</span>
   </header>
   <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
    <div className="min-w-0 space-y-3 lg:sticky lg:top-4">
     <video ref={camera} muted autoPlay playsInline className="pointer-events-none fixed size-px opacity-0"/>
     <video ref={display} muted autoPlay playsInline className="pointer-events-none fixed size-px opacity-0"/>
     <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-black">
      <canvas className="block w-full" width={width} height={height} ref={stage} aria-label="Recording preview"/>
      {!media&&!presenting&&<div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-radial from-slate-700/60 to-black">
       <ScanFace size={32}/><strong>Set up your stage</strong>
       <Button className="rounded-full !bg-amber-200 !text-black" disabled={pending} onClick={open}>Enable camera and mic</Button>
      </div>}
     </div>
     <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="min-w-0 flex-1 truncate text-sm text-white/75">{screen?"Sharing screen":slides?.title||"Camera preview"}</span>
      {slides&&!screen&&<div className="flex items-center gap-3 text-sm tabular-nums">
       <button className={control} aria-label="Previous slide" disabled={pending||!slides.page} onClick={()=>go(slides.page-1)}><ChevronLeft/></button>
       {slides.page+1} / {slides.deck.count}
       <button className={control} aria-label="Next slide" disabled={pending||slides.page>=slides.deck.count-1} onClick={()=>go(slides.page+1)}><ChevronRight/></button>
      </div>}
      {presenting&&<button className={control} disabled={pending} onClick={()=>screen?setScreen(null):setSlides(null)}>{screen?"Stop sharing":"Close file"}</button>}
     </div>
     {media?<div className="flex flex-wrap gap-2">
      <button className={control} aria-pressed={muted} onClick={()=>{media.getAudioTracks()[0].enabled=muted;mute(!muted)}}><Mic/>{muted?"Unmute":"Mute"}</button>
      <button className={control} disabled={busy||pending} onClick={()=>setMedia(null)}><Video/>Close camera</button>
      <select aria-label="Video resolution" className="ml-auto rounded-xl border border-white/20 bg-[#1c1d20] px-2 text-sm" disabled={busy} value={height} onChange={e=>size(+e.target.value)}>
       <option value={720}>720p · Smaller</option><option value={1080}>1080p · Full HD</option><option value={2160} disabled={!ultraAvailable}>{ultraAvailable?"2160p · 4K":"2160p · 4K unavailable"}</option>
      </select>
     </div>:presenting&&<Button disabled={pending} onClick={open}>Enable camera and mic</Button>}
     {media&&height===2160&&<p className="text-xs text-white/65">4K uses VP9 MP4. For the widest player compatibility, choose Full HD.</p>}
     {pending&&<p role="status" className="text-sm text-amber-200">Preparing your stage…</p>}
     {error&&<p role="alert" className="text-sm text-amber-200">{error}</p>}
     {out&&<Rehearsal studio self={{videoEnabled:!!media&&!fault,audioEnabled:!!media,videoTrack:out,audioTrack:media?.getAudioTracks()[0]}} blocked={pending||fault||!media||muted} onBusy={setBusy}/>}
    </div>
    <aside className="min-w-0 space-y-3">
     <section className={card}>
      <h2 className="flex items-center gap-2 font-semibold"><PanelsTopLeft size={18}/>Presentation</h2>
      <div className="grid gap-2">{fileButton()}
      {canShareScreen()&&!screen&&<button className={control} disabled={pending} onClick={share}><MonitorUp/>Share screen</button>}</div>
      <p className="text-xs leading-relaxed text-white/65">PDF, PowerPoint (.pptx), Word (.docx) or images. {canShareScreen()?"Share a separate window to avoid recording this preview. Only microphone audio is captured.":"On this device, present a file. Use a desktop browser for screen sharing."}</p>
      {(presenting||busy)&&<div className="grid gap-2">{["Side by side","Corner camera","Slides only"].map(l=><button key={l} className={control} aria-pressed={layout===l} onClick={()=>choose(l)}>{l}</button>)}</div>}
     </section>
     <section className={card}>
      <h2 className="font-semibold">Virtual background</h2>
      <div className="grid grid-cols-3 gap-1">
       <button className={control} aria-pressed={!bg} disabled={pending} onClick={()=>{failed(false);change(null);warn("")}}>Original</button>
       <button className={control} aria-pressed={bg==="blur"} disabled={pending||busy} onClick={()=>background()}>Blur</button>{fileButton(true)}
      </div>
      <p className="text-xs leading-relaxed text-white/65">{bg&&bg!=="blur"?"Photo selected. ":""}Check your outline before recording. Background effects run on this device.</p>
     </section>
    </aside>
   </div>
  </div>
 </main>
}
