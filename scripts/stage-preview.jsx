import {createLocalPortrait} from "../src/app/stage/backgrounds/LocalPortrait";
import {useBackground,BackgroundPicker} from "../src/app/stage/backgrounds/Backgrounds";
import {canUseLocalPortrait} from "../src/app/stage/backgrounds/LocalSupport";
import {CameraFocus,useStageSize,useCompactStage,CameraGallery, CameraStrip, galleryCapacity} from "../src/app/stage/CameraLayout";
import {PresentationDivider} from "../src/app/stage/PresentationDivider";
import {PresentationCameraRail,PresentationCameraPicker} from "../src/app/stage/PresentationCameraRail";
import {PresentationViewport} from "../src/app/stage/present/Presenting";
import "../src/app/stage/stage-polish.css";
import {createRoot} from "react-dom/client";
import {canFloatVideo,floatVideo,preferNativeVideoPip,useAutoFloat} from "../src/app/stage/video-pip";
import {useMiniCall} from "../src/app/stage/MiniCall";
import {Mic,MicOff,PictureInPicture2,PanelsTopLeft,Expand,Blend,Video,VideoOff} from "lucide-react";
import {useState,useEffect,useRef} from "react";
import {PDFDocument} from "pdf-lib";
import "../src/index.css";
import {RecordTalk} from "../src/app/stage/RecordTalk";
import {Workshop} from "../src/app/stage/Workshop";
import {Slides} from "../src/app/stage/Slides";
import VaultPdf from "../src/app/research/VaultPdf";
const roster=new Set();
const meeting={self:{id:"host",userId:"host"},participants:{joined:{toArray:()=>[{id:"speaker",userId:"speaker"}]},on:(_,fn)=>roster.add(fn),removeListener:(_,fn)=>roster.delete(fn)}};
const pdf=await PDFDocument.create();
pdf.addPage([620,820]).drawText("Clinical validation across three hospitals",{x:50,y:730,size:22});
pdf.addPage([620,820]).drawText("Study limitations",{x:50,y:730,size:22});
const bytes=new Uint8Array(await pdf.save()).buffer;
function TestStage(){
 const [mode,change]=useState("gallery"),[board,set]=useState(null);
 const phone=innerWidth<640;
 const people=Array.from({length:galleryCapacity(innerWidth,innerHeight,phone)},(_,i)=>({id:String(i),name:"Peer "+i}));
 const props={people,self:"0",tile:p=><span>{p.id}</span>};
 return <div data-stage-shell>
 <button onClick={()=>change("split")}>Split</button>
 <button onClick={()=>change("board")}>Workshop</button>
 <button onClick={async()=>{
  const video=document.querySelector("#input");
  const stream=await navigator.mediaDevices.getUserMedia({video:location.hash==="#hd"?{width:{ideal:1920},height:{ideal:1080},frameRate:{ideal:30}}:{width:640,height:480},audio:false});
  video.srcObject=stream;await video.play();
  const raw=stream.getVideoTracks()[0];
  if(!canUseLocalPortrait())throw Error("Apple path unavailable");
  const effect=await createLocalPortrait(raw,"blur",null,()=>{throw Error("Failed")});
  const canvas=document.querySelector("#processed");
  await effect.middleware({canvas});
  const output=document.querySelector("#output");output.srcObject=canvas.captureStream(location.hash==="#hd"?30:20);await output.play();
  window.cleanup=()=>{effect.dispose();const result=raw.readyState;raw.stop();output.srcObject.getTracks().forEach(t=>t.stop());return result};
 }}>Enable local effect</button>
 <div className="flex"><video id="input" muted playsInline style={{width:"30%"}}/><canvas id="processed" style={{width:"30%"}}/><video id="output" muted playsInline style={{width:"30%"}}/></div>
 <div style={{height:"70vh"}} className="flex max-sm:flex-col">{mode==="split"?<><div className="flex-1">Slides</div><PresentationDivider vertical={phone}/><CameraStrip {...props}/></>:<CameraGallery {...props} width={innerWidth} height={innerHeight} compact={phone}/>}</div>
 <Workshop meeting={meeting} stage={{board,ready:true,put:async(_,value)=>set(value)}} host open={mode==="board"} close={()=>change("gallery")}/>
 </div>
}
function EffectTest(){
 const [m]=useState(()=>{
  const events=new EventTarget();
  const self={customParticipantId:"synthetic",videoEnabled:false,on:events.addEventListener.bind(events),off:events.removeEventListener.bind(events),setVideoMiddlewareGlobalConfig:async()=>{}};
  const sync=()=>events.dispatchEvent(new Event("videoUpdate"));
  self.enable=async()=>{const stream=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:1920},height:{ideal:1080}},audio:false});self.rawVideoTrack=stream.getVideoTracks()[0];self.videoTrack=self.rawVideoTrack;self.videoEnabled=true;sync()};
  self.addVideoMiddleware=async mw=>{const canvas=document.createElement("canvas");await mw({canvas});self.videoTrack=canvas.captureStream(30).getVideoTracks()[0];sync();return {success:true}};
  self.removeVideoMiddleware=async()=>{if(self.videoTrack!==self.rawVideoTrack)self.videoTrack?.stop();self.videoTrack=self.rawVideoTrack;sync();return {success:true}};
  self.disable=()=>{self.videoEnabled=false;self.videoTrack?.stop();self.rawVideoTrack?.stop();sync()};
  return {self}
 });
 const bg=useBackground(m),[,refresh]=useState(0),a=m.self;
 useEffect(()=>{const sync=()=>refresh(n=>n+1);a.on("videoUpdate",sync);return()=>{a.off("videoUpdate",sync);a.disable()}},[a]);
 return <div className="dark bg-black text-white p-3"><button onClick={()=>a.enable()}>Enable synthetic camera</button><button onClick={()=>a.disable()}>Disable synthetic camera</button><BackgroundPicker bg={bg}/><output data-engine>{bg.effectEngine??"none"}</output><output data-state>{bg.choice}</output><div style={{position:"relative",width:400,height:225}}>{a.videoEnabled&&<Feed track={a.videoTrack}/>}</div><output data-raw>{a.rawVideoTrack?.getSettings().width??0}</output></div>
}
function Feed({track}){
 const ref=useRef(null)
 useEffect(()=>{ref.current.srcObject=new MediaStream([track])},[track])
 return <video className="absolute inset-0 size-full object-cover" ref={ref} muted autoPlay playsInline/>
}
function Review(){
 const [view,choose]=useState("Speaker"),[host,role]=useState(true),[full,expand]=useState(false),[presentationMode,setPresentationMode]=useState("float")
 const [open,show]=useState(false),[board,set]=useState(null),[page,go]=useState(1)
 const [message,say]=useState(""),[blur,soft]=useState(false),[busy,wait]=useState(false)
 const [m]=useState(()=>{
  const events=new EventTarget()
  const emitter={on:events.addEventListener.bind(events),removeListener:events.removeEventListener.bind(events)}
  const self={...meeting.self,...emitter,permissions:{...emitter,canProduceAudio:"ALLOWED",canProduceVideo:"ALLOWED"}}
  for(const kind of ["audio","video"]){
   const key=kind==="audio"?"Audio":"Video"
   self[kind+"Enabled"]=false
   self["enable"+key]=async()=>{
    const stream=await navigator.mediaDevices.getUserMedia({[kind]:true})
    self[kind+"Track"]=stream.getTracks()[0];self[kind+"Enabled"]=true
    events.dispatchEvent(new Event(kind+"Update"))
   }
   self["disable"+key]=async()=>{
    if(kind==="video"){self.effect?.dispose();self.raw?.stop();soft(false)}
    self[kind+"Track"]?.stop();self[kind+"Enabled"]=false
    events.dispatchEvent(new Event(kind+"Update"))
   }
  }
  return location.hash==="#native"?{...meeting,self,participants:{...meeting.participants,joined:{...meeting.participants.joined,toArray:()=>[]}}}:{...meeting,self}
 })
 const a=m.self
 const [,refresh]=useState(0)
 useEffect(()=>{const update=()=>refresh(n=>n+1);a.on("audioUpdate",update);a.on("videoUpdate",update)
 return ()=>{a.removeListener("audioUpdate",update);a.removeListener("videoUpdate",update);a.disableAudio();a.disableVideo()}},[a])
 const native=preferNativeVideoPip()||location.hash==="#native"
 useAutoFloat(m,native,true)
 const mini=useMiniCall(m,()=>{a.disableAudio();a.disableVideo();say("Preview ended. Devices off.")})
 async function effect(){
  wait(true);say("Preparing camera…")
  try{
   if(!a.videoEnabled)await a.enableVideo()
   if(blur){a.effect.dispose();a.videoTrack.stop();a.videoTrack=a.raw;soft(false)}
   else{
    a.raw=a.videoTrack
    a.effect=await createLocalPortrait(a.raw,"blur",null,()=>say("Effect stopped"))
    const c=document.createElement("canvas")
    await a.effect.middleware({canvas:c})
    if(!a.videoEnabled){a.effect.dispose();return}
    a.videoTrack=c.captureStream(20).getVideoTracks()[0];soft(true)
   }
   say("")
  }catch{say("Check camera permission and model download.")}
  finally{wait(false)}
 }
 const {ref,width,height}=useStageSize(),compact=useCompactStage()
 const people="You Anika Ravi Maya Asha Omar Priya Leo Sana Kai Chen Tara Grace Jin Arjun Hannah Nila Andre Ira Sam".split(" ").map((name,i)=>({name,id:String(i)}))
 const cap=galleryCapacity(width,height,compact),count=Math.ceil(20/cap),n=Math.min(page,count)
 const props={people,self:"0",tile:p=>{
  const muted=p.id==="0"?!a.audioEnabled:Number(p.id)%3===1
  const Icon=muted?MicOff:Mic
  return <div className="grid size-full place-items-center" style={{background:"linear-gradient(145deg,hsl("+ (185+p.id*19)+" 24% 25%),#15151d)"}}>
    {p.id==="0"&&a.videoEnabled?<Feed track={a.videoTrack}/>:<span className="grid size-14 place-items-center rounded-full bg-white/10 text-xl">{p.name[0]}</span>}
    <span className="sv-mic"><Icon size={15} color={muted?"#ff8985":p.id==="2"?"#63edaa":"#ccc"}/></span></div>
 }}
 const tools=[[a.audioEnabled?Mic:MicOff,"Mic",()=>a.audioEnabled?a.disableAudio():a.enableAudio()],[a.videoEnabled?Video:VideoOff,"Camera",()=>a.videoEnabled?a.disableVideo():a.enableVideo()],[Blend,blur?"Clear":"Blur",effect],[PanelsTopLeft,"Workshop",()=>show(true)],[Expand,full?"Exit":"Immersive",()=>expand(!full)]]
 if(native&&canFloatVideo())tools.push([PictureInPicture2,"Float",()=>floatVideo(m)])
 else if(mini.available)tools.push([PictureInPicture2,"Mini",mini.toggle])
 return <div data-stage-shell data-stage-immersive={full} className="flex h-dvh flex-col bg-black text-white">
 {mini.panel}
 {!full&&<header className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"><strong>Virtual Stage · Local simulation</strong>
 <div className="flex flex-wrap gap-1">{["Speaker","Gallery","Adaptive","Present"].map(v=><button key={v} className={"rounded-full px-3 py-2 "+(v===view?"bg-white text-black":"bg-white/10")} onClick={()=>choose(v)}>{v}</button>)}</div>
 <button onClick={()=>role(!host)}>{host?"Host":"Attendee"} · 20 ↓</button></header>}
 <div ref={ref} className="min-h-0 flex-1">
 {view==="Present"?<div data-presentation-layout={presentationMode} className="relative flex size-full gap-2 max-sm:flex-col"><div data-present-frame className="relative min-h-0 min-w-0 flex-1 overflow-hidden"><PresentationViewport identity="simulation" tools={<div data-doc="Example" className="flex items-center"><button>‹</button><span>1 / 12</span><button>›</button></div>} onStop={()=>choose("Speaker")} actions={<PresentationCameraPicker mode={presentationMode} change={setPresentationMode}/>}><div className="flex h-full w-full flex-col justify-center bg-amber-50 p-[5%] text-amber-950"><small>ICAHCR 2027 / 01</small><h1 className="text-[4vw] font-semibold">AI in clinical research</h1></div></PresentationViewport></div><PresentationCameraRail mode={presentationMode} compact={compact}><CameraStrip {...props} people={people.slice(0,1)}/></PresentationCameraRail></div>
 :view==="Speaker"?<CameraFocus {...props} primary={people[0]}/>
 :<CameraGallery {...props} width={width} height={height} compact={compact} featured={view==="Adaptive"?"2":null} people={view==="Adaptive"?people.slice(0,6):people.slice((n-1)*cap,n*cap)} page={view==="Gallery"?{current:n,count,total:20,onChange:go}:undefined}/>}
 </div>
 {message&&<div className="text-center text-sm">{message}</div>}
 <div data-stage-actions>{tools.map(([Icon,label,fn])=><button key={label} disabled={busy} className="flex flex-col items-center gap-1 px-2 py-2 text-[10px] hover:text-amber-300" onClick={async()=>{try{await fn()}catch{say("Check device permissions.")}}}><Icon size={21}/>{label}</button>)}</div>
 <Workshop meeting={m} host={host} open={open} close={()=>show(false)} stage={{board,ready:true,put:async(_,v)=>set(v)}}/>
 </div>
}
function Demo(){
 const [mode,change]=useState(location.hash.substring(1)),[board,set]=useState(null);
 const close=()=>change("");
 return <div className="mx-auto max-w-5xl p-3"><nav className="flex flex-wrap gap-4 text-sm"><b>Local preview</b><a href="/record-talk">Recorder</a><button onClick={()=>change("slides")}>Slides</button><button onClick={()=>change("workshop")}>Workshop</button><button onClick={()=>change("pdf")}>PDF editor</button></nav>
 <RecordTalk/>
 {mode==="slides"&&<Slides allowed close={close} send={async f=>{window.shown=f.size;return true}}/>}
 <Workshop meeting={meeting} stage={{board,ready:true,put:async(_,value)=>set(value)}} host open={mode==="workshop"} close={close}/>
 {mode==="pdf"&&<VaultPdf bytes={bytes} name="Sample study.pdf" close={close}/>}
 </div>
}
createRoot(document.getElementById("app")).render(location.search==="?effects"?<EffectTest/>:location.search==="?review"?<Review/>:location.search==="?test-stage"?<TestStage/>:location.search==="?speaker"?<RecordTalk/>:<Demo/>);