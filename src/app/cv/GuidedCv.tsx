import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { prepareCvSource } from "@/chat/handoff";
import { Eye, Plus, Trash2, Sparkles, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StepsForm } from "@/components/hairline/steps-form";
import { RichText } from "@/components/doc/rich-text";
import { plainToRich } from "@/lib/rich";
import { Card } from "@/components/doc/bits";
import { SECTION, sectionTitle, updateMaster, updateVersion, type CvPersonal, type Item, type Master, type SectionKey, type Version } from "./cv";

const field = "w-full min-w-0 rounded-lg border border-line bg-paper px-3 py-2 text-base text-ink sm:text-sm";
const identity: [keyof CvPersonal,string][] = [["name","Full name"],["title","Professional title"],["institution","Organisation"],["department","Department"],["email","Email"],["phone","Phone"],["website","Website"],["linkedin","LinkedIn"],["location","Location"],["country","Country"],["orcid","ORCID"]];
const ordinary = Object.keys(SECTION).filter(k=>k!=="summary") as SectionKey[];
const newId = () => "import-"+crypto.randomUUID();
export function GuidedCv({master,v,sources,preview,picture}:{master:Master;v:Version;sources:Item[];preview:()=>void;picture:React.ReactNode}) {
  const [restart,setRestart] = useState(0);
  const [section,setSection] = useState<SectionKey>("positions");
  const entries=master.entries??[];
  const personal=master.personal??{};
  const patch=(key:keyof CvPersonal,value:string)=>updateMaster({personal:{...personal,[key]:value}});
  function add(s:SectionKey) {
    const entry:Item={id:newId(),section:s,title:"",year:"",from:"You"};
    updateMaster({entries:[...entries,entry]});
    if(!v.order.includes(s)) updateVersion(v.id,{order:[...v.order,s]});
  }
  function change(id:string,p:Partial<Item>){updateMaster({entries:entries.map(e=>e.id===id?{...e,...p}:e)});}
  function remove(id:string){updateMaster({entries:entries.filter(e=>e.id!==id)});}
  function rows(allowed:SectionKey[]) {
    return <div className="space-y-3">
      {entries.filter(e=>allowed.includes(e.section)).map(e=><div className="space-y-2 rounded-xl border border-line p-3" key={e.id}>
        <div className="flex items-center justify-between gap-2 text-xs font-medium text-ink-2"><span>{SECTION[e.section]}</span><button type="button" aria-label="Remove entry" onClick={()=>remove(e.id)}><Trash2 size={15}/></button></div>
        <label className="block text-xs">Title<input className={field} value={e.title} onChange={x=>change(e.id,{title:x.target.value})}/></label>
        <label className="block text-xs">Organisation / context<input className={field} value={e.sub??""} onChange={x=>change(e.id,{sub:x.target.value})}/></label>
        {e.section!=="skills"&&e.section!=="languages"&&<label className="block text-xs">Dates<input className={field} value={e.year} onChange={x=>change(e.id,{year:x.target.value})}/></label>}
        {e.section==="skills"?<label className="block text-xs">Skills (comma-separated)<input className={field} value={(e.tags??[]).join(", ")} onChange={x=>change(e.id,{tags:x.target.value.split(",").map(t=>t.trim())})}/></label>:<label className="block text-xs">Description<textarea className={field} rows={3} value={v.details?.[e.id]?.replace(/<[^>]+>/g,"")??""} onChange={x=>updateVersion(v.id,{details:{...v.details,[e.id]:plainToRich(x.target.value)}})}/></label>}
      </div>)}
      <div className="flex flex-wrap gap-1">{allowed.map(s=><Button key={s} type="button" size="sm" variant="outline" onClick={()=>add(s)}><Plus size={13}/>{SECTION[s]}</Button>)}</div>
    </div>
  }
  const choices=sources.filter(s=>s.from!=="You");
  const selected = v.sourceIds??choices.map(e=>e.id);
  const steps=[{id:"profile",label:"Profile",title:"Make it yours",description:"Private CV details, independent of your public profile.",content:<div className="space-y-2">{picture}{identity.map(([k,label])=><label className="block text-xs text-ink-2" key={k}>{label}<input className={field} value={personal[k]??""} onChange={e=>patch(k,e.target.value)}/></label>)}</div>},
  {id:"experience",label:"Experience",title:"Education and experience",content:rows(["positions","education","teaching"])},
  {id:"research",label:"Research",title:"Research and publications",content:rows(["journals","conferences","talks","projects","grants","patents","reviewing","awards","certifications"])},
  {id:"skills",label:"Skills",title:"Skills and languages",content:rows(["skills","languages"])},
  {id:"summary",label:"Summary",title:"Summary and impact",description:"Only include figures you can support.",content:<div className="space-y-3"><RichText label="Professional summary" value={v.summary} onChange={summary=>updateVersion(v.id,{summary})}/>{(v.highlights??[]).map(h=><div className="grid grid-cols-[1fr_1fr_auto] gap-1" key={h.id}><input aria-label="Metric value" className={field} value={h.value} onChange={e=>updateVersion(v.id,{highlights:v.highlights?.map(x=>x.id===h.id?{...x,value:e.target.value}:x)})}/><input aria-label="Metric label" className={field} value={h.label} onChange={e=>updateVersion(v.id,{highlights:v.highlights?.map(x=>x.id===h.id?{...x,label:e.target.value}:x)})}/><button type="button" aria-label="Remove metric" onClick={()=>updateVersion(v.id,{highlights:v.highlights?.filter(x=>x.id!==h.id)})}><Trash2 size={15}/></button></div>)}<Button size="sm" type="button" variant="outline" onClick={()=>updateVersion(v.id,{highlights:[...(v.highlights??[]),{id:newId(),value:"",label:""}]})}><Plus/>Impact metric</Button></div>},
  {id:"review",label:"Review",title:"Choose records and pages",content:<div className="space-y-3"><p className="text-xs text-ink-2">Select only account records you want on this version.</p>{choices.length===0&&<p className="text-xs text-ink-3">No existing account records available.</p>}{choices.map(e=><label key={e.id} className="flex items-start gap-2 text-xs"><input type="checkbox" checked={selected.includes(e.id)} onChange={x=>{updateVersion(v.id,{sourceIds:x.target.checked?[...selected,e.id]:selected.filter(i=>i!==e.id),order:v.order.includes(e.section)?v.order:[...v.order,e.section]})}}/><span>{e.title} <span className="text-ink-3">({e.from})</span></span></label>)}<div className="space-y-2"><label className="text-xs">Start a section on a new page<select className={field} value={section} onChange={e=>setSection(e.target.value as SectionKey)}>{v.order.filter(s=>s!=="summary").map(s=><option key={s} value={s}>{sectionTitle(v,s)}</option>)}</select></label><Button type="button" variant="outline" size="sm" onClick={()=>updateVersion(v.id,{pageBreaks:[...new Set([...(v.pageBreaks??[]),section])]})}>Add page break</Button>{(v.pageBreaks??[]).map(s=><button className="block text-xs text-ink-2" key={s} type="button" onClick={()=>updateVersion(v.id,{pageBreaks:v.pageBreaks?.filter(x=>x!==s)})}>Remove break before {sectionTitle(v,s)}</button>)}</div></div>}];
  return <div className="space-y-2"><div className="flex items-center justify-between gap-2"><span className="text-xs font-medium text-ink-2">Guided editor</span><Button size="sm" variant="outline" type="button" onClick={preview}><Eye/>Preview</Button></div><StepsForm bodyClassName="max-sm:max-h-[clamp(130px,40dvh,360px)] max-sm:overflow-y-auto max-sm:overscroll-y-contain max-sm:scroll-py-2" key={v.id+restart} steps={steps} onSubmit={preview} submitLabels={{idle:"Review CV",success:"Ready"}} done={<div className="space-y-2 p-3"><p className="text-sm">Your CV is ready to review.</p><Button type="button" onClick={()=>setRestart(x=>x+1)}>Continue editing</Button></div>}/></div>
}

export function DraftReview({text,onApply,onCancel}:{text:string;onApply:(text:string,entries:Item[])=>void;onCancel:()=>void}) {
  let initial=text, proposed:Item[]=[];
  try { const d=JSON.parse(text); if(typeof d.summary==="string")initial=d.summary; if(Array.isArray(d.entries)) proposed=d.entries.filter((x:Item)=>ordinary.includes(x.section)&&typeof x.title==="string").slice(0,60).map((x:Item)=>({id:newId(),section:x.section,title:x.title.slice(0,600),sub:typeof x.sub==="string"?x.sub.slice(0,600):"",year:typeof x.year==="string"?x.year.slice(0,80):"",from:"You"})); } catch { /* plain summary handoff */ }
  const [summary,setSummary]=useState(initial); const [rows,setRows]=useState(proposed);const [selected,setSelected]=useState<string[]>([]);
  return <Card title="Review AI draft"><p className="text-xs text-ink-2">Nothing has been saved. Confirm each record against your original source. AI cannot verify qualifications or invent credentials.</p><textarea aria-label="Draft summary" className={field} rows={5} value={summary} onChange={e=>setSummary(e.target.value)}/>{rows.map(row=><div key={row.id} className="my-2 rounded-lg border border-line p-2"><label className="flex gap-2 text-xs"><input type="checkbox" checked={selected.includes(row.id)} onChange={e=>setSelected(e.target.checked?[...selected,row.id]:selected.filter(i=>i!==row.id))}/>{SECTION[row.section]}</label><input aria-label="Record title" className={field} value={row.title} onChange={e=>setRows(rows.map(x=>x.id===row.id?{...x,title:e.target.value}:x))}/><input aria-label="Record context" className={field} value={row.sub??""} onChange={e=>setRows(rows.map(x=>x.id===row.id?{...x,sub:e.target.value}:x))}/><input aria-label="Record dates" className={field} value={row.year} onChange={e=>setRows(rows.map(x=>x.id===row.id?{...x,year:e.target.value}:x))}/></div>)}<div className="flex gap-2 pt-2"><Button onClick={()=>onApply(summary,rows.filter(x=>selected.includes(x.id)))}>Apply reviewed draft</Button><Button variant="outline" onClick={onCancel}>Discard</Button></div></Card>
}
export function AIStart({owner,sources,expanded=false}:{owner:string;sources:Item[];expanded?:boolean}) {
  const [text,setText]=useState(""); const [ids,setIds]=useState<string[]>([]);const [open,setOpen]=useState(expanded);const navigate=useNavigate();
  const content=<><p className="text-xs text-ink-2">Draft from selected, genuine records. Review the result before applying.</p>{!expanded&&<Button type="button" variant="outline" onClick={()=>setOpen(!open)}><Sparkles/>Choose sources</Button>}{open&&<div className="space-y-2 mt-2">{sources.map(e=><label className="flex gap-2 text-xs" key={e.id}><input type="checkbox" checked={ids.includes(e.id)} onChange={x=>setIds(x.target.checked?[...ids,e.id]:ids.filter(i=>i!==e.id))}/>{e.title}</label>)}<textarea aria-label="Additional source material" className={field} placeholder="Paste factual source material" value={text} onChange={e=>setText(e.target.value)}/><p className="text-xs text-ink-2">Your selected material will be attached in Ask AI. Nothing is sent until you submit it; the usual credit rules apply.</p><Button disabled={!text.trim()&&!ids.length} type="button" onClick={()=>{prepareCvSource(owner,[text,...sources.filter(e=>ids.includes(e.id)).map(e=>[SECTION[e.section],e.title,e.sub,e.year].filter(Boolean).join(" | "))].join("\n").slice(0,25000));void navigate({to:"/$space/$page",params:{space:"research",page:"ask"}})}}>Continue in Ask AI <ArrowRight/></Button></div>}</>;
  return expanded?content:<Card title="Build with AI">{content}</Card>;
}
