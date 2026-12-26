import test from "node:test";
import assert from "node:assert/strict";
import {verifiedGuestPaper,verifiedPaperEmails} from "../worker/paper-access-core.ts";
import {readMyPaperRows,productionPaperEmails} from "../worker/paper-access.ts";
const owner="user_Own123",other="user_Other456",email="qa@example.test";
const proof={paper_access_owner:null,paper_access_guest_id:"guest-1",paper_access_status:"verified",paper_access_email:email,paper_access_guest:{id:"guest-1",email_normalized:email,email_verified_at:"2026-12-26T00:00:00Z",claimed_user_id:null}};
test("only matching verified Clerk addresses, not primary merely marked or an unrelated account",()=>{
 const account={id:owner,emailAddresses:[{emailAddress:" QA@example.test ",verification:{status:"verified"}},{emailAddress:"other@example.test",verification:{status:"unverified"}}]};
 assert.deepEqual(verifiedPaperEmails(owner,account),[email]);
 assert.deepEqual(verifiedPaperEmails(other,account),[]);
 assert.deepEqual(verifiedPaperEmails(owner,null),[]);
});
test("guest proof must be unowned, verified, exact guest email and unclaimed or same owner",()=>{
 assert.equal(verifiedGuestPaper(proof,owner,[email]),true);
 assert.equal(verifiedGuestPaper({...proof,paper_access_guest:{...proof.paper_access_guest,claimed_user_id:owner}},owner,[email]),true);
 for(const row of [{...proof,paper_access_owner:other},{...proof,paper_access_owner:owner},{...proof,paper_access_status:"pending"},{...proof,paper_access_email:"other@example.test"},{...proof,paper_access_guest_id:"different"},{...proof,paper_access_guest:{...proof.paper_access_guest,claimed_user_id:other}},{...proof,paper_access_guest:{...proof.paper_access_guest,email_verified_at:null}},{...proof,paper_access_guest:null}])
  assert.equal(verifiedGuestPaper(row,owner,[email]),false);
 assert.equal(verifiedGuestPaper(proof,owner,[]),false);
 assert.equal(verifiedGuestPaper(proof,other,["other@example.test"]),false);
});
test("preview or missing production Clerk identity cannot trigger lookup",async()=>{
 assert.deepEqual(await productionPaperEmails(owner,{CLERK_SECRET_KEY:"sk_live_fixture",NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:"pk_live_fixture"},"https://preview.app.scholarvault.in"),[]);
 assert.deepEqual(await productionPaperEmails(owner,{},"https://app.scholarvault.in"),[]);
});
function mockDb(rows){
 const calls=[];
 return {calls,db:{from(table){
  assert.equal(table,"conference_submissions");
  let result=rows.slice(),guest=false;
  const q={
   select(cols){guest=cols.includes("paper_access_guest:");calls.push({kind:"select",guest});return q;},
   eq(col,v){calls.push({kind:"eq",col,v});result=result.filter(r=>col==="owner_user_id"?r.paper_access_owner===v:col==="email_verification_status"?r.paper_access_status===v:r[col]===v);return q;},
   is(col,v){calls.push({kind:"is",col,v});assert.equal(col,"owner_user_id");result=result.filter(r=>r.paper_access_owner===v);return q;},
   in(col,v){calls.push({kind:"in",col,v});assert.equal(col,"paper_access_guest.email_normalized");result=result.filter(r=>v.includes(r.paper_access_guest?.email_normalized));return q;},
   not(col,op,v){calls.push({kind:"not",col,op,v});result=result.filter(r=>r.paper_access_guest?.email_verified_at!=null);return q;},
   order(){return q;},
   async range(a,b){return {data:result.slice(a,b+1),error:null};}
  };return q;
 }}};
}
test("same exact private query lists owner plus verified guest, denies claimed/unverified and strips registration",async()=>{
 const records=[
  {id:"own",submission_number:"SV-OWN",paper_access_owner:owner,submitted_at:"2026-12-20"},
  {id:"foreign",submission_number:"SV-FOREIGN",paper_access_owner:other,submitted_at:"2026-12-20"},
  {id:"guest-ok",submission_number:"SV-GUEST",...proof,registration:[{id:"someone-else"}],submitted_at:"2026-12-21"},
  {id:"guest-unverified",submission_number:"SV-BAD",...proof,paper_access_status:"pending"},
  {id:"guest-claimed",submission_number:"SV-CLAIMED",...proof,paper_access_guest:{...proof.paper_access_guest,claimed_user_id:other}},
  {id:"guest-email-mismatch",submission_number:"SV-MISMATCH",...proof,paper_access_email:"else@example.test"},
 ];
 const m=mockDb(records);
 const list=await readMyPaperRows(m.db,owner,[email],"id,submission_number,submitted_at,registration");
 assert.deepEqual(list.data.map(r=>r.id),["guest-ok","own"]);assert.equal(list.data[0].registration,undefined);
 assert.equal(list.data[0].paper_access_guest,undefined);
 assert.equal(m.calls.filter(x=>x.kind==="select").length,2);
 // Direct lookup uses exactly the same policy as list and never broadens it.
 const read=(id,emails=[email])=>readMyPaperRows(mockDb(records).db,owner,emails,"id",{id});
 assert.equal((await read("guest-ok")).data[0].id,"guest-ok");
 assert.equal((await read("guest-ok",[])).data.length,0);
 assert.equal((await read("foreign")).data.length,0);
 assert.equal((await read("guest-claimed")).data.length,0);
 assert.equal((await read("guest-unverified")).data.length,0);
 assert.equal((await read("guest-email-mismatch")).data.length,0);
 assert.equal((await read("own",[])).data[0].id,"own");
});
