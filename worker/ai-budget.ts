import type { SupabaseClient } from "@supabase/supabase-js";

type Limits={AI_DAILY_INR?:string;AI_USER_DAILY_INR?:string};
function paise(s:string|undefined,d:number) {
  const n=s?.trim()?Number(s):d;
  return Number.isFinite(n)&&n>=0?Math.round(n*100):0;
}
const offset=19800000;
export function startIST(now=Date.now()){return new Date(Math.floor((now+offset)/86400000)*86400000-offset).toISOString()}

// Only read metering fields. Never send account identifiers or prompts to the console.
export async function overview(db:SupabaseClient,env:Limits,who?:string) {
  const from=startIST(), limit=paise(env.AI_DAILY_INR,150), personal=paise(env.AI_USER_DAILY_INR,15);
  let spent=0,mine=0,free=0,requests=0,credits=0;
  const modes=new Map<string,number>();
  const users=new Set<string>();
  const models=new Map<string,{model:string,requests:number,spent:number,credits:number}>();
  for(let i=0;;){
    const {data,error}=await db.from("ai_usage_events").select("user_id,model,paise,credits,mode").gte("created_at",from).order("created_at").order("id").range(i,i+999);
    if(error||!data)throw Error("Meter unavailable");
    for(const row of data){
      const amount=Number(row.paise);
      if(!Number.isFinite(amount)||amount<0) throw Error("Invalid cost");
      if(!who){
        if(row.user_id)users.add(row.user_id);
        const kind=String(row.mode || "other");
        modes.set(kind,(modes.get(kind)??0)+1);
      }
      if(!amount && !row.credits)continue;
      const model=String(row.model??"Other");
      const bucket=models.get(model)??{model,requests:0,spent:0,credits:0};
      bucket.requests++;bucket.spent+=amount;bucket.credits+=row.credits||0;models.set(model,bucket);
      requests++;spent+=amount;credits+=row.credits||0;
      if(!row.credits)free+=amount;
      if(row.user_id===who)mine+=amount;
    }
    if(data.length<1000)break;
    i+=data.length;
  }
  return {from,spent,mine,free,requests,credits,limit,personal,models:[...models.values()],users:users.size,modes:[...modes].map(([mode,count])=>({mode,count})).sort((a,b)=>b.count-a.count)};
}

// Worker-local reservations cover overlapping streams in the same isolate.
// The durable cross-isolate check uses recorded spend, not a distributed lock.
const pending=new Map<string,number>();
export async function reserve(db:SupabaseClient,env:Limits,user:string,amount:number) {
  const key=startIST()+user;
  try{
    const stats=await overview(db,env,user);
    let total=0;
    for(const [k,v] of pending)if(k.startsWith(stats.from))total+=v;
    if(stats.spent+total+amount>stats.limit||stats.mine+(pending.get(key)??0)+amount>stats.personal)
      return {error:"Daily AI spending limit reached. Try again after midnight India time.",status:429 as const};
    pending.set(key,(pending.get(key)??0)+amount);
    let released=false;
    return {release:()=>{if(released)return;released=true;const left=(pending.get(key)??0)-amount;if(left>0)pending.set(key,left);else pending.delete(key)}};
  }catch{return {error:"Could not verify today’s AI budget. Please retry shortly.",status:503 as const}}
}
