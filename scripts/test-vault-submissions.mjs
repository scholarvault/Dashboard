import test from "node:test";
import assert from "node:assert/strict";
import {linkedVaultDocuments,findLinkedVaultVersion,linkedVaultVersionId,vaultAttachmentDisposition} from "../worker/vault-submissions.ts";
import {readMyPaperRows} from "../worker/paper-access.ts";
const owner="user_One",other="user_Two",email="qa@example.test";
const E="00000000-0000-4000-8000-000000000001",P="00000000-0000-4000-8000-000000000002",P2="00000000-0000-4000-8000-000000000003",V1="00000000-0000-4000-8000-000000000004",V2="00000000-0000-4000-8000-000000000005";
const v=(id,n,ext,p=P)=>({id,version_number:n,original_filename:"research."+ext,mime_type:ext==="pdf"?"application/pdf":"application/vnd.openxmlformats-officedocument.wordprocessingml.document",file_size:10,checksum:"a".repeat(64),storage_bucket:"conference-submissions",storage_path:E+"/guest/"+p+"/v"+n+"-file."+ext,created_at:"2026-12-28T11:00:00Z"});
const base={id:P,conference_edition_id:E,submission_number:"SV-TEST-ABCDE",submitted_at:"2026-12-27T00:00:00Z",edition:{short_name:"SVACS 2027"},versions:[v(V1,1,"pdf"),v(V2,2,"docx")]};
const guest={...base,paper_access_owner:null,paper_access_guest_id:"guest-1",paper_access_status:"verified",paper_access_email:email,paper_access_guest:{id:"guest-1",email_normalized:email,email_verified_at:"2026-12-26T00:00:00Z",claimed_user_id:null}};
function mockDb(papers,versions=base.versions){
 return {from(table){
  if(table==="conference_submission_versions"){
   let id;const q={select(c){assert.equal(c,"submission_id");return q},eq(c,x){assert.equal(c,"id");id=x;return q},async maybeSingle(){return {data:versions.find(x=>x.id===id)?{submission_id:P}:null,error:null}}};return q;
  }
  assert.equal(table,"conference_submissions");let rows=papers.slice();
  const q={select(){return q},eq(c,x){rows=rows.filter(r=>c==="owner_user_id"?r.paper_access_owner===x:c==="email_verification_status"?r.paper_access_status===x:r[c]===x);return q},is(c,x){assert.equal(c,"owner_user_id");rows=rows.filter(r=>r.paper_access_owner===x);return q},in(c,x){assert.equal(c,"paper_access_guest.email_normalized");rows=rows.filter(r=>x.includes(r.paper_access_guest?.email_normalized));return q},not(c){assert.equal(c,"paper_access_guest.email_verified_at");rows=rows.filter(r=>r.paper_access_guest?.email_verified_at!=null);return q},order(){return q},async range(a,b){return {data:rows.slice(a,b+1),error:null}}};return q;
 }};
}
const access=(emails)=>async(db,userId,env,origin,cols,filters)=>{const r=await readMyPaperRows(db,userId,emails,cols,filters);return {data:r.data.length===1?r.data[0]:null,error:r.error}};
test("verified guest lists exact PDF and DOCX once without private path or duplicated row",async()=>{
 const rows=await readMyPaperRows(mockDb([guest]),owner,[email],"id,versions");
 const list=linkedVaultDocuments([...rows.data,...rows.data]);
 assert.equal(list.length,2);assert.deepEqual(list.map(x=>x.id),["sent-"+V1,"sent-"+V2]);assert.equal(list[1].type,"docx");assert.equal(list[1].sent.version,2);assert.equal(list[0].storagePath,undefined);
 assert.equal(JSON.stringify(list).includes("conference-submissions"),false);
});
test("guest file checks same live authorization policy for exact historical version and denies foreign/unverified/claimed",async()=>{
 const get=(p,emails=[email],who=owner,id="sent-"+V1)=>findLinkedVaultVersion(mockDb([p]),who,{},"https://app.scholarvault.in",id,access(emails));
 assert.equal((await get(guest)).data.doc.sent.version,1);
 assert.equal((await get(guest,[email],owner,"sent-"+V2)).data.doc.type,"docx");
 assert.equal((await get(guest,[])).data,null);
 assert.equal((await get(guest,["another@example.test"],other)).data,null);
 assert.equal((await get({...guest,paper_access_status:"pending"})).data,null);
 assert.equal((await get({...guest,paper_access_guest:{...guest.paper_access_guest,claimed_user_id:other}})).data,null);
 assert.equal((await get({...guest,paper_access_owner:other})).data,null);
 assert.equal((await get({...guest,paper_access_owner:owner},[])).data.doc.sent.version,1);
 assert.equal((await get(guest,[email],owner,"sent-../../etc")).data,null);
});
test("invalid paths, unexpected buckets, missing files and malformed remote IDs fail closed",()=>{
 const row={...base,versions:[{...v(V1,1,"pdf"),storage_bucket:"research-vault"},{...v(V2,2,"pdf"),storage_path:E+"/guest/"+P2+"/private.pdf"}]};
 assert.deepEqual(linkedVaultDocuments([row]),[]);
 assert.equal(linkedVaultVersionId(V1),null);assert.equal(linkedVaultVersionId("sent-"+V1),V1);
 assert.equal(vaultAttachmentDisposition("research\r\n\".pdf").includes("\n"),false);
});
