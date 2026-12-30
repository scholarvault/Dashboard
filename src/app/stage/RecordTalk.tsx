import {useEffect,useRef,useState,type PointerEvent as ReactPointerEvent} from "react";
import {Video,VideoOff,Mic,MicOff,MonitorUp,Images,ChevronLeft,ChevronRight,LockKeyhole,ScanFace,Upload,SlidersHorizontal,X,FileText} from "lucide-react";
import {Rehearsal,studioSupports4K,type StudioRecordingState} from "./Rehearsal";
import "./record-talk.css";
import {canShareScreen,openLocalDeck,renderPage,type Deck} from "./present/doc-present";
import type {portrait} from "./Portrait";

type Corner="top-left"|"top-right"|"bottom-left"|"bottom-right";
type Position={x:number;y:number};
const PIP_MARGIN=.018,PIP_TOP=.125;
const SPLIT_MIN=.25,SPLIT_MAX=.89;
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
function cornerPosition(corner:Corner,pipWidth:number,pipHeight:number):Position{
 return {x:corner.endsWith("left")?PIP_MARGIN:1-PIP_MARGIN-pipWidth,y:corner.startsWith("top")?PIP_TOP:1-PIP_MARGIN-pipHeight};
}
function stagePoint(e:ReactPointerEvent<HTMLElement>):Position{
 const rect=e.currentTarget.closest(".record-stage")!.getBoundingClientRect();
 return {x:(e.clientX-rect.left)/rect.width,y:(e.clientY-rect.top)/rect.height};
}
type Background="blur"|ImageBitmap|null;
type Source={deck:Deck;page:number;image:HTMLCanvasElement;title:string};
const control="record-plain-action";
function InputMeter({stream,enabled,muted}:{stream:MediaStream|null;enabled:boolean;muted:boolean}){
 const [level,setLevel]=useState(0);
 useEffect(()=>{
  if(!stream||!enabled||muted){setLevel(0);return}
  let ctx:AudioContext|undefined,timer:ReturnType<typeof setInterval>|undefined,source:MediaStreamAudioSourceNode|undefined;
  try{
   ctx=new AudioContext();const analyser=ctx.createAnalyser();analyser.fftSize=256;
   source=ctx.createMediaStreamSource(stream);source.connect(analyser);
   const values=new Uint8Array(analyser.fftSize);
   void ctx.resume().catch(()=>{});
   timer=setInterval(()=>{analyser.getByteTimeDomainData(values);let sum=0;for(const v of values)sum+=((v-128)/128)**2;setLevel(Math.min(12,Math.round(Math.sqrt(sum/values.length)*36)))},125);
  }catch{setLevel(0)}
  return()=>{if(timer)clearInterval(timer);source?.disconnect();void ctx?.close().catch(()=>{})};
 },[stream,enabled,muted]);
 return <div className="record-meterline"><div className="record-meter" aria-hidden="true">{Array.from({length:12},(_,i)=><i key={i} className={i<level?"on":""}/>)}</div><span className="record-help">{!stream?"Mic not enabled":muted?"Muted":"Mic input"}</span></div>
}
function fit(ctx:CanvasRenderingContext2D,src:HTMLVideoElement|HTMLCanvasElement,x:number,y:number,w:number,h:number){
 const sw=src instanceof HTMLVideoElement?src.videoWidth:src.width,sh=src instanceof HTMLVideoElement?src.videoHeight:src.height;
 if(!sw||!sh)return;
 const s=Math.min(w/sw,h/sh);
 ctx.drawImage(src,x+(w-sw*s)/2,y+(h-sh*s)/2,sw*s,sh*s);
}
// Mirror only the camera tile. Keep presentation text and the brand unflipped.
function fitCamera(ctx:CanvasRenderingContext2D,src:HTMLVideoElement|HTMLCanvasElement,x:number,y:number,w:number,h:number,mirror:boolean){
 if(!mirror){fit(ctx,src,x,y,w,h);return}
 ctx.save();
 try{ctx.translate(x+w,y);ctx.scale(-1,1);fit(ctx,src,0,0,w,h)}finally{ctx.restore()}
}
// Render this small overlay once per output size or event name, rather than
// measuring text and scaling a logo on every 30 fps frame.
function makeWatermark(width:number,conference:string,logo?:HTMLImageElement){
 const unit=width/1920,brandSize=Math.round(29*unit),eventSize=Math.round(21*unit),icon=Math.round(38*unit);
 const gap=Math.round(9*unit),pad=Math.round(7*unit),event=conference.trim().replace(/\s+/g," ");
 const c=document.createElement("canvas"),measure=c.getContext("2d")!;
 measure.font="600 "+brandSize+"px sans-serif";const brandWidth=measure.measureText("ScholarVault").width;
 measure.font="500 "+eventSize+"px sans-serif";const maxEvent=Math.min(width*.35,measure.measureText(event).width);
 let display=event;
 if(measure.measureText(display).width>maxEvent){while(display.length>1&&measure.measureText(display+"…").width>maxEvent)display=display.slice(0,-1);display+="…"}
 const textWidth=Math.ceil(Math.max(brandWidth,maxEvent));
 c.width=icon+gap+textWidth+pad*2;c.height=Math.max(icon,brandSize+(event?eventSize+gap:0))+pad*2;
 const ctx=c.getContext("2d")!;
 ctx.globalAlpha=.8;ctx.shadowColor="rgba(0,0,0,.9)";ctx.shadowBlur=Math.max(2,3*unit);ctx.shadowOffsetY=1*unit;
 if(logo?.naturalWidth){ctx.save();ctx.beginPath();if(typeof ctx.roundRect==="function")ctx.roundRect(pad,pad,icon,icon,Math.round(icon*.2));else ctx.rect(pad,pad,icon,icon);ctx.clip();ctx.drawImage(logo,pad,pad,icon,icon);ctx.restore()}
 const x=pad+icon+gap;
 ctx.textBaseline="top";ctx.fillStyle="#fff";ctx.strokeStyle="rgba(0,0,0,.7)";ctx.lineWidth=Math.max(1,1.4*unit);ctx.lineJoin="round";ctx.font="600 "+brandSize+"px sans-serif";
 const brandY=pad+(event?0:Math.max(0,(icon-brandSize)/2));
 ctx.strokeText("ScholarVault",x,brandY);ctx.fillText("ScholarVault",x,brandY);
 if(event){ctx.font="500 "+eventSize+"px sans-serif";ctx.strokeText(display,x,pad+brandSize+gap);ctx.fillText(display,x,pad+brandSize+gap)}
 return c;
}
export function RecordTalk(){
 const camera=useRef<HTMLVideoElement>(null),display=useRef<HTMLVideoElement>(null),stage=useRef<HTMLCanvasElement>(null);
 const [media,setMedia]=useState<MediaStream|null>(null),[screen,setScreen]=useState<MediaStream|null>(null);
 const [slides,setSlides]=useState<Source|null>(null),[layout,choose]=useState("Side by side");
 const [splitRatio,setSplitRatio]=useState(.75),[corner,setCorner]=useState<Corner>("bottom-right");
 const [dragPosition,setDragPosition]=useState<Position|null>(null),pipOffset=useRef<Position|null>(null);
 // Size the hit target and the recorded picture from the same camera aspect.
 const [cameraAspect,setAspect]=useState(16/9);
 const pipHeight=cameraAspect<1?.32:.24;
 const pipWidth=Math.min(.24,pipHeight*cameraAspect*9/16);
 const pipPosition=dragPosition??cornerPosition(corner,pipWidth,pipHeight);
 const divider=useRef<HTMLDivElement>(null),hideTimer=useRef<number>(0);
 const revealDivider=()=>{
   window.clearTimeout(hideTimer.current);
   divider.current?.classList.add("show-grip");
   hideTimer.current=window.setTimeout(()=>divider.current?.classList.remove("show-grip"),1500);
 };
 useEffect(()=>{
   if(layout==="Side by side"&&divider.current)revealDivider();
   return()=>window.clearTimeout(hideTimer.current);
 },[layout,media,screen,slides?.deck]);
 const composition=useRef({layout,splitRatio,pipPosition,pipWidth,pipHeight});
 useEffect(()=>{composition.current={layout,splitRatio,pipPosition,pipWidth,pipHeight}},[layout,splitRatio,pipPosition.x,pipPosition.y,pipWidth,pipHeight]);
 const resizeSplit=(ratio:number)=>{
  if(ratio>SPLIT_MAX+.015){choose("Corner camera");return}
  setSplitRatio(clamp(ratio,SPLIT_MIN,SPLIT_MAX));choose("Side by side");
 };
 const moveSplit=(e:ReactPointerEvent<HTMLElement>)=>{if(e.currentTarget.hasPointerCapture(e.pointerId))resizeSplit(stagePoint(e).x)};
 const movePip=(e:ReactPointerEvent<HTMLElement>)=>{
  if(!e.currentTarget.hasPointerCapture(e.pointerId)||!pipOffset.current)return;
  const point=stagePoint(e),offset=pipOffset.current;
  setDragPosition({x:clamp(point.x-offset.x,PIP_MARGIN,1-PIP_MARGIN-pipWidth),y:clamp(point.y-offset.y,PIP_TOP,1-PIP_MARGIN-pipHeight)});
 };
 const snapPip=(e:ReactPointerEvent<HTMLElement>)=>{
  if(!pipOffset.current)return;
  const point=stagePoint(e),offset=pipOffset.current;
  const x=point.x-offset.x+pipWidth/2,y=point.y-offset.y+pipHeight/2;
  setCorner((y<.5?"top":"bottom")+"-"+(x<.5?"left":"right") as Corner);
  pipOffset.current=null;setDragPosition(null);
 };
 const cancelPip=()=>{pipOffset.current=null;setDragPosition(null)};
 const [height,size]=useState(1080),[out,output]=useState<MediaStreamTrack|null>(null);
 const [busy,setBusy]=useState(false),[pending,loading]=useState(false),[error,warn]=useState("");
 const [bg,change]=useState<Background>(null),[fault,failed]=useState(false),[muted,mute]=useState(false);
 const effect=useRef<Awaited<ReturnType<typeof portrait>>|null>(null),alive=useRef(true);
 const [cameraOff,setCameraOff]=useState(false),[mirrorCamera,setMirrorCamera]=useState(false),[conferenceName,setConferenceName]=useState("");
 const watermark=useRef<HTMLCanvasElement|null>(null);
 const [small,setSmall]=useState(()=>!window.matchMedia("(min-width: 900px)").matches);
 const [panelOpen,setPanelOpen]=useState(()=>window.matchMedia("(min-width: 900px)").matches);
 const [recordState,setRecordState]=useState<StudioRecordingState>({active:false,working:false,hasTake:false,time:0});
 const [dockSlot,setDockSlot]=useState<HTMLDivElement|null>(null),[settingsSlot,setSettingsSlot]=useState<HTMLDivElement|null>(null);
 const [playbackSlot,setPlaybackSlot]=useState<HTMLDivElement|null>(null),[reviewSlot,setReviewSlot]=useState<HTMLDivElement|null>(null),[noticeSlot,setNoticeSlot]=useState<HTMLDivElement|null>(null);
 const input=useRef<HTMLInputElement>(null),settingsButton=useRef<HTMLButtonElement>(null),closeButton=useRef<HTMLButtonElement>(null),panel=useRef<HTMLElement>(null);
 useEffect(()=>{
  const mq=window.matchMedia("(min-width: 900px)");
  const changed=()=>{setSmall(!mq.matches);setPanelOpen(mq.matches)};
  mq.addEventListener("change",changed);return()=>mq.removeEventListener("change",changed)
 },[]);
 useEffect(()=>{
  if(!panelOpen||!small)return;
  closeButton.current?.focus();
  const key=(e:KeyboardEvent)=>{
   if(e.key==="Escape"){setPanelOpen(false);settingsButton.current?.focus();return}
   if(e.key!=="Tab")return;
   const items=Array.from(panel.current?.querySelectorAll<HTMLElement>("button:not(:disabled), select:not(:disabled), input:not(:disabled), a[href]")??[]).filter(el=>el.getClientRects().length);
   const first=items[0],last=items[items.length-1];
   if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}
   if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}
  };
  document.addEventListener("keydown",key);return()=>document.removeEventListener("keydown",key)
 },[panelOpen,small]);
 const closePanel=()=>{setPanelOpen(false);settingsButton.current?.focus()};

 const width=height*16/9,deck=slides?.deck,presenting=!!(screen||slides),ultraAvailable=studioSupports4K();
 useEffect(()=>{
   let cancelled=false;
   const logo=new Image();
   const render=()=>{if(!cancelled)watermark.current=makeWatermark(width,conferenceName,logo)};
   // Same-origin, official mark. Always fall back to the text wordmark.
   watermark.current=makeWatermark(width,conferenceName);
   logo.onload=render;logo.onerror=render;logo.src="/icons/favicon-180.png";
   return()=>{cancelled=true;logo.onload=null;logo.onerror=null};
 },[width,conferenceName]);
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
    const {layout,splitRatio,pipPosition,pipWidth,pipHeight}=composition.current;
    const split=presenting&&layout==="Side by side"&&!!media&&!cameraOff&&!fault;
    const gap=width*.012;
    if(source)fit(ctx,source,0,0,split?width*splitRatio-gap/2:width,height);
    const v=camera.current;
    if(layout==="Slides only"&&!presenting&&busy){
     ctx.fillStyle="#e2e8f0";ctx.textAlign="center";ctx.font="500 "+Math.round(width/36)+"px sans-serif";
     ctx.fillText("Presentation paused",width/2,height/2);
    }
    if(media&&!cameraOff&&v&&v.readyState>=2&&!fault&&!((presenting||busy)&&layout==="Slides only")){
     try{
      const face=bg?effect.current!.draw(v,bg):v;
      if(!presenting)fitCamera(ctx,face,0,0,width,height,mirrorCamera);
      else if(split)fitCamera(ctx,face,width*splitRatio+gap/2,0,width*(1-splitRatio)-gap/2,height,mirrorCamera);
      else fitCamera(ctx,face,width*pipPosition.x,height*pipPosition.y,width*pipWidth,height*pipHeight,mirrorCamera);
     }catch{failed(true);warn("Camera hidden because the background stopped. Choose Original to restore the camera.")}
    }
    // Composite into the captured pixels, not a DOM overlay. This is the
    // same canvas that MediaRecorder records and the user previews.
    if((media||presenting)&&watermark.current){
     const inset=Math.round(width*.015),mark=watermark.current;
     ctx.drawImage(mark,width-mark.width-inset,inset);
    }
   }
   paint();const id=setInterval(paint,1000/30);return()=>clearInterval(id);
 },[media,slides,screen,width,height,presenting,bg,fault,busy,cameraOff,mirrorCamera]);
 async function task(work:()=>Promise<void>,message:string){
   loading(true);warn("");
   try{await work()}catch(e){if(!(e instanceof DOMException&&e.name==="AbortError"))warn(message)}
   finally{loading(false)}
 }
 const open=()=>task(async()=>{
   const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:"user",width:{ideal:3840},height:{ideal:2160},frameRate:{ideal:30,max:30}},audio:{echoCancellation:true}});
   if(!alive.current){stream.getTracks().forEach(t=>t.stop());return}
   mute(false);setCameraOff(false);setMedia(stream);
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
 const ready=!!media&&!!out&&!pending&&!fault&&!muted&&(!cameraOff||presenting);
 const phase=recordState.active?"Recording":recordState.working?"Preparing video":recordState.hasTake?"Preview ready":ready?"Ready to record":media?"Check your stage":"Camera setup";
 const toggleMic=()=>{if(!media){void open();return}const track=media.getAudioTracks()[0];if(track){track.enabled=muted;mute(!muted)}};
 const toggleCamera=()=>{if(!media){void open();return}if(busy&&!presenting)return;const track=media.getVideoTracks()[0];if(track){track.enabled=cameraOff;setCameraOff(!cameraOff)}};
 const dockDisabled=pending||recordState.hasTake||recordState.working;
 const selectFile=()=>input.current?.click();
 return <main className="record-room">
  <header className="record-header">
   <div className="record-brand"><img className="record-logo" src="/icons/favicon-180.png" alt="ScholarVault" width={42} height={42}/><div><p>ScholarVault · Virtual Stage</p><h1>Recording Studio</h1></div></div>
   <span className="record-private"><LockKeyhole/><span>Private<span className="record-desktop-text"> · Saved on your device</span></span></span>
  </header>
  <div className={"record-work"+(panelOpen&&!small?" with-panel":"")}>
   <div className="record-content" inert={small&&panelOpen}>
    <video ref={camera} onResize={e=>{const v=e.currentTarget;if(v.videoWidth&&v.videoHeight)setAspect(v.videoWidth/v.videoHeight)}} muted autoPlay playsInline className="pointer-events-none fixed size-px opacity-0"/>
    <video ref={display} muted autoPlay playsInline className="pointer-events-none fixed size-px opacity-0"/>
    <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-label="Presentation file" multiple accept=".pdf,.pptx,.ppsx,.docx,image/*" disabled={dockDisabled} onChange={e=>{const files=Array.from(e.target.files??[]);e.target.value="";if(files.length)void upload(files)}}/>
    <div className="record-topline"><div className="record-phase" role="status"><i className={recordState.active?"recording":ready||recordState.hasTake?"ready":""}/><strong>{phase}</strong>{recordState.active&&<span className="record-clock" aria-label="Elapsed recording time">{Math.floor(recordState.time/60)}:{String(recordState.time%60).padStart(2,"0")}</span>}</div><span className="record-format">{height===2160?"4K":height+"p"} · 30 fps</span></div>
    <div className="record-middle">
     <div className="record-stage-group">
      <div className="record-stage" onPointerDown={revealDivider} onPointerMove={revealDivider} onPointerUp={revealDivider}>
       <canvas className={"record-canvas"+(recordState.hasTake?" hidden-canvas":"")} width={width} height={height} ref={stage} aria-label="Recording preview"/>
       {!media&&!presenting&&!recordState.hasTake&&<div className="record-empty">
        <div className="record-empty-icon"><ScanFace/></div><h2>Set up your stage</h2><p>Enable your camera and mic to see your preview.</p>
        <button className="record-save" disabled={pending} onClick={()=>void open()}>Enable camera and mic</button>
       </div>}
       {!recordState.hasTake&&!recordState.working&&presenting&&media&&!cameraOff&&!fault&&layout!=="Slides only"&&<>
        {layout==="Corner camera"&&<div className="record-camera-drag" role="button" tabIndex={0} aria-label={"Move corner camera, "+corner.replace("-"," ")+". Use arrow keys or drag."}
         style={{left:pipPosition.x*100+"%",top:pipPosition.y*100+"%",width:pipWidth*100+"%",height:pipHeight*100+"%"}}
         onPointerDown={e=>{if(e.button!==0)return;e.preventDefault();e.currentTarget.focus({preventScroll:true});const point=stagePoint(e);pipOffset.current={x:point.x-pipPosition.x,y:point.y-pipPosition.y};e.currentTarget.setPointerCapture(e.pointerId)}}
         onPointerMove={movePip} onPointerUp={snapPip} onPointerCancel={cancelPip} onLostPointerCapture={cancelPip}
         onKeyDown={e=>{const vertical=corner.startsWith("top")?"top":"bottom",horizontal=corner.endsWith("left")?"left":"right";
          if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Enter"," "].includes(e.key))return;e.preventDefault();
          if(e.key==="Enter"||e.key===" "){const corners:Corner[]=["top-left","top-right","bottom-right","bottom-left"];setCorner(corners[(corners.indexOf(corner)+1)%4]);return}
          setCorner(((e.key==="ArrowUp"?"top":e.key==="ArrowDown"?"bottom":vertical)+"-"+(e.key==="ArrowLeft"?"left":e.key==="ArrowRight"?"right":horizontal)) as Corner);
         }}/>}
        <div ref={divider} className={"record-split-drag"+(layout==="Corner camera"?" is-corner":"")} role="slider" tabIndex={0} aria-label="Slide and camera size" aria-valuemin={25} aria-valuemax={100} aria-valuenow={layout==="Corner camera"?100:Math.round(splitRatio*100)} aria-valuetext={layout==="Corner camera"?"Corner camera":Math.round(splitRatio*100)+" percent slide width"}
         style={{left:(layout==="Corner camera"?97:splitRatio*100)+"%"}}
         onPointerDown={e=>{if(e.button!==0)return;e.preventDefault();e.currentTarget.focus({preventScroll:true});e.currentTarget.setPointerCapture(e.pointerId)}}
         onPointerMove={moveSplit} onPointerUp={moveSplit}
         onKeyDown={e=>{if(!["ArrowLeft","ArrowRight","Home","End","PageUp","PageDown"].includes(e.key))return;e.preventDefault();
          const n=layout==="Corner camera"?.90:splitRatio;
          resizeSplit(e.key==="Home"?SPLIT_MIN:e.key==="End"?1:e.key==="ArrowLeft"||e.key==="PageDown"?n-(e.key==="PageDown"?.15:.05):n+(e.key==="PageUp"?.15:.05));
         }}><span aria-hidden="true" className="record-divider-grip"><i/><i/></span></div>
       </>}
       {recordState.active&&<div className="record-recflag"><i/>REC <span>{Math.floor(recordState.time/60)}:{String(recordState.time%60).padStart(2,"0")}</span></div>}
       <div ref={setPlaybackSlot} className="record-playback" hidden={!recordState.hasTake}/>
      </div>
      {!recordState.hasTake&&presenting&&<div className="record-sourcebar">
       <span className="record-source"><FileText/>{screen?"Sharing screen":slides?.title??"Presentation"}</span>
       {slides&&!screen&&<div className="record-pager">
        <button className={control} aria-label="Previous slide" disabled={pending||!slides.page} onClick={()=>void go(slides.page-1)}><ChevronLeft/></button>
        <span>{slides.page+1} / {slides.deck.count}</span>
        <button className={control} aria-label="Next slide" disabled={pending||slides.page>=slides.deck.count-1} onClick={()=>void go(slides.page+1)}><ChevronRight/></button>
       </div>}
       {presenting&&<button className="record-end-source" disabled={pending} onClick={()=>screen?setScreen(null):setSlides(null)}>{screen?"Stop sharing":"Close file"}</button>}
      </div>}
      <div ref={setReviewSlot} className="record-review-slot" hidden={!recordState.hasTake}/>
      <div className="record-notices" aria-live="polite">{pending&&<p role="status">Preparing your stage.</p>}{error&&<p role="alert">{error}</p>}<div ref={setNoticeSlot}/></div>
     </div>
    </div>
    <div className="record-dock-wrap">
     <nav className="record-dock" aria-label="Floating stage controls">
      {ready&&!recordState.active&&!recordState.working&&!recordState.hasTake&&<span className="record-hint">Start recording now ↓</span>}
      <button type="button" className={"record-dock-button"+(!media||muted?" is-off":"")} aria-label={media?(muted?"Unmute microphone":"Mute microphone"):"Enable microphone"} aria-pressed={!!media&&!muted} disabled={dockDisabled} onClick={toggleMic}>{media&&!muted?<Mic/>:<MicOff/>}<span>Mic</span></button>
      <button type="button" className={"record-dock-button"+(!media||cameraOff?" is-off":"")} aria-label={media?(cameraOff?"Enable camera":"Turn off camera"):"Enable camera"} aria-pressed={!!media&&!cameraOff} disabled={dockDisabled||(busy&&!presenting)} onClick={toggleCamera}>{media&&!cameraOff?<Video/>:<VideoOff/>}<span>Camera</span></button>
      <button type="button" className="record-dock-button" aria-label="Present file" disabled={dockDisabled} onClick={selectFile}><Images/><span>Slides</span></button>
      {canShareScreen()&&<button type="button" className={"record-dock-button"+(screen?" is-sharing":"")} aria-pressed={!!screen} aria-label={screen?"Stop sharing":"Share screen"} disabled={dockDisabled} onClick={()=>screen?setScreen(null):void share()}><MonitorUp/><span>{screen?"Stop share":"Share"}</span></button>}
      <button type="button" ref={settingsButton} className="record-dock-button" aria-expanded={panelOpen} aria-controls="record-studio-settings" onClick={()=>setPanelOpen(v=>!v)}><SlidersHorizontal/><span>Studio</span></button>
      <div ref={setDockSlot} className="record-dock-slot"/>
     </nav>
    </div>
   </div>
   {panelOpen&&small&&<button className="record-shade" tabIndex={-1} aria-label="Close studio settings" onClick={closePanel}/>}
   <aside ref={panel} id="record-studio-settings" className="record-inspector" hidden={!panelOpen} aria-label="Studio settings" role={small&&panelOpen?"dialog":undefined} aria-modal={small&&panelOpen?true:undefined}>
    <div className="record-panel-title"><h2>Studio settings</h2><button ref={closeButton} type="button" className="record-icon-action" aria-label="Close studio settings" onClick={closePanel}><X/></button></div>
    <div className="record-panel-body">
     <section className="record-setting-section">
      <h3>Presentation</h3><div className="record-action-row"><button className={control} disabled={dockDisabled} onClick={selectFile}><Images/>Present file</button>{canShareScreen()&&<button className={control} disabled={dockDisabled} onClick={()=>screen?setScreen(null):void share()}><MonitorUp/>{screen?"Stop sharing":"Share screen"}</button>}</div>
      <p className="record-help">PDF, PowerPoint, Word or images. {canShareScreen()?"Share a separate window to avoid recording this preview. Only microphone audio is captured.":"On this device, present a file. Use a desktop browser for screen sharing."}</p>
     </section>
     <section className="record-setting-section"><h3>Scene layout</h3><div className="record-layout-options">{["Side by side","Corner camera","Slides only"].map((l,i)=><button key={l} className="record-layout-option" aria-pressed={layout===l} disabled={!presenting&&!busy||recordState.hasTake} onClick={()=>choose(l)}><span aria-hidden className={"record-layout-thumb layout-"+i}/>{l}</button>)}</div><p className="record-help">{presenting?"Drag the stage divider to resize or move all the way right for corner camera. Drag the camera to any corner.":"Present a file or screen to choose a layout."}</p></section>
     <section className="record-setting-section"><h3>Virtual background</h3><div className="record-bg-options">
      <button aria-pressed={!bg} disabled={pending||recordState.hasTake} onClick={()=>{failed(false);change(null);warn("")}}>Original</button>
      <button aria-pressed={bg==="blur"} disabled={pending||busy||recordState.hasTake} onClick={()=>void background()}>Blur</button>
      <label className="record-bg-photo" data-selected={!!bg&&bg!=="blur"}><Upload/>Photo<input type="file" aria-label="Background photo" accept="image/*" disabled={pending||busy||recordState.hasTake} onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(file)void background(file)}}/></label></div>
      <p className="record-help">{bg&&bg!=="blur"?"Photo selected. ":""}Check your outline before recording. Effects run on this device.</p>
     </section>
     <section className="record-setting-section"><h3>Camera</h3>
      <label className="record-check"><input type="checkbox" checked={mirrorCamera} disabled={busy||recordState.hasTake} onChange={e=>setMirrorCamera(e.target.checked)}/><span>Mirror camera<span className="record-help">Flips the camera in preview and saved video. Slides and screen stay unchanged.</span></span></label>
     </section>
     <section className="record-setting-section"><h3>Recording branding</h3>
      <label className="record-input-label">Conference name · optional<input className="record-text-input" type="text" maxLength={80} placeholder="e.g. Research Symposium 2027" disabled={busy||recordState.hasTake} value={conferenceName} onChange={e=>setConferenceName(e.target.value)}/></label>
      <p className="record-help">The ScholarVault watermark appears in the upper-right of your saved video. Add a conference name only if applicable.</p>
     </section>
     <section className="record-setting-section record-recording-settings"><h3>Recording</h3>
      <label className="record-field"><span>Output quality</span><select aria-label="Video resolution" disabled={busy||recordState.hasTake} value={height} onChange={e=>size(+e.target.value)}>
       <option value={720}>HD · 720p</option><option value={1080}>Full HD · 1080p</option><option value={2160} disabled={!ultraAvailable}>{ultraAvailable?"4K · 2160p":"4K unavailable"}</option>
      </select></label>
      {height===2160&&<p className="record-help">4K uses VP9 MP4. For the widest player compatibility, choose Full HD.</p>}
      <InputMeter stream={media} enabled={panelOpen} muted={muted}/>
      <div ref={setSettingsSlot}/>
     </section>
    </div>
   </aside>
  </div>
  {out&&<Rehearsal studio self={{videoEnabled:!!media&&!fault&&(!cameraOff||presenting),audioEnabled:!!media,videoTrack:out,audioTrack:media?.getAudioTracks()[0]}} blocked={!ready} onBusy={setBusy} studioSlots={{dock:dockSlot,settings:settingsSlot,playback:playbackSlot,review:reviewSlot,notice:noticeSlot}} onStudioState={setRecordState}/>}
 </main>
}
