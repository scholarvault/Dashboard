import {useQuery} from "@tanstack/react-query";
import {Video} from "lucide-react";
import {useMe,useTokenGetter} from "@/app/api";
import {withStageWorkspace} from "@/app/stage/return-workspace";

type Confirmation={slug:string;number:string;payment:string;mode:string};
export function useConfirmation(slug?:string){
  const user=useMe().data?.userId;
  const token=useTokenGetter();
  const q=useQuery({queryKey:["confirmed-registrations",user],enabled:!!user&&!!slug,staleTime:0,retry:1,
    queryFn:async()=>{
      const t=await token();
      const res=await fetch("/api/real/researcher/confirmed",{headers:t?{Authorization:"Bearer "+t}:{},cache:"no-store"});
      if(!res.ok)throw Error("Unable to check registration.");
      return await res.json() as Confirmation[];
    }});
  return {registration:user&&slug?q.data?.find(e=>e.slug===slug):undefined,pending:!!user&&!!slug&&q.isLoading};
}
type Entry={slug:string;name:string;room:string;today:boolean;starts:string};
export function StageEntry({slug,publicPage}:{slug?:string;publicPage?:boolean}){
  const user=useMe().data?.userId;
  const token=useTokenGetter();
  const query=useQuery({
    queryKey:["my-stage-entries",user],enabled:!!user,staleTime:30000,refetchInterval:60000,
    queryFn:async()=>{
      const t=await token();
      const r=await fetch("/api/real/researcher/stages",{headers:t?{Authorization:"Bearer "+t}:{},cache:"no-store"});
      if(!r.ok)throw Error("Stage unavailable");
      return await r.json() as Entry[];
    }
  });
  if(!user)return null;
  const entries=query.data?.filter(e=>slug?e.slug===slug:e.today)??[];
  if(!entries.length)return publicPage&&!query.isLoading?<p className="mt-4 rounded-xl border border-line bg-surface p-3 text-xs leading-relaxed text-ink-2">{query.isError?"Couldn’t check Virtual Stage access. Refresh to try again.":"Virtual Stage opens here on conference days for confirmed attendees. Already registered? Check you’re using the same email."}</p>:null;
  return <div className="my-3 grid gap-2">{entries.map(e=><div key={e.slug} className="flex min-w-0 flex-wrap items-center gap-3 rounded-xl border border-brand/30 bg-brand-wash p-3 text-left text-sm text-ink">
    <Video className="size-5 text-brand-ink"/>
    <div className="min-w-0 flex-1 basis-40">
      <p className="font-semibold">{slug?"Virtual Stage":e.name}</p>
      <p className="mt-1 text-xs leading-relaxed text-ink-2">{e.today?"Check your devices, then wait for the host to admit you.":"Registration confirmed. Join here on "+new Date(e.starts).toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric",timeZone:"Asia/Kolkata"})+" (IST)."}</p>
    </div>
    {e.today&&<a href={withStageWorkspace("/meet/"+encodeURIComponent(e.room))} className="inline-flex min-h-11 items-center rounded-xl bg-ink px-4 font-medium text-paper">Join Virtual Stage</a>}
  </div>)}</div>
}
