import {lazy,Suspense} from 'react';
const WebsitePanel=lazy(()=>import('../../../../studio/WebsitePanel'));
import template from "./website-studio.html?raw";
import {Download} from "lucide-react";

export function StudioLaunch(props:React.ComponentProps<typeof WebsitePanel>){
  const {name,short,tracks,date,mode}=props;
  function download(){
    const data=JSON.stringify({name,short,tracks:tracks.join("\n"),date,mode}).replaceAll("<","\\u003c");
    const html=template.replace("/*EDITION*/{}",()=>data);
    const url=URL.createObjectURL(new Blob([html],{type:"text/html"}));
    const a=document.createElement("a");
    a.href=url;
    a.download=(short.replace(/[^a-z0-9-]/gi,"-")||"Conference")+"-Studio.html";
    a.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  return <><Suspense fallback={<p>Loading editor…</p>}><WebsitePanel {...props}/></Suspense><section className="rounded-xl border border-line bg-surface p-5">
    <h3 className="font-semibold">Start with {short}</h3>
    <p className="my-3 text-sm text-ink-2">Open the downloaded HTML in a browser. It includes the current name, format, start date and tracks. Save a copy to plan another edition. Drafts stay on this device and never update the live event.</p>
    <button type="button" onClick={download} className="flex items-center gap-2 rounded-lg bg-ink px-4 py-2 text-sm text-surface"><Download size={16}/>Download editable Studio</button>
  </section></>
}
