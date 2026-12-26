import {useEffect,useRef,useSyncExternalStore} from "react";
import {useAccountScope,useMe,useTokenGetter} from "@/app/api";
import {useDemo} from "@/app/demo";
import {canonicalRegion,validRegion} from "./story-ranking";

export type StoryPreferences = {region:string;read:string[];saved:string[];hidden:string[];interests:string[];followed:string[];briefing:{day:string;ids:string[]}};
type ArrayField = "read"|"saved"|"hidden"|"interests"|"followed";
type Operation = {field:"region";op:"set";value:string}|{field:ArrayField;op:"add"|"remove";value:string}|{field:"briefing";op:"add";day:string;value:string};
type Reply = {preferences:StoryPreferences;initialized:boolean};
const fields:ArrayField[]=["read","saved","hidden","interests","followed"];
const names={region:"story-region",read:"story-read",saved:"story-saved",hidden:"story-hidden",interests:"story-interests",followed:"followed-topics",briefing:"briefing-read"} as const;
const localEvent="sv:local-choice";
const syncEvent="sv:story-sync";
const fallback=new Map<string,string>();
function getRaw(key:string){try{return fallback.get(key)??localStorage.getItem(key)}catch{return fallback.get(key)??null}}
function putRaw(key:string,value:unknown){const raw=JSON.stringify(value);try{localStorage.setItem(key,raw);fallback.delete(key)}catch{fallback.set(key,raw)}}
function readJson(key:string):unknown{try{return JSON.parse(getRaw(key)??"null")}catch{return null}}
const localKey=(scope:string,field:keyof StoryPreferences)=>"sv:local:"+scope+":"+names[field];
const syncKey=(scope:string)=>"sv:story-sync:v1:"+scope;
export function localDay(date=new Date()):string {
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
}
function dayValue(value:unknown):string {
  if(typeof value!=="string"||!value)return "";
  if(/^\d{4}-\d{2}-\d{2}$/.test(value))return Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value?value:"";
  const legacy=new Date(value);
  return Number.isFinite(legacy.getTime())?localDay(legacy):"";
}
const list=(v:unknown,field:ArrayField):string[]=>Array.isArray(v)?[...new Set(v.filter((x):x is string=>typeof x==="string" && !!x.trim() && (["read","saved","hidden"].includes(field)?/^[a-z0-9-]{1,72}$/.test(x):x.length<=120)).map(s=>s.trim()))].slice(-(["interests","followed"].includes(field)?200:2000)):[];
export function cleanStoryPreferences(input:unknown):StoryPreferences {
  const obj=input&&typeof input==="object"?input as Partial<StoryPreferences>:{};
  const region=obj.region==="Profile"||validRegion(obj.region)?canonicalRegion(obj.region):"Profile";
  return {region,read:list(obj.read,"read"),saved:list(obj.saved,"saved"),hidden:list(obj.hidden,"hidden"),interests:list(obj.interests,"interests"),followed:list(obj.followed,"followed"),briefing:{day:dayValue(obj.briefing?.day),ids:list(obj.briefing?.ids,"read").slice(0,3)}};
}
function readLocal(scope:string):StoryPreferences {
  return cleanStoryPreferences(Object.fromEntries(Object.keys(names).map(field=>[field,readJson(localKey(scope,field as keyof StoryPreferences))])));
}
function writeLocal(scope:string,next:StoryPreferences){
  for(const field of Object.keys(names) as (keyof StoryPreferences)[]){
    const key=localKey(scope,field);
    if(JSON.stringify(readJson(key))!==JSON.stringify(next[field]))putRaw(key,next[field]);
  }
  window.dispatchEvent(new Event(localEvent));
}
export function preferenceOperations(before:StoryPreferences,after:StoryPreferences):Operation[]{
  const ops:Operation[]=[];
  if(before.region!==after.region)ops.push({field:"region",op:"set",value:after.region});
  for(const field of fields){
    for(const value of before[field])if(!after[field].includes(value))ops.push({field,op:"remove",value});
    for(const value of after[field])if(!before[field].includes(value))ops.push({field,op:"add",value});
  }
  if(after.briefing.day && after.briefing.day>=before.briefing.day)for(const value of after.briefing.ids){
    if(before.briefing.day!==after.briefing.day||!before.briefing.ids.includes(value))ops.push({field:"briefing",op:"add",day:after.briefing.day,value});
  }
  return ops;
}
export function applyPreferenceOperations(base:StoryPreferences,ops:Operation[]):StoryPreferences{
  const result=cleanStoryPreferences(base);
  for(const op of ops){
    if(op.field==="region")result.region=op.value;
    else if(op.field==="briefing"){
      if(op.day<result.briefing.day)continue;
      if(op.day>result.briefing.day)result.briefing={day:op.day,ids:[]};
      if(!result.briefing.ids.includes(op.value)&&result.briefing.ids.length<3)result.briefing.ids.push(op.value);
    } else if(op.op==="add"){if(!result[op.field].includes(op.value))result[op.field].push(op.value);}
    else result[op.field]=result[op.field].filter(s=>s!==op.value);
  }
  return cleanStoryPreferences(result);
}
type SyncState={last:StoryPreferences;pending:Operation[];migrated:boolean};
type Status="local"|"syncing"|"synced"|"unavailable";
type Session={scope:string;refs:number;token:()=>Promise<string|null>;state:SyncState;status:Status;running:boolean;again:boolean;disposed:boolean;blocked:boolean;controller:AbortController;timer:number;capture:()=>void;refresh:()=>void};
const sessions=new Map<string,Session>();
function loadState(scope:string):SyncState {
  const cached=readJson(syncKey(scope)) as Partial<SyncState>|null;
  const current=readLocal(scope);
  const last=cached?.last?cleanStoryPreferences(cached.last):current;
  return {last:current,pending:[...(Array.isArray(cached?.pending)?cached.pending:[]),...preferenceOperations(last,current)],migrated:cached?.migrated===true};
}
function persist(s:Session){putRaw(syncKey(s.scope),s.state)}
function status(s:Session,value:Status){s.status=value;window.dispatchEvent(new Event(syncEvent))}
function capture(s:Session){
  if(s.disposed)return;
  const now=readLocal(s.scope);
  const ops=preferenceOperations(s.state.last,now);
  s.state.last=now;
  if(ops.length){s.state.pending.push(...ops);persist(s);s.refresh();}
}
async function request(s:Session,method:"GET"|"PATCH",body?:unknown):Promise<Reply>{
  const token=await s.token();
  if(s.disposed||s.controller.signal.aborted)throw Error("Account changed.");
  const response=await fetch("/api/me/story-preferences",{method,headers:{...(token?{Authorization:"Bearer "+token}:{}),...(body?{"Content-Type":"application/json"}:{})},body:body?JSON.stringify(body):undefined,cache:"no-store",signal:s.controller.signal});
  if(response.status===403){s.blocked=true;throw Error("Account sync not allowed.");}
  if(!response.ok)throw Error("Reading preferences unavailable.");
  const raw=await response.json();
  if(!raw?.preferences||typeof raw.initialized!=="boolean")throw Error("Unexpected reading preferences.");
  return {preferences:cleanStoryPreferences(raw.preferences),initialized:raw.initialized};
}
async function sync(s:Session){
  if(s.disposed||s.blocked)return;
  if(s.running){s.again=true;return;}
  s.running=true;s.again=false;status(s,"syncing");
  try{
    let remote=await request(s,"GET");
    if(s.disposed)return;
    if(!remote.initialized){
      // Account's first migration only. Later devices use the server state,
      // plus explicit offline edits; never revive an unsaved/hidden deletion.
      const current=readLocal(s.scope);
      const oldCount=s.state.pending.length;
      remote=await request(s,"PATCH",{initialize:current});
      if(s.disposed)return;
      // Run captured edits too: idempotent and safe if a concurrent device
      // initialized first (the server never overwrites an initialized account).
      if(!remote.initialized)throw Error("Preferences are not yet initialized.");
      if(oldCount&&JSON.stringify(remote.preferences)===JSON.stringify(current))s.state.pending.splice(0,oldCount);
    }
    s.state.migrated=true;
    persist(s);
    while(s.state.pending.length){
      const operations=s.state.pending.slice(0,100);
      remote=await request(s,"PATCH",{operations});
      if(s.disposed)return;
      s.state.pending.splice(0,operations.length);persist(s);
    }
    // Preserve edits made while a request was in flight, and mirror legacy
    // local keys so existing discovery widgets immediately see saved/followed.
    const now=applyPreferenceOperations(remote.preferences,s.state.pending);
    s.state.last=now;persist(s);writeLocal(s.scope,now);
    status(s,"synced");
  }catch{if(!s.disposed)status(s,s.blocked?"local":"unavailable");}
  finally{
    s.running=false;
    if(s.again&&!s.disposed&&s.status!=="unavailable")void sync(s);
  }
}
export function connectStoryPreferences(scope:string,token:()=>Promise<string|null>){
  let s=sessions.get(scope);
  if(s){s.refs++;return ()=>release(s!);}
  s={scope,refs:1,token,state:loadState(scope),status:"local",running:false,again:false,disposed:false,blocked:false,controller:new AbortController(),timer:0,capture:()=>{},refresh:()=>{}};
  const session=s;
  session.capture=()=>capture(session);
  session.refresh=()=>void sync(session);
  sessions.set(scope,session);
  window.addEventListener(localEvent,session.capture);window.addEventListener("storage",session.capture);
  window.addEventListener("online",session.refresh);window.addEventListener("focus",session.refresh);
  session.timer=window.setInterval(session.refresh,60000);
  session.refresh();
  return ()=>release(session);
}
function release(s:Session){
  if(--s.refs)return;
  s.disposed=true;s.controller.abort();window.clearInterval(s.timer);
  window.removeEventListener(localEvent,s.capture);window.removeEventListener("storage",s.capture);
  window.removeEventListener("online",s.refresh);window.removeEventListener("focus",s.refresh);
  sessions.delete(s.scope);
}
function subscribe(onChange:()=>void){
  for(const event of [localEvent,syncEvent,"storage"])window.addEventListener(event,onChange);
  return ()=>{for(const event of [localEvent,syncEvent,"storage"])window.removeEventListener(event,onChange)};
}
export function useStoryPreferences(){
  const [demo]=useDemo();
  const me=useMe(),account=useAccountScope(),getToken=useTokenGetter();
  const userId=me.data?.userId;
  const scope=demo?"demo":userId??"preview";
  // No network or preference imports for sample mode or unauthenticated previews.
  const canSync=!demo&&me.live&&!!userId&&account===userId;
  const active=useRef({scope,canSync,getToken});active.current={scope,canSync,getToken};
  useEffect(()=>canSync?connectStoryPreferences(scope,()=>{
    if(active.current.scope!==scope||!active.current.canSync)throw Error("Account changed.");
    return active.current.getToken();
  }):undefined,[scope,canSync]);
  const snapshot=useSyncExternalStore(subscribe,()=>JSON.stringify({preferences:readLocal(scope),status:canSync?sessions.get(scope)?.status??"local":"local"}));
  const parsed=JSON.parse(snapshot) as {preferences:StoryPreferences;status:Status};
  function set<K extends keyof StoryPreferences>(field:K,value:StoryPreferences[K] | ((existing:StoryPreferences[K])=>StoryPreferences[K])){
    const previous=readLocal(scope);
    const next=typeof value==="function"?(value as (v:StoryPreferences[K])=>StoryPreferences[K])(previous[field]):value;
    writeLocal(scope,cleanStoryPreferences({...previous,[field]:next}));
  }
  return {...parsed,set,canSync};
}
