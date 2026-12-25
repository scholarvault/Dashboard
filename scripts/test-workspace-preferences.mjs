/** Isolated storage and destination rules, no user data. */
import assert from "node:assert/strict";
import {authorizedSpaces,preferenceSubject,normalizePreferences,readWorkspacePreferences,writeWorkspacePreferences,entryPath,observeWorkspace,safeAuthDestination,workspaceKey} from "../src/app/workspace-preferences.ts";
const all=authorizedSpaces({reviewer:true,organizer:true}),only=authorizedSpaces({reviewer:false,organizer:false});
assert.deepEqual(all,["research","review","organize"]);
assert.deepEqual(authorizedSpaces({reviewer:true,organizer:false}),["research","review"]);
assert.deepEqual(authorizedSpaces({reviewer:1,organizer:"true"}),["research"]);
assert.equal(preferenceSubject({live:true,error:null,data:{userId:"acct-a"}},"acct-a",true),"acct-a");
assert.equal(preferenceSubject({live:true,error:null,data:{userId:"acct-other"}},"acct-a",true),null);
assert.equal(preferenceSubject({live:false,error:null,data:{userId:"acct-a"}},"acct-a",true),null);
assert.equal(preferenceSubject({live:true,error:Error("denied"),data:{userId:"acct-a"}},"acct-a",true),null);
const map=new Map(),store={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
let p=readWorkspacePreferences("acct-a",all,store);assert.equal(entryPath(p,all),"/research");
p={...p,startup:"organize",resume:{organize:true,review:true,research:true}};
p=observeWorkspace(p,all,"organize","/organize/inbox");
p=observeWorkspace(p,all,"review","/review/assignments");
p=observeWorkspace(p,all,"research","/research/papers");
assert.equal(writeWorkspacePreferences("acct-a",all,p,store),true);
assert.equal(entryPath(readWorkspacePreferences("acct-a",all,store),all),"/organize/inbox");
assert.equal(entryPath(readWorkspacePreferences("acct-a",all,store),all,"review"),"/review/assignments");
assert.equal(entryPath(readWorkspacePreferences("acct-b",all,store),all),"/research");
assert.equal(entryPath(readWorkspacePreferences("acct-a",only,store),only),"/research/papers");
for(const [space,path,q,h] of [
 ["review","/review/assignments/private-id","",""],["organize","/organize/stage","",""],["research","/research/cv","",""],["research","/research/vault","?id=private",""],["research","/research/papers","","#edit"],["organize","/organize/money","",""]
])p=observeWorkspace(p,all,space,path,q,h);
assert.deepEqual(p.pages,{organize:"inbox",review:"assignments",research:"papers"});
assert.equal(entryPath({...p,startup:"last"},all),"/organize/inbox");
assert.equal(entryPath({...p,startup:"review"},["research","organize"]),"/research/papers");
assert.equal(entryPath(normalizePreferences({startup:"organize",last:"review",resume:{organize:true},pages:{organize:"../../anything"}},only),only),"/research");
assert.equal(workspaceKey("signed-out"),null);
assert.equal(writeWorkspacePreferences(null,all,p,store),false);
for(const path of ["/research/papers","/review/assignments/ABC-123","/meet/room-key?from=%2Freview","/c/conference-2026/submit","/i/SV-ABCD","/claim/token","/p/ref/register"]) assert.equal(safeAuthDestination(path),path);
for(const path of ["https://bad.invalid","//bad.invalid","/\\bad.invalid","/research/%2f%2fbad","/research/../meet/secret","/review/sign-in","/unknown","/research/%252f","/research/a/b/c"])assert.equal(safeAuthDestination(path),null,path);
assert.equal(safeAuthDestination("/"),"/");
console.log("PASS workspace preference scope, landing policy, revocation, safe resume and one-time direct links");
