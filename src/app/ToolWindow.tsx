import {useEffect,useRef,type ReactNode} from "react";
import {X} from "lucide-react";
import "./tool-window.css";
export function ToolWindow({title,caption,close,children,workshop=false}:{workshop?:boolean;title:string;caption:string;close:()=>void;children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const el=ref.current!;el.showModal();return()=>el.close()},[]);
 return <dialog data-workshop={workshop||undefined} className="sv-tool" ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();close()}}>
  <header><div className="min-w-0"><small>{caption}</small><h2 className="truncate text-lg font-semibold">{title}</h2></div>
   <button aria-label="Close" onClick={close}><X size={18}/></button></header>
  {children}
 </dialog>
}
