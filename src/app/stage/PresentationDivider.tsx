import {useRef,useEffect,useState} from "react";

// Resize the local rail only. Keep media elements mounted, including while dragging.
export function PresentationDivider({vertical}:{vertical:boolean}){
 const grip=useRef<HTMLDivElement>(null);
 const timer=useRef(0);
 const [value,set]=useState<number|null>(null);
 const clamp=(n:number)=>Math.min(85,Math.max(50,Math.round(n)));
 useEffect(()=>{
  const node=grip.current!,parent=node.parentElement!;
  const show=()=>{
   node.classList.add("visible-grip");
   clearTimeout(timer.current);
   timer.current=window.setTimeout(()=>node.classList.remove("visible-grip"),1500);
  };
  show();
  parent.addEventListener("pointermove",show);
  parent.addEventListener("pointerdown",show);
  return()=>{clearTimeout(timer.current);parent.removeEventListener("pointermove",show);parent.removeEventListener("pointerdown",show)};
 },[]);
 useEffect(()=>{
  const parent=grip.current!.parentElement!;
  if(value!==null)parent.style.setProperty("--rail-size",100-value+"%");
  return()=>{parent.style.removeProperty("--rail-size")};
 },[value]);
 return <div ref={grip} role="separator" tabIndex={0} aria-label="Presentation size" aria-orientation={vertical?"horizontal":"vertical"}
  aria-valuemin={50} aria-valuemax={85} aria-valuenow={value??75} data-stage-interactive className="sv-resize"
  onDoubleClick={()=>set(null)}
  onPointerDown={e=>{e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId)}}
  onPointerMove={e=>{
    if(!e.currentTarget.hasPointerCapture(e.pointerId))return;
    const box=e.currentTarget.parentElement!.getBoundingClientRect();
    set(clamp(100*(vertical?(e.clientY-box.top)/box.height:(e.clientX-box.left)/box.width)));
  }}
  onKeyDown={e=>{
    if(e.key==="Home"||e.key==="End")set(e.key==="Home"?50:85);
    else if(e.key==="Enter")set(null);
    else if(["ArrowDown","ArrowRight","ArrowUp","ArrowLeft"].includes(e.key))set(clamp((value??75)+(["ArrowDown","ArrowRight"].includes(e.key)?5:-5)));
    else return;
    e.preventDefault();
  }}/>
}
