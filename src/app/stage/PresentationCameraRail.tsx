import {useRef,useState,useEffect,type ReactNode,type PointerEvent as RPointerEvent} from "react";
import {Move,Maximize2} from "lucide-react";
import {PresentationDivider} from "./PresentationDivider";
export type PresentationCameraMode="float"|"side"|"slides";
const clamp=(n:number,min:number,max:number)=>Math.min(max,Math.max(min,n));
export function PresentationCameraPicker({mode,change}:{mode:PresentationCameraMode;change:(mode:PresentationCameraMode)=>void}){
 return <label className="sv-present-layout-picker" title="Choose your local presentation layout"><span className="sr-only">Presentation camera layout</span>
 <select aria-label="Presentation camera layout" value={mode} onChange={e=>change(e.target.value as PresentationCameraMode)}>
  <option value="float">Floating camera</option><option value="side">Side by side</option><option value="slides">Presentation only</option>
 </select></label>
}
export function PresentationCameraRail({mode,compact,children}:{mode:PresentationCameraMode;compact:boolean;children:ReactNode}){
 const rail=useRef<HTMLDivElement>(null);
 const drag=useRef<{x:number;y:number;kind:"move"|"resize";w:number;h:number;startX:number;startY:number}|null>(null);
 const [corner,setCorner]=useState("bottom-right"),[scale,setScale]=useState(27),[position,setPosition]=useState<{left:number;top:number}|null>(null);
 const [grips,setGrips]=useState(true);const hide=useRef<number|undefined>(undefined);
 const reveal=()=>{setGrips(true);clearTimeout(hide.current);hide.current=window.setTimeout(()=>{if(!drag.current&&!rail.current?.matches(":hover,:focus-within"))setGrips(false)},2000)};
 useEffect(()=>{reveal();return()=>clearTimeout(hide.current)},[mode]);
 const begin=(kind:"move"|"resize",e:RPointerEvent<HTMLButtonElement>)=>{
  if(e.button!==0)return;e.preventDefault();e.stopPropagation();e.currentTarget.focus({preventScroll:true});
  const a=rail.current!.getBoundingClientRect();drag.current={kind,x:e.clientX-a.left,y:e.clientY-a.top,w:a.width,h:a.height,startX:e.clientX,startY:e.clientY};e.currentTarget.setPointerCapture(e.pointerId);
 };
 const move=(e:RPointerEvent<HTMLButtonElement>)=>{
  const d=drag.current,p=rail.current?.parentElement?.getBoundingClientRect();if(!d||!p||!e.currentTarget.hasPointerCapture(e.pointerId))return;
  if(d.kind==="resize"){const delta=(e.clientX-d.startX)*(corner.endsWith("left")?1:-1);setScale(clamp((d.w+delta)/p.width*100/(compact?1.45:1),18,47));return}
  setPosition({left:clamp(e.clientX-p.left-d.x,0,Math.max(0,p.width-d.w)),top:clamp(e.clientY-p.top-d.y,0,Math.max(0,p.height-d.h))});
 };
 const finish=(e:RPointerEvent<HTMLButtonElement>)=>{
  const d=drag.current,p=rail.current?.parentElement?.getBoundingClientRect();if(!d||!p)return;
  if(d.kind==="move")setCorner((e.clientY-d.y+d.h/2-p.top<p.height/2?"top":"bottom")+"-"+(e.clientX-d.x+d.w/2-p.left<p.width/2?"left":"right"));
  drag.current=null;setPosition(null);
 };
 const cancel=()=>{drag.current=null;setPosition(null)};
 return <>
 {mode==="side"&&<PresentationDivider vertical={compact}/>}
 <div ref={rail} onPointerMove={reveal} onPointerDown={reveal} onFocusCapture={reveal} data-grips={grips?"true":"false"} data-presentation-people data-corner={corner} data-floating={mode==="float"?"true":undefined} className="sv-presentation-people" hidden={mode==="slides"} style={mode==="float"?{width:compact?clamp(scale*1.45,30,64)+"%":scale+"%",...(position?{left:position.left,top:position.top,right:"auto",bottom:"auto"}:{})}:undefined}>
  {children}
  {mode==="float"&&<div className="sv-present-camera-actions" data-stage-interactive>
   <button type="button" aria-label={"Move presenter camera, "+corner.replace("-"," ")} title="Drag or use arrow keys to move camera" onPointerDown={e=>begin("move",e)} onPointerMove={move} onPointerUp={finish} onPointerCancel={cancel} onLostPointerCapture={cancel}
    onKeyDown={e=>{if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key))return;e.preventDefault();setCorner((e.key==="ArrowUp"?"top":e.key==="ArrowDown"?"bottom":corner.split("-")[0])+"-"+(e.key==="ArrowLeft"?"left":e.key==="ArrowRight"?"right":corner.split("-")[1]));}}><Move size={14}/></button>
   <button type="button" aria-label="Resize presenter camera" title="Drag or use arrow keys to resize camera" onPointerDown={e=>begin("resize",e)} onPointerMove={move} onPointerUp={finish} onPointerCancel={cancel} onLostPointerCapture={cancel}
    onKeyDown={e=>{if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key))return;e.preventDefault();setScale(v=>clamp(v+(["ArrowRight","ArrowUp"].includes(e.key)?4:-4),18,47));}}><Maximize2 size={14}/></button>
  </div>}
 </div></>
}
