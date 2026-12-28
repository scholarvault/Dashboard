import {useState} from "react";
import {authorOf,type ProdSub} from "@/app/real/abstracts";
import {useOpenAuthed} from "@/app/real/organizer";
import {matchReason} from "./matchReason";

export function AuthorPapers({subs,slug}:{subs:ProdSub[];slug:string}){
 const [open,setOpen]=useState(false);
 const load=useOpenAuthed();
 return <section className="min-w-0 rounded-xl border border-line bg-surface text-sm">
 <button type="button" className="flex w-full items-center justify-between p-4 font-medium" aria-expanded={open} onClick={()=>setOpen(!open)}>Group papers by author <span>{open?"Close":"View"} · {subs.length} papers</span></button>
 {open&&<Groups subs={subs} download={(id,v)=>void load(`/conferences/organizer/${slug}/submissions/${id}/document?version=${v}`)}/>}
 </section>
}

function Groups({subs,download}:{subs:ProdSub[];download:(id:string,v:number)=>void}){
 const [search,find]=useState(""),[only,filter]=useState(false);
 const groups=new Map<string,ProdSub[]>();
 for(const p of [...subs].sort((a,b)=>String(b.submitted_at||"").localeCompare(String(a.submitted_at||"")))){
   const key=authorOf(p)?.email?.trim().toLowerCase()||p.id;
   const group=groups.get(key)||[];
   group.push(p);groups.set(key,group);
 }
 const rows=[...groups.values()].map(papers=>{
   const matches=papers.flatMap((a,i)=>papers.slice(i+1).flatMap(b=>{
     const reason=matchReason(a,b);
     return reason?[{a,b,reason}]:[];
   }));
   return {papers,matches};
 }).filter(({papers,matches})=>(!only||matches.length)&&papers.some(p=>[authorOf(p)?.name,authorOf(p)?.email,p.title,p.submission_number].join(" ").toLowerCase().includes(search.trim().toLowerCase())));
 return <div className="grid gap-3 px-4 pb-4">
 <div className="flex flex-wrap items-center gap-3">
 <input type="search" className="min-h-11 min-w-0 flex-1 rounded-lg border border-line bg-sunken px-3 text-base" placeholder="Author, email, title or reference" aria-label="Search submissions" value={search} onChange={e=>find(e.target.value)}/>
 <label className="flex items-center gap-2"><input type="checkbox" checked={only} onChange={e=>filter(e.target.checked)}/>Possible duplicates only</label></div>
 <p className="text-xs text-ink-2">Grouped by corresponding email · newest submission first. Matches are suggestions. Papers remain separate.</p>
 {!rows.length&&<p>No matching authors.</p>}
 {rows.map(({papers,matches})=>{
 const author=authorOf(papers[0]);
 return <details key={papers[0].id} className="min-w-0 rounded-lg border border-line p-3 [overflow-wrap:anywhere]">
 <summary className="cursor-pointer font-medium">{author?.name||"Author"} · {papers.length} {papers.length===1?"paper":"papers"} {matches.length>0&&<span className="text-ink-2"> · {matches.length} possible duplicate {matches.length===1?"pair":"pairs"}</span>}<span className="block text-xs text-ink-2">{author?.email}</span></summary>
 {matches.map(({a,b,reason})=><details className="my-3 rounded-lg bg-sunken p-3" key={a.id+b.id}><summary className="cursor-pointer">Compare {a.submission_number} and {b.submission_number} · {reason}</summary>
 <div className="mt-3 grid gap-4 md:grid-cols-2">{[a,b].map(p=><article key={p.id}><b>{p.submission_number} · {p.title}</b><p className="mt-2 whitespace-pre-wrap">{p.abstract||"No abstract available"}</p></article>)}</div></details>)}
 {papers.map(p=><article key={p.id} className="mt-3 border-t border-line pt-3">
 <p className="text-xs text-ink-2">{p.submission_number} · {p.submitted_at?.slice(0,10)} · {String(p.decision_status==="pending"?p.screening_status==="passed"?"Review":p.screening_status==="pending"?"Screening":p.screening_status:p.decision_status).replaceAll("_"," ")}</p>
 <h4 className="my-1 font-medium">{p.title}</h4>
 <div className="flex flex-wrap gap-2">{[...(p.versions||[])].sort((a,b)=>b.version_number-a.version_number).map((v,i)=><button key={v.id} className="min-h-10 rounded-lg border border-line px-3 text-xs" type="button" onClick={()=>download(p.id,v.version_number)} title={v.original_filename}>Open v{v.version_number} {i===0?"· Latest":""} · {v.created_at?.slice(0,10)}</button>)}</div>
 </article>)}</details>})}</div>
}
