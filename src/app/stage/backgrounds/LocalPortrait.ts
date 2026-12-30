import {portrait} from "../Portrait";
import {appleMobile} from "./LocalSupport";
import type {OpticalFlowEffect} from "./OpticalFlow";

// Feed the very same composited frames to the SDK, never the source frame.
// The meeting owns the original track. Only the detached input and model are ours.
export async function createLocalPortrait(raw:MediaStreamTrack,choice:"soft-blur"|"blur"|"upload",photo:string|null,onFault:()=>void):Promise<OpticalFlowEffect>{
 const input=document.createElement("video");
 input.muted=true;input.playsInline=true;input.autoplay=true;
 let model:Awaited<ReturnType<typeof portrait>>|undefined,image:ImageBitmap|undefined;
 let target:HTMLCanvasElement|undefined,stopTimer:(()=>void)|undefined;
 let closed=false,fault=false;
 const blank=()=>{if(target)target.getContext("2d")?.clearRect(0,0,target.width,target.height)};
 const dispose=()=>{
  if(closed)return;
  closed=true;stopTimer?.();blank();input.pause();input.srcObject=null;model?.close();image?.close();
 };
 try{
  input.srcObject=new MediaStream([raw]);
  let timeout:number|undefined;
  try{
   await Promise.race([input.play(),new Promise<never>((_,reject)=>{timeout=window.setTimeout(()=>reject(Error("camera timeout")),6000)})]);
  }finally{clearTimeout(timeout)}
  if(choice==="upload"){
   if(!photo?.startsWith("data:image/"))throw Error("missing image");
   const picture=new Image();picture.src=photo;await picture.decode();image=await createImageBitmap(picture);
  }
  model=await portrait({liveDesktop:!appleMobile()});
  const background=choice==="upload"?image!:choice;
  const draw=()=>{
   if(raw.readyState!=="live"||!raw.enabled||raw.muted||input.readyState<2||!input.videoWidth||!input.videoHeight)return null;
   return model!.draw(input,background);
  };
  if(!draw())throw Error("missing camera frame");
  const middleware:OpticalFlowEffect["middleware"]=async({canvas,WorkerTimers})=>{
   if(closed||fault)throw Error("stopped");
   stopTimer?.();target=canvas;
   const ctx=canvas.getContext("2d");
   if(!ctx)throw Error("canvas");
   const clock=WorkerTimers??window;
   // The old fixed 50 ms delay was added on top of inference and compositing.
   // Keep the tested Apple timing; on desktop budget the work inside a 30 fps interval.
   const mobile=appleMobile(),interval=mobile?50:1000/30;
   let lastFrame=-1;
   const tick=()=>{
    if(closed||fault||target!==canvas)return;
    const begin=performance.now();
    try{
     const frame=raw.muted||!raw.enabled||raw.readyState!=="live"?null:
       !mobile&&lastFrame===input.currentTime?undefined:draw();
     lastFrame=input.currentTime;
     if(frame){
      if(canvas.width!==frame.width||canvas.height!==frame.height){canvas.width=frame.width;canvas.height=frame.height}
      ctx.drawImage(frame,0,0);
     }else if(frame===null)blank();
    }catch{fault=true;blank();onFault();return}
    const id=clock.setTimeout(tick,mobile?interval:Math.max(8,interval-(performance.now()-begin)));
    stopTimer=()=>clock.clearTimeout(id);
   };
   tick();
  };
  return {middleware,dispose,photoPreview:null,failed:()=>fault};
 }catch(e){dispose();throw e}
}
