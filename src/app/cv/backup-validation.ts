import type { CvState, Master, Item, Version } from "./cv";
import type { Library } from "./Studio";

const sections = new Set(["summary","positions","education","journals","conferences","talks","teaching","grants","patents","reviewing","awards","skills","languages","projects","certifications"]);
const purposes = new Set(["faculty","industry","grant","cas"]);
const templates = new Set(["classic","modern","compact","cas","folio","ledger","column","journal","studio","minimal"]);
const identity = new Set(["name","title","institution","department","country","phone","email","website","linkedin","location","orcid"]);
const object = (x:unknown):x is Record<string,unknown>=> x!==null && typeof x==="object" && !Array.isArray(x);
const str = (x:unknown,n=30000):x is string=>typeof x==="string"&&x.length<=n;
const id = (x:unknown):x is string=>str(x,250)&&x.trim().length>0&&!["__proto__","constructor","prototype"].includes(x);
const list = (x:unknown,check:(x:unknown)=>boolean,max=1500):x is unknown[]=>Array.isArray(x)&&x.length<=max&&x.every(check);
const optional=(x:unknown,check:(v:unknown)=>boolean)=>x===undefined||check(x);
const section=(x:unknown)=>typeof x==="string"&&(sections.has(x)||/^custom-[a-z0-9-]{1,80}$/i.test(x));
const strings=(x:unknown)=>list(x,v=>str(v,2000));
const ids=(x:unknown)=>list(x,id);
const item=(x:unknown):x is Item=>object(x)&&id(x.id)&&section(x.section)&&x.section!=="summary"&&str(x.title,5000)&&str(x.year,200)&&optional(x.sub,v=>str(v,5000))&&optional(x.doi,v=>str(v,500))&&optional(x.check,v=>str(v,500))&&["You","ScholarVault","Profile","Works"].includes(String(x.from))&&optional(x.tags,strings)&&optional(x.importedDetail,str);
const entry=(x:unknown)=>object(x)&&id(x.id)&&str(x.title,5000)&&str(x.sub,5000)&&str(x.from,200)&&optional(x.to,v=>str(v,200));
const summary=(x:unknown)=>object(x)&&id(x.id)&&str(x.tag,300)&&str(x.text);
const skill=(x:unknown)=>object(x)&&id(x.id)&&str(x.group,300)&&strings(x.tags);
const language=(x:unknown)=>object(x)&&id(x.id)&&str(x.name,300)&&str(x.level,300);
const master=(x:unknown):x is Partial<Master>=>object(x)&&optional(x.personal,v=>object(v)&&Object.entries(v).every(([k,val])=>identity.has(k)&&str(val,2000)))&&optional(x.entries,v=>list(v,item))&&optional(x.summaries,v=>list(v,summary))&&optional(x.teaching,v=>list(v,entry))&&optional(x.grants,v=>list(v,entry))&&optional(x.patents,v=>list(v,entry))&&optional(x.skills,v=>list(v,skill))&&optional(x.languages,v=>list(v,language));
const highlight=(x:unknown)=>object(x)&&id(x.id)&&str(x.value,500)&&str(x.label,500);
const num=(x:unknown,min:number,max:number)=>typeof x==="number"&&Number.isFinite(x)&&x>=min&&x<=max;
const hex=(x:unknown)=>typeof x==="string"&&/^#[\da-f]{6}$/i.test(x);
const look=(x:unknown)=>object(x)&&typeof x.accent==="string"&&/^#[\da-f]{6}$/i.test(x.accent)&&["sans","serif","arial","georgia","times"].includes(String(x.font))&&typeof x.size==="number"&&Number.isFinite(x.size)&&x.size>=8&&x.size<=20&&["airy","normal","tight"].includes(String(x.density))&&["APA","IEEE"].includes(String(x.pubStyle))&&typeof x.checks==="boolean"&&typeof x.dois==="boolean"&&typeof x.numbers==="boolean"&&optional(x.lineHeight,v=>num(v,1,2))&&optional(x.letterSpacing,v=>num(v,0,1))&&optional(x.wordSpacing,v=>num(v,0,5))&&optional(x.paragraphSpacing,v=>num(v,0,16))&&optional(x.sectionSpacing,v=>num(v,.5,2))&&optional(x.marginMm,v=>num(v,10,28))&&optional(x.ats,v=>typeof v==="boolean");
const version=(x:unknown):x is Version=>object(x)&&id(x.id)&&str(x.name,500)&&purposes.has(String(x.purpose))&&templates.has(String(x.template))&&str(x.summary)&&list(x.order,section,30)&&list(x.hidden,section,30)&&ids(x.off)&&strings(x.extra)&&str(x.target)&&look(x.look)&&str(x.edited,100)&&optional(x.details,v=>object(v)&&Object.entries(v).every(([k,val])=>id(k)&&str(val)))&&optional(x.libraryIds,ids)&&optional(x.sourceIds,ids)&&optional(x.pageBreaks,v=>list(v,section,30))&&optional(x.highlights,v=>list(v,highlight,100))&&optional(x.sectionStyles,v=>object(v)&&Object.entries(v).every(([k,z])=>section(k)&&object(z)&&optional(z.title,t=>str(t,300))&&optional(z.color,hex)&&optional(z.background,hex)&&optional(z.rule,b=>typeof b==="boolean")&&optional(z.size,n=>num(n,.8,1.4))))&&optional(x.customSections,v=>object(v)&&Object.entries(v).every(([k,z])=>section(k)&&k.startsWith("custom-")&&str(z)))&&optional(x.entryLinks,v=>object(v)&&Object.entries(v).every(([k,z])=>id(k)&&str(z,2048)));
const portrait=(x:unknown)=>object(x)&&str(x.image,5_000_000)&&/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(x.image)&&typeof x.radius==="number"&&Number.isFinite(x.radius)&&x.radius>=0&&x.radius<=50;
const validLibrary=(x:unknown):x is Library=>object(x)&&list(x.entries,item)&&object(x.photos)&&Object.entries(x.photos).every(([k,val])=>id(k)&&portrait(val));
const asPrivate=(x:Item):Item=>({...x,from:"You",check:undefined});
/** Validate before any writes. Never trust restored share URLs or claims of verified credentials. */
export function validateCvBackup(x:unknown): (CvState & {library?:Library})|null {
  if(!object(x)||!master(x.master)||!list(x.versions,version,150)||!optional(x.active,v=>str(v,250))||!optional(x.library,validLibrary))return null;
  const versions=x.versions as Version[];
  if(new Set(versions.map(v=>v.id)).size!==versions.length)return null;
  const data:Master={summaries:[],teaching:[],grants:[],patents:[],skills:[],languages:[],...x.master};
  if(data.entries)data.entries=data.entries.map(asPrivate);
  const library=x.library as Library|undefined;
  return {master:data,versions:versions.map(v=>({...v,share:undefined})),active:versions.some(v=>v.id===x.active)?String(x.active):versions[0]?.id??"",...(library?{library:{...library,entries:library.entries.map(asPrivate)}}:{})};
}
