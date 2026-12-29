import {deviceVersions} from './versions';
import {useAccountScope} from '../src/app/api';
import {useEffect,useState,useRef} from "react";
import {useOrgQuery} from "../src/app/real/organizer";
import {assemble} from "./assembly.mjs";
import shell from "./shell.html?raw";
import site from "./site.js?raw";
import css from "./site.css?raw";
import intake from "./intake.js?raw";
import boot from "./boot.js?raw";
import lab from "./hero-lab.html?raw";
type Person={photo?:string;status:string;source:string;name:string;institution?:string;topic?:string;designation?:string};
type Model={speakers:Person[];committee:Person[];sessions:{title:string;at:string}[]};
type Props={slug?:string;name:string;short:string;tracks:string[];date:string;mode:string;edition?:Record<string,unknown>;fees?:{name:string;currency:string;amount:number;is_active:boolean}[]};
const text=(s:string='')=>(s||'').replace(/[|\r\n]/g,' ').trim();
const members=(a:Person[]=[])=>a.filter(p=>p.status==='confirmed'&&p.source==='site').map(p=>[p.name,p.institution,p.topic||p.designation,p.photo?.startsWith('https://')?p.photo:''].map(text).join('|')).join('\n');
// Settings local date-times already use India time. Offset timestamps need conversion.
function localParts(raw:unknown){
 const value=String(raw||'');
 const ms=Date.parse(value);
 if(!Number.isFinite(ms))return {day:'',time:''};
 const iso=/T.*(?:Z|[+-]\d\d:?\d\d)$/i.test(value)?new Date(ms+19800000).toISOString():value;
 return {day:iso.slice(0,10),time:iso.includes('T')?iso.slice(11,16):''};
}
export default function WebsitePanel(props:Props){
 const {name,short,tracks,date,mode,slug,edition,fees}=props;
 const modal=useRef<HTMLDialogElement>(null);
 const [html,setHtml]=useState('');
 const [message,setMessage]=useState('');
 const match=!!slug&&/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug);
 const account=useAccountScope();
 const scope=match&&account!=='signed-out'?JSON.stringify([account,slug]):'';
 const frame=useRef<HTMLIFrameElement>(null);
 const activeScope=useRef(scope);
 activeScope.current=scope;
 useEffect(()=>{
  function receive(event:MessageEvent){
   const source=frame.current?.contentWindow;
   if(!scope||!source||event.source!==source||event.origin!=='null'||event.data?.type!=='studio:checkpoint'||event.data.design?.editionSlug!==slug)return;
   const reply=(ok:boolean)=>{if(frame.current?.contentWindow===source)source.postMessage({type:'studio:saved',ok},'*')};
   void deviceVersions(scope,{saved:Date.now(),design:event.data.design}).then(()=>reply(true),()=>reply(false));
  }
  window.addEventListener('message',receive);
  return ()=>window.removeEventListener('message',receive);
 },[scope,slug]);
 const data=useOrgQuery<Model>('org-people',match?s=>'/real/organizer/'+s+'/people':null);
 async function open(full:boolean,download=false){
  setMessage('');
  if(!full)setHtml(lab.replace('/*CONFIG*/{}',()=>JSON.stringify({name,short,tracks,date,mode}).replaceAll('<','\\u003c')));
  else{
   const seed:Record<string,unknown>={embedded:true,slug:match?slug:'local-draft',short:short||name,name,mode,starts:date?.slice(0,10),tracks:tracks.join('\n'),description:String(edition?.description||'')};
   if(match&&edition&&data.slug===slug){
    const people=data.data;
    const start=localParts(edition.starts_at),end=localParts(edition.ends_at);
    const last=String(edition.previewEnd||end.day);
    const abstract=localParts(edition.submission_closes_at),registration=localParts(edition.registration_closes_at);
    Object.assign(seed,{ends:last,startTime:start.day===date?start.time:'',endTime:end.day===last?end.time:'',
     abstractTime:abstract.time,registrationTime:registration.time});
    try {
     const response=await fetch('/api/conferences/'+slug+'/trust-badge',{credentials:'omit',signal:AbortSignal.timeout(4000)});
     if(response.ok) seed.assessment=await response.json();
    }catch{/* No public assessment available. */}
    Object.assign(seed,{name,mode,starts:date?.slice(0,10),tracks:tracks.join('\n'),speakers:members(people?.speakers),committee:members(people?.committee),
     programme:people?.sessions.map(s=>[s.at||'TBC',s.title].map(text).join('|')).join('\n')||'',
     fees:fees?.filter(f=>f.is_active).map(f=>[text(f.name),f.currency,f.amount].join('|')).join('\n')||'',
     submissionOpens:localParts(edition.submission_opens_at).day,registrationOpens:localParts(edition.registration_opens_at).day,
     submissionCloses:abstract.day,registrationCloses:registration.day})
   }
   try{
    const r=await fetch('/conference-contact.js');
    if(!r.ok||!r.headers.get('content-type')?.includes('javascript'))throw Error();
    const contact=await r.text();
    if(scope&&!download){
     try{seed.deviceHistory=await deviceVersions(scope);seed.parentOrigin=window.location.origin}
     catch{setMessage('Device history is unavailable. Download a design file before closing.')}
    }
    if(activeScope.current!==scope)return;
    const source=assemble({shell,site,css,intake,boot,contact},seed);
    if(download){
     const url=URL.createObjectURL(new Blob([source],{type:'text/html;charset=utf-8'}));
     const a=document.createElement('a');
     a.href=url;a.download=String(seed.slug)+'-Studio.html';a.click();
     setTimeout(()=>URL.revokeObjectURL(url),30000);
     return;
    }
    setHtml(source);
   }catch{setMessage('The shared contact control could not load. Please reopen Studio.');return}
  }
  modal.current?.showModal();
 }
 return <section className="rounded-xl border border-line bg-surface p-4">
  <h3 className="font-semibold">Website and hero design</h3>
  <p className="my-2 text-sm text-ink-2">Choose from 20 interactive backgrounds and nine hero layouts. {match?'Preview this edition’s settings, site appointments and programme.':'Preview an unpublished draft.'} Forms run locally. Save your design before closing. Load the design file into another edition to reuse its layout.</p>
  <div className="flex flex-wrap gap-2">
   <button className="rounded-xl border border-line px-3 py-2" onClick={()=>open(false)}>Hero Lab</button>
   <button className="rounded-xl border border-line px-3 py-2" disabled={match&&data.isLoading} onClick={()=>open(true,true)}>Download editable Studio</button>
   <button className="rounded-xl bg-ink text-surface px-3 py-2" disabled={match&&data.isLoading} onClick={()=>open(true)}>{short||name} · {match?'Preview edition':'Explore example'}</button>
  </div>
  {message&&<p role="alert">{message}</p>}
  {match&&data.error&&<p role="alert">The Organizer roster is unavailable. This preview has no confirmed appointments.</p>}
  <dialog ref={modal} onClose={()=>setHtml('')} aria-label="Conference website design" className="m-auto h-[96dvh] w-[97vw] max-w-none overflow-hidden rounded-xl bg-surface backdrop:bg-black/50">
   <div className="flex h-11 items-center justify-between px-4"><b>Website Studio · Local</b><button onClick={()=>modal.current?.close()}>Close ×</button></div>
   {html&&<iframe ref={frame} title="Edition preview" sandbox="allow-scripts allow-forms allow-downloads allow-modals" className="w-full h-[calc(100%-44px)]" srcDoc={html}/>}
  </dialog>
 </section>
}
