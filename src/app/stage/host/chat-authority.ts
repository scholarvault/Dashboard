import type { useRealtimeKitClient } from "@cloudflare/realtimekit-react";
type Meeting=NonNullable<ReturnType<typeof useRealtimeKitClient>[0]>;
type Peer=ReturnType<Meeting["participants"]["joined"]["toArray"]>[number];
const wait=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
function deadline<T>(operation:Promise<T>,ms:number):Promise<T>{let timer:ReturnType<typeof setTimeout>;return Promise.race([operation,new Promise<T>((_,reject)=>{timer=setTimeout(()=>reject(Error("Provider response timed out.")),ms)})]).finally(()=>clearTimeout(timer!));}
/** The 2.2 SDK dispatches permission updates asynchronously. Its Promise is
 * not sufficient proof. Read each affected peer's current provider permission
 * before saying a host restriction is in force. Never change other roles or
 * private chat permissions. */
export async function setAttendeePublicChat(meeting:Meeting,peers:Peer[],allowed:boolean){
 if(meeting.self.presetName!=="sv_stage_host"||!meeting.self.permissions.canChangeParticipantPermissions)throw Error("This host cannot change chat permissions.");
 const targets=peers.filter(p=>p.presetName==="sv_stage_attendee"&&meeting.participants.joined.get(p.id)?.presetName==="sv_stage_attendee");
 if(!targets.length)return;
 try{await deadline(meeting.participants.updatePermissions(targets.map(p=>p.id),{chat:{public:{canSend:allowed,text:allowed,files:allowed}}}),5000);}catch{throw Error("The provider has not confirmed chat permissions. Some attendees may be affected; do not rely on the restriction until confirmed.");}
 for(let attempt=0;attempt<2;attempt++){
  const results=await Promise.allSettled(targets.map(async p=>{
   const current=meeting.participants.joined.get(p.id);
   if(!current||current.presetName!=="sv_stage_attendee")return true;
   const permissions=await deadline(current.getPermissions(),2500);
   return permissions.chat.public.canSend===allowed;
  }));
  if(results.every(r=>r.status==="fulfilled"&&r.value))return;
  await wait(350);
 }
 throw Error("The provider has not confirmed chat permissions for all attendees. Some attendees may be affected; do not rely on the restriction until confirmed.");
}
