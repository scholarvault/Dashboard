// No provider calls: the existing authority fixture supplies rooms and earned roles.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({resolve(specifier,context,next){if(specifier.startsWith(".")&&!/\.[a-z]+$/i.test(specifier)){try{return next(specifier+".ts",context)}catch{}}return next(specifier,context)}});
const {stageRecordings,stageRecordingDownload}=await import("../worker/stage-recordings.ts");
const env={CLOUDFLARE_ACCOUNT_ID:"fixture",REALTIMEKIT_APP_ID:"fixture",CLOUDFLARE_API_TOKEN:"not-real"};
const rows = [
 {id:"owner-p",custom_participant_id:"owner:host",preset_name:"sv_stage_host",created_at:"2026-01-01T00:00:00Z"},
 {id:"cohost-p",custom_participant_id:"cohost:audience",preset_name:"sv_stage_host",created_at:"2026-01-02T00:00:00Z"},
 {id:"guest-p",custom_participant_id:"guest:audience",preset_name:"sv_stage_attendee",created_at:"2026-01-03T00:00:00Z"}
];
const valid={id:"valid",session_id:"exact-session",status:"UPLOADED",download_url:"https://fixture.r2.cloudflarestorage.com/recording.mp4?X-Amz-Signature=never-leak",download_url_expiry:new Date(Date.now()+3600000).toISOString(),file_size:3};
let providerReads=0,mediaReads=0,duplicate=false,failed=false;
globalThis.fetch=async(input,init)=>{
 const url=new URL(input);
 if(url.hostname.endsWith(".r2.cloudflarestorage.com")){mediaReads++;assert.equal(init.redirect,"manual");assert.equal(init.headers,undefined);return new Response("mp4",{headers:{"Content-Length":"3"}});}
 const path=url.pathname.replace(/^.*?\/realtime\/kit\/fixture/,"");
 let data;
 if(path==="/meetings")data=url.searchParams.get("search")==="next:room-one"?[{id:"room-id",title:"next:room-one"},...(duplicate?[{id:"duplicate",title:"next:room-one"}]:[])]:[];
 else if(path==="/meetings/room-id/participants")data=rows;
 else if(path==="/sessions"){assert.equal(url.searchParams.get("associated_id"),"room-id");data={sessions:[{id:"exact-session"}]};}
 else if(path==="/recordings"){providerReads++;assert.equal(url.searchParams.get("meeting_id"),"room-id");if(failed)return Response.json({success:false,errors:[{message:valid.download_url}]},{status:502});data=[valid,{...valid,id:"foreign",session_id:"foreign-session"},{...valid,id:"wrong-room",meeting_id:"foreign-room"},{...valid,id:"expired",download_url_expiry:"2000-01-01T00:00:00Z"},{...valid,id:"hostile",download_url:"https://evil.invalid/recording?X-Amz-Signature=never-leak"},{...valid,id:"uploading",status:"UPLOADING"}];}
 else throw Error("Unexpected request "+path);
 return Response.json({success:true,data});
};
const read=(actor,room="room-one")=>stageRecordings(env,{room},actor,"owner");
const download=(actor,recording)=>stageRecordingDownload(env,{room:"room-one",recording},actor,"owner");
assert.equal((await read("guest")).status,403);assert.equal((await read("stranger")).status,403);assert.equal(providerReads,0);
assert.equal((await read("owner","another-room")).status,404);
const list=await read("owner");assert.equal(list.status,200);assert.deepEqual(list.body.recordings.map(r=>r.id),["valid","expired","hostile","uploading"]);assert.equal(list.body.recordings[0].downloadable,true);assert.equal(list.body.recordings.slice(1).some(r=>r.downloadable),false);assert.ok(!JSON.stringify(list.body).includes("never-leak"));
assert.equal((await read("cohost")).status,200);
assert.equal((await download("guest","valid")).status,403);assert.equal((await download("cohost","foreign")).status,404);assert.equal((await download("cohost","expired")).status,404);assert.equal((await download("cohost","hostile")).status,404);assert.equal((await download("cohost","uploading")).status,404);assert.equal(mediaReads,0);
const file=await download("cohost","valid");assert.equal(file.status,200);assert.equal(await file.text(),"mp4");assert.match(file.headers.get("Cache-Control"),/no-store/);assert.equal(mediaReads,1);assert.equal(file.headers.get("Location"),null);
duplicate=true;assert.equal((await read("owner")).status,502);duplicate=false;failed=true;const failure=await read("owner");assert.equal(failure.status,502);assert.ok(!JSON.stringify(failure.body).includes("never-leak"));
console.log("Recording archive fixtures passed: exact room, cohost, unauthorized, cross-room session, pending/expired/hostile, stream and no URL exposure.");
