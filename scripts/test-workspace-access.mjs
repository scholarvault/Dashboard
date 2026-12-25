import assert from "node:assert/strict";
import { test } from "node:test";
import { deriveWorkspaceAccess, resolveWorkspaceAccess } from "../worker/workspace-access.ts";

const now = Date.parse("2026-12-25T12:00:00Z");
const active = {status:"submission_open", lifecycle_status:"live", ends_at:"2027-02-06T15:00:00Z"};
const completed = {status:"completed", lifecycle_status:"completed", ends_at:"2026-11-14T15:00:00Z"};
const derive = (m=[],o=[],r=[],i=[],admin=false) => deriveWorkspaceAccess(m,o,r,i,admin,now);
const approved = role => ({requested_role:role,status:"approved",reviewed_at:"2026-12-24",reviewed_by:"user_staff"});
test("research-only account, pending application, and historical reviewer do not grant workspace",()=>{
  assert.deepEqual(derive([{role:"reviewer",edition:completed}],[],[{requested_role:"organizer",status:"pending"}]),{workspaces:{researcher:true,reviewer:false,organizer:false},canCreateConference:false});
  assert.equal(derive([],[],[{requested_role:"organizer",status:"approved"}]).canCreateConference,false);
});
test("active reviewer and valid invitation; expired, closed and withdrawn records do not grant access",()=>{
  assert.equal(derive([{role:"reviewer",edition:active}]).workspaces.reviewer,true);
  assert.equal(derive([],[],[],[{status:"invited",edition:active,expires_at:"2026-12-26"}]).workspaces.reviewer,true);
  assert.equal(derive([],[],[],[{status:"invited",edition:active,expires_at:"2026-12-24"}]).workspaces.reviewer,false);
  assert.equal(derive([],[],[],[{status:"invited",edition:completed,expires_at:"2026-12-26"}]).workspaces.reviewer,false);
  assert.equal(derive([],[],[],[{status:"accepted",edition:active}]).workspaces.reviewer,false);
  assert.equal(derive([],[],[approved("reviewer")]).workspaces.reviewer,true);
  assert.equal(derive([],[],[{requested_role:"reviewer",status:"withdrawn"},approved("reviewer")]).workspaces.reviewer,false);
});
test("reviewed first-time organizer can create; member grants and platform admin remain distinct",()=>{
  assert.equal(derive([],[],[approved("organizer")]).canCreateConference,true);
  assert.equal(derive([{role:"chair",edition:active}]).canCreateConference,true);
  assert.equal(derive([{role:"certificate_manager",edition:active}]).workspaces.organizer,true);
  assert.equal(derive([{role:"certificate_manager",edition:active}]).canCreateConference,false);
  assert.equal(derive([],[],[],[],true).canCreateConference,true);
  assert.equal(derive([],[{role:"owner"}]).canCreateConference,true);
  assert.equal(derive([],[{role:"finance"}]).canCreateConference,false);
  assert.equal(derive([],[{role:"viewer"}]).workspaces.organizer,false);
});
test("database lookup failure rejects instead of inventing permissions", async()=>{
  const db = {from(name){const q={select(){return q},eq(){return q},order(){return q},in(){return q},then(resolve){return Promise.resolve({data:[],error:name==="conference_members"?{message:"fail"}:null}).then(resolve)}};return q}};
  await assert.rejects(resolveWorkspaceAccess(db,"user_test",false),/could not be verified/i);
});
