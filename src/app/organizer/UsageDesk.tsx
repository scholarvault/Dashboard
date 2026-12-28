import {useEffect,useState} from "react";
import {RefreshCw, Activity, ChartColumn, Coins, Users} from "lucide-react";
import {useIsAdmin,useTokenGetter} from "../api";
import {AiUsage} from "../settings/AiUsage";
import {AiUsageCard} from "./AiUsageCard";
import type {report} from "../../../worker/usage-report";

type Stats=Awaited<ReturnType<typeof report>>&{firecrawl:null|{left:number;plan:number}};
const money=(n:number)=>"₹"+(n/100).toFixed(2);
const panel="min-w-0 rounded-2xl border border-line bg-surface p-4 sm:p-5";
const periods=[["today","Today"],["week","7 days"],["month","This month"],["30d","30 days"]];
const metrics=[["requests","Requests",Activity],["credits","Credits",Coins],["paise","AI cost",ChartColumn]] as const;
export function UsageDesk(){
 const admin=useIsAdmin();
 return admin?<Dashboard/>:<p className="p-6">{admin===undefined?"Checking access…":"Only platform administrators can view usage."}</p>;
}
function Dashboard(){
 const token=useTokenGetter();
 const [period,change]=useState("week"),[version,refresh]=useState(0),[data,set]=useState<Stats|null>(null);
 const [error,fail]=useState(false),[metric,pick]=useState<"requests"|"credits"|"paise">("credits");
 const [hover,inspect]=useState<number|null>(null),[query,search]=useState("");
 useEffect(()=>{
   const controller=new AbortController();
   set(null);fail(false);inspect(null);
   async function read(){
     const auth=await token();
     const r=await fetch("/api/admin/usage-report?period="+period,{signal:controller.signal,headers:auth?{Authorization:"Bearer "+auth}:{}});
     if(!r.ok)throw Error();
     const payload=await r.json() as Stats;
     if(!controller.signal.aborted)set(payload);
   }
   read().catch(()=>{if(!controller.signal.aborted)fail(true)});
   return ()=>controller.abort();
 },[period,version]);
 const max=Math.max(1,...(data?.daily.map(d=>d[metric])||[]));
 const selected=data?.daily[hover??-1];
 const rows=data?.users.filter(r=>r.label.toLowerCase().includes(query.toLowerCase()))||[];
 const value=(n:number)=>metric==="paise"?money(n):n.toLocaleString("en-IN");
 return <main className="mx-auto grid w-full max-w-6xl gap-4 p-3 text-sm text-ink md:p-6">
   <header className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs text-ink-3">Platform admin · India time</p><h1 className="text-2xl font-semibold tracking-tight">Usage</h1></div>
   <div className="flex flex-wrap items-center gap-1 rounded-xl bg-sunken p-1">{periods.map(([id,name])=><button key={id} aria-pressed={id===period} onClick={()=>change(id)} className="rounded-lg px-2 py-2 text-xs aria-pressed:bg-surface aria-pressed:shadow-sm">{name}</button>)}<button aria-label="Refresh report" onClick={()=>refresh(v=>v+1)} className="p-2"><RefreshCw size={15}/></button></div></header>
   {error?<p role="alert">Usage unavailable. Refresh to retry.</p>:!data?<div role="status" className="grid gap-4 motion-safe:animate-pulse">
     <span className="sr-only">Loading usage…</span>
     <section className={panel}><div className="grid grid-cols-2 gap-2 md:grid-cols-4">{[1,2,3,4].map(n=><div key={n} className="h-20 rounded-xl bg-sunken"/>)}</div>
     <div className="mt-6 h-4 w-40 rounded bg-sunken"/><div className="mt-4 h-40 rounded-xl bg-sunken"/></section>
     <div className="grid gap-4 md:grid-cols-2">{[1,2].map(n=><section key={n} className={panel}>{[72,90,60,85].map(w=><div key={w} style={{width:w+"%"}} className="my-4 h-5 rounded bg-sunken"/>)}</section>)}</div>
   </div>:<>
   <section className={panel}>
   <div className="grid grid-cols-2 gap-2 md:grid-cols-4">{metrics.map(([id,name,Icon])=><button key={id} onClick={()=>pick(id)} aria-pressed={metric===id} className="rounded-xl border border-transparent p-3 text-left hover:bg-sunken aria-pressed:border-line aria-pressed:bg-sunken"><span className="flex items-center gap-2 text-xs text-ink-2"><Icon size={15}/>{name}</span><strong className="mt-1 block text-xl tabular-nums">{id==="paise"?money(data.total[id]):data.total[id]}</strong></button>)}
   <div className="p-3"><span className="flex items-center gap-2 text-xs text-ink-2"><Users size={15}/>Active accounts</span><strong className="mt-1 block text-xl">{data.users.length}</strong></div></div>
   <p aria-live="polite" className="mt-5 text-xs text-ink-2">{selected?selected.label+" · "+selected.requests+" requests · "+selected.credits+" credits · "+money(selected.paise):data.from+" – "+data.to+" · "+metrics.find(m=>m[0]===metric)?.[1]}</p>
   <div className="mt-3 flex h-36 items-end gap-1 border-b border-line bg-[linear-gradient(to_bottom,var(--line)_1px,transparent_1px)] bg-[size:100%_33%]" onMouseLeave={()=>inspect(null)}>{data.daily.map((d,i)=><button key={d.label} className="flex h-full min-w-0 flex-1 items-end justify-center" aria-label={d.label+" "+metric+" "+value(d[metric])} onFocus={()=>inspect(i)} onBlur={()=>inspect(null)} onClick={()=>inspect(i)} onMouseEnter={()=>inspect(i)}><span className="w-full max-w-14 rounded-t-md bg-ink transition-opacity" style={{height:d[metric]?Math.max(3,d[metric]*100/max)+"%":"2px",opacity:d[metric]?hover===null||hover===i?1:.4:.12}}/></button>)}</div>
   <div className="mt-2 flex justify-between text-xs text-ink-3"><span>{data.daily[0].label}</span><span>{data.daily.at(-1)?.label}</span></div>
   <p className="mt-3 text-xs text-ink-3">Requests include uncharged activity. Credits come from recorded events. AI cost excludes hosting and external tools.</p></section>
   <div className="grid gap-4 md:grid-cols-2"><section className={panel}><h2 className="font-semibold">By tool</h2>{!data.modes.length&&<p className="mt-3">No activity this period.</p>}{data.modes.map(d=><div key={d.label} className="mt-4"><div className="flex flex-wrap justify-between gap-1 text-xs"><b className="capitalize">{d.label.replaceAll("_"," ")}</b><span>{d.requests} requests · {d.credits} credits · {money(d.paise)}</span></div><div className="mt-2 h-1.5 rounded-full bg-sunken"><div className="h-full rounded-full bg-ink" style={{width:d.requests*100/data.total.requests+"%"}}/></div></div>)}</section>
   <section className={panel}><h2 className="font-semibold">Firecrawl · Web research</h2><p className="mt-3 text-2xl font-semibold">{data.firecrawl?data.firecrawl.left.toLocaleString()+" left":"Balance unavailable"}</p><p className="text-xs text-ink-3">{data.firecrawl?"Connected team · "+data.firecrawl.plan.toLocaleString()+" plan credits":"Company reference · 6,000 credits. Live balance unconfirmed."}</p>
   <hr className="my-4 border-line"/><h2 className="font-semibold">Wallet check · {data.month} UTC</h2><p className="mt-1 text-xs text-ink-3">Included credits used above logged charges this wallet month</p>{!data.gaps.length?<p className="mt-2">No excess deductions detected.</p>:data.gaps.map((d,i)=><div key={i} className="mt-3 rounded-xl bg-sunken p-3 text-xs"><b className="break-all">{d.label}</b><p className="mt-1">{d.used} used · {d.logged} logged · {d.used-d.logged} to review</p></div>)}</section></div>
   <section className={panel}><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Accounts</h2><input type="search" aria-label="Filter accounts" placeholder="Search email or plan" className="w-full rounded-xl border border-line bg-sunken px-3 py-2 text-base sm:w-64" value={query} onChange={e=>search(e.target.value)}/></div>
   <div className="mt-3 max-h-96 overflow-auto">{rows.map((r,i)=><div key={i} className="flex flex-wrap justify-between gap-2 border-t border-line py-3 text-xs"><span className="break-all">{r.label}</span><span className="tabular-nums">{r.requests} requests · {r.credits} credits · {money(r.paise)}</span></div>)}{!rows.length&&<p>No matching activity.</p>}</div></section>
   </>}
   <details key={version} className={panel}><summary className="cursor-pointer font-semibold">Daily limits, revenue estimate and lifetime spend</summary><div className="mt-4 grid gap-4"><AiUsage/><AiUsageCard/></div></details>
 </main>
}
