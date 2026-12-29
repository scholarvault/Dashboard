import {useState,useRef} from "react";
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
export default function WebsitePanel(props:Props){
 const {name,short,tracks,date,mode,slug,edition,fees}=props;
 const modal=useRef<HTMLDialogElement>(null);
 const [html,setHtml]=useState('');
 const [message,setMessage]=useState('');
 const match=slug==='icahcr-2027';
 const data=useOrgQuery<Model>('org-people',match?s=>'/real/organizer/'+s+'/people':null);
 async function open(full:boolean){
  setMessage('');
  if(!full)setHtml(lab.replace('/*CONFIG*/{}',()=>JSON.stringify({name,short,tracks,date,mode}).replaceAll('<','\\u003c')));
  else{
   const seed:Record<string,unknown>={embedded:true};
   if(match&&edition&&data.slug===slug){
    const people=data.data;
    try {
     const response=await fetch('/api/conferences/'+slug+'/trust-badge',{credentials:'omit',signal:AbortSignal.timeout(4000)});
     if(response.ok) seed.assessment=await response.json();
    }catch{/* No public assessment available. */}
    Object.assign(seed,{name,mode,starts:date?.slice(0,10),tracks:tracks.join('\n'),speakers:members(people?.speakers),committee:members(people?.committee),
     programme:people?.sessions.map(s=>[s.at||'TBC',s.title].map(text).join('|')).join('\n')||'',
     fees:fees?.filter(f=>f.is_active).map(f=>[text(f.name),f.currency,f.amount].join('|')).join('\n')||'',
     submissionOpens:String(edition.submission_opens_at||'').slice(0,10),registrationOpens:String(edition.registration_opens_at||'').slice(0,10),
     submissionCloses:String(edition.submission_closes_at||'').slice(0,10),registrationCloses:String(edition.registration_closes_at||'').slice(0,10)})
   }
   try{
    const r=await fetch('/conference-contact.js');
    if(!r.ok||!r.headers.get('content-type')?.includes('javascript'))throw Error();
    const contact=await r.text();
    setHtml(assemble({shell,site,css,intake,boot,contact},seed));
   }catch{setMessage('The shared contact control could not load. Please reopen Studio.');return}
  }
  modal.current?.showModal();
 }
 return <section className="rounded-xl border border-line bg-surface p-4">
  <h3 className="font-semibold">Website and hero design</h3>
  <p className="my-2 text-sm text-ink-2">Choose from 20 interactive backgrounds and nine hero layouts. {match?'Preview this edition’s settings, site appointments and programme.':'The ICAHCR example is independent of this edition.'} Forms run locally. Save your hero settings before closing.</p>
  <div className="flex flex-wrap gap-2">
   <button className="rounded-xl border border-line px-3 py-2" onClick={()=>open(false)}>Hero Lab</button>
   <button className="rounded-xl bg-ink text-surface px-3 py-2" disabled={match&&data.isLoading} onClick={()=>open(true)}>ICAHCR 2027 · {match?'Preview edition':'Explore example'}</button>
  </div>
  {message&&<p role="alert">{message}</p>}
  {match&&data.error&&<p role="alert">The Organizer roster is unavailable. This preview has no confirmed appointments.</p>}
  <dialog ref={modal} onClose={()=>setHtml('')} aria-label="Conference website design" className="m-auto h-[96dvh] w-[97vw] max-w-none overflow-hidden rounded-xl bg-surface backdrop:bg-black/50">
   <div className="flex h-11 items-center justify-between px-4"><b>Website Studio · Local</b><button onClick={()=>modal.current?.close()}>Close ×</button></div>
   {html&&<iframe title="Edition preview" sandbox="allow-scripts allow-forms allow-downloads allow-modals" className="w-full h-[calc(100%-44px)]" srcDoc={html}/>}
  </dialog>
 </section>
}
