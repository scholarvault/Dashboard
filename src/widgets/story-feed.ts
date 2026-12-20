import {useQuery} from "@tanstack/react-query";
import {stories, type Story} from "./story-edition";

export function parseEdition(raw:unknown): Story[] {
  if (!Array.isArray(raw) || raw.length>60) throw Error("Expected up to 60 stories.");
  const ids=new Set(stories.map(s=>s.id));
  const short=(s:unknown)=>typeof s==="string" && !!s.trim() && s.length<=1200;
  return raw.map((s,i)=>{
    if(!s || ![s.id,s.category,s.region,s.title,s.source,s.url,s.cover,s.intro,s.action].every(short)
       || !/^[a-z0-9-]{1,72}$/.test(s.id) || ids.has(s.id)
       || !stories.some(b=>b.cover===s.cover) || ["For you","Saved"].includes(s.category)
       || !["Global","India","United States"].includes(s.region)
       || !Array.isArray(s.points) || !s.points.length || !s.points.every(short)
       || !Array.isArray(s.topics) || !s.topics.every(short)
       || (s.date!==undefined && !short(s.date))
       || (s.page!==undefined && !["cite","venue","ask","studio","cv","polish","map","integrity","numbers"].includes(s.page))
       || !(s.url==="/research/cite" || /^https:\/\/[^\s/]+\//i.test(s.url)))
      throw Error("Check the fields, cover and unique ID of story "+(i+1)+".");
    ids.add(s.id);
    return s as Story;
  });
}

export function useEdition(){
  return useQuery({
    queryKey:["editorial-edition"],
    queryFn:async({signal})=>{
      const r=await fetch("/stories/edition.json",{signal,cache:"no-store",credentials:"omit"});
      if(!r.ok)throw Error("Edition unavailable");
      return parseEdition(await r.json());
    },
    refetchInterval:30*60*1000,staleTime:5*60*1000,retry:1,
  });
}
