/** RealtimeKit identifies the broadcaster by peer ID server-side. Never take
 * moderator identity from a collaborative-store value or the message payload.
 * Scope policies to the active provider meeting; a late joiner requests a
 * snapshot from a connected host. When all hosts leave, rules reset rather
 * than reviving unverified stale state. Native waiting/chat moderation still
 * enforces its own permissions at the provider.
 */
export const POLICY_KEYS = ["timer","locked","chat","react","hands","pinShare","slides","board"] as const;
export type PolicyKey = typeof POLICY_KEYS[number];
export type PolicyValue = unknown;
export type PolicyEntry = { value: PolicyValue; stamp: number; actor: string };
export type RoomPolicy = Partial<Record<PolicyKey,PolicyEntry>>;
const isKey=(key:unknown):key is PolicyKey=>typeof key==="string"&&(POLICY_KEYS as readonly string[]).includes(key);
export const isPolicyKey=isKey;
type Peer={id:string;presetName?:string;customParticipantId?:string;name?:string;userId?:string};
export function hostPeer(peer:Peer|undefined):boolean{return !!peer&&peer.presetName==="sv_stage_host";}
function record(v:unknown):v is Record<string,unknown>{return !!v&&typeof v==="object"&&!Array.isArray(v);}
export type Board={round:string;owner:string;phase:"collect"|"vote"|"locked";prompt:string;notes:{text:string;votes:number}[];ink:string[]};
export function validPolicyValue(key:PolicyKey,value:unknown):boolean {
 if(key==="board"){
   if(value===null)return true;
   return record(value)&&typeof value.round==="string"&&value.round.length<=64&&typeof value.owner==="string"&&value.owner.length<=128
     &&["collect","vote","locked"].includes(String(value.phase))&&typeof value.prompt==="string"&&value.prompt.length<=100
     &&Array.isArray(value.notes)&&value.notes.length<=16&&value.notes.every(n=>record(n)&&typeof n.text==="string"&&n.text.length<=120&&Number.isSafeInteger(n.votes)&&Number(n.votes)>=0)
     &&Array.isArray(value.ink)&&value.ink.length<=10&&value.ink.every(line=>typeof line==="string"&&line.length<=320&&/^[0-9, ]+$/.test(line));
 }
 if(key==="slides")return typeof value==="boolean";
 if(key==="locked")return typeof value==="boolean";
 if(key==="chat")return value==="everyone"||value==="hosts";
 if(key==="react"||key==="hands")return value==="on"||value==="off";
 if(value===null)return true;
 if(!record(value))return false;
 if(key==="timer")return Number.isFinite(value.endsAt)&&Number.isFinite(value.minutes)&&Number(value.minutes)>0&&Number(value.minutes)<=480&&Number(value.endsAt)>0&&Number(value.endsAt)<Date.now()+24*3600000;
 return typeof value.peerId==="string"&&value.peerId.length<=180&&typeof value.by==="string"&&value.by.length<=180&&(value.byId===undefined||typeof value.byId==="string")&&(value.role===undefined||typeof value.role==="string");
}
export function mergePolicy(previous:RoomPolicy,key:PolicyKey,value:unknown,stamp:number,actor:string):RoomPolicy{
 if(!validPolicyValue(key,value)||!Number.isFinite(stamp)||stamp<=0||stamp>Date.now()+60000||!actor)return previous;
 const old=previous[key];if(old&&(old.stamp>stamp||(old.stamp===stamp&&old.actor>=actor)))return previous;
 return {...previous,[key]:{value,stamp,actor}};
}
export function acceptPolicyMessage(previous:RoomPolicy,event:{type:string;payload:unknown;peerId:string;timestamp:number},findPeer:(id:string)=>Peer|undefined):RoomPolicy{
 if(!hostPeer(findPeer(event.peerId))||!record(event.payload))return previous;
 if(typeof event.payload.json!=="string"||event.payload.json.length>12000)return previous;
 let decoded:unknown;try{decoded=JSON.parse(event.payload.json)}catch{return previous}
 if(!record(decoded))return previous;const payload=decoded;
 if(event.type==="sv-stage-policy"&&isKey(payload.key))return mergePolicy(previous,payload.key,payload.value,event.timestamp,event.peerId);
 if(event.type!=="sv-stage-policy-snapshot"||!record(payload.policy))return previous;
 let next=previous;
 for(const key of POLICY_KEYS){const entry=payload.policy[key];if(!record(entry)||typeof entry.stamp!=="number"||typeof entry.actor!=="string")continue;
  // The authenticated current host endorses this session snapshot. Preserve the
  // original mutation stamp to prevent stale snapshots overwriting fresh changes.
  if(entry.stamp<=event.timestamp+60000)next=mergePolicy(next,key,entry.value,entry.stamp,entry.actor);
 }
 return next;
}
export function policyValues(policy:RoomPolicy):Record<string,unknown>{return Object.fromEntries(Object.entries(policy).map(([key,entry])=>[key,entry.value]));}
