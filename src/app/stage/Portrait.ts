import {createBackdrop} from "./soft-focus";
import {ImageSegmenter} from "@mediapipe/tasks-vision";
import wasmLoaderPath from "sv-vision/vision_wasm_internal.js?url";
import wasmBinaryPath from "sv-vision/vision_wasm_internal.wasm?url";
import modelPath from "./models/selfie_segmenter.tflite?url";

// Serve the same verified Apache-2.0 model from our own origin. Frames never leave the browser.
async function startMasks(weights:Uint8Array,mask:CanvasRenderingContext2D){
 const worker=new Worker(new URL('./portrait-mask.worker.ts',import.meta.url));
 let busy=false,failed=false,closed=false,last=0;
 try{
  const input=new OffscreenCanvas(256,256),context=input.getContext('2d');
  if(!context)throw Error("Missing mask canvas");
  await new Promise<void>((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error("mask startup")),5000);
   worker.onerror=()=>{clearTimeout(timer);reject(Error("mask worker"))};
   worker.onmessage=e=>{clearTimeout(timer);if(e.data==="ready")resolve();else reject(Error("model"))};
   worker.postMessage({weights,paths:{wasmLoaderPath:new URL(wasmLoaderPath,location.href).href,wasmBinaryPath:new URL(wasmBinaryPath,location.href).href}});
  });
  worker.onerror=()=>{failed=true};
  worker.onmessage=({data})=>{
   if(closed)return;
   if(data==="failed"){failed=true;return}
   mask.putImageData(new ImageData(data,256,256),0,0);
   last=performance.now();busy=false;
  };
  return {close(){closed=true;worker.terminate()},update(v:HTMLVideoElement){
   if(failed)throw Error("Portrait mask stopped");
   if(!busy){
    busy=true;
    context.drawImage(v,0,0,256,256);
    const bitmap=input.transferToImageBitmap();
    worker.postMessage(bitmap,[bitmap]);
   }
   if(!last||performance.now()-last>350)mask.clearRect(0,0,256,256);
  }};
 }catch(e){worker.terminate();throw e}
}

export async function portrait(options?:{liveDesktop?:boolean}){
 const response=await fetch(modelPath,{integrity:"sha256-GRrJUprlBu4L7vprLJRaFy2rnQfR6AKikKTkA4ImZYs=",referrerPolicy:"no-referrer"});
 if(!response.ok)throw Error();
 const weights=new Uint8Array(await response.arrayBuffer());
 const mask=document.createElement('canvas');mask.width=mask.height=256;
 const maskCtx=mask.getContext("2d")!;
 const masks=typeof OffscreenCanvas!=="undefined"&&typeof Worker!=="undefined"
   ?await startMasks(weights,maskCtx).catch(()=>null):null;
 const model=masks?null:await ImageSegmenter.createFromOptions({wasmLoaderPath,wasmBinaryPath},{
   baseOptions:{modelAssetBuffer:weights},runningMode:"IMAGE",
   outputConfidenceMasks:true,outputCategoryMask:false
 });
 const layer=(w:number,h:number)=>{const c=document.createElement("canvas");c.width=w;c.height=h;return c.getContext("2d")!};
 const input=layer(256,256),pixels=maskCtx.createImageData(256,256);
 const frame=layer(1,1),backdrop=createBackdrop();
 let last=-Infinity;
 return {close:()=>{masks?.close();model?.close()},draw(v:HTMLVideoElement,bg:ImageBitmap|"blur"|"soft-blur"){
   const now=performance.now();
   if(masks)masks.update(v);
   else if(model&&now-last>70){
    input.drawImage(v,0,0,256,256);
    model.segment(input.canvas,r=>{
     const data=r.confidenceMasks?.[0]?.getAsFloat32Array();
     if(!data||data.length!==65536)throw Error();
     for(let i=0;i<data.length;i++)pixels.data[4*i+3]=(data[i]-.22)*460;
     maskCtx.putImageData(pixels,0,0);
    });
    last=now;
   }
   const ratio=v.videoWidth/v.videoHeight;
   // Never upscale a low-resolution live camera. Bound desktop effects to HD.
   // Keep the existing Recording Studio and Apple capture sizing unchanged.
   const scale=options?.liveDesktop?Math.min(1,1280/Math.max(v.videoWidth,v.videoHeight),720/Math.min(v.videoWidth,v.videoHeight)):1;
   const w=options?.liveDesktop?Math.max(2,2*Math.floor(v.videoWidth*scale/2)):Math.round(Math.min(1280,960*ratio));
   const h=options?.liveDesktop?Math.max(2,2*Math.floor(v.videoHeight*scale/2)):Math.round(w/ratio);
   if(frame.canvas.width!==w||frame.canvas.height!==h){frame.canvas.width=w;frame.canvas.height=h}
   frame.clearRect(0,0,w,h);
   frame.drawImage(v,0,0,w,h);
   frame.globalCompositeOperation="destination-in";
   frame.drawImage(mask,0,0,w,h);
   frame.globalCompositeOperation="destination-over";
   if(typeof bg==="string"){frame.drawImage(backdrop(v,bg==="soft-blur"),0,0,w,h)}
   else {const scale=Math.max(w/bg.width,h/bg.height);frame.drawImage(bg,(w-bg.width*scale)/2,(h-bg.height*scale)/2,bg.width*scale,bg.height*scale)}
   frame.globalCompositeOperation="source-over";
   return frame.canvas;
 }};
}
