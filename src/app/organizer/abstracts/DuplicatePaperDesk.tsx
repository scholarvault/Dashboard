import {useId,useState} from "react";
import { Button } from "@/components/ui/button";
import { Link2, Undo2, FileSignature, MailWarning } from "lucide-react";
import { authorOf, type ProdSub } from "@/app/real/abstracts";
import { useOpenAuthed, useOrgApi, useRefreshOrg } from "@/app/real/organizer";

export function DuplicatePaperDesk({slug,subs}:{slug:string;subs:ProdSub[]}){
 const api=useOrgApi(),open=useOpenAuthed(),refresh=useRefreshOrg();
 const [expanded,setExpanded]=useState(false),[canonical,setCanonical]=useState(""),[duplicate,setDuplicate]=useState(""),[confirmed,setConfirmed]=useState(false),[title,setTitle]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const eligible=subs.filter(s=>s.decision_status==="accepted"&&!s.withdrawn_at&&!s.owner_user_id&&!s.custom_answers?.duplicate_group);
 const waiting=subs.filter(s=>s.decision_status==="pending"&&s.screening_status==="pending"&&!s.withdrawn_at&&!s.owner_user_id);
 const c=subs.find(s=>s.id===canonical),d=subs.find(s=>s.id===duplicate);
 const a=c&&authorOf(c),b=d&&authorOf(d);
 const linked=subs.filter(s=>s.custom_answers?.duplicate_link);
 const blockedId=useId();
 const unverified=[c&&c.email_verification_status!=="verified"&&{name:a?.name||"Presenting author",role:"presenting author"},d&&d.email_verification_status!=="verified"&&{name:b?.name||"Co-author",role:"co-author"}].filter(Boolean) as {name:string;role:string}[];
 const blocked=busy?"Saving the link…":!c||!d?"Choose the accepted paper and the matching pending submission.":!confirmed?"Confirm both authors, the matching research and agreed roles first.":"";

 async function resend(p:ProdSub){
   const email=authorOf(p)?.email;
   if(!email||!window.confirm("Request a fresh private link for "+email+"?"))return;
   setBusy(true);
   try{
    await api("/conferences/"+encodeURIComponent(slug)+"/guest/submissions/"+encodeURIComponent(p.submission_number),{method:"POST",body:JSON.stringify({email})});
    setMessage("Request received. Eligible authors receive a link by email. Repeat requests within two minutes are suppressed.");
   }catch{setMessage("Could not request a link. Try again later.")}finally{setBusy(false)}
 }
 async function save(unlink?:ProdSub){
  setBusy(true);setMessage("");
  try{
   await api("/conferences/organizer/"+slug+"/submissions",{method:"PATCH",body:JSON.stringify({action:unlink?"unlink_duplicate":"link_duplicate",canonical_id:unlink?.custom_answers.duplicate_link.canonical_id||canonical,duplicate_id:unlink?.id||duplicate,confirmed,confirmed_emails:[a?.email,b?.email],use_duplicate_title:title})});
   setMessage(unlink?"The original submission was restored.":"Linked. One accepted paper; two authors. No email sent.");setCanonical("");setDuplicate("");setConfirmed(false);setTitle(false);refresh("org-submissions","org-abstracts-extra");
  }catch(e){setMessage((e as Error).message);}finally{setBusy(false);}
 }
 const choice=(s:ProdSub)=>s.submission_number+" · "+String(authorOf(s)?.name||"Author")+" · "+String(s.title).slice(0,100);
 return <section className="rounded-xl border border-line bg-surface p-3 sm:p-4">
  <div className="flex flex-wrap items-center gap-2"><Link2 className="size-4 text-ink-3"/><div className="mr-auto"><h2 className="text-sm font-semibold">Duplicate papers &amp; co-authors</h2><p className="text-xs text-ink-3">One editorial decision, one paper reference. Preserve every original record.</p></div><Button size="sm" variant="outline" onClick={()=>setExpanded(!expanded)}>{expanded?"Close":"Manage duplicates"}{linked.length? ` · ${linked.length}`:""}</Button></div>
  {expanded&&<div className="mt-4 space-y-4 border-t border-line pt-4">
   <p className="text-sm text-ink-3">Link an unreviewed guest submission to an accepted paper only when the track and abstract match. The original corresponding author remains the presenter. Linking does not send mail, change payments or verify email.</p>
   <label className="block text-sm">Accepted paper (canonical)<select className="mt-1 block w-full rounded-lg border border-line bg-paper p-2 text-sm" value={canonical} onChange={e=>{setTitle(false);setCanonical(e.target.value);setConfirmed(false);}}><option value="">Choose accepted paper</option>{eligible.map(s=><option key={s.id} value={s.id}>{choice(s)}</option>)}</select></label>
   <label className="block text-sm">Matching duplicate<select className="mt-1 block w-full rounded-lg border border-line bg-paper p-2 text-sm" value={duplicate} onChange={e=>{setTitle(false);setDuplicate(e.target.value);setConfirmed(false);}}><option value="">Choose pending submission</option>{waiting.map(s=><option key={s.id} value={s.id}>{choice(s)}</option>)}</select></label>
   {a&&b&&<div className="grid gap-3 sm:grid-cols-2">{([{x:a,role:"Presenting author",p:c},{x:b,role:"Co-author",p:d}]).map(({x,role,p})=><div key={role} className="rounded-xl border border-line bg-paper p-3 text-sm"><p className="text-xs font-medium text-ink-3">{role}</p><p className="font-semibold">{x.name}</p><p className="break-all text-xs">{x.email}</p><p className="text-xs">{p.email_verification_status==="verified"?"Email verified":"Email pending"}</p>{p.email_verification_status!=="verified"&&<Button size="sm" variant="outline" disabled={busy} onClick={()=>void resend(p)}>Resend private link</Button>}</div>)}</div>}
   {c&&d&&<>{String(c.title).length>500&&!title&&<p role="alert">The accepted title exceeds 500 characters. Select the corrected title below to continue.</p>}<label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={title} onChange={e=>{setTitle(e.target.checked);setConfirmed(false);}}/>Use the duplicate's title as the accepted paper's corrected title: {String(d.title).slice(0,500)}</label><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I have confirmed both authors, that this is the same research paper and these are the agreed presentation roles.</label></>}
   {(blocked||unverified.length>0)&&<div id={blockedId} role="status" className={unverified.length?"flex gap-2 rounded-lg border border-warn/50 bg-warn-wash p-3 text-sm text-ink":"rounded-lg bg-sunken p-2.5 text-xs text-ink-2"}>{unverified.length>0&&<MailWarning aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warn"/>}<div><p className="font-medium">{blocked}</p>{unverified.length>0&&<p className="mt-1 text-xs text-ink-2">{unverified.map(x=>x.name).join(", ")} still needs to verify email for private access. You can link after independently confirming both authors.</p>}</div></div>}
   <Button disabled={Boolean(blocked)||(!title&&String(c?.title||"").length>500)} aria-describedby={blocked?blockedId:undefined} onClick={()=>void save()}>Link duplicate</Button>
   {linked.length>0&&<div className="space-y-2 border-t border-line pt-3"><h3 className="text-sm font-semibold">Linked records</h3>{linked.map(s=>{const l=s.custom_answers.duplicate_link;const primary=subs.find(x=>x.id===l.canonical_id);return <div className="rounded-xl border border-line bg-paper p-3 text-sm" key={s.id}><p className="font-medium">{s.submission_number} → {l.canonical_reference}</p><p className="text-xs text-ink-3">Duplicate retained for audit · {authorOf(s)?.name}</p><div className="mt-2 flex flex-wrap gap-2">{primary&&[...(primary.authors||[])].map((x:ProdSub)=><Button key={x.id} size="sm" variant="outline" onClick={()=>void open("/conferences/"+slug+"/submissions/"+primary.submission_number+"/acceptance-letter?author="+encodeURIComponent(x.id)).catch(e=>setMessage(e.message))}><FileSignature className="size-3"/>Letter · {x.name}</Button>)}<Button size="sm" variant="outline" disabled={busy} onClick={()=>{if(window.confirm("Restore this original record? Only possible before later letters and registration."))void save(s)}}><Undo2 className="size-3"/>Undo link</Button></div></div>})}</div>}
   {message&&<p role="status" className="rounded-lg bg-sunken p-3 text-sm">{message}</p>}
  </div>}
 </section>
}
