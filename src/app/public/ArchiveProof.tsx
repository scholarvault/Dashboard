import {useQuery} from "@tanstack/react-query";
import {FileCheck2} from "lucide-react";
type Proof={title:string;status:string;fields:Record<string,string>;note?:string};
export function ArchiveProof(){
 const [, ,kind,key]=location.pathname.split("/");
 const q=useQuery({queryKey:["archive-proof",kind,key],retry:false,queryFn:async()=>{
  const res=await fetch("/api/public/archives/"+kind+"/"+key,{cache:"no-store"});
  if(res.status===404)return null;
  if(!res.ok)throw Error("Record lookup unavailable");
  return await res.json() as Proof;
 }});
 const p=q.data;
 return <main className="min-h-dvh bg-paper px-4 py-10 text-ink">
 <meta name="robots" content="noindex,nofollow"/>
 <article className="mx-auto max-w-2xl overflow-hidden rounded-3xl border border-line bg-surface shadow-sm">
 <header className="flex items-center gap-3 border-b border-line p-5"><FileCheck2/>ScholarVault · Public records</header>
 <div className="space-y-5 p-5 sm:p-8">
 {q.isPending?<p role="status">Checking the record…</p>:q.error?<p role="alert">Couldn’t check this record. <button onClick={()=>q.refetch()} className="underline">Try again</button></p>:!p?<><h1 className="text-xl font-semibold">Record not found</h1><p>Check the code or scan the original QR again.</p></>:<>
 <p className="text-sm font-medium text-ink-2">{p.status}</p><h1 className="break-words text-2xl font-semibold">{p.title}</h1>
 <dl className="divide-y divide-line">{Object.entries(p.fields).filter(([,v])=>v).map(([name,value])=><div key={name} className="flex flex-wrap justify-between gap-2 py-3"><dt className="text-ink-2">{name}</dt><dd className="font-medium [overflow-wrap:anywhere]">{value}</dd></div>)}</dl>
 {p.note&&<p>{p.note}</p>}
 {kind==="conference-trust"&&<p className="text-sm text-ink-2">Only expert-reviewed conferences can receive SCVS Verified. Assessment does not imply accreditation, indexing or endorsement. <a className="underline" href="/docs/scvs">Read about SCVS</a></p>}
 </>}</div></article></main>
}
