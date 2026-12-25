// Node 24, local fixtures only. No actual network or database.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({resolve(specifier,context,next) {
  if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) {
    try {return next(specifier+".ts",context)} catch {}
  }
  return next(specifier,context);
}});
const {stageEnd, stageMeetingRow, personalClosed}=await import("../worker/stage.ts");
const env={CLOUDFLARE_ACCOUNT_ID:"fixture", REALTIMEKIT_APP_ID:"fixture", CLOUDFLARE_API_TOKEN:"not-real"};
let rows, conference, provider, active, host, calls, failKick, failUpdate, childLive, childStuck;
function reset(){
  rows=[{id:"m-1",room_key:"personal-call",owner_user_id:"owner",status:"live",ended_at:null}];
  conference=[];provider=true;active=true;host="cohost";calls=[];failKick=false;failUpdate=false;childLive=false;childStuck=false;
}
const db={from(table){
  let selected=(table==="stage_meetings"?rows:table==="conference_editions"?conference:[]).slice(), patch;
  const q={select(){return q},eq(k,v){selected=selected.filter(x=>x[k]===v);return q},
  like(k,v){selected=selected.filter(x=>x[k].startsWith(v.slice(0,-1)));return q},
  in(k,v){selected=selected.filter(x=>v.includes(x[k]));return q},order(){return q},
  range(a,b){return Promise.resolve({data:selected.slice(a,b+1)})},limit(n){return Promise.resolve({data:selected.slice(0,n)})},
  update(v){assert.equal(table,"stage_meetings"); patch=v;return q},
  maybeSingle(){if(patch){calls.push("db-write");if(failUpdate)return Promise.resolve({error:{message:"fixture write unavailable"}});selected.forEach(x=>Object.assign(x,patch))}return Promise.resolve({data:selected[0]??null})}};
  return q;
}};
globalThis.fetch=async(input,init)=>{
  const path=new URL(input).pathname.replace(/^.*?\/realtime\/kit\/fixture/,"");
  calls.push(`${init.method} ${path}`);
  let data;
  if(path==="/meetings")data=provider?[{id:"rtk",title:"next:personal-call"}]:[];
  else if(path==="/meetings/rtk/participants")data=[{id:"p1",custom_participant_id:`${host}:audience`,preset_name:"sv_stage_host"}];
  else if(path==="/sessions")data={sessions:active||childLive?[{id:"s",status:active?"LIVE":"ENDED"}]:[]};
  else if(path==="/sessions/s"){assert.equal(new URL(input).searchParams.get("include_breakout_rooms"),"true");data={id:"s",associated_id:"rtk",status:active?"LIVE":"ENDED",breakout_rooms:childLive?[{id:"child-session",associated_id:"child",status:"LIVE"}]:[]}}
  else if(path==="/meetings/rtk/active-session/kick-all"){if(failKick)return Response.json({success:false},{status:500});active=false;if(!childStuck)childLive=false;data={action:"kick-all"}}
  else if(path==="/meetings/rtk"&&init.method==="PATCH"){assert.deepEqual(JSON.parse(init.body),{status:"INACTIVE"});active=false;data={status:"INACTIVE"}}
  else throw Error("Unexpected fixture fetch: "+path);
  return Response.json({success:true,data});
};
const end=(who="owner",expected)=>stageEnd(env,db,{room:"personal-call"},who,expected);
reset();assert.equal((await end()).status,200);assert.equal(rows[0].status,"ended");const stamp=rows[0].ended_at;
assert(calls.indexOf("POST /meetings/rtk/active-session/kick-all")<calls.indexOf("db-write"));
assert(calls.indexOf("PATCH /meetings/rtk")<calls.indexOf("db-write"));
assert.equal((await end()).status,200);assert.equal(rows[0].ended_at,stamp);assert(personalClosed(await stageMeetingRow(db,"personal-call")));
reset();assert.equal((await end("random")).status,403);assert.equal(rows[0].status,"live");assert(!calls.some(x=>x==="db-write"||x.startsWith("PATCH")||x.startsWith("POST")));
reset();assert.equal((await end("cohost")).status,200);assert.equal(rows[0].status,"ended");
reset();assert.equal((await end("cohost","m-1")).status,404);assert.equal(rows[0].status,"live");
reset();provider=false;active=false;assert.equal((await end()).status,200);assert.equal(rows[0].status,"ended");
reset();rows=[];assert.equal((await end("cohost")).status,200);assert(!calls.includes("PATCH /meetings/rtk"));assert(!calls.includes("db-write"));
reset();failKick=true;assert.equal((await end()).status,502);assert.equal(rows[0].status,"live");assert(!calls.includes("db-write"));
reset();failUpdate=true;assert.equal((await end()).status,502);assert.equal(rows[0].status,"live");failUpdate=false;assert.equal((await end()).status,200);assert.equal(rows[0].status,"ended");
reset();conference=[{id:"conference",slug:"personal-call"}];assert.equal((await end()).status,400);assert(!calls.length);
reset();rows[0].status="scheduled";assert.equal(await stageMeetingRow(db,"personal-call").then(personalClosed),false);assert.equal(rows[0].status,"scheduled");
reset();childLive=true;assert.equal((await end()).status,200);assert.equal(childLive,false);assert.equal(rows[0].status,"ended");
reset();active=false;childLive=true;assert.equal((await end()).status,200);assert.equal(childLive,false);
reset();childLive=true;childStuck=true;assert.equal((await end()).status,502);assert.equal(rows[0].status,"live");assert(!calls.includes("db-write"));assert(!calls.includes("PATCH /meetings/rtk"));
console.log("Stage lifecycle fixtures passed: explicit owner/cohost end, unauthorized access, idempotent retry, provider failures, conference isolation and ordinary status read.");
