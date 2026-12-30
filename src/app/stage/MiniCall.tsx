import {useEffect,useState,type ComponentProps} from "react";
import {createPortal} from "react-dom";
import {ArrowLeft,PhoneOff,VideoOff} from "lucide-react";
import {StageMediaToggle} from "./kit/StageControls";
import {selectFloatTrack} from "./video-pip";

type Meeting=ComponentProps<typeof StageMediaToggle>["meeting"];
const api=(window as Window & {documentPictureInPicture?:{requestWindow:(size:{width:number;height:number})=>Promise<Window>}}).documentPictureInPicture;

export function useMiniCall(meeting:Meeting,leave:()=>void){
 const [win,set]=useState<Window|null>(null);
 const [failed,fail]=useState(false);
 useEffect(()=>()=>{win?.close()},[win]);
 useEffect(()=>{
  if(!win)return;
  const video=win.document.querySelector("video")!;
  let current:MediaStreamTrack|null=null;
  const sync=()=>{
   const track=selectFloatTrack(meeting as unknown as Parameters<typeof selectFloatTrack>[0]);
   if(track===current)return;
   current=track;
   video.srcObject=track?new MediaStream([track]):null;
   video.hidden=!track;
  };
  sync();
  const timer=window.setInterval(sync,450);
  return ()=>{clearInterval(timer);video.srcObject=null};
 },[win,meeting]);
 async function toggle(){
  if(!api)return;
  if(win){win.close();return}
  try{
   const w=await api.requestWindow({width:398,height:288});
   w.document.title="ScholarVault · Virtual Stage";
   w.addEventListener("pagehide",()=>set(null),{once:true});
   set(w);
  }catch{fail(true)}
 }
 function back(){window.focus();win?.close()}
 const panel=win?createPortal(<>
  <style>{`
   body{margin:0;background:#101114;color:white;font:13px system-ui}
   main{height:100dvh;display:grid;grid-template-rows:1fr 58px}
   section{position:relative;display:grid;place-items:center;background:#22252b}
   video{position:absolute;width:100%;height:100%;object-fit:contain;background:black}
   footer{display:flex;align-items:center;justify-content:center;gap:10px}
   button{cursor:pointer;border:0;border-radius:32px;width:40px;height:40px;background:#31363c;color:white;display:grid;place-items:center}
   button span{display:none}button svg{width:19px}
   button[aria-label$="Off"]{background:#672f33;color:#ffb1aa}
   button:last-child{width:62px;background:#c93940}
   button:hover{filter:brightness(1.3)}button:disabled{opacity:.45}
  `}</style>
  <main><section><VideoOff/><video autoPlay playsInline muted hidden/></section><footer>
   <StageMediaToggle meeting={meeting} kind="audio"/><StageMediaToggle meeting={meeting} kind="video"/>
   <button aria-label="Return to meeting" title="Return to meeting" onClick={back}><ArrowLeft/></button>
   <button aria-label="Leave call" title="Leave call" onClick={()=>{back();leave()}}><PhoneOff/></button>
  </footer></main>
 </>,win.document.body):null;
 return {available:!!api&&!failed,toggle,panel,failed};
}
