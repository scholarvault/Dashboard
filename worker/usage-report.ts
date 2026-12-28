import type { SupabaseClient } from "@supabase/supabase-js";

const day=86400000, offset=19800000;
const date=(t:number)=>new Date(t).toISOString().slice(0,10);
export function windowFor(period:string,now=Date.now()){
 const local=new Date(now+offset);
 const midnight=Date.parse(date(+local)+"T00:00:00Z");
 const days=period==="week"?7:period==="month"?local.getUTCDate():period==="30d"?30:1;
 return {start:midnight-(days-1)*day-offset,days};
}
type EventRow={user_id:string;mode:string;paise:number;credits:number;created_at:string};
type Wallet={user_id:string;used:number;granted:number};
const metric=(label:string)=>({label,requests:0,credits:0,paise:0});
export function summarize(events:EventRow[],wallets:Wallet[],period:string,now:number){
 const {start,days}=windowFor(period,now);
 const daily=Array.from({length:days===1?24:days},(_,i)=>metric(days===1?String(i).padStart(2,"0")+":00":date(start+offset+i*day)));
 const users=new Map<string,ReturnType<typeof metric>>(), modes=new Map<string,ReturnType<typeof metric>>();
 const total=metric("Total"),ledger=new Map<string,number>();
 const month=date(now).slice(0,7);
 for(const e of events){
   if(e.mode.startsWith("purchase:"))continue;
   const time=Date.parse(e.created_at);
   if(time>now)continue;
   if(date(time).startsWith(month))ledger.set(e.user_id,(ledger.get(e.user_id)||0)+e.credits);
   if(time<start)continue;
   if(!users.has(e.user_id))users.set(e.user_id,metric(e.user_id));
   if(!modes.has(e.mode))modes.set(e.mode,metric(e.mode));
   for(const row of [total,users.get(e.user_id)!,modes.get(e.mode)!,daily[Math.floor((time-start)/(days===1?3600000:day))]]){
     row.requests++;row.credits+=e.credits;row.paise+=e.paise;
   }
 }
 const gaps=wallets.flatMap(w=>{
   const logged=ledger.get(w.user_id)||0;
   return w.used>logged?[{label:w.user_id,used:w.used,logged}]:[];
 });
 const sorted=(m:typeof users)=>Array.from(m.values()).sort((a,b)=>b.credits-a.credits||b.requests-a.requests);
 return {daily,total,users:sorted(users),modes:sorted(modes),gaps,month,from:date(start+offset),to:date(now+offset)};
}
export async function report(db:SupabaseClient,period:string){
 const now=Date.now(),month=date(now).slice(0,7)+"-01";
 const from=new Date(Math.min(Date.parse(month),windowFor(period,now).start)).toISOString();
 const events:EventRow[]=[],wallets:Wallet[]=[];
 for(let i=0;;i+=1000){
   const {data,error}=await db.from("ai_usage_events").select("user_id,mode,credits,paise,created_at").gte("created_at",from).lte("created_at",new Date(now).toISOString()).order("created_at").order("id").range(i,i+999);
   if(error||!data)throw Error("Usage unavailable");
   events.push(...data);if(data.length<1000)break;
 }
 for(let i=0;;i+=1000){
   const {data,error}=await db.from("ai_credit_wallets").select("user_id,used,granted").eq("period_start",month).gt("used",0).order("user_id").range(i,i+999);
   if(error||!data)throw Error("Wallets unavailable");
   wallets.push(...data);if(data.length<1000)break;
 }
 const result=summarize(events,wallets,period,now);
 const ids=[...new Set([...result.users,...result.gaps].map(r=>r.label))];
 const labels=new Map<string,string>();
 for(let i=0;i<ids.length;i+=80){
   const {data}=await db.from("user_profiles").select("clerk_id,email,plan_tier").in("clerk_id",ids.slice(i,i+80));
   for(const p of data||[])if(p.email)labels.set(p.clerk_id,p.email+" · "+p.plan_tier);
 }
 for(const r of [...result.users,...result.gaps])r.label=labels.get(r.label)||"Unmatched · "+r.label.slice(-6);
 return result;
}
export async function firecrawlBalance(key?:string){
 if(!key)return null;
 try{
   const r=await fetch("https://api.firecrawl.dev/v2/team/credit-usage",{headers:{Authorization:"Bearer "+key},signal:AbortSignal.timeout(4000)});
   if(!r.ok)return null;
   const {data}=await r.json() as {data:{remainingCredits:number;planCredits:number}};
   return Number.isFinite(data.remainingCredits)&&Number.isFinite(data.planCredits)?{left:data.remainingCredits,plan:data.planCredits}:null;
 }catch{return null}
}
