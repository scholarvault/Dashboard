/** RealtimeKit identifies the broadcaster by peer ID server-side. Never take
 * moderator identity from a collaborative-store value or the message payload.
 * Scope policies to the active provider meeting; a late joiner requests a
 * snapshot from a connected host. When all hosts leave, rules reset rather
 * than reviving unverified stale state. Native waiting/chat moderation still
 * enforces its own permissions at the provider.
 */
export const POLICY_KEYS = ["timer","locked","chat","react","hands","pinShare"] as const;
export type PolicyKey = typeof POLICY_KEYS[number];
export type PolicyValue = unknown;
export type PolicyEntry = { value: PolicyValue; stamp: number; actor: string };
export type RoomPolicy = Partial<Record<PolicyKey,PolicyEntry>>;
const isKey=(key:unknown):key is PolicyKey=>typeof key==="string"&&(POLICY_KEYS as readonly string[]).includes(key);
export const isPolicyKey=isKey;
type Peer={id:string;presetName?:string;customParticipantId?:string;name?:string;userId?:string};
export function hostPeer(peer:Peer|undefined):boolean{return !!peer&&peer.presetName==="sv_stage_host";}
function record(v:unknown):v is Record<string,unknown>{return !!v&&typeof v==="object"&&!Array.isArray(v);}
export function validPolicyValue(key:PolicyKey,value:unknown):boolean {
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
