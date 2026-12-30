/**
 * Public, metadata-only research discovery. Never publishes, reads arbitrary
 * destinations, copies abstracts/full text, or invokes a paid AI provider.
 * Source registry is compile-time; administrators may enable IDs, not URLs.
 */
export type StoryRegion = "Global" | "India" | "United States" | "Asia" | "Indonesia";
export type StoryCandidate = {
  sourceId: string; source: string; title: string; url: string;
  region: StoryRegion; category: string; topics: string[];
  publishedAt: string; intro: string; points: string[]; action: string; cover: string;
  /** Transient permitted metadata for optional draft enrichment; never persist. */
  evidence?: string;
};
export type StorySourceHealth = {
  sourceId: string; status: "ok" | "error"; checkedAt: string; count: number; error?: string;
};
type Source = {
  id: string; name: string; region: StoryRegion; category: string; url: string;
  format: "rss" | "epmc" | "grants" | "crossref"; hosts: readonly string[]; topics: readonly string[];
  cover: string; query?: string; preprint?: boolean; researchFilter?: boolean; governmentSummary?: boolean;
};
const epmc = "https://www.ebi.ac.uk/europepmc/webservices/rest/search";
export const STORY_SOURCES: readonly Source[] = [
  {id:"mit-research",name:"MIT News",region:"United States",category:"Research",url:"https://news.mit.edu/rss/research",format:"rss",hosts:["news.mit.edu"],topics:["Research"],cover:"research"},
  {id:"mit-ai",name:"MIT News — AI",region:"United States",category:"AI",url:"https://news.mit.edu/rss/topic/artificial-intelligence2",format:"rss",hosts:["news.mit.edu"],topics:["AI","Computer science","Machine learning"],cover:"models"},
  {id:"mit-startups",name:"MIT News — Startups",region:"United States",category:"Startups",url:"https://news.mit.edu/rss/topic/startups",format:"rss",hosts:["news.mit.edu"],topics:["Startups","Entrepreneurship","Innovation"],cover:"venture"},
  {id:"nsf-news",name:"U.S. National Science Foundation",region:"United States",category:"Research",url:"https://www.nsf.gov/rss/rss_www_news.xml",format:"rss",hosts:["www.nsf.gov","nsf.gov"],topics:["Research"],cover:"research",governmentSummary:true},
  {id:"grants-gov",name:"Grants.gov — Research opportunities",region:"United States",category:"Funding",url:"https://api.grants.gov/v1/api/search2",format:"grants",hosts:["www.grants.gov","grants.gov"],topics:["Funding","Grants","Research"],cover:"campus"},
  {id:"ugm-news",name:"Universitas Gadjah Mada",region:"Indonesia",category:"Research",url:"https://ugm.ac.id/en/feed/",format:"rss",hosts:["ugm.ac.id"],topics:["Research","Indonesia","Higher education"],cover:"campus",researchFilter:true},
  {id:"nus-news",name:"National University of Singapore",region:"Asia",category:"Research",url:"https://news.nus.edu.sg/feed/",format:"rss",hosts:["news.nus.edu.sg"],topics:["Research","Singapore","Asia"],cover:"campus",researchFilter:true},
  {id:"epmc-india",name:"Europe PMC — India affiliation search",region:"India",category:"Research",url:epmc,format:"epmc",hosts:["europepmc.org","doi.org"],topics:["Research"],cover:"lab",query:"AFF:India"},
  {id:"epmc-indonesia",name:"Europe PMC — Indonesia affiliation search",region:"Indonesia",category:"Research",url:epmc,format:"epmc",hosts:["europepmc.org","doi.org"],topics:["Research"],cover:"lab",query:"AFF:Indonesia"},
  {id:"epmc-global",name:"Europe PMC — Open access literature",region:"Global",category:"Research",url:epmc,format:"epmc",hosts:["europepmc.org","doi.org"],topics:["Research"],cover:"lab",query:"OPEN_ACCESS:Y"},
  {id:"arxiv-ai",name:"arXiv — Artificial intelligence",region:"Global",category:"AI",url:"https://rss.arxiv.org/rss/cs.AI",format:"rss",hosts:["arxiv.org"],topics:["AI","Computer science","Machine learning"],cover:"models",preprint:true},
  {id:"arxiv-physics",name:"arXiv — Physics",region:"Global",category:"Research",url:"https://rss.arxiv.org/rss/physics",format:"rss",hosts:["arxiv.org"],topics:["Physics","Engineering","Science"],cover:"compute",preprint:true},
  {id:"arxiv-math",name:"arXiv — Mathematics",region:"Global",category:"Research",url:"https://rss.arxiv.org/rss/math",format:"rss",hosts:["arxiv.org"],topics:["Mathematics","Statistics","Research"],cover:"research",preprint:true},
  {id:"arxiv-economics",name:"arXiv — Economics",region:"Global",category:"Research",url:"https://rss.arxiv.org/rss/econ",format:"rss",hosts:["arxiv.org"],topics:["Economics","Social science","Research"],cover:"venture",preprint:true},
  {id:"crossref-retractions",name:"Crossref — Retraction notice metadata",region:"Global",category:"Integrity",url:"https://api.crossref.org/v1/works",format:"crossref",hosts:["doi.org"],topics:["Research integrity","Publishing","Citations","Retractions"],cover:"library"},
  {id:"openai-news",name:"OpenAI News",region:"Global",category:"AI",url:"https://openai.com/news/rss.xml",format:"rss",hosts:["openai.com"],topics:["AI","Computer science","Machine learning"],cover:"models"},
];
const MAX_BYTES=2_000_000, MAX_RESULTS=8, DAY=86_400_000, AGE=30*DAY;
const researchWords=/\b(research|study|scientist|science|innovation|technology|engineering|medicine|clinical|laboratory|fellowship|grant|doctoral|artificial intelligence|AI|climate|health|publication|academic|university|higher education|professor|scholar)\b/i;
const entities: Record<string,string> = {amp:"&",lt:"<",gt:">",quot:'"',apos:"'",nbsp:" "};
function plain(s:unknown):string {
  if(typeof s!=="string") return "";
  return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,"$1")
    .replace(/<[^>]*>/g," ")
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi,(m,e:string)=>{
      if(e[0]!=="#")return entities[e.toLowerCase()]??m;
      const n=e[1].toLowerCase()==="x"?parseInt(e.slice(2),16):parseInt(e.slice(1),10);
      return n>0&&n<=0x10ffff?String.fromCodePoint(n):" ";
    }).replace(/<[^>]*>/g," ").replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim();
}
function canonical(raw:unknown,src:Source):string|null {
  const value=plain(raw);
  try {
    const u=new URL(value);
    if(u.protocol!=="https:"||u.username||u.password||u.port||!src.hosts.includes(u.hostname)||u.pathname==="/")return null;
    u.hash="";u.search="";
    if(u.hostname==="arxiv.org"){
      if(!/^\/abs\/[\w.\/-]+$/.test(u.pathname))return null;
      u.pathname=u.pathname.replace(/v\d+$/,"");
    }
    if(u.hostname==="doi.org") u.pathname=u.pathname.toLowerCase();
    if(src.format==="rss") u.pathname=u.pathname.replace(/\/$/,"");
    return u.href;
  } catch { return null; }
}
function tag(body:string,key:string):string {
  return body.match(new RegExp("<"+key+"(?:\\s[^>]*)?>([\\s\\S]*?)<\\/"+key+"\\s*>","i"))?.[1]??"";
}
function asDate(raw:unknown,now:number):string|null {
  if(typeof raw!=="string")return null;
  const t=Date.parse(raw);
  return Number.isFinite(t)&&t<=now&&t>=now-AGE?new Date(t).toISOString():null;
}
// Topic tags are conservative title signals, not inferred research affiliations or
// subject labels supplied by a multidisciplinary search index. Keep provider-specific
// defaults only where the source itself is dedicated to that subject.
const topicSignals: readonly [RegExp, readonly string[]][] = [
  [/\b(materials?(?:\s+science)?|polymer\w*|coordination compounds?|metal.organic frameworks?|nanomaterials?|nanocomposites?|composites?|catalys\w*|electrochem\w*|spectroscop\w*|molecul\w*|chemical|chemistry|crystall\w*)\b/i, ["Materials science","Chemistry"]],
  [/\b(sensors?|semiconductors?|microchip\w*|robot\w*|manufacturing|structural engineering|mechanical engineering|electrical engineering|embedded systems?)\b/i, ["Engineering"]],
  [/\b(clinical|patient\w*|therap\w*|oncolog\w*|cancer|cardio\w*|diabetes|hospital\w*|surgery|surgeon\w*|diagnos\w*|pharmac\w*|medicine|medical|immuniz\w*|vaccin\w*|randomi[sz]ed trial)\b/i, ["Medicine","Health"]],
  [/\b(genom\w*|genetic\w*|biolog\w*|cellular|proteom\w*|microbiom\w*|biodiversity|evolutionary|biotechnolog\w*|organism\w*|microbial|enzyme\w*|transcriptom\w*)\b/i, ["Biology","Life sciences"]],
  [/\b(artificial intelligence|AI|machine learning|deep learning|neural networks?|language models?|LLMs?|generative models?|transformer models?|computer vision|reinforcement learning)\b/i, ["AI","Computer science","Machine learning"]],
  [/\b(computer science|computing|algorithm\w*|software|databases?|distributed systems?|programming|data structures?)\b/i, ["Computer science"]],
  [/\b(cybersecurity|cyber security|malware|ransomware|cryptograph\w*|network security|intrusion detection|privacy preserving|privacy-preserving)\b/i, ["Cybersecurity","Computer science"]],
  [/\b(economics?|econometric\w*|macroeconomic\w*|microeconomic\w*|labou?r markets?|monetary policy|inflation|economic growth)\b/i, ["Economics"]],
  [/\b(quantum|particle physics|astrophys\w*|cosmolog\w*|gravitational|optical physics|relativity|thermodynamic\w*|physics)\b/i, ["Physics"]],
  [/\b(mathematics?|topolog\w*|algebra\w*|number theory|differential equations?|theorem\w*|statistical inference|bayesian|probability theory)\b/i, ["Mathematics","Statistics"]],
  [/\b(climate|global warming|greenhouse gases?|carbon emissions?|carbon dioxide|CO2|renewable energy|decarboni[sz]\w*|sustainab\w*|environmental science)\b/i, ["Climate","Environmental science"]],
  [/\b(education|teaching|pedagog\w*|curriculum|learning outcomes?|classroom\w*|higher education|students?)\b/i, ["Education"]],
  [/\b(agricultur\w*|crop\w*|soil science|agronom\w*|irrigation|farm\w*|food security)\b/i, ["Agriculture"]],
  [/\b(startups?|entrepreneur\w*|spinouts?|venture capital|innovation ecosystem)\b/i, ["Startups","Entrepreneurship"]],
  [/\b(research integrity|retraction\w*|citation audit|publication ethics|scientific misconduct)\b/i, ["Research integrity"]],
];
function storyTopics(src:Source,title:string):string[]{
  const broad=src.format==="epmc"||["mit-research","nsf-news","ugm-news","nus-news"].includes(src.id);
  const tags=new Set<string>(broad?["Research"]:src.topics);
  for(const [signal,labels] of topicSignals)if(signal.test(title))for(const label of labels)tags.add(label);
  return [...tags].slice(0,12);
}
function draft(src:Source,titleRaw:unknown,urlRaw:unknown,dateRaw:unknown,now:number,preprint=!!src.preprint):StoryCandidate|null{
  const title=plain(titleRaw),url=canonical(urlRaw,src),publishedAt=asDate(plain(dateRaw),now);
  if(!title||title.length>450||!url||!publishedAt||src.researchFilter&&!researchWords.test(title))return null;
  const pre=preprint?"This is a preprint record, not confirmation of peer review. ":"";
  const record=src.format==="grants"?"A recently posted research-related opportunity from Grants.gov. Check eligibility and current deadlines with the sponsoring agency.":src.format==="epmc"?"A recent literature record from the Europe PMC search.":src.preprint?"A recently announced arXiv preprint.": "A recent item listed by the original source.";
  return {sourceId:src.id,source:src.name,title,url,region:src.region,category:src.category,
    topics:storyTopics(src,title),publishedAt,intro:pre+record+" Open the source to assess its relevance to your research.",
    points:[ "Check the original item's publication date and read the source in context.",preprint?"Check the version and publisher record before relying on the findings.":"Check the scope, eligibility or evidence described by the original source."],
    action:"Read original source",cover:src.cover};
}
function parseRss(raw:string,src:Source,now:number):StoryCandidate[]{
  // RSS 2.0 only. Reject DTDs and malformed/unrecognisable responses.
  if(!/<rss\b/i.test(raw)||!/<\/rss\s*>/i.test(raw)||/<!DOCTYPE|<!ENTITY/i.test(raw))throw Error("Unexpected RSS format");
  const items=raw.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item\s*>/gi);
  const out:StoryCandidate[]=[];
  for(const item of items){
    const v=draft(src,tag(item[1],"title"),tag(item[1],"link"),tag(item[1],"pubDate"),now);
    if(v){
      // NSF's official feed is public government text except specifically identified
      // third-party copyrighted materials. No publisher descriptions or abstracts.
      const summary=src.governmentSummary?plain(tag(item[1],"description")):"";
      if(summary&&!/copyright|©|all rights reserved/i.test(summary))v.evidence=summary.slice(0,1000);
      out.push(v);
    }
    if(out.length>=MAX_RESULTS*3)break;
  }
  return out.sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)).slice(0,MAX_RESULTS);
}
function parseEpmc(raw:string,src:Source,now:number):StoryCandidate[]{
  const data=JSON.parse(raw) as {resultList?:{result?:unknown[]}};
  if(!Array.isArray(data.resultList?.result))throw Error("Unexpected Europe PMC format");
  const out:StoryCandidate[]=[];
  for(const item of data.resultList.result.slice(0,40)){
    if(!item||typeof item!=="object")continue;
    const r=item as Record<string,unknown>;
    const doi=typeof r.doi==="string"&&/^10\.\d{4,9}\/[^\s?#]+$/i.test(r.doi)?r.doi:null;
    const record=typeof r.source==="string"&&/^[A-Z]{2,8}$/.test(r.source)&&typeof r.id==="string"&&/^[\w.-]+$/.test(r.id)?r.source+"/"+r.id:null;
    const url=doi?"https://doi.org/"+doi:record?"https://europepmc.org/article/"+record:"";
    const isPreprint=r.source==="PPR"||plain(r.pubType).toLowerCase().includes("preprint");
    const v=draft(src,r.title,url,r.firstPublicationDate,now,isPreprint);
    if(v){
      const facts=[plain(r.journalTitle)&&"Journal: "+plain(r.journalTitle),plain(r.pubType)&&"Publication type: "+plain(r.pubType)].filter(Boolean);
      if(facts.length)v.evidence=facts.join(". ").slice(0,1000);
      out.push(v);
    }
  }
  return out.sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)).slice(0,MAX_RESULTS);
}
function usaDate(raw:unknown):string|null {
  if(typeof raw!=="string")return null;
  const m=raw.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if(!m)return null;
  const iso=m[3]+"-"+m[1]+"-"+m[2],d=new Date(iso+"T00:00:00Z");
  return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===iso?iso:null;
}
function parseGrants(raw:string,src:Source,now:number):StoryCandidate[]{
  const data=JSON.parse(raw) as {errorcode?:number;data?:{oppHits?:unknown[]}};
  if(data.errorcode!==0||!Array.isArray(data.data?.oppHits))throw Error("Unexpected Grants.gov format");
  const out:StoryCandidate[]=[];
  for(const item of data.data.oppHits.slice(0,40)){
    if(!item||typeof item!=="object")continue;
    const r=item as Record<string,unknown>;
    if(r.oppStatus!=="posted"||typeof r.id!=="string"||!/^\d{1,15}$/.test(r.id))continue;
    const opened=usaDate(r.openDate),closed=usaDate(r.closeDate);
    if(!opened||(closed&&closed<new Date(now).toISOString().slice(0,10)))continue;
    const v=draft(src,r.title,"https://www.grants.gov/search-results-detail/"+r.id,opened,now);
    if(v){
      const facts=["Posted: "+opened,plain(r.number)&&"Opportunity number: "+plain(r.number),plain(r.agencyName||r.agencyCode)&&"Agency: "+plain(r.agencyName||r.agencyCode),closed&&"Listed closing date: "+closed].filter(Boolean);
      v.evidence=facts.join(". ").slice(0,1000);
      v.points=["Review the original solicitation for eligibility, terms and the latest deadline.", "Contact your institutional research office before preparing an application."];
      v.action="Check official opportunity";out.push(v);
    }
  }
  return out.sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)).slice(0,MAX_RESULTS);
}
function crossrefDate(v:unknown):string|null{
  if(!v||typeof v!=="object")return null;
  const parts=(v as Record<string,unknown>)["date-parts"];
  if(!Array.isArray(parts)||!Array.isArray(parts[0])||parts[0].length!==3||!parts[0].every(Number.isInteger))return null;
  const [y,m,d]=parts[0] as number[];
  const iso=String(y).padStart(4,"0")+"-"+String(m).padStart(2,"0")+"-"+String(d).padStart(2,"0");
  const dt=new Date(iso+"T00:00:00Z");
  return Number.isFinite(dt.getTime())&&dt.toISOString().slice(0,10)===iso?iso:null;
}
function validDoi(v:unknown):v is string {
  return typeof v==="string"&&/^10\.\d{4,9}\/[^\s?#]+$/i.test(v)&&!/^10\.5555\//i.test(v);
}
function parseCrossref(raw:string,src:Source,now:number):StoryCandidate[]{
  const data=JSON.parse(raw) as {status?:string;message?:{items?:unknown[]}};
  if(data.status!=="ok"||!Array.isArray(data.message?.items))throw Error("Unexpected Crossref format");
  const out:StoryCandidate[]=[];
  for(const item of data.message.items.slice(0,30)){
    if(!item||typeof item!=="object")continue;
    const r=item as Record<string,unknown>,doi=r.DOI,noticeDate=crossrefDate(r.published);
    if(!validDoi(doi)||!noticeDate||!Array.isArray(r["update-to"]))continue;
    const linked=(r["update-to"] as unknown[]).map(x=>x&&typeof x==="object"?x as Record<string,unknown>:null).find(x=>x&&x.type==="retraction"&&validDoi(x.DOI)&&x.DOI.toLowerCase()!==doi.toLowerCase()&&crossrefDate(x.updated)!==null);
    if(!linked||!crossrefDate(linked.updated)||!asDate(crossrefDate(linked.updated),now))continue;
    const journal=Array.isArray(r["container-title"])?plain(r["container-title"][0]):"";
    const v=draft(src,"Retraction notice metadata"+(journal?" — "+journal:""),"https://doi.org/"+doi,noticeDate,now);
    if(!v)continue;
    if(linked.source==="retraction-watch")v.source="Crossref / Retraction Watch";
    v.intro="Crossref metadata links this notice to a retraction update. Verify the original publisher record before using the information; the metadata alone does not establish a reason or misconduct.";
    v.points=["Open the notice DOI and check its relationship to the affected work.","Check the current publisher record and context before making a research decision."];
    v.action="Verify original notice";
    v.evidence=("Notice DOI: "+doi+". Linked DOI: "+linked.DOI+". Metadata update type: retraction. Update date: "+crossrefDate(linked.updated)+". Source: "+(linked.source==="retraction-watch"?"Retraction Watch":"Crossref publisher metadata")).slice(0,1000);
    out.push(v);
  }
  return out.sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)).slice(0,MAX_RESULTS);
}
async function limitedBody(r:Response,mathFeed=false):Promise<string>{
  if(!mathFeed&&Number(r.headers.get("content-length")??0)>MAX_BYTES){await r.body?.cancel();throw Error("Source size limit");}
  const reader=r.body?.getReader();
  if(!reader)throw Error("Empty source response");
  const decoder=new TextDecoder(); let size=0,raw="";
  try{
    for(;;){
      const {value,done}=await reader.read();if(done)break;
      // Some daily mathematics feeds exceed 2 MB. Read a bounded sample of
      // complete RSS items without retaining descriptions or increasing the cap.
      if(mathFeed){
        raw+=decoder.decode(value.subarray(0,MAX_BYTES-size),{stream:true});
        size+=value.byteLength;
        if(size>=MAX_BYTES){
          await reader.cancel();
          const end=raw.lastIndexOf("</item>");
          if(end<0||!/<channel\b/i.test(raw)||/<!DOCTYPE|<!ENTITY/i.test(raw))throw Error("Source size limit");
          return raw.slice(0,end+7)+"</channel></rss>";
        }
        continue;
      }
      size+=value.byteLength;
      if(size>MAX_BYTES){await reader.cancel();throw Error("Source size limit");}
      raw+=decoder.decode(value,{stream:true});
    }
    return raw+decoder.decode();
  }finally{reader.releaseLock();}
}
async function fetchSource(src:Source,fetcher:typeof fetch,now:number){
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),12_000);
  let url=src.url;
  if(src.format==="epmc"){
    const start=new Date(now-AGE).toISOString().slice(0,10),end=new Date(now).toISOString().slice(0,10);
    const q=new URLSearchParams({query:`(${src.query}) AND FIRST_PDATE:[${start} TO ${end}] sort_date:y`,format:"json",resultType:"lite",pageSize:"24"});
    url+="?"+q;
  }
  if(src.format==="crossref"){
    const start=new Date(now-AGE).toISOString().slice(0,10),end=new Date(now).toISOString().slice(0,10);
    const q=new URLSearchParams({filter:`update-type:retraction,from-pub-date:${start},until-pub-date:${end}`,rows:"10",sort:"published",order:"desc",select:"DOI,published,update-to,container-title"});
    url+="?"+q;
  }
  try{
    // Search POST is the official public read-only search endpoint, not an application.
    const grants=src.format==="grants";
    const r=await fetcher(url,{method:grants?"POST":"GET",redirect:"manual",signal:ctl.signal,
      headers:{Accept:src.format==="rss"?"application/rss+xml,application/xml,text/xml":"application/json","User-Agent":"ScholarVault Research Stories/1.0",...(grants?{"Content-Type":"application/json"}:{})},
      ...(grants?{body:JSON.stringify({keyword:"research",oppStatuses:"posted",rows:24,sortBy:"openDate|desc"})}:{})});
    if(!r.ok){await r.body?.cancel();throw Error("HTTP "+r.status);}
    if(!r.headers.get("content-type")?.toLowerCase().includes(src.format==="rss"?"xml":"json")){
      await r.body?.cancel();throw Error("Unexpected source content type");
    }
    const raw=await limitedBody(r,src.id==="arxiv-math");
    const candidates=src.format==="epmc"?parseEpmc(raw,src,now):src.format==="grants"?parseGrants(raw,src,now):src.format==="crossref"?parseCrossref(raw,src,now):parseRss(raw,src,now);
    return {candidates,health:{sourceId:src.id,status:"ok",checkedAt:new Date(now).toISOString(),count:candidates.length} as StorySourceHealth};
  }catch(e){
    return {candidates:[],health:{sourceId:src.id,status:"error",checkedAt:new Date(now).toISOString(),count:0,error:ctl.signal.aborted?"Source timed out":e instanceof Error?e.message.slice(0,150):"Source unavailable"} as StorySourceHealth};
  }finally{clearTimeout(timer);}
}
export async function discoverStories(enabledSourceIds?:string[],fetcher:typeof fetch=fetch):Promise<{candidates:StoryCandidate[];health:StorySourceHealth[]}>{
  const chosen=STORY_SOURCES.filter(s=>enabledSourceIds===undefined||enabledSourceIds.includes(s.id));
  const now=Date.now(),candidates:StoryCandidate[]=[],health:StorySourceHealth[]=[],seen=new Set<string>();
  // Four parallel requests remain below Workers' six pending connections limit.
  for(let i=0;i<chosen.length;i+=4){
    const batch=await Promise.all(chosen.slice(i,i+4).map(s=>fetchSource(s,fetcher,now)));
    for(const result of batch){
      health.push(result.health);
      for(const candidate of result.candidates){
        if(seen.has(candidate.url))continue;seen.add(candidate.url);candidates.push(candidate);
      }
    }
  }
  return {candidates:candidates.sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt)),health};
}
