// Node 24, all provider calls intercepted. No real credentials, room, provider or DB changes.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({resolve(specifier,context,next){if(specifier.startsWith(".")&&!/\.[a-z]+$/i.test(specifier)){try{return next(specifier+".ts",context)}catch{}}return next(specifier,context)}});
const {stageToken,stageRole,stageRename,stageAttendance,stageSelfRole,stagePresence,stageBreakoutRoles}=await import("../worker/stage.ts");
const env={CLOUDFLARE_ACCOUNT_ID:"fixture",REALTIMEKIT_APP_ID:"fixture",CLOUDFLARE_API_TOKEN:"not-real"};
const HOST="sv_stage_host",ATT="sv_stage_attendee",SPEAKER="sv_stage_speaker";
let failKick=false;const livePreset=new Map(),kicks=[];
const rooms=new Map(),requests=[];
let counter=0;
const who=id=>({userId:id,name:"Fixture "+id});
function makeRoom(key){const r={id:"room-"+(++counter),title:"next:"+key,people:[],admitted:[]};rooms.set(key,r);return r}
function makePerson(r,custom,preset,name=custom){const person={id:"p-"+(++counter),created_at:new Date(1700000000000+counter*1000).toISOString(),custom_participant_id:custom,preset_name:preset,name};r.people.push(person);return person}
const roomById=id=>[...rooms.values()].find(r=>r.id===id);
const body=init=>init.body?JSON.parse(init.body):{};
globalThis.fetch=async(input,init)=>{
 const url=new URL(input),path=url.pathname.replace(/^.*?\/realtime\/kit\/fixture/,""),method=init.method;
 requests.push({method,path,body:body(init)});
 let data;
 if(path==="/presets")data=[HOST,ATT,SPEAKER,"sv_breakout_attendee","sv_breakout_speaker"].map(name=>({id:"fixture-"+name,name}));
 else if(path==="/meetings"&&method==="GET")data=[...rooms.values()].filter(r=>r.title===url.searchParams.get("search")).map(r=>({id:r.id,title:r.title}));
 else if(path==="/meetings"&&method==="POST"){const r=makeRoom(body(init).title.replace(/^next:/,""));data={id:r.id};}
 else if(path==="/sessions"){const r=roomById(url.searchParams.get("associated_id"));data={sessions:r?.admitted.length?[{id:r.id+"-session",status:"LIVE",started_at:new Date(1700000000000).toISOString()}]:[]};}
 else if(path.startsWith("/sessions/")){const r=roomById(path.split("/")[2].replace(/-session$/,""));data={participants:r.admitted.map(id=>({custom_participant_id:id,joined_at:new Date(1700000000000).toISOString(),left_at:null,preset_name:livePreset.get(id)??r.people.find(p=>p.custom_participant_id===id)?.preset_name}))};}
 else if(path.endsWith("/active-session/kick")){
  const rid=path.split("/")[2],r=roomById(rid),ids=body(init).custom_participant_ids;assert.equal(ids.length,1);kicks.push({room:r.title,ids});
  if(failKick)return Response.json({success:false,errors:[{message:"Fixture kick failure"}]},{status:502});
  r.admitted=r.admitted.filter(id=>!ids.includes(id));data={action:"kick"};
 }
 else if(path.startsWith("/meetings/")){
  const [,_,id,,pid,action]=path.split("/");const r=roomById(id);assert.ok(r,"unknown room id");
  if(!pid){if(method==="GET")data=r.people.map(p=>({...p}));else{const b=body(init),p=makePerson(r,b.custom_participant_id,b.preset_name,b.name);data={...p,token:"token-"+p.id};}}
  else {const p=r.people.find(x=>x.id===pid);assert.ok(p,"unknown participant");if(method==="PATCH"){Object.assign(p,body(init));data={...p};}else if(action==="token"){data={token:"token-"+p.id};}else data={...p};}
 }else throw Error("Unexpected fixture fetch "+path);
 return Response.json({success:true,data});
};
const token=(room,id,ownerId,canOpen=false,role="host")=>stageToken(env,{room,role},who(id),{ownerId,canOpen});
const promote=(room,caller,participant,role,owner)=>stageRole(env,{room,participant,role},caller,owner);
const rename=(room,caller,participant,name,owner)=>stageRename(env,{room,participant,name},caller,owner);
const p="personal-room",owner="owner",attendee="attendee",stranger="unrelated-admin";
assert.equal((await token(p,stranger,owner,true)).status,404);assert.equal(rooms.has(p),false);
let t=await token(p,owner,owner,false,"audience");assert.equal(t.status,200);assert.equal(t.body.role,"host");assert.equal(t.body.originalHost,true);assert.equal(t.body.originalParticipant,"owner:host");
assert.deepEqual(t.body.breakoutPresets,{host:"fixture-"+HOST,attendee:"fixture-"+ATT,speaker:"fixture-"+SPEAKER,breakoutAttendee:"fixture-sv_breakout_attendee",breakoutSpeaker:"fixture-sv_breakout_speaker"});
const r=rooms.get(p);
t=await token(p,attendee,owner,false,"host");assert.equal(t.body.role,"audience");assert.equal(t.body.originalHost,false);assert.equal(r.people.find(x=>x.custom_participant_id==="attendee:audience").preset_name,ATT);
t=await token(p,stranger,owner,true,"speaker");assert.equal(t.body.role,"audience");assert.equal(t.body.originalHost,false);
assert.equal((await promote(p,attendee,"attendee:audience","host",owner)).status,403);
assert.equal((await promote(p,owner,"attendee:audience","host",owner)).status,403,"cannot elevate unadmitted entrant");
assert.equal((await rename(p,attendee,"owner:host","Forbidden",owner)).status,403);
assert.equal((await rename(p,attendee,undefined,"My meeting name",owner)).status,200);
assert.equal((await token(p,attendee,owner,false)).body.name,"My meeting name");
r.admitted.push("owner:host","attendee:audience","unrelated-admin:audience");
assert.equal((await promote(p,owner,"attendee:audience","host",owner)).status,200);
assert.equal((await token(p,attendee,owner,false)).body.role,"host");
assert.equal((await token(p,attendee,owner,false)).body.participant,"attendee:audience");
r.admitted=r.admitted.filter(id=>id!=="owner:host"); // original host left
assert.equal((await promote(p,attendee,"unrelated-admin:audience","speaker",owner)).status,200);
assert.equal((await token(p,stranger,owner,true)).body.role,"speaker");
assert.equal(r.people.find(x=>x.custom_participant_id==="unrelated-admin:audience").preset_name,SPEAKER);
assert.equal((await rename(p,attendee,"owner:host","Renamed original",owner)).status,200);
assert.equal((await token(p,owner,owner,true)).body.name,"Renamed original");
assert.equal((await promote(p,attendee,"owner:host","audience",owner)).status,403);
assert.equal((await stageAttendance(env,{room:p},attendee,owner)).status,200);
assert.equal((await stageAttendance(env,{room:p},stranger,owner)).status,403);
const requested=["owner:host","attendee:audience","unrelated-admin:audience"];
let mapping=await stageBreakoutRoles(env,{room:p,participantIds:requested},attendee,owner);
assert.equal(mapping.status,200);
assert.deepEqual({...mapping.body.roles},{"owner:host":"host","attendee:audience":"host","unrelated-admin:audience":"speaker"});
assert.equal((await stageBreakoutRoles(env,{room:p,participantIds:requested},stranger,owner)).status,403);
assert.equal((await stageBreakoutRoles(env,{room:p,participantIds:["other-room:audience"]},owner,owner)).status,403);
assert.equal((await stageBreakoutRoles(env,{room:p,participantIds:[]},owner,owner)).status,400);
// Same account's authority must never transfer to another room, or another provider record.
const other="another-room";await token(other,owner,owner,true);await token(other,attendee,owner,false);
assert.equal((await token(other,attendee,owner,false)).body.role,"audience");
assert.equal((await rename(other,attendee,"owner:host","Cross-room attempt",owner)).status,403);
assert.equal((await promote(other,attendee,"attendee:audience","host",owner)).status,403);
// Demotion persists; a documented targeted kick removes only the stale connection. The initial failure
// leaves the downgraded record saved but no false claim of provider revocation. Retry sees live stale preset.
livePreset.set("attendee:audience",HOST);failKick=true;
let demote=await promote(p,owner,"attendee:audience","audience",owner);
assert.equal(demote.status,502);assert.equal(demote.body.roleSaved,true);assert.equal(demote.body.rejoinRequired,true);
assert.equal(r.people.find(x=>x.custom_participant_id==="attendee:audience").preset_name,ATT);
assert.ok(r.admitted.includes("attendee:audience"));assert.ok(r.admitted.includes("unrelated-admin:audience"));
failKick=false;demote=await promote(p,owner,"attendee:audience","audience",owner);
assert.equal(demote.status,200);assert.equal(demote.body.rejoinRequired,true);
assert.ok(!r.admitted.includes("attendee:audience"));assert.ok(r.admitted.includes("unrelated-admin:audience"));
assert.deepEqual(kicks.slice(-2),[{room:"next:personal-room",ids:["attendee:audience"]},{room:"next:personal-room",ids:["attendee:audience"]}]);
const before=kicks.length;assert.equal((await promote(p,owner,"attendee:audience","audience",owner)).body.rejoinRequired,false);assert.equal(kicks.length,before);
assert.deepEqual((await stageSelfRole(env,{room:p,participant:"attendee:audience"},attendee,owner)).body,{role:"audience",name:"My meeting name"});
assert.equal((await stageSelfRole(env,{room:p,participant:"owner:host"},attendee,owner)).status,403);
assert.equal((await stageSelfRole(env,{room:p,participant:"missing:audience"},attendee,owner)).status,403);

assert.equal((await token(p,attendee,owner,false)).body.role,"audience");
assert.equal((await rename(p,attendee,"owner:host","Denied",owner)).status,403);
// A legacy global host record is not an earned personal cohost; re-enter through the audience record.
makePerson(r,"legacy-admin:host",HOST,"Legacy name");
assert.equal((await promote(p,owner,"legacy-admin:host","audience",owner)).status,200);
assert.equal((await rename(p,"legacy-admin","owner:host","Denied",owner)).status,403);
t=await token(p,"legacy-admin",owner,true);assert.equal(t.body.role,"audience");assert.equal(t.body.participant,"legacy-admin:audience");assert.equal(t.body.name,"Legacy name");assert.equal(r.people.find(x=>x.custom_participant_id==="legacy-admin:host").preset_name,ATT);
// The first platform opener gets the original host marker; other global admins still wait.
const conf="conference-example";
t=await token(conf,"platform-first",undefined,true);assert.equal(t.body.role,"host");assert.equal(t.body.originalHost,true);
t=await token(conf,"platform-second",undefined,true);assert.equal(t.body.role,"audience");
const cr=rooms.get(conf);cr.admitted.push("platform-first:host","platform-second:audience");
assert.equal((await promote(conf,"platform-first","platform-second:audience","host",undefined)).status,200);
cr.admitted=cr.admitted.filter(id=>id!=="platform-first:host");
assert.equal((await token(conf,"platform-second",undefined,false)).body.role,"host");
assert.equal((await rename(conf,"platform-second","platform-first:host","New displayed host",undefined)).status,200);
assert.equal((await promote(conf,"platform-second","platform-first:host","speaker",undefined)).status,403);
assert.equal((await promote(conf,"platform-second","platform-first:host","invalid",undefined)).status,400);
// Host presence excludes speakers; self-role rejects inactive rooms; ambiguous ownerless room markers fail closed.
const presence=await stagePresence(env,{room:p},owner);assert.equal(presence.status,200);assert.deepEqual(presence.body.hosts,[]);
const saved=cr.admitted;cr.admitted=[];
assert.equal((await stageSelfRole(env,{room:conf,participant:"platform-second:audience"},"platform-second")).status,403);cr.admitted=saved;
const ambiguous=makeRoom("ambiguous-room");const a1=makePerson(ambiguous,"a:host",HOST),a2=makePerson(ambiguous,"b:host",HOST);a2.created_at=a1.created_at;
assert.equal((await token("ambiguous-room","a",undefined,true)).status,502);
console.log("Stage room authority fixtures passed: initial waiting, owner-only opening, admitted promotions, persisted cohost rejoin, exact demotion kick/retry, original host rename/protection, self role/rename, legacy access removal, room isolation, ambiguous host rejection, platform opener isolation.");
