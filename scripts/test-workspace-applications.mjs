import assert from "node:assert/strict";
import { test } from "node:test";
import { Hono } from "hono";
import { mountWorkspaceApplications, latestApplications, validApplicationTransition } from "../worker/workspace-applications.ts";

const oldId="11111111-1111-4111-8111-111111111111", newestId="22222222-2222-4222-8222-222222222222";
function fixture(admin=true) {
  const rows=[
    {id:oldId,user_id:"user_applicant",requested_role:"organizer",status:"withdrawn",created_at:"2026-12-20",resume_path:null},
    {id:newestId,user_id:"user_applicant",requested_role:"organizer",status:"pending",created_at:"2026-12-25",resume_path:"private/old.pdf"}
  ];
  let writes=0,reads=0;
  const db={from(table){
    assert.equal(table,"portal_access_requests");
    const filters=[];let update=null,max=Infinity,ordered=false;
    const result=()=>{
      reads++;
      let matches=rows.filter(row=>filters.every(([k,v])=>row[k]===v));
      if(ordered) matches.sort((a,b)=>b.created_at.localeCompare(a.created_at)||b.id.localeCompare(a.id));
      matches=matches.slice(0,max);
      if(update) {writes+=matches.length;for(const row of matches)Object.assign(row,update);}
      return {data:matches.map(r=>({...r})),error:null};
    };
    // Supabase's query chain is intentionally thenable.
    // oxlint-disable-next-line unicorn/no-thenable
    const q={select(){return q},eq(k,v){filters.push([k,v]);return q},order(){ordered=true;return q},limit(n){max=n;return q},update(v){update=v;return q},maybeSingle(){const r=result();return Promise.resolve({data:r.data[0]??null,error:null})},then(resolve){return Promise.resolve(result()).then(resolve)}};
    return q;
  }};
  const app=new Hono();
  app.use("*",async(c,next)=>{c.set("userId","user_staff");c.set("db",db);await next()});
  mountWorkspaceApplications(app,{isPlatformAdmin:async()=>admin});
  const patch=(id,status,expectedStatus="pending",origin="https://example.test")=>app.request("https://example.test/admin/access-requests",{method:"PATCH",headers:{"content-type":"application/json",origin},body:JSON.stringify({id,status,notes:"Admin note",expectedStatus})});
  return {app,patch,rows,counts:()=>({writes,reads})};
}
test("admin-only list and mutations do not touch data for nonadmin",async()=>{
  const f=fixture(false);
  assert.equal((await f.app.request("/admin/access-requests")).status,403);
  assert.equal((await f.patch(newestId,"approved")).status,403);
  assert.deepEqual(f.counts(),{writes:0,reads:0});
});
test("admin gets latest only and sees resume availability, not private path",async()=>{
  const f=fixture(),res=await f.app.request("/admin/access-requests"),json=await res.json();
  assert.equal(res.status,200);
  assert.equal(json.applications.length,1);
  assert.equal(json.applications[0].id,newestId);
  assert.equal(json.applications[0].has_resume,true);
  assert.equal("resume_path" in json.applications[0],false);
});
test("approve and withdraw latest with actor and notes; stale/origin attempts refused",async()=>{
  const f=fixture();
  assert.equal((await f.patch(newestId,"approved","pending","https://elsewhere.test")).status,403);
  assert.equal((await f.patch(oldId,"approved","withdrawn")).status,409);
  assert.equal(f.counts().writes,0);
  assert.equal((await f.patch(newestId,"approved")).status,200);
  assert.equal(f.rows[1].status,"approved");
  assert.equal(f.rows[1].reviewed_by,"user_staff");
  assert.equal(f.rows[0].status,"withdrawn");
  assert.equal((await f.patch(newestId,"declined","pending")).status,409);
  assert.equal((await f.patch(newestId,"withdrawn","approved")).status,200);
  assert.equal(f.rows[1].status,"withdrawn");
  assert.equal((await f.patch(newestId,"approved","withdrawn")).status,409);
  assert.equal(f.counts().writes,2);
});
test("latest dedupe and no resurrection of declined/withdrawn requests",()=>{
  assert.equal(validApplicationTransition("withdrawn","approved"),false);
  assert.equal(validApplicationTransition("approved","withdrawn"),true);
  assert.equal(latestApplications([{id:newestId,user_id:"a",requested_role:"organizer"},{id:oldId,user_id:"a",requested_role:"organizer"}]).length,1);
});
