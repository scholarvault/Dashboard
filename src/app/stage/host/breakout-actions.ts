import type { useRealtimeKitClient } from "@cloudflare/realtimekit-react";

export type BreakoutMeeting = NonNullable<ReturnType<typeof useRealtimeKitClient>[0]>;
export type BreakoutSnapshot = Awaited<ReturnType<BreakoutMeeting["connectedMeetings"]["getConnectedMeetings"]>>;
export type BreakoutRoom = BreakoutSnapshot["parentMeeting"];
export type BreakoutPerson = BreakoutRoom["participants"][number];
export type BreakoutRole="host"|"speaker"|"audience";
export type ResolveBreakoutRoles=(ids:string[])=>Promise<Record<string,BreakoutRole>>;
export type BreakoutPresets={host:string;attendee:string;speaker:string;breakoutAttendee:string;breakoutSpeaker:string};
export function targetBreakoutPreset(role:BreakoutRole|undefined,goingToMain:boolean,presets:BreakoutPresets){
  if(role==="host")return presets.host;
  if(role==="audience")return goingToMain?presets.attendee:presets.breakoutAttendee;
  if(role==="speaker")return goingToMain?presets.speaker:presets.breakoutSpeaker;
  throw Error("This participant's original role could not be verified. Refresh before moving them.");
}

export function canManageBreakouts(m:BreakoutMeeting) {
  return Boolean(m.self.permissions.kickParticipant && m.self.permissions.connectedMeetings?.canAlterConnectedMeetings);
}
export function roomList(s:BreakoutSnapshot) {
  return [s.parentMeeting,...s.meetings].filter((r):r is BreakoutRoom & {id:string}=>!!r?.id);
}
export function currentRoom(m:BreakoutMeeting,s:BreakoutSnapshot) {
  return roomList(s).find(r=>r.id===m.meta.meetingId);
}
export function roomLabel(s:BreakoutSnapshot,r:BreakoutRoom) {
  return r.id===s.parentMeeting?.id?"Main meeting":r.title?.trim()||"Breakout room";
}
export function personLabel(p:BreakoutPerson) {return p.displayName?.trim()||"Participant";}
function requireHost(m:BreakoutMeeting) {
  if(!canManageBreakouts(m)) throw Error("Only an authorized host or co-host can manage breakout rooms.");
}
function requireRoom(s:BreakoutSnapshot,id:string) {
  const room=roomList(s).find(r=>r.id===id);
  if(!room)throw Error("That room no longer exists. Refresh and try again.");
  return room;
}
function requireParent(s:BreakoutSnapshot) {
  if(!s.parentMeeting?.id)throw Error("The main meeting has not been confirmed yet. Refresh and try again.");
  return s.parentMeeting.id;
}
const pause=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));

/** Never optimistic: refresh the provider after every acknowledged write. */
export async function confirmBreakout(m:BreakoutMeeting,predicate:(s:BreakoutSnapshot)=>boolean,reason:string) {
  let s=await m.connectedMeetings.getConnectedMeetings();
  for(let i=0;!predicate(s)&&i<15;i++) {
    await pause(400);
    s=await m.connectedMeetings.getConnectedMeetings();
  }
  if(!predicate(s))throw Error(reason);
  return s;
}
export async function createBreakout(m:BreakoutMeeting,titleRaw:string,presets?:BreakoutPresets|null) {
  requireHost(m);
  if(!presets)throw Error("Breakout role configuration is unavailable. Rejoin the main meeting and try again.");
  const title=titleRaw.replace(/\s+/g," ").trim().slice(0,60);
  if(!title) throw Error("Enter a room name.");
  const s=await m.connectedMeetings.getConnectedMeetings();
  requireParent(s);
  if(s.meetings.some(r=>r.title?.toLowerCase()===title.toLowerCase()))throw Error("A room already has that name.");
  if(s.meetings.length>=30)throw Error("Close an existing breakout room before opening another.");
  requireHost(m);
  const made=await m.connectedMeetings.createMeetings([{title}]);
  if(made.length!==1||!made[0]?.id)throw Error("The provider did not confirm the new room. Refresh before retrying.");
  return confirmBreakout(m,next=>next.meetings.some(r=>r.id===made[0].id),"Room requested but not visible yet. Refresh before creating another.");
}
/** Select stable customParticipantId, then resolve exact provider connected-roster IDs for SDK transport. */
export async function moveBreakout(m:BreakoutMeeting,sourceId:string,destinationId:string,participantIds:string[],presets?:BreakoutPresets|null,resolveRoles?:ResolveBreakoutRoles) {
  requireHost(m);
  if(!presets)throw Error("Breakout role configuration is unavailable. Ask the host to rejoin.");
  const s=await m.connectedMeetings.getConnectedMeetings();
  const parent=requireParent(s),source=requireRoom(s,sourceId),target=requireRoom(s,destinationId);
  if(source.id===target.id)throw Error("Choose a different room.");
  const ids=[...new Set(participantIds.filter(Boolean))];
  if(!ids.length||ids.some(id=>!source.participants.some(p=>p.customParticipantId===id)))throw Error("A participant has moved or left. Refresh and try again.");
  const self=m.self.customParticipantId;
  const movingSelf=ids.includes(self);
  if(movingSelf&&ids.length!==1)throw Error("Move yourself separately so you can confirm the destination.");
  const returning=target.id===parent;
  if(returning&&!movingSelf&&m.meta.meetingId!==parent)throw Error("Return to the main meeting first, then move participants back so you can admit them if needed.");
  if(!resolveRoles)throw Error("Could not verify parent room roles. Rejoin the main meeting.");
  const roles=await resolveRoles(ids);
  const payload=ids.map(id=>{
    const p=source.participants.find(person=>person.customParticipantId===id);
    if(!p?.id)throw Error("The provider did not confirm a participant identity. Refresh before retrying.");
    return {id:p.id,presetId:targetBreakoutPreset(roles[id],returning,presets)};
  });
  requireHost(m);
  // A participant already admitted to the main meeting is not a new entrant in a
  // host-assigned breakout. Dedicated child presets skip only that second wait.
  // Returning uses the original role's main preset, never the breakout-only preset.
  const result=await m.connectedMeetings.moveParticipantsWithCustomPreset(source.id,target.id,payload);
  if(!result?.success)throw Error(typeof result?.error==="string"?result.error:"The move was not accepted. Refresh and try again.");
  if(movingSelf)return null;
  // Restore actual initial admission policy on return. If the provider waitlists
  // a returning attendee, admit ONLY these exact IDs explicitly moved by this host.
  let admitted=new Set<string>();
  let next=await m.connectedMeetings.getConnectedMeetings();
  for(let i=0;i<25;i++){
    if(roomList(next).some(r=>r.id===target.id&&ids.every(id=>r.participants.some(p=>p.customParticipantId===id))))return next;
    if(returning&&canManageBreakouts(m)){
      for(const peer of m.participants.waitlisted.toArray()){
        if(peer.customParticipantId&&ids.includes(peer.customParticipantId)&&!admitted.has(peer.id)){
          await m.participants.acceptWaitingRoomRequest(peer.id);admitted.add(peer.id);
        }
      }
    }
    await pause(400);next=await m.connectedMeetings.getConnectedMeetings();
  }
  throw Error(returning?"Return requested, but joining the main meeting is not yet confirmed. Check the waiting room before retrying.":"Move requested, but destination not yet confirmed. Refresh before retrying.");
}
/** Return every provider-confirmed occupant first; then remove only an empty, exact room. */
export async function closeBreakout(m:BreakoutMeeting,roomId:string,presets?:BreakoutPresets|null,resolveRoles?:ResolveBreakoutRoles) {
  requireHost(m);
  let s=await m.connectedMeetings.getConnectedMeetings();
  const parent=requireParent(s);
  if(roomId===parent)throw Error("The main meeting cannot be closed here.");
  if(m.meta.meetingId===roomId)throw Error("Return to the main meeting before closing your current room.");
  const room=requireRoom(s,roomId);
  if(room.participants.length){
    const ids=room.participants.map(p=>p.customParticipantId).filter((id):id is string=>!!id);
    if(ids.length!==room.participants.length)throw Error("The room contains an unverified participant. Refresh before closing.");
    await moveBreakout(m,roomId,parent,ids,presets,resolveRoles);
  }
  s=await m.connectedMeetings.getConnectedMeetings();
  const latest=s.meetings.find(r=>r.id===roomId);
  if(!latest)return s; // another authorized moderator already closed it.
  if(latest.participants.length)throw Error("Someone is still in this room. Return them to the main meeting before closing.");
  requireHost(m);
  const deleted=await m.connectedMeetings.deleteMeetings([roomId]);
  if(!deleted?.some(r=>r.id===roomId))throw Error("The provider has not confirmed closure. Refresh before retrying.");
  return confirmBreakout(m,next=>!next.meetings.some(r=>r.id===roomId),"Closure requested, but not confirmed. Refresh before retrying.");
}
export async function closeAllBreakouts(m:BreakoutMeeting,presets?:BreakoutPresets|null,resolveRoles?:ResolveBreakoutRoles) {
  requireHost(m);
  let s=await m.connectedMeetings.getConnectedMeetings();
  if(m.meta.meetingId!==requireParent(s))throw Error("Return to the main meeting before closing all breakout rooms.");
  // Snapshot the requested room IDs, then revalidate occupancy individually before deletion.
  for(const {id} of s.meetings)if(id)s=await closeBreakout(m,id,presets,resolveRoles);
  return s;
}
