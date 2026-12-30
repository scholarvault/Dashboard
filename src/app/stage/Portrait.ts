import {createBackdrop} from "./soft-focus";
import {ImageSegmenter} from "@mediapipe/tasks-vision";
import wasmLoaderPath from "sv-vision/vision_wasm_internal.js?url";
import wasmBinaryPath from "sv-vision/vision_wasm_internal.wasm?url";
import modelPath from "./models/selfie_segmenter.tflite?url";

// Serve the same verified Apache-2.0 model from our own origin. Frames never leave the browser.
export async function portrait(options?:{liveDesktop?:boolean}){
 const response=await fetch(modelPath,{integrity:"sha256-GRrJUprlBu4L7vprLJRaFy2rnQfR6AKikKTkA4ImZYs=",referrerPolicy:"no-referrer"});
 if(!response.ok)throw Error();
 const model=await ImageSegmenter.createFromOptions({wasmLoaderPath,wasmBinaryPath},{
   baseOptions:{modelAssetBuffer:new Uint8Array(await response.arrayBuffer())},runningMode:"IMAGE",
   outputConfidenceMasks:true,outputCategoryMask:false
 });
 const layer=(w:number,h:number)=>{const c=document.createElement("canvas");c.width=w;c.height=h;return c.getContext("2d")!};
 const input=layer(256,256),mask=layer(256,256),pixels=mask.createImageData(256,256);
 const frame=layer(1,1),backdrop=createBackdrop();
 let last=-Infinity;
 return {close:()=>model.close(),draw(v:HTMLVideoElement,bg:ImageBitmap|"blur"|"soft-blur"){
   const now=performance.now();
   if(now-last>70){
    input.drawImage(v,0,0,256,256);
    model.segment(input.canvas,r=>{
     const data=r.confidenceMasks?.[0]?.getAsFloat32Array();
     if(!data||data.length!==65536)throw Error();
     for(let i=0;i<data.length;i++)pixels.data[4*i+3]=(data[i]-.22)*460;
     mask.putImageData(pixels,0,0);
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
   frame.drawImage(mask.canvas,0,0,w,h);
   frame.globalCompositeOperation="destination-over";
   if(typeof bg==="string"){frame.drawImage(backdrop(v,bg==="soft-blur"),0,0,w,h)}
   else {const scale=Math.max(w/bg.width,h/bg.height);frame.drawImage(bg,(w-bg.width*scale)/2,(h-bg.height*scale)/2,bg.width*scale,bg.height*scale)}
   frame.globalCompositeOperation="source-over";
   return frame.canvas;
 }};
}
