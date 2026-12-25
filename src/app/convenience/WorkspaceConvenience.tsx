/** Small, account-only workspace shortcuts. Never persist arbitrary URLs or IDs. */
import {useState} from "react";
import {Link} from "@tanstack/react-router";
import {ArrowRight,Bookmark,ChevronDown,FileClock,Pin,Plus,X} from "lucide-react";
import {Button} from "@/components/ui/button";
import {cn} from "@/lib/utils";
import {useMe,useReviewHome,useOrganizerEditions} from "@/app/api";
import {useDemo} from "@/app/demo";
import {openConference} from "@/app/organizer/conferences";
import {listAbstractDrafts,reviewDraftKey} from "./drafts";
import type {Role} from "@/widgets/catalog";

type Shortcut={page:string;label:string};
const choices:Record<Role,Shortcut[]>={
 researcher:[{page:"conferences",label:"My conferences"},{page:"papers",label:"My papers"},{page:"venue",label:"Conference check"},{page:"cite",label:"Citation audit"},{page:"integrity",label:"Integrity check"},{page:"polish",label:"Abstract polish"},{page:"vault",label:"Research Vault"},{page:"inbox",label:"Inbox"}],
 reviewer:[{page:"assignments",label:"Assignments"},{page:"invitations",label:"Invitations"},{page:"guidelines",label:"Guidelines"},{page:"conflicts",label:"Conflicts"},{page:"recognition",label:"Recognition"}],
 organizer:[{page:"inbox",label:"Inbox"},{page:"series",label:"Conference series"},{page:"messages",label:"Messages"},{page:"connectors",label:"Connectors"},{page:"stage",label:"Virtual Stage"}],
};
const spaces={researcher:"research",reviewer:"review",organizer:"organize"} as const;
const pinKey=(user:string,role:Role)=>"sv:pinned-shortcuts:v1:"+encodeURIComponent(user)+":"+role;
function readPins(user:string,role:Role):string[]{
 try{const raw:unknown=JSON.parse(localStorage.getItem(pinKey(user,role))||"[]");return Array.isArray(raw)?[...new Set(raw.filter((p):p is string=>typeof p==="string"&&choices[role].some(c=>c.page===p)))].slice(0,6):[]}catch{return []}
}
function ShortcutPanel({user,role}:{user:string;role:Role}){
 const [pins,setPins]=useState(()=>readPins(user,role)),[edit,setEdit]=useState(false),[storageError,setStorageError]=useState(false);
 const toggle=(page:string)=>{
  const next=pins.includes(page)?pins.filter(p=>p!==page):pins.length<6?[...pins,page]:pins;
  setPins(next);try{localStorage.setItem(pinKey(user,role),JSON.stringify(next));setStorageError(false)}catch{setStorageError(true)}
 };
 return <section aria-label="Personal shortcuts" className="rounded-xl border border-line bg-surface px-3 py-2">
   <div className="flex min-w-0 items-center gap-2">
     <Bookmark className="size-4 shrink-0 text-ink-3"/><h2 className="min-w-0 flex-1 text-xs font-semibold text-ink">Personal shortcuts</h2>
     <Button size="sm" variant="ghost" aria-expanded={edit} onClick={()=>setEdit(v=>!v)} className="shrink-0 pointer-coarse:min-h-11">{edit?"Done":pins.length?"Edit":<><Plus className="size-3.5"/> Add</>}</Button>
   </div>
   {!!pins.length&&!edit&&<div className="flex flex-wrap gap-1.5 pb-1">{pins.map(page=>{const p=choices[role].find(c=>c.page===page)!;return <Link key={page} to="/$space/$page" params={{space:spaces[role],page}} className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line px-3 text-xs font-medium text-ink-2 hover:bg-sunken focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"><Pin className="size-3 shrink-0"/>{p.label}</Link>})}</div>}
   {edit&&<div className="space-y-2 pb-1">
     <p className="text-xs text-ink-3">Pin up to six shortcuts for this workspace. Kept on this device.</p>
     <div className="flex flex-wrap gap-1.5">{choices[role].map(p=>{const on=pins.includes(p.page);return <button key={p.page} type="button" aria-pressed={on} aria-label={on?"Unpin "+p.label:"Pin "+p.label} disabled={!on&&pins.length>=6} onClick={()=>toggle(p.page)} className={cn("inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-medium focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 pointer-coarse:min-h-11",on?"border-line-strong bg-brand-wash text-brand-ink":"border-line text-ink-2 hover:bg-sunken")}>{on?<X className="size-3"/>:<Plus className="size-3"/>}{p.label}</button>})}</div>
     {storageError&&<p role="status" className="text-xs text-ink-3">Shortcuts are available for this visit, but could not be saved on this device.</p>}
   </div>}
 </section>
}
type Pointer={id:string;label:string;detail:string;kind:"abstract"|"review"|"conference";slug?:string};
function DraftPointers({user,role}:{user:string;role:Role}){
 const reviews=useReviewHome(role==="reviewer"),editions=useOrganizerEditions(role==="organizer");
 const [expanded,setExpanded]=useState(false);
 const pointers:Pointer[]=[];
 if(role==="researcher")for(const slug of listAbstractDrafts(user))pointers.push({id:slug,label:"Abstract draft",detail:slug.replace(/-/g," ")+" · On this device",kind:"abstract",slug});
 if(role==="reviewer"&&!reviews.error)for(const item of reviews.data?.items??[]){
   if(item.status==="draft"||item.status==="open"&&hasLocalReview(user,item.id))pointers.push({id:item.id,label:"Review draft",detail:item.status==="draft"?"Saved review":"On this device",kind:"review"});
 }
 if(role==="organizer"&&!editions.error)for(const c of editions.data?.editions??[])if(c.live&&!c.sample&&c.phase==="draft")pointers.push({id:c.id,label:"Conference setup",detail:"Saved edition draft",kind:"conference"});
 if(!pointers.length)return null;
 return <section aria-label="Continue drafts" className="rounded-xl border border-line bg-surface px-3 py-2">
  <button type="button" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)} className="flex min-h-9 w-full items-center gap-2 rounded-md text-left focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"><FileClock className="size-4 shrink-0 text-ink-3"/><span className="flex-1 text-xs font-semibold text-ink">Continue drafts <span className="ml-1 tabular-nums text-ink-3">{pointers.length}</span></span><ChevronDown className={cn("size-4 text-ink-3",expanded&&"rotate-180")}/></button>
  {expanded&&<ul className="divide-y divide-line">{pointers.slice(0,12).map((d,i)=><li key={d.kind+":"+d.id}>
    {d.kind==="abstract"?<Link to="/c/$slug/submit" params={{slug:d.slug!}} className="flex min-h-12 items-center gap-2 rounded-md px-1 focus-visible:ring-2 focus-visible:ring-ring"><DraftText d={d} i={i}/></Link>:d.kind==="review"?<Link to="/$space/$page/$item" params={{space:"review",page:"assignments",item:d.id}} className="flex min-h-12 items-center gap-2 rounded-md px-1 focus-visible:ring-2 focus-visible:ring-ring"><DraftText d={d} i={i}/></Link>:<Link to="/$space/$page" params={{space:"organize",page:"home"}} onClick={()=>openConference(d.id)} className="flex min-h-12 items-center gap-2 rounded-md px-1 focus-visible:ring-2 focus-visible:ring-ring"><DraftText d={d} i={i}/></Link>}
  </li>)}</ul>}
 </section>
}
function hasLocalReview(user:string,id:string){try{return localStorage.getItem(reviewDraftKey(user,id))!==null}catch{return false}}
function DraftText({d,i}:{d:Pointer;i:number}){return <><span className="min-w-0 flex-1"><span className="block text-xs font-medium text-ink">{d.label} {i+1}</span><span className="block truncate text-[11px] text-ink-3">{d.detail}</span></span><ArrowRight className="size-4 shrink-0 text-ink-3" aria-hidden/></>}
export function WorkspaceConvenience({role}:{role:Role}){
 const me=useMe(),[demo]=useDemo();
 const user=me.live&&!me.error&&me.data?.workspaces[role]?me.data.userId:null;
 if(!user||demo)return null;
 return <div key={user+":"+role} className="mb-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] [&:has(>section:only-child)]:grid-cols-1"><ShortcutPanel user={user} role={role}/><DraftPointers user={user} role={role}/></div>
}
