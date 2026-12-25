import { useEffect,useRef,useState } from "react";
import type {DeviceIntent} from "./prejoin-intent";
type Kind="mic"|"camera";
type Status="off"|"requesting"|"on"|"denied"|"unavailable";
type Device={status:Status;message:string;stream:MediaStream|null};
type Resource={generation:number;stream:MediaStream|null;audio:AudioContext|null;raf:number};
const empty=():Device=>({status:"off",message:"",stream:null});
const resource=():Resource=>({generation:0,stream:null,audio:null,raf:0});
const stopTracks=(stream:MediaStream|null)=>stream?.getTracks().forEach(track=>track.stop());
function errorMessage(error:unknown){
  const name=error instanceof DOMException?error.name:"";
  if(name==="NotAllowedError"||name==="PermissionDeniedError")return {status:"denied" as const,message:"Permission denied. Allow access in browser settings and try again."};
  if(name==="NotFoundError"||name==="DevicesNotFoundError")return {status:"unavailable" as const,message:"No matching device was found."};
  if(name==="NotReadableError"||name==="TrackStartError")return {status:"unavailable" as const,message:"Device is busy or could not start. Try again."};
  return {status:"unavailable" as const,message:"Device could not start. Check browser permissions."};
}

/** Browser-local only: no RTK client, recorder, remote stream or network connection exists here. */
export function useLocalPrejoin(enabled:boolean){
  const refs=useRef<Record<Kind,Resource>>({mic:resource(),camera:resource()});
  const mounted=useRef(true);
  const allowed=useRef(enabled);allowed.current=enabled;
  const [devices,setDevices]=useState<Record<Kind,Device>>({mic:empty(),camera:empty()});
  const [level,setLevel]=useState(0);
  const [meterReady,setMeterReady]=useState(false);
  const update=(kind:Kind,next:Device)=>{if(mounted.current)setDevices(d=>({...d,[kind]:next}));};
  function release(kind:Kind,visible=true){
    const r=refs.current[kind];r.generation++;
    stopTracks(r.stream);r.stream=null;
    if(r.raf)cancelAnimationFrame(r.raf);r.raf=0;
    if(r.audio)void r.audio.close().catch(()=>{});r.audio=null;
    if(visible&&mounted.current){update(kind,empty());if(kind==="mic"){setLevel(0);setMeterReady(false);}}
  }
  function stopAll(visible=true){release("mic",visible);release("camera",visible);}
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;stopAll(false)}},[]);
  useEffect(()=>{if(!enabled)stopAll()},[enabled]);
  // A pending browser permission prompt cannot be cancelled, but its late stream is always stopped.
  async function toggle(kind:Kind){
    if(!allowed.current||!mounted.current)return;
    const r=refs.current[kind];
    if(devices[kind].status==="on"||devices[kind].status==="requesting"){release(kind);return;}
    if(!navigator.mediaDevices?.getUserMedia){update(kind,{status:"unavailable",message:"This browser cannot access devices here. Use a secure origin and supported browser.",stream:null});return;}
    const generation=++r.generation;
    update(kind,{status:"requesting",message:"Waiting for device permission.",stream:null});
    // Set up the analyser inside the click gesture; it never connects to speakers.
    if(kind==="mic"){
      try{
        const Audio=window.AudioContext||(window as Window & {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
        if(Audio){r.audio=new Audio();void r.audio.resume().catch(()=>{});}
      }catch{/* Mic capture can still work without a meter. */}
    }
    try{
      const stream=await navigator.mediaDevices.getUserMedia(kind==="mic"?{audio:true,video:false}:{audio:false,video:{facingMode:"user"}});
      if(generation!==r.generation||!allowed.current||!mounted.current){stopTracks(stream);return;}
      const track=kind==="mic"?stream.getAudioTracks()[0]:stream.getVideoTracks()[0];
      if(!track){stopTracks(stream);release(kind);update(kind,{status:"unavailable",message:"No device track was returned.",stream:null});return;}
      r.stream=stream;
      track.addEventListener("ended",()=>{if(r.generation!==generation)return;release(kind);update(kind,{status:"unavailable",message:"Device was disconnected. Turn it on again to retry.",stream:null});},{once:true});
      update(kind,{status:"on",message:track.label||"",stream});
      if(kind==="mic"&&r.audio){
        try{
          const context=r.audio,analyser=context.createAnalyser();analyser.fftSize=512;
          context.createMediaStreamSource(stream).connect(analyser);
          const values=new Float32Array(new ArrayBuffer(analyser.fftSize*4));let last=0;
          const sample=(time:number)=>{
            if(r.generation!==generation||!mounted.current)return;
            if(time-last>=80){last=time;analyser.getFloatTimeDomainData(values);let total=0;for(const x of values)total+=x*x;setLevel(Math.min(1,Math.sqrt(total/values.length)*4));setMeterReady(context.state==="running");}
            r.raf=requestAnimationFrame(sample);
          };
          r.raf=requestAnimationFrame(sample);
        }catch{setMeterReady(false);}
      }
    }catch(error){
      if(generation!==r.generation||!mounted.current)return;
      release(kind);update(kind,{...errorMessage(error),stream:null});
    }
  }
  function intent():DeviceIntent{
    const active=(kind:Kind)=>Boolean(refs.current[kind].stream?.getTracks().some(t=>t.readyState==="live"&&t.enabled));
    return {mic:active("mic"),camera:active("camera")};
  }
  return {devices,level,meterReady,toggle,intent,stopAll};
}
