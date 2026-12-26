import { trackResearchCompletion } from "@/lib/analytics";
import { useEffect,useRef, useState } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Search, SlidersHorizontal } from "lucide-react";
import { useTokenGetter } from "../api";
import { useComingUp, useResearcherOverview, type ComingPick } from "../real/researcher";
import { ConferenceActions, publicLink } from "./ConferenceActions";
import { Button } from "@/components/ui/button";
import { cleanExplorer, DEFAULT_EXPLORER, DISCIPLINES, readPreference, writePreference, clearPreference, useBrowseScope } from "@/app/browse-preferences";

type Event = ComingPick & { mode?:string; editionId?:string };
type Page = {items:Event[];total:number};
const fields=DISCIPLINES;
const date=(s:string)=>new Date(s.slice(0,10)+"T12:00:00Z").toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
const control="min-h-10 min-w-0 rounded-xl border border-line bg-paper px-3 text-[13px]";
const initial={field:"",mode:"",country:"",month:"",calls:"",q:""};

function EventCard({event:e}:{event:Event}){
  const img=/medic|life sci|health|biology/i.test(e.title+" "+e.discipline)?"lab":/energy|climate|material/i.test(e.title)?"research":/comput|machine|artificial|cyber/i.test(e.title)?"compute":e.online?"models":/business|econom/i.test(e.title)?"venture":"campus";
  const url=publicLink(e.url);
  const href=e.href?.startsWith("/c/")?e.href:url;
  const closed=e.deadline && e.deadline.slice(0,10)<new Date().toISOString().slice(0,10);
  const warning=/flag|risk|predatory/i.test(e.evidence||"");
  return <article className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
    <a href={href||undefined} target={href===url?"_blank":undefined} rel="noreferrer" className="group flex flex-1 flex-col">
      <div className="relative h-24 overflow-hidden bg-ink">
        <img loading="lazy" alt="" src={"/stories/"+img+".webp"} className="size-full object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-105"/>
        <div className="absolute inset-0 flex flex-col justify-end gap-1 bg-gradient-to-t from-black/85 to-transparent p-3 text-xs text-white">
          {e.badge&&<span className="mb-auto w-fit rounded-full bg-[#ffe4ac] px-2 py-0.5 text-[11px] font-semibold text-[#382810]">{e.badge}</span>}
          <span>{[e.online?"Online":e.mode==="hybrid"?"Hybrid":"",e.place==="Online"&&e.online?"":e.place].filter(Boolean).join(" · ")}</span>
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <span className="flex items-center justify-between gap-2 text-[11px] text-ink-2">{[e.startsOn&&date(e.startsOn),e.discipline].filter(Boolean).join(" · ")}{href&&<ArrowUpRight className="size-4 shrink-0"/>}</span>
        <h3 className="mb-1 text-sm font-semibold leading-snug [overflow-wrap:anywhere]">{e.title}</h3>
        <span className="mt-auto text-xs text-ink-2">{closed?"Submissions closed":e.deadline?"Submit by "+date(e.deadline):"Check submission dates"}</span>
        {warning&&<span className="text-xs text-bad">Warning flagged · review before paying</span>}
      </div>
    </a>
    <ConferenceActions name={e.title} url={url} editionId={e.editionId} deadline={e.deadline} starts={e.startsOn}/>
  </article>;
}

export function Explorer(){
  const scope=useBrowseScope();
  return <ExplorerContent key={scope} scope={scope}/>;
}
function ExplorerContent({scope}:{scope:string}){
  const qc=useQueryClient();
  const token=useTokenGetter();
  const up=useComingUp();
  const ov=useResearcherOverview();
  const [saved]=useState(()=>readPreference(scope,"conference-filters",cleanExplorer));
  const firstForm={field:saved.field,mode:saved.mode,country:saved.country,month:saved.month,calls:saved.calls,q:""};
  const [source,setSource]=useState(saved.source);
  const [form,set]=useState(firstForm);
  const [filters,toggle]=useState(Boolean(saved.field||saved.mode||saved.country||saved.month||saved.calls));
  const [query,commit]=useState(form);
  const requested=useRef<typeof initial|null>(null);
  const tracked=useRef(new WeakSet<object>());
  useEffect(()=>{const timer=setTimeout(()=>commit(form),250);return ()=>clearTimeout(timer)},[form]);
  const index=useInfiniteQuery({
    queryKey:["real-researcher","catalogue",scope,query],
    initialPageParam:0,enabled:source==="All"&&ov.live,
    queryFn:async({pageParam,signal}):Promise<Page>=>{
      const t=await token();
      const r=await fetch("/api/real/researcher/catalogue?"+new URLSearchParams({...query,offset:String(pageParam)}),{signal,headers:t?{Authorization:"Bearer "+t}:{}});
      if(!r.ok) throw Error("Catalogue unavailable");
      const page=await r.json() as Page;
      if(pageParam===0&&!signal.aborted&&requested.current===query&&Array.isArray(page.items)&&Number.isFinite(page.total)&&Object.values(query).some(Boolean)&&!tracked.current.has(query)){
        tracked.current.add(query);trackResearchCompletion("conference_finder");
      }
      return page;
    },
    getNextPageParam:(last,all)=>{const n=all.reduce((a,b)=>a+b.items.length,0);return last.items.length&&n<last.total?n:undefined},
    staleTime:60000,refetchInterval:300000,retry:1
  });
  const featured=(up.data?.featured??[]).map(e=>{
    const host=ov.data?.open.find(x=>"/c/"+x.slug===e.href);
    return {...e,url:host?.website||e.url,editionId:e.editionId||host?.id};
  });
  const all=source==="All";
  const busy=all?index.isLoading||query!==form:up.isLoading;
  const failed=all?index.isError:up.error;
  const items=all?index.data?.pages.flatMap(p=>p.items)??[]:source==="For you"?up.data?.picks??[]:featured;
  const total=all?index.data?.pages[0]?.total:items.length;
  const select=(patch:Partial<typeof initial>)=>{
    const next={...form,...patch};
    requested.current=next;
    setSource("All");set(next);
    writePreference(scope,"conference-filters",{...next,source:"All"},cleanExplorer);
  };
  const reset=(s="All")=>{
    requested.current=null;setSource(s);set(initial);toggle(false);
    if(s==="All")clearPreference(scope,"conference-filters");
    else writePreference(scope,"conference-filters",{...DEFAULT_EXPLORER,source:s},cleanExplorer);
  };
  const chips=["All","For you","India","Online","Open calls","Closing soon","ScholarVault"];
  const active=all?(form.calls==="soon"?"Closing soon":form.calls?"Open calls":form.mode==="online"?"Online":form.country==="India"?"India":"All"):source;
  return <section className="min-w-0 space-y-3">
    <div className="flex items-center justify-between gap-2"><h2 className="font-semibold">Explore conferences</h2>
      <span aria-live="polite" className="text-xs text-ink-2">{busy?"Searching…":total!=null?total.toLocaleString()+" results":""}</span>
    </div>
    <div className="flex gap-2">
      <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-line bg-surface px-3"><Search className="size-4 shrink-0 text-ink-3"/><input type="search" aria-label="Find conferences" placeholder="Topic, city or organizer" className="h-11 w-full min-w-0 bg-transparent text-base sm:text-sm" value={form.q} onChange={e=>select({q:e.target.value})}/></label>
      <Button variant="outline" className="h-11" aria-expanded={filters} onClick={()=>toggle(!filters)}><SlidersHorizontal/> Filters</Button>
    </div>
    <div className="flex items-center justify-between gap-2 text-xs text-ink-3"><span>Filters are remembered on this device. Search text is not saved.</span><button type="button" className="shrink-0 underline" onClick={()=>reset()}>Reset filters</button></div>
    <div className="flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap">{chips.map(k=><button key={k} className="shrink-0 rounded-full border border-line bg-surface px-3 py-2 text-xs aria-pressed:bg-ink aria-pressed:text-paper" aria-pressed={active===k} onClick={()=>{
      if(["All","For you","ScholarVault"].includes(k))reset(k);
      else select({country:k==="India"?"India":"",mode:k==="Online"?"online":"",calls:k==="Open calls"?"open":k==="Closing soon"?"soon":""});
    }}>{k}</button>)}</div>
    {filters&&<div className="grid grid-cols-2 gap-2 rounded-2xl border border-line bg-surface p-3">
      <select className={control} aria-label="Discipline" value={form.field} onChange={e=>select({field:e.target.value})}><option value="">All disciplines</option>{fields.map(f=><option key={f}>{f}</option>)}</select>
      <select className={control} aria-label="Format" value={form.mode} onChange={e=>select({mode:e.target.value})}><option value="">Any format</option><option value="online">Online</option><option value="hybrid">Hybrid</option><option value="in-person">In person</option></select>
      <input aria-label="Country" placeholder="Country" className={control} value={form.country} onChange={e=>select({country:e.target.value})}/>
      <input aria-label="Event month" type="month" className={control} value={form.month} onChange={e=>select({month:e.target.value})}/>
      <button className="w-fit py-2 text-xs underline" onClick={()=>reset()}>Clear filters</button>
    </div>}
    {busy?<div aria-busy="true" className="grid grid-cols-1 gap-3 sm:grid-cols-2">{[1,2].map(i=><div key={i} className="h-60 animate-pulse rounded-xl bg-sunken"/>)}</div>:<>
      {failed&&<button className="text-sm underline" onClick={()=>all?void index.refetch():void qc.invalidateQueries({queryKey:["real-researcher","coming-up"]})}>Couldn’t load conferences. Try again</button>}
      {!failed&&!items.length&&<button className="rounded-xl border border-line p-4 text-sm" onClick={()=>reset()}>No matches. Browse all conferences</button>}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,230px),1fr))] gap-3">{items.map(e=><EventCard key={e.id} event={e}/>)}</div>
      {all&&index.hasNextPage&&<Button variant="outline" className="w-full" disabled={index.isFetchingNextPage} onClick={()=>void index.fetchNextPage()}>{index.isFetchingNextPage?"Loading…":"Show more conferences"}</Button>}
    </>}
  </section>;
}
