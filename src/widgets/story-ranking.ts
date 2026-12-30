import {countryOption} from "../app/countries";
import type {Story} from "./story-edition";

const GROUPS: Record<string,string[]> = {
  Asia: "AF AM AZ BH BD BT BN KH CN GE HK IN ID IR IQ IL JP JO KZ KW KG LA LB MO MY MV MN MM NP KP OM PK PS PH QA SA SG KR LK SY TW TJ TH TL TR TM AE UZ VN YE".split(" "),
  Europe: "AL AD AT BY BE BA BG HR CY CZ DK EE FI FR DE GR HU IS IE IT XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SE CH UA GB VA".split(" "),
  "North America": "CA US MX".split(" "),
  "Latin America": "AR BO BR CL CO CR CU DO EC GT HN HT JM NI PA PY PE SV UY VE".split(" "),
  Africa: "DZ AO BJ BW BF BI CM CV CF TD KM CG CD DJ EG GQ ER SZ ET GA GM GH GN GW CI KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW".split(" "),
  Oceania: "AU NZ FJ PG SB VU WS TO KI NR FM MH PW TV".split(" "),
};
export const STORY_REGIONS = ["Profile","Global","India","United States","Asia","Indonesia"] as const;
const broader = Object.keys(GROUPS);
export const canonicalRegion = (region: string): string => {
  if (region === "Global" || region === "Profile" || broader.includes(region)) return region;
  return countryOption(region)?.label ?? region;
};
export function validRegion(region: unknown): region is string {
  return typeof region === "string" && (region === "Global" || broader.includes(region) || countryOption(region) !== null);
}
const regionalGroup = (region: string) => {
  if (broader.includes(region)) return region;
  const code = countryOption(region)?.value;
  return code ? Object.keys(GROUPS).find(group=>GROUPS[group].includes(code)) : undefined;
};
export function editionCountry(region: string, profileCountry?: string): string {
  const value=region==="Profile" ? (profileCountry ?? "Global") : region;
  return validRegion(value) ? canonicalRegion(value) : "Global";
}
export function regionAffinity(storyRegion: string, edition: string): "local"|"regional"|"global"|"other" {
  const a=canonicalRegion(storyRegion), b=canonicalRegion(edition);
  if(a==="Global") return "global";
  if(b==="Global") return "other";
  if(a===b) return "local";
  const ag=regionalGroup(a), bg=regionalGroup(b);
  return ag && ag===bg ? "regional" : "other";
}
const aliases = (v:string) => v.toLowerCase().normalize("NFKC")
  .replace(/\b(?:biologist|biologists|biological sciences?|biotechnology|biotech|life sciences?)\b/g,"biology")
  .replace(/\b(?:physicist|physicists)\b/g,"physics")
  .replace(/\b(?:chemist|chemists|chemical sciences?)\b/g,"chemistry")
  .replace(/\b(?:clinician|clinicians|medical sciences?|medical research)\b/g,"medicine");
const words=(v:string)=>aliases(v).match(/[\p{L}\p{N}]+/gu)??[];
function overlaps(a:string,b:string): boolean {
  const aa=words(a),bb=words(b);
  if(!aa.length||!bb.length)return false;
  const includes=(long:string[],short:string[])=>long.some((_,i)=>short.every((v,j)=>long[i+j]===v));
  return includes(aa,bb) || includes(bb,aa);
}
export const topicMatch = (story:Story, areas:string[]) => story.topics.find(topic=>areas.some(area=>overlaps(area,topic)));
export type Ranking = {country:string; fields:string[]; followed:string[]; interests:string[]; read:string[]; hidden:string[]; now?:number};
export function storyScore(s:Story, options:Ranking) {
  const affinity=regionAffinity(s.region,options.country);
  const regional=affinity==="local"?13:affinity==="regional"?8:affinity==="global"?5:1;
  const timestamp=Date.parse(s.publishedAt ?? s.date ?? "");
  // A piece needs a parseable date to receive any age bonus. Old curated
  // guides without dates remain useful, but aren't treated as freshly published.
  const age=Number.isFinite(timestamp)?((options.now??Date.now())-timestamp)/86400000:Infinity;
  const recent=age>=-0.5?Math.max(0,10-Math.max(0,age)*.5):0;
  return regional+recent+(topicMatch(s,options.followed)?28:0)+(topicMatch(s,options.fields)?24:0)+(options.interests.includes(s.category)?20:0)-(options.read.includes(s.id)?90:0);
}
/** All valid regions remain discoverable. Interleave a relevant local,
 * neighbouring-region and global story in the top three when available. */
export function rankStories(stories:Story[],options:Ranking):Story[] {
  const ordered=stories.filter(s=>!options.hidden.includes(s.id)).sort((a,b)=>storyScore(b,options)-storyScore(a,options)||a.id.localeCompare(b.id));
  const results:Story[]=[];
  const take=(condition:(s:Story)=>boolean)=>{
    const i=ordered.findIndex(s=>!options.read.includes(s.id)&&condition(s));
    if(i>=0)results.push(...ordered.splice(i,1));
  };
  const relevant=(s:Story)=>Boolean(topicMatch(s,options.fields)||topicMatch(s,options.followed)||options.interests.includes(s.category));
  const hasRelevant=ordered.some(s=>!options.read.includes(s.id)&&relevant(s));
  if(hasRelevant){
    // Do not let an irrelevant local story displace a strong subject match.
    take(s=>relevant(s));
    take(s=>relevant(s)&&!results.some(r=>regionAffinity(r.region,options.country)===regionAffinity(s.region,options.country)));
    take(s=>relevant(s));
  }
  if(options.country!=="Global" && results.length<3) {
    for(const affinity of ["local","regional","global"] as const){
      if(results.length>=3)break;
      if(!results.some(s=>regionAffinity(s.region,options.country)===affinity))take(s=>regionAffinity(s.region,options.country)===affinity);
    }
  } else if(results.length<3) {
    // No artificial country priority in the global edition; seek category
    // variety among the strongest unread matches.
    if(results.length<3)take(()=>true);
    if(results.length<3)take(s=>s.category!==results[0]?.category);
    if(results.length<3)take(s=>!results.some(r=>r.category===s.category));
  }
  return [...results,...ordered];
}
/** The daily set is a reading allowance (not an artificial news deadline). */
export function dailyStories(edition:Story[],read:string[],completed:string[]):Story[] {
  const limit=Math.max(0,3-new Set(completed).size);
  const picked:Story[]=[];
  const seen=new Set<string>();
  const deferred:Story[]=[];
  for(const s of edition){
    if(picked.length===limit)break;
    if(read.includes(s.id)||completed.includes(s.id))continue;
    const title=s.title.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
    const key=title.length>=36?s.category+":"+title:s.id;
    if(seen.has(key))continue;
    seen.add(key);
    if(picked.filter(p=>p.source===s.source&&p.category===s.category).length>=2)deferred.push(s);
    else picked.push(s);
  }
  return [...picked,...deferred].slice(0,limit);
}
export function mergeStoryCollections(...groups:Story[][]):Story[] {
  const unique=new Map<string,Story>();
  for(const group of groups)for(const story of group)if(!unique.has(story.id))unique.set(story.id,story);
  return [...unique.values()];
}
