import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {summarize,windowFor,firecrawlBalance} from '../worker/usage-report.ts';
const now=Date.parse("2026-12-28T01:30Z");
const event=(created_at,credits=1,mode="ask")=>({created_at,credits,user_id:"qa",mode,paise:3});
test('IST midnight, hourly buckets, zero credit calls and excluded receipts',()=>{
 const r=summarize([event("2026-12-27T18:29Z"),event("2026-12-27T18:30Z"),event("2026-12-28T01:00Z",0),event("2026-12-28T01:00Z",0,"purchase:id")],[], "today",now);
 assert.equal(r.total.requests,2);assert.equal(r.total.credits,1);assert.equal(r.daily[0].credits,1);assert.equal(r.daily.length,24);assert.equal(r.total.paise,6);
});
test('rolling windows and first day of calendar month',()=>{
 assert.equal(windowFor("week",now).days,7);assert.equal(windowFor("30d",now).days,30);
 assert.equal(windowFor("month",Date.parse("2026-12-31T19:00Z")).days,1);
});
test('wallet audit compares whole UTC month even on empty days',()=>{
 const r=summarize([event("2026-12-11T11:00Z",89)],[{user_id:"qa",used:101}],"today",now);
 assert.equal(r.total.requests,0);assert.equal(r.gaps[0].used-r.gaps[0].logged,12);
});
test('missing Firecrawl key never implies a live balance',async()=>assert.equal(await firecrawlBalance(),null));
test('admin gate precedes data access and sidebar link is conditional',()=>{
 const route=readFileSync("worker/index.ts","utf8").split('app.get("/admin/usage-report"')[1].split('app.get(')[0];
 assert.match(route,/private, no-store/);assert.match(route,/if\(!\(await isPlatformAdmin\(c\)\)\)return .*403[\s\S]*report\(db/);
 assert.match(readFileSync("src/shell/nav.ts","utf8"),/admin \? .*id: "usage"/);
});
