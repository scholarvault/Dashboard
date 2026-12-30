import {deviceVersions} from './versions';
import {useAccountScope} from '../src/app/api';
import {useEffect,useState,useRef} from "react";
import {useOrgQuery,useOrgApi} from "../src/app/real/organizer";
import {assemble} from "./assembly.mjs";
import shell from "./shell.html?raw";
import site from "./site.js?raw";
import css from "./site.css?raw";
import intake from "./intake.js?raw";
import boot from "./boot.js?raw";
import lab from "./hero-lab.html?raw";
type Person={photo?:string;status:string;source:string;name:string;institution?:string;topic?:string;designation?:string};
type Model={speakers:Person[];committee:Person[];sessions:{title:string;at:string}[]};
type Props={pending?:boolean;stage?:(input:Record<string,string>|null)=>void;slug?:string;name:string;short:string;tracks:string[];date:string;mode:string;edition?:Record<string,unknown>;fees?:{name:string;currency:string;amount:number;is_active:boolean}[]};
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
type SiteHistory={preview?:boolean;admin?:boolean;connected?:boolean;label?:string;canBind?:boolean;revision:number;published?:number;history:Array<{revision:number;created_at:string;action:string}>;design?:Record<string,unknown>};
function editorRequest(frame:Window|null|undefined,design?:Record<string,unknown>){
 return new Promise<Record<string,unknown>>((resolve,reject)=>{
  const channel=new MessageChannel();
  const timer=setTimeout(()=>{channel.port1.close();reject(Error('Open the full editor and try again.'))},5000);
  channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();resolve(e.data)};
  frame?.postMessage({type:design?'studio:restore':'studio:collect',design},'*',[channel.port2]);
 });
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
 const api=useOrgApi();
 const path='/real/organizer/'+slug+'/website';
 const [cloud,setCloud]=useState<SiteHistory|null>(null);
 const [address,setAddress]=useState('');
 const [busy,setBusy]=useState(false);
 async function checkAddress(){
  const name=address.trim();
  if(!name){setMessage('Enter an address first.');return}
  setBusy(true);
  try{
   const r=await api<{available:boolean;connected?:boolean}>(path+'?checkAddress='+encodeURIComponent(name));
   setMessage(name+'.scholarvault.in '+(r.connected?'is connected.':r.available?'is available. Checking does not reserve it.':'is already in use.'));
  }catch(error){setMessage(error instanceof Error?error.message:'Unable to check address.')}
  finally{setBusy(false)}
 }
 async function change(action:'draft'|'publish'|'offline'|'restore',revision?:number){
  if(!cloud||busy)return;
  const label=cloud.label||(cloud.canBind?address.trim():undefined);
  if(action==='publish'&&label&&(!/^[a-z][a-z0-9-]{1,61}[a-z0-9]$/.test(label)||label.includes('--'))){setMessage('Use 3–63 letters, numbers or single hyphens. Start with a letter and end with a letter or number.');return}
  if(action==='publish'&&!confirm('Publish at '+(label?label+'.scholarvault.in':'/events/'+slug)+' using saved Organizer information?'+(label&&!cloud.label?' This address will stay with this edition.':'')))return;
  if(action==='offline'&&!confirm('Take this website offline? Conference records and registration remain unchanged.'))return;
  setBusy(true);setMessage('');
  try{
   if(action==='restore'){
    const prior=await api<SiteHistory>(path+'?revision='+revision);
    if(!prior.design)throw Error('Could not load this version.');
    await editorRequest(frame.current?.contentWindow,prior.design);
    setMessage('Version '+revision+' loaded for review. Publish to replace the live design.');
   }else{
    const design=await editorRequest(frame.current?.contentWindow);
    const result=await api<{revision:number;label?:string}>(path,{method:'POST',body:JSON.stringify({action,label:action==='publish'?label:undefined,revision:cloud.revision,design})});
    setCloud({...cloud,connected:action==='publish'?!!result.label:cloud.connected,label:result.label||cloud.label,revision:result.revision,published:action==='draft'?cloud.published:action==='publish'?result.revision:undefined,
     history:[{revision:result.revision,action,created_at:new Date().toISOString()},...cloud.history].slice(0,15)});
    setMessage(action==='draft'?'Shared draft saved.':action==='publish'?result.label&&!cloud.label?'Published. The new address may take a few minutes to activate.':'Website published.':'Website offline.');
   }
  }catch(err){setMessage(err instanceof Error?err.message:'Please try again.')}
  finally{setBusy(false)}
 }
 const activeScope=useRef(scope);
 activeScope.current=scope;
 useEffect(()=>{
  function receive(event:MessageEvent){
   const source=frame.current?.contentWindow;
   if(!source||event.source!==source||event.origin!=='null')return;
   if(event.data?.type==='studio:settings'&&event.data.slug===(slug||'local-draft')){
    props.stage?.(event.data.settings);
    setMessage(event.data.settings?'Review your imported details in Conference settings and save before publishing.':'Last settings import undone.');
    return;
   }
   if(!scope||event.data?.type!=='studio:checkpoint'||event.data.design?.editionSlug!==slug)return;
   const reply=(ok:boolean)=>{if(frame.current?.contentWindow===source)source.postMessage({type:'studio:saved',ok},'*')};
   void deviceVersions(scope,{saved:Date.now(),design:event.data.design}).then(()=>reply(true),()=>reply(false));
  }
  window.addEventListener('message',receive);
  return ()=>window.removeEventListener('message',receive);
 },[scope,slug,props.stage]);
 const data=useOrgQuery<Model>('org-people',match?s=>'/real/organizer/'+s+'/people':null);
 async function open(full:boolean,download=false){
  setMessage('');setCloud(null);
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
    if(!download)seed.parentOrigin=window.location.origin;
    if(scope&&!download){
     if(edition&&data.slug===slug){
      try{
       const remote=await api<SiteHistory>(path);
       if(!Array.isArray(remote.history))throw Error();
       setAddress(remote.label??slug.replaceAll('-','').slice(0,63));setCloud(remote);seed.sharedDesign=remote.design;
      }catch{setMessage('Shared storage unavailable. You can still edit and download a local design.')}
     }
     try{seed.deviceHistory=await deviceVersions(scope)}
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
   <div className="flex h-14 items-center gap-3 overflow-x-auto whitespace-nowrap border-b border-line px-4 text-sm">
    <b>Website Studio</b>
    {cloud&&<>
     {(cloud.admin||cloud.label)&&<label className="inline-flex items-center rounded-xl border border-line px-2 py-1 text-xs">
      <input aria-label="Conference subdomain" placeholder="Optional address" className="w-32 bg-transparent p-1 text-right font-semibold" disabled={busy||!!cloud.label} maxLength={63} value={address} onChange={e=>setAddress(e.target.value.toLowerCase())}/>.scholarvault.in
      {!cloud.connected&&!cloud.canBind&&<span className="ml-2 text-ink-2">{cloud.preview?'Preview only':'Setup required'}</span>}
     </label>}
     {cloud.admin&&<button className="rounded-xl border border-line px-3 py-2" disabled={busy} onClick={checkAddress}>Check address</button>}
     <button disabled={busy} onClick={()=>change('draft')}>Save shared draft</button>
     <select disabled={busy} aria-label="Review a version" value="" onChange={e=>void change('restore',Number(e.target.value))}>
      <option value="" disabled>Versions</option>
      {cloud.history.map(r=><option key={r.revision} value={r.revision}>v{r.revision} · {r.action} · {new Date(r.created_at).toLocaleString()}</option>)}
     </select>
     <button className="rounded-xl bg-ink px-3 py-2 text-surface" disabled={busy||props.pending||cloud.preview} onClick={()=>change('publish')}>{cloud.preview?'Publish on main':props.pending?'Save settings first':'Publish'}</button>
     {cloud.published&&<><a href={cloud.label&&cloud.connected?'https://'+cloud.label+'.scholarvault.in':'/events/'+slug} target="_blank" rel="noopener">View live ↗</a><button disabled={busy||cloud.preview} onClick={()=>change('offline')}>Take offline</button></>}
    </>}
    <button disabled={busy} className="ml-auto" onClick={()=>modal.current?.close()}>Close ×</button>
   </div>
   {message&&<div className="absolute bottom-3 left-3 z-50 max-w-xs rounded-xl bg-ink p-3 text-sm text-surface" role="status">{message} <button aria-label="Dismiss" onClick={()=>setMessage('')}>×</button></div>}
   {html&&<iframe ref={frame} title="Edition preview" sandbox="allow-scripts allow-forms allow-downloads allow-modals" className="w-full h-[calc(100%-56px)]" srcDoc={html}/>}
  </dialog>
 </section>
}
