import {test} from "node:test";
import assert from "node:assert/strict";
import {shortlist,reviewBatch} from "../src/app/organizer/stories/daily-review.ts";
const now=Date.parse("2026-12-30T01:00:00Z");
const items=Array.from({length:8},(_,i)=>({id:String(i),title:"Research "+i,source:"Example",region:"India",category:"Research",url:"https://example.org",intro:"Summary",points:["Point"],createdAt:new Date(now).toISOString(),updatedAt:"original",status:"pending"}));
test("shortlist excludes old, repeated, published and sensitive items",()=>{
 const list=shortlist([...items.slice(0,2),items[0],{...items[2],category:"Integrity"},{...items[3],status:"published"},{...items[4],createdAt:"2025-01-01"}],now);
 assert.deepEqual(list.map(x=>x.id),["0","1"]);
 assert.equal(shortlist(items,now).length,6);
});
test("schedule uses returned version, three per day, skips conflicted approvals",async()=>{
 const calls=[];
 const start="2027-01-02T10:30:00";
 const result=await reviewBatch(shortlist(items,now),"schedule",start,async(row,action,slot)=>{
   if(row.id==="2")throw Error("Conflict");
   if(action==="schedule")calls.push([row.id,row.updatedAt,new Date(slot).getDate()]);
   return {...row,updatedAt:"new",status:"approved"};
 },now);
 assert.deepEqual(result,{done:5,failed:["Research 2"]});
 assert.deepEqual(calls.map(c=>c[2]),[2,2,3,3,3]);
 assert.ok(calls.every(c=>c[1]==="new"));
});
test("approval only never publishes and invalid times send no requests",async()=>{
 const calls=[];
 const send=async(row,a)=>{calls.push(a);return {...row,status:"approved"}};
 await reviewBatch([items[0]],"approve","",send,now);
 await assert.rejects(reviewBatch([items[1]],"schedule","",send,now));
 assert.deepEqual(calls,["approve"]);
});
