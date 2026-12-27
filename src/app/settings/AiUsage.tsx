import {useEffect,useState} from "react";
import {useTokenGetter} from "@/app/api";

type Meter={users:number;modes:{mode:string;count:number}[];spent:number;limit:number;personal:number;free:number;credits:number;requests:number;models:{model:string;spent:number;requests:number;credits:number}[]};
const amount=(p:number)=>"₹"+(p/100).toFixed(2);
export function AiUsage(){
 const token=useTokenGetter();
 const [stats,set]=useState<Meter|null>(null);
 const [failed,fail]=useState(false);
 const [sales,enter]=useState("");
 const [version,refresh]=useState(0);
 useEffect(()=>{
   const control=new AbortController();
   async function read(){
     const t=await token();
     const r=await fetch("/api/admin/ai-usage",{signal:control.signal,headers:t?{Authorization:"Bearer "+t}:{}});
     if(!r.ok)throw Error();
     const data=await r.json() as Meter;
     if(!control.signal.aborted)set(data);
   }
   read().catch(()=>{if(!control.signal.aborted)fail(true)});
   return ()=>control.abort();
 },[version]); // token getter may change on every render
 const net=Number(sales)*100;
 return <div className="space-y-4 text-sm">
   <div className="flex justify-between"><strong>Ask AI · Today in India</strong><button onClick={()=>{set(null);fail(false);refresh(version+1)}}>Refresh</button></div>
   {failed?"Usage unavailable. Try refreshing.":!stats?"Checking usage…":<>
     <section className="space-y-2 rounded-xl border border-line bg-surface p-4">
       <div className="text-xl">{amount(stats.spent)} of {amount(stats.limit)}</div>
       <progress aria-label="Daily spend" className="w-full accent-amber-600" max={stats.limit||1} value={stats.spent}/>
       {stats.spent>=stats.limit*.8&&<strong className="block">Daily budget nearly used or exhausted</strong>}
       <p>Per account · {amount(stats.personal)} daily</p>
       <p>{stats.requests} metered requests · {stats.credits} credits</p>
       <p>Uncharged usage · {amount(stats.free)}</p>
     </section>
     {!!stats.modes?.length && <section className="rounded-xl bg-sunken p-3"><h3 className="font-medium">Today in India · {stats.users} active {stats.users===1?"user":"users"}</h3><p className="mb-2 text-xs text-ink-2">Usage events by mode, including zero-credit activity</p>{stats.modes.map(m=><div key={m.mode} className="flex items-center gap-3 py-1"><span className="min-w-20 capitalize">{m.mode.replaceAll("_"," ")}</span><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-brand" style={{width:(100*m.count/stats.modes[0].count)+"%"}}/></div><strong className="tabular-nums">{m.count}</strong></div>)}</section>}
     {stats.models.map(m=><div key={m.model} className="flex flex-wrap justify-between gap-2 border-b border-line pb-2"><div>{m.model}<p className="text-xs text-ink-2">{m.requests} requests · {m.credits} credits</p></div><strong>{amount(m.spent)}</strong></div>)}
     <label className="block">Today’s net AI revenue after fees (₹)
       <input type="number" min="0" step="0.01" placeholder="Enter from Dodo" className="mt-2 block w-full rounded-lg border border-line bg-transparent p-2" value={sales} onChange={e=>enter(e.target.value)}/>
     </label>
     {sales&&net>=0&&<p>Contribution {amount(net-stats.spent)} {net>0?" · "+(100*(net-stats.spent)/net).toFixed(1)+"%":""}</p>}
     <p className="text-xs text-ink-2">Local estimate only. Revenue stays on this screen. Recorded model usage excludes hosting, external tools and other operating costs. In-flight charges can exceed limits.</p>
   </>}
 </div>
}
