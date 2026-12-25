import assert from "node:assert/strict";
import {canManageBreakouts,createBreakout,moveBreakout,closeBreakout,closeAllBreakouts,targetBreakoutPreset} from "../src/app/stage/host/breakout-actions.ts";
const presets={host:"preset-host",attendee:"preset-attendee",speaker:"preset-speaker",breakoutAttendee:"preset-breakout-attendee",breakoutSpeaker:"preset-breakout-speaker"};
assert.equal(targetBreakoutPreset("speaker",false,presets),presets.breakoutSpeaker);
assert.equal(targetBreakoutPreset("speaker",true,presets),presets.speaker);
const resolveRoles=async(ids)=>Object.fromEntries(ids.map(id=>[id,id==="guest"?"audience":"host"]));
function fixture(){
 const main={id:"main",title:"Main",participants:[{id:"provider-host",presetId:presets.host,customParticipantId:"host",displayName:"Host"},{id:"provider-cohost",presetId:presets.host,customParticipantId:"cohost",displayName:"Co-host"},{id:"provider-guest",presetId:presets.attendee,customParticipantId:"guest",displayName:"Guest"}]};
 let rooms=[],n=0;const calls=[];
 let failMove=false,failCreate=false,failDelete=false;
 const api={
  getConnectedMeetings:async()=>structuredClone({parentMeeting:main,meetings:rooms}),
  createMeetings:async(req)=>{calls.push("create");if(failCreate)throw Error("provider denied");const made=req.map(r=>({...r,id:"room"+ ++n,participants:[]}));rooms.push(...made);return made;},
  moveParticipantsWithCustomPreset:async(from,to,payload)=>{const ids=payload.map(p=>p.id);calls.push(["move",from,to,payload]);if(failMove)return {success:false,error:"provider denied"};const src=[main,...rooms].find(r=>r.id===from),dst=[main,...rooms].find(r=>r.id===to);if(!src||!dst)return {success:false};const moving=src.participants.filter(p=>ids.includes(p.id));src.participants=src.participants.filter(p=>!ids.includes(p.id));dst.participants.push(...moving.map(p=>({...p,presetId:payload.find(x=>x.id===p.id).presetId})));return {success:true};},
  deleteMeetings:async(ids)=>{calls.push(["delete",ids]);if(failDelete)return [];assert.ok(rooms.filter(r=>ids.includes(r.id)).every(r=>r.participants.length===0));rooms=rooms.filter(r=>!ids.includes(r.id));return ids.map(id=>({id}));},
 };
 const client=(id,host=false,room="main",allowReturn=false)=>({self:{customParticipantId:id,permissions:{kickParticipant:host,connectedMeetings:{canAlterConnectedMeetings:host,canSwitchConnectedMeetings:false,canSwitchToParentMeeting:allowReturn}}},meta:{meetingId:room},participants:{waitlisted:{toArray:()=>[]}},connectedMeetings:api});
 return {client,api,calls,failMove(v){failMove=v},failCreate(v){failCreate=v},failDelete(v){failDelete=v}};
}
const f=fixture(),host=f.client("host",true),cohost=f.client("cohost",true),guest=f.client("guest",false);
assert.equal(canManageBreakouts(host),true);assert.equal(canManageBreakouts(cohost),true);assert.equal(canManageBreakouts(guest),false);
await assert.rejects(createBreakout(guest,"Forbidden"),/authorized host/);
let s=await createBreakout(host," Discussion ",presets);assert.equal(s.meetings[0].title,"Discussion");const first=s.meetings[0].id;
await assert.rejects(createBreakout(host,"discussion",presets),/already/);
s=await createBreakout(cohost,"Poster",presets);const second=s.meetings[1].id;
await assert.rejects(moveBreakout(guest,"main",first,["guest"],presets,resolveRoles),/authorized host/);
await assert.rejects(moveBreakout(host,"main",first,["not-present"],presets,resolveRoles),/moved or left/);
f.failMove(true);await assert.rejects(moveBreakout(host,"main",first,["guest"],presets,resolveRoles),/provider denied/);f.failMove(false);
s=await moveBreakout(cohost,"main",first,["guest"],presets,resolveRoles);assert.equal(s.meetings[0].participants[0].customParticipantId,"guest");assert.equal(s.meetings[0].participants[0].presetId,presets.breakoutAttendee);
await assert.rejects(moveBreakout(f.client("guest",false,first,false),first,"main",["guest"]),/authorized host/);
await assert.rejects(moveBreakout(f.client("guest",false,first,true),first,second,["guest"]),/authorized host/);
await assert.rejects(moveBreakout(f.client("guest",false,first,true),first,"main",["guest"],presets,resolveRoles),/authorized host/);
s=await moveBreakout(host,first,"main",["guest"],presets,resolveRoles);assert.equal(s.parentMeeting.participants.find(p=>p.customParticipantId==="guest").presetId,presets.attendee);
await moveBreakout(host,"main",second,["guest"],presets,resolveRoles);
await assert.rejects(closeBreakout(guest,second),/authorized host/);
await assert.rejects(closeBreakout(f.client("host",true,second),second),/Return to the main/);
f.failMove(true);await assert.rejects(closeBreakout(cohost,second,presets,resolveRoles),/provider denied/);assert.equal((await f.api.getConnectedMeetings()).meetings[1].participants.length,1);f.failMove(false);
f.failDelete(true);await assert.rejects(closeBreakout(cohost,second,presets,resolveRoles),/not confirmed/);assert.equal((await f.api.getConnectedMeetings()).meetings[1].participants.length,0);f.failDelete(false);
s=await closeBreakout(cohost,second,presets,resolveRoles);assert.equal(s.meetings.length,1);
await moveBreakout(host,"main",first,["guest"],presets,resolveRoles);
s=await closeAllBreakouts(host,presets,resolveRoles);assert.equal(s.meetings.length,0);assert.equal(s.parentMeeting.participants.length,3);
f.failCreate(true);await assert.rejects(createBreakout(host,"New",presets),/provider denied/);f.failCreate(false);
assert.equal((await f.api.getConnectedMeetings()).meetings.length,0);
console.log("PASS: host/cohost create, duplicate/guest denial, assigned moves, host-managed return and original preset restoration, exact participant verification, close returns first, failure safety and close all.");
