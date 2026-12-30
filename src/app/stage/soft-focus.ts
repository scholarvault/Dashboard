// Three separable box passes approximate a Gaussian on a small, aspect-correct
// background. Clamp at the edges. No dependence on Safari's ctx.filter support.
function pass(src:Uint8ClampedArray,dst:Uint8ClampedArray,length:number,lines:number,stride:number,lineStep:number,r:number){
 const weight=1/(2*r+1);
 for(let line=0;line<lines;line++){
  const base=line*lineStep;
  for(let channel=0;channel<3;channel++){
   const first=base+channel;
   let sum=src[first]*(r+1);
   for(let k=1;k<=r;k++)sum+=src[first+Math.min(k,length-1)*stride];
   for(let i=0;i<length;i++){
    dst[first+i*stride]=sum*weight;
    sum+=src[first+Math.min(length-1,i+r+1)*stride]-src[first+Math.max(0,i-r)*stride];
   }
  }
 }
}
export function soften(pixels:ImageData,temp:Uint8ClampedArray,radius:number){
 const {data,width,height}=pixels;
 for(let i=0;i<3;i++){
  pass(data,temp,width,height,4,width*4,radius);
  pass(temp,data,height,width,width*4,4,radius);
 }
}
export function createBackdrop(){
 const canvas=document.createElement("canvas");
 const scaled=document.createElement("canvas"),smooth=document.createElement("canvas");
 const small=scaled.getContext("2d")!,filter=smooth.getContext("2d")!;
 const ctx=canvas.getContext("2d",{willReadFrequently:true,alpha:false})!;
 let temp=new Uint8ClampedArray(0);
 return (v:HTMLVideoElement,light:boolean)=>{
  const s=192/Math.max(v.videoWidth,v.videoHeight);
  const w=Math.max(1,Math.round(v.videoWidth*s)),h=Math.max(1,Math.round(v.videoHeight*s));
  if(typeof filter.filter==="string"){
   if(scaled.width!==w||scaled.height!==h){
    smooth.width=scaled.width=w;smooth.height=scaled.height=h;
   }
   small.drawImage(v,0,0,w,h);
   filter.filter=light?"blur(2px)":"blur(5px)";
   const pad=light?5:10;
   filter.drawImage(scaled,-pad,-pad,w+2*pad,h+2*pad);
   return smooth;
  }
  if(canvas.width!==w||canvas.height!==h||!temp.length){
   canvas.width=w;canvas.height=h;temp=new Uint8ClampedArray(w*h*4);
  }
  ctx.drawImage(v,0,0,w,h);
  const pixels=ctx.getImageData(0,0,w,h);
  soften(pixels,temp,light?2:5);
  ctx.putImageData(pixels,0,0);
  return canvas;
 };
}
