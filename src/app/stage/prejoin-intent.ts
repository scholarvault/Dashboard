import { useAccountScope, useMe } from "@/app/api";
import { withStageWorkspace } from "./return-workspace";

export type DeviceIntent={mic:boolean;camera:boolean};
type Handoff=DeviceIntent&{room:string;owner:string;nonce:string;expires:number};
const KEY="sv:stage:prejoin:v1";
const EMPTY:DeviceIntent={mic:false,camera:false};

export function useStageIntentScope(){
  const scope=useAccountScope(),me=useMe();
  return {owner:scope==="signed-out"?null:scope==="local"?me.data?.userId??null:scope,loading:scope==="local"&&me.isLoading};
}

/** The explicit Enter action creates a one-time, same-tab capability; never place device choices in the URL. */
export function stageEntryPath(path:string,owner:string|null,intent:DeviceIntent){
  const match=/^\/meet\/([a-z0-9-]{2,80})$/.exec(path);
  if(!owner||!match)return withStageWorkspace(path);
  try{
    const nonce=crypto.randomUUID();
    sessionStorage.setItem(KEY,JSON.stringify({...intent,room:match[1],owner,nonce,expires:Date.now()+120000} satisfies Handoff));
    return withStageWorkspace(path+"?setup="+encodeURIComponent(nonce));
  }catch{return withStageWorkspace(path);}
}
/** Always clear on consumption; a copied link, different room/account, refresh, expiry or invalid object defaults to both off. */
export function consumeStageIntent(room:string,owner:string|null,search:string){
  const nonce=new URLSearchParams(search).get("setup");
  if(!nonce)return null;
  try{
    const raw=sessionStorage.getItem(KEY);sessionStorage.removeItem(KEY);
    const v=raw?JSON.parse(raw) as Partial<Handoff>:null;
    if(!v||!owner||v.owner!==owner||v.room!==room||v.nonce!==nonce||typeof v.expires!=="number"||v.expires<Date.now()||typeof v.mic!=="boolean"||typeof v.camera!=="boolean")return null;
    return {mic:v.mic,camera:v.camera};
  }catch{return null;}
}
export function removeSetupQuery(){
  const url=new URL(location.href);if(!url.searchParams.has("setup"))return;
  url.searchParams.delete("setup");history.replaceState(history.state,"",url.pathname+url.search+url.hash);
}
export const initialDeviceIntent=()=>({...EMPTY});
