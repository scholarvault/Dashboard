import assert from "node:assert/strict";
import { Hono } from "hono";
import { createClient } from "@supabase/supabase-js";
import { mountCatalogue } from "../worker/conference-catalogue.ts";
import { auditIdentity } from "../worker/audit/identity.ts";

// Exercise the real PostgREST query builder with an in-memory transport.
const requests=[];
const db=createClient("https://test.invalid","test",{
  auth:{persistSession:false,autoRefreshToken:false},
  global:{fetch:async(url,opts)=>{
    assert.equal(opts.method,"GET");
    requests.push(new URL(url));
    return Response.json([{id:"event",title:"Sample conference",starts_on:"2027-01-02",delivery_mode:"virtual",evidence_status:null}],{headers:{"Content-Range":"12-12/13"}});
  }}
});
const app=new Hono();
app.use("*",async(c,next)=>{c.set("db",db);await next()});
mountCatalogue(app);
const path="/real/researcher/catalogue";
assert.equal((await app.request(path+"?offset=-1")).status,400);
assert.equal(requests.length,0);
const response=await app.request(path+"?q=energy+summit&country=India&month=2027-01&mode=online&calls=soon&offset=12");
assert.equal(response.status,200);
const page=await response.json();
assert.equal(page.total,13);
assert.equal(page.items[0].online,true);
assert.equal(page.items[0].evidence,null);
const q=requests[0].searchParams;
assert.equal(q.get("is_active"),"eq.true");
assert.equal(q.get("limit"),"12");
assert.equal(q.get("offset"),"12");
assert.equal(q.get("country_name"),"ilike.%India%");
assert.equal(q.get("order"),"submission_deadline.asc,starts_on.asc,id.asc");
assert.ok(q.getAll("starts_on").includes("lt.2027-02-01"));
assert.equal(q.getAll("or").length,3);
assert.equal(q.getAll("submission_deadline").length,2);
assert.equal(q.has("evidence_status"),false);
const a="https://example.org/events/ai?year=2027";
assert.equal(auditIdentity(a),auditIdentity(a+"&utm_campaign=news"));
assert.notEqual(auditIdentity(a),auditIdentity(a.replace("ai","law")));
assert.notEqual(auditIdentity(a),auditIdentity(a.replace("2027","2028")));
assert.notEqual(auditIdentity(a,"AI","2027-01-01"),auditIdentity(a,"AI","2027-12-01"));
assert.notEqual(auditIdentity(a,"AI"),auditIdentity(a,"Energy"));
assert.equal(auditIdentity("javascript:void(0)"),null);
console.log("Catalogue pagination, filters, unreviewed records and edition matching passed.");
