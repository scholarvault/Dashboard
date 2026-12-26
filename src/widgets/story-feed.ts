import {useQuery} from "@tanstack/react-query";
import {useDemo} from "@/app/demo";
import {useAccountScope,useTokenGetter} from "@/app/api";
import type {Story} from "./story-edition";
import {canonicalRegion,validRegion} from "./story-ranking";

const STORY_COVERS=new Set(["campus","code","compute","lab","library","models","research","venture"]);
export type StoryEdition = {stories:Story[];kind:"published"|"curated";updatedAt:string|null};

export function parseEdition(raw:unknown): Story[] {
  if (!Array.isArray(raw) || raw.length>200) throw Error("Expected up to 200 stories.");
  const ids=new Set<string>();
  const short=(s:unknown)=>typeof s==="string" && !!s.trim() && s.length<=3200;
  return raw.map((s,i)=>{
    if(!s || ![s.id,s.category,s.region,s.title,s.source,s.url,s.cover,s.intro,s.action].every(short)
       || !/^[a-z0-9-]{1,72}$/.test(s.id) || ids.has(s.id)
       || !STORY_COVERS.has(s.cover) || ["For you","Saved"].includes(s.category)
       || !validRegion(s.region)
       || !Array.isArray(s.points) || !s.points.length || s.points.length>12 || !s.points.every(short)
       || !Array.isArray(s.topics) || s.topics.length>30 || !s.topics.every(short)
       || (s.date!==undefined && s.date!==null && !short(s.date))
       || (s.publishedAt!==undefined && s.publishedAt!==null && (typeof s.publishedAt!=="string" || !Number.isFinite(Date.parse(s.publishedAt))))
       || (s.page!==undefined && s.page!==null && !["cite","venue","ask","studio","cv","polish","map","integrity","numbers"].includes(s.page))
       || !(/^\/research\/(?:cite|venue|ask|studio|cv|polish|map|integrity|numbers)$/.test(s.url) || /^https:\/\/[^\s/]+(?:\/|$)/i.test(s.url)))
      throw Error("Check the fields, cover and unique ID of story "+(i+1)+".");
    ids.add(s.id);
    return {...s,region:canonicalRegion(s.region),date:s.date??undefined,publishedAt:s.publishedAt??undefined,page:s.page??undefined} as Story;
  });
}
/** A malformed published row must not discard an otherwise valid edition. */
export function parsePublishedEdition(raw:unknown):Story[]{
  if(!Array.isArray(raw))throw Error("Expected a published edition");
  const valid=new Map<string,Story>();
  for(const record of raw.slice(0,200)){
    try{const [story]=parseEdition([record]);if(!valid.has(story.id))valid.set(story.id,story);}
    catch{/* Invalid row is deliberately not shown. */}
  }
  return [...valid.values()];
}
export async function fetchStoryEdition(signal:AbortSignal, token:string|null, published:boolean):Promise<StoryEdition>{
  if(published)try {
    const r=await fetch("/api/research/stories/feed",{signal,cache:"no-store",credentials:"omit",headers:token?{Authorization:"Bearer "+token}:{}});
    if(!r.ok)throw Error("Published edition unavailable");
    const feed=await r.json();
    const items=parsePublishedEdition(feed.stories);
    if(items.length)return {stories:items,kind:"published",updatedAt:typeof feed.updatedAt==="string"&&Number.isFinite(Date.parse(feed.updatedAt))?feed.updatedAt:null};
  } catch(e) {if(signal.aborted)throw e;}
  try{
    const r=await fetch("/stories/edition.json",{signal,cache:"no-store",credentials:"omit"});
    if(!r.ok)throw Error("Curated edition unavailable");
    return {stories:parseEdition(await r.json()),kind:"curated",updatedAt:null};
  }catch(e){if(signal.aborted)throw e;return {stories:[],kind:"curated",updatedAt:null};}
}
export function useEdition(){
  const [demo]=useDemo();
  const account=useAccountScope(),getToken=useTokenGetter();
  return useQuery({
    queryKey:["editorial-edition",demo?"demo":account],
    queryFn:async({signal}):Promise<StoryEdition>=>{
      const allowPublished=!demo&&account!=="signed-out";
      const token=allowPublished?await getToken().catch(()=>null):null;
      return fetchStoryEdition(signal,token,allowPublished&&(account==="local"||!!token));
    },
    refetchInterval:30*60*1000,staleTime:5*60*1000,retry:1,
  });
}
