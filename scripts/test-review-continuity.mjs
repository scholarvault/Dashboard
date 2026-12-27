import assert from "node:assert/strict";
import {reviewDays} from "../src/app/review/deadline.ts";
import {resolveWorkspaceAccess} from "../worker/workspace-access.ts";
const now=Date.parse("2026-12-27T12:00:00Z");
for(const [offset,days] of [[-1,-1],[0,-1],[1,0],[-86400001,-2],[86400000,1]]){
 assert.equal(reviewDays(new Date(now+offset).toISOString(),now),days);
}
assert.equal(reviewDays(null,now),null);
assert.equal(reviewDays("invalid",now),null);
const db={from(table){
 const q={select(){return q},order(){return q},in(){return q},eq(key,id){
 if(table==="conference_review_assignments"){assert.equal(key,"reviewer_user_id");q.user=id}
 return q},then(resolve){return Promise.resolve({data:table==="conference_review_assignments"&&q.user==="owner"?[{status:"completed"}]:[],error:null}).then(resolve)}};
 return q
}};
for(const user of ["owner","other"]){
 const r=await resolveWorkspaceAccess(db,user,false);
 assert.equal(r.workspaces.reviewer,user==="owner");
 assert.equal(r.workspaces.organizer,false);
}
console.log("PASS review instants, completed assignment history and account isolation");
