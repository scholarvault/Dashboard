import {useState, type ReactNode} from "react";
import {Link} from "@tanstack/react-router";
import {motion, useReducedMotion} from "motion/react";
import {ArrowUpRight, CalendarDays, ChevronRight, GraduationCap, Library, Newspaper, ShieldCheck} from "lucide-react";
import {useDemo} from "@/app/demo";
import {useLocalChoice} from "@/app/use-local-choice";
import {useComingUp,useResearchActivity,useResearcherOverview} from "@/app/real/researcher";
import {Sheet,SheetPopup,SheetTitle,SheetHeader} from "@/components/ui/sheet";
import {StoryDesk, type ReadingSelection} from "./research-stories";
import {PaperLink,TopicPicker,useLookup,type Search} from "./discovery";
import {cn} from "@/lib/utils";

const periods=["Today","This week","Month"] as const;
const row="flex w-full min-w-0 items-center gap-2.5 py-2.5 text-left text-[13px] font-medium hover:text-brand-ink";
const icon="size-4 shrink-0 text-ink-2";
const note="block text-xs font-normal text-ink-2";
const tail=<ChevronRight className="ml-auto size-4 shrink-0 text-ink-3"/>;

export function DailyBrief({children}:{children:ReactNode}){
  const [period,set]=useState<typeof periods[number]>("Today");
  const reduced=useReducedMotion();
  return <div className="min-w-0">
    <div role="group" aria-label="Briefing period" className="mb-2 grid grid-cols-3 gap-0.5 rounded-xl bg-sunken p-1">
      {periods.map(p=><button key={p} aria-pressed={period===p} onClick={()=>set(p)} className="min-h-9 rounded-lg px-1 text-xs font-medium text-ink-2 aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-sm">{p}</button>)}
    </div>
    <StoryDesk render={selection=><motion.div key={period} initial={reduced?false:{opacity:0,y:4}} animate={{opacity:1,y:0}} transition={{duration:.18}}>
      {period==="Today"?<Today selection={selection}>{children}</Today>:period==="This week"?<Week selection={selection}/>:<Month/>}
    </motion.div>}/>
  </div>;
}

function Today({selection,children}:{selection:ReadingSelection;children:ReactNode}){
  const [demo]=useDemo();
  const ov=useResearcherOverview();
  const up=useComingUp();
  const [show,setShow]=useState(false);
  const last=ov.data?.checks.recent[0];
  const picks=[...(up.data?.featured??[]),...(up.data?.picks??[])];
  const {daily,readStory,browse}=selection;
  return <>
    {children}
    <div className="divide-y divide-line">
      {last&&<Link to="/$space/$page" params={{space:"research",page:"venue"}} search={{savedCheck:last.id,pay:"yes"} as never} className={row}>
        <ShieldCheck className="size-4 shrink-0 text-brand-ink"/><span className="min-w-0">Before you pay<span className={cn(note,"truncate")}>{last.title||last.domain} · Saved check</span></span>{tail}
      </Link>}
      <button className={row} onClick={()=>daily.length?readStory(daily[0],daily):browse("For you")}>
        {daily.length?<span className="flex shrink-0 -space-x-3">{daily.map(s=><img key={s.id} alt="" className="size-8 rounded-lg border-2 border-surface object-cover" src={"/stories/"+s.cover+".webp"}/>)}</span>:<Newspaper className={icon}/>}
        <span className="min-w-0">{daily.length?daily.length+" "+(daily.length===1?"story":"stories")+" for you":"Browse Research Stories"}<span className={cn(note,"truncate")}>{daily.length?daily.map(s=>s.category).join(" · "):"Today’s selection complete"}</span></span>{tail}
      </button>
      {picks.length?<button className={row} onClick={()=>setShow(true)}><CalendarDays className={icon}/><span className="min-w-0">{picks.length} upcoming {picks.length===1?"conference":"conferences"}<span className={cn(note,"truncate")}>{up.data?.areas.join(" · ")||picks[0].place||"Browse picks"}</span></span>{tail}</button>:
        <Link to="/$space/$page" params={{space:"research",page:"conferences"}} className={row}><CalendarDays className={icon}/>Browse conferences{tail}</Link>}
    </div>
    <Sheet open={show} onOpenChange={setShow}>
      <SheetPopup side={matchMedia("(max-width:639px)").matches?"bottom":"right"} className="max-h-[90dvh] overflow-y-auto max-sm:rounded-t-3xl sm:max-w-md">
        <SheetHeader><SheetTitle>Upcoming conferences</SheetTitle></SheetHeader>
        <div className="divide-y divide-line px-5 pb-10 text-ink">{picks.map(c=><div key={c.id} className="space-y-1.5 py-4">
          <p className="text-sm font-semibold">{c.title}</p><p className={note}>{[c.place,c.startsOn].filter(Boolean).join(" · ")}</p>
          {c.href?<a href={c.href} className="text-xs font-medium underline">Open conference</a>:<Link to="/$space/$page" params={{space:"research",page:"venue"}} search={{url:c.url||c.title,eventName:c.title,eventDate:c.startsOn} as never} className="inline-flex items-center gap-1 text-xs font-medium text-brand-ink">Review in SCVS <ArrowUpRight className={icon}/></Link>}
        </div>)}</div>
      </SheetPopup>
    </Sheet>
    {demo&&<p className={note}>Sample account</p>}
  </>;
}

function Week({selection}:{selection:ReadingSelection}){
  const [topics]=useLocalChoice<string[]>("followed-topics",[]);
  const [results,save]=useLocalChoice<Search[]>("topic-results",[]);
  const lookup=useLookup();
  const [choice,choose]=useState("");
  const topic=topics.includes(choice)?choice:topics[0];
  const result=results.find(r=>r.term===topic&&r.weekly);
  const funding=selection.edition.filter(s=>s.category==="Funding");
  return <div className="space-y-2">
    <button className={row} onClick={()=>funding.length?selection.readStory(funding[0],funding):selection.preferences()}>
      <GraduationCap className={icon}/><span>Funding guides<span className={note}>{funding.length?selection.country+" · Check deadlines at source":"Choose another region"}</span></span>{tail}
    </button>
    <p className="flex items-center gap-2 border-t border-line pt-3 text-[13px] font-semibold"><Library className={icon}/>Papers · Last 7 days</p>
    {!topic?<><p className={note}>Follow a topic to find recent papers.</p><TopicPicker/></>:<>
      <div className="flex flex-wrap gap-1">{topics.map(t=><button className="max-w-full break-words rounded-full border border-line px-2.5 py-1.5 text-xs aria-pressed:bg-ink aria-pressed:text-paper" aria-pressed={t===topic} key={t} onClick={()=>choose(t)}>{t}</button>)}</div>
      <button className="rounded-lg bg-sunken px-3 py-2 text-xs font-medium" disabled={lookup.busy} onClick={()=>lookup.run(topic,true,r=>save([r,...results.filter(x=>x.term!==topic)].slice(0,5)))}>{result?"Refresh":"Find papers"} on Crossref</button>
      {lookup.message}
      {result&&<><p className={note}>Week ending {new Date(result.at).toLocaleDateString("en-IN")} · {result.total} matches</p>
      {result.papers.slice(0,3).map(p=><PaperLink key={p.doi} paper={p}/>)}</>}
    </>}
  </div>;
}

function Month(){
  const activity=useResearchActivity();
  const [demo]=useDemo();
  const now=new Date();
  const prefix=now.toISOString().slice(0,7);
  const values=Array.from({length:now.getUTCDate()},(_,i)=>demo?(i*7+2)%5:activity.data?.days[prefix+"-"+String(i+1).padStart(2,"0")]??0);
  const peak=Math.max(1,...values);
  const [selected,select]=useState<number>();
  if(!demo&&!activity.data)return <p className={note}>{activity.isLoading?"Loading activity…":"Activity unavailable. Try again later."}</p>;
  const total=values.reduce((a,b)=>a+b,0);
  const active=values.filter(Boolean).length;
  const actions=(n:number)=>n===1?"action":"actions";
  return <div className="space-y-2 rounded-xl border border-line p-3">
    <p className={note}>{demo?"Sample · ":""}{now.toLocaleDateString("en-IN",{month:"long",year:"numeric",timeZone:"UTC"})} · UTC</p>
    <p className="text-sm"><strong className="text-xl tabular-nums">{total}</strong> {actions(total)} · {active} active {active===1?"day":"days"}</p>
    <div className="flex h-14 items-end gap-1" aria-hidden>{values.map((v,i)=><span key={i} className={cn("flex-1 rounded-sm",i===selected?"bg-ink":v?"bg-brand":"bg-sunken")} style={{height:Math.max(6,100*v/peak)+"%"}}/>)}</div>
    {values.length>1&&<input className="block h-6 w-full accent-current" type="range" aria-label="Day of month" min={1} max={values.length} value={(selected??values.length-1)+1} onChange={e=>select(Number(e.target.value)-1)}/>}
    <p aria-live="polite" className="text-xs font-medium">Day {(selected??values.length-1)+1} · {values[selected??values.length-1]} {actions(values[selected??values.length-1])}</p>
    <p className={note}>Includes checks, saves, registrations and updates to papers and drafts.</p>
  </div>;
}
