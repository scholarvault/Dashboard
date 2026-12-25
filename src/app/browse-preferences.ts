import { useSyncExternalStore } from "react";
import { useAccountScope, useMe } from "./api";
import { useDemo } from "./demo";
import { countryOption } from "./countries";

/** Only categorical choices are stored. Search queries, documents, and row IDs never enter this store. */
export const DISCIPLINES = ["AI","Computer Science and IT","Engineering","Life Science","Medical","Materials and Nanotechnology","Energy and Renewables","Environmental Sciences","Green and Sustainability","Education","Business and Economics","Social Sciences and Humanities","Arts Culture and Languages"] as const;
export const CONFERENCE_VIEWS = ["events","explore","saved","checks"] as const;
export type ConferenceView = typeof CONFERENCE_VIEWS[number];
export const REVIEW_VIEWS = ["open","done"] as const;
export const ABSTRACT_STAGES = ["screen","review","decide","accepted"] as const;
export const EXPLORER_SOURCES = ["All","For you","ScholarVault"] as const;
export type ExplorerPreference = {field:string;mode:string;country:string;month:string;calls:string;source:string};
export const DEFAULT_EXPLORER:ExplorerPreference={field:"",mode:"",country:"",month:"",calls:"",source:"All"};
export function choice<T extends string>(value:unknown, allowed:readonly T[], fallback:T):T {
  return typeof value==="string" && allowed.includes(value as T) ? value as T : fallback;
}
export function cleanExplorer(value:unknown):ExplorerPreference{
  const obj=value && typeof value==="object" ? value as Record<string,unknown> : {};
  return {
    field:choice(obj.field,["",...DISCIPLINES],""),
    mode:choice(obj.mode,["","online","hybrid","in-person"],""),
    country:countryOption(obj.country)?.label??"",
    month:typeof obj.month==="string" && /^20\d{2}-(0[1-9]|1[0-2])$/.test(obj.month) ? obj.month : "",
    calls:choice(obj.calls,["","open","soon"],""),
    source:choice(obj.source,EXPLORER_SOURCES,"All")
  };
}
export type Sort = {key:string;dir:"asc"|"desc"} | null;
export function cleanSort(value:unknown, allowed:readonly string[], fallback:Sort):Sort{
  if(value===null)return null;
  if(value && typeof value==="object"){
    const v=value as Record<string,unknown>;
    if(typeof v.key==="string" && allowed.includes(v.key) && (v.dir==="asc"||v.dir==="desc")) return {key:v.key,dir:v.dir};
  }
  return fallback;
}
const event="sv:browse-preference";
const memory=new Map<string,string>();
function subscribe(fn:()=>void){
  window.addEventListener(event,fn);
  window.addEventListener("storage",fn);
  return ()=>{window.removeEventListener(event,fn);window.removeEventListener("storage",fn)};
}
export function useBrowseScope() {
  const account=useAccountScope();
  const me=useMe();
  const [demo]=useDemo();
  if(demo)return "demo";
  if(account==="local")return me.data?.userId ? "account:"+me.data.userId : "preview";
  return account==="signed-out" ? "preview" : "account:"+account;
}
export const preferenceKey=(scope:string,name:string)=>"sv:browse:v1:"+scope+":"+name;
export function readPreference<T>(scope:string,name:string,clean:(value:unknown)=>T):T{
  const key=preferenceKey(scope,name);
  try{
    const raw=memory.get(key)??(scope==="preview"?null:localStorage.getItem(key));
    return clean(raw===null||raw===undefined?undefined:JSON.parse(raw));
  }catch{return clean(undefined)}
}
export function writePreference<T>(scope:string,name:string,value:unknown,clean:(value:unknown)=>T){
  const key=preferenceKey(scope,name),raw=JSON.stringify(clean(value));
  if(scope==="preview")memory.set(key,raw);
  else try{localStorage.setItem(key,raw);memory.delete(key)}catch{memory.set(key,raw)}
  window.dispatchEvent(new Event(event));
}
export function clearPreference(scope:string,name:string){
  const key=preferenceKey(scope,name);
  memory.delete(key);
  try{if(scope!=="preview")localStorage.removeItem(key)}catch{}
  window.dispatchEvent(new Event(event));
}
export function useBrowsePreference<T>(scope:string,name:string,clean:(value:unknown)=>T){
  // Snapshot a primitive, so React's external-store contract holds for object preferences too.
  const raw=useSyncExternalStore(subscribe,()=>JSON.stringify(readPreference(scope,name,clean)));
  const value=JSON.parse(raw) as T;
  return [value,(next:T)=>writePreference(scope,name,next,clean),()=>clearPreference(scope,name)] as const;
}
