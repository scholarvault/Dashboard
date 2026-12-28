import assert from "node:assert/strict";
import fs from "node:fs";
import {randomUUID,createHash} from "node:crypto";
const {PGlite}=await import(process.env.SV_PGLITE_ENTRY||"@electric-sql/pglite");
const db=new PGlite();
await db.exec(fs.readFileSync(new URL("../../tests/fixtures/native-guest-schema.sql",import.meta.url),"utf8"));
await db.exec(fs.readFileSync(new URL("../../supabase/migrations/pending/20261226_native_guest_intake.sql",import.meta.url),"utf8"));
// The previous fixture schema did not include reviewer assignments; the narrow
// projection required by the revision transaction mirrors the live relation.
await db.exec("create table public.conference_review_assignments(submission_id uuid not null, reviewer_user_id text not null)");
await db.exec(fs.readFileSync(new URL("../../supabase/migrations/pending/20261228_guest_revision.sql",import.meta.url),"utf8"));
const one=async(sql,args=[])=> (await db.query(sql,args)).rows[0];
const e=randomUUID(),track=randomUUID(),paper=randomUUID(),attempt=randomUUID(),lease=randomUUID();
await db.query("insert into conference_editions(id,series_id,organization_id,name,slug,short_name,status,created_by) values($1,$2,$3,'Synthetic conference','fixture','FIX','submission_open','fixture_user')",[e,randomUUID(),randomUUID()]);
await db.query("insert into conference_tracks(id,conference_edition_id,name,code) values($1,$2,'Fixture track','fixture')",[track,e]);
await one("select sv_guest_reserve($1,'abstract',$2,'payload','eh','ip',$3) as x",[e,attempt,lease]);
const d={email:"fixture@example.invalid",name:"Fixture Author",institution:"Fixture University",country:"India",track,title:"Fixture title",abstract:"Synthetic test manuscript abstract for guest revision validation.",keywords:["fixture","research","test"],coauthors:"",studentGrant:false};
await one("select sv_guest_complete_abstract($1,$2,$3,'SV-FIX-001',$4,$5,$6,'tokenhash','https://invalid.example') as x",[e,attempt,lease,paper,d,{path:"fixture/path",name:"abstract.pdf",mime:"application/pdf",size:123,checksum:"hash"}]);
const session=randomUUID();
const checksum=createHash("sha256").update("synthetic version").digest("hex");
const response="Point-by-point revisions made in the synthetic fixture.";
const revise=async({edition=e,id=paper,sessionId=session,expected=1,revision=randomUUID(),digest=checksum,note=response}={})=>{
 const file={name:"revision.pdf",mime:"application/pdf",size:123,checksum:digest,path:`${edition}/guest/${id}/revisions/${revision}-revision.pdf`};
 return (await one("select sv_guest_submit_revision($1,$2,$3,$4,$5,$6,$7) as x",[edition,id,sessionId,expected,revision,file,note])).x;
};
assert.equal((await revise()).status,"forbidden"); // no verified email/session
await one("select sv_guest_confirm($1,'tokenhash','sessionhash') as x",[e]);
const actual=(await one("select id from conference_guest_sessions where submission_id=$1",[paper])).id;
assert.equal((await revise({sessionId:actual})).status,"closed"); // no request
await db.query("update conference_submissions set decision_status='minor_revision',revision_due_at=now()+interval '1 day' where id=$1",[paper]);
assert.equal((await revise({sessionId:randomUUID()})).status,"forbidden");
assert.equal((await revise({sessionId:actual,edition:randomUUID()})).status,"forbidden");
await db.query("update conference_guest_sessions set revoked_at=now() where id=$1",[actual]);
assert.equal((await revise({sessionId:actual})).status,"forbidden");
await db.query("update conference_guest_sessions set revoked_at=null,expires_at=now()-interval '1 second' where id=$1",[actual]);
assert.equal((await revise({sessionId:actual})).status,"forbidden");
await db.query("update conference_guest_sessions set expires_at=now()+interval '1 day' where id=$1",[actual]);
await db.query("update conference_submissions set owner_user_id='fixture_clerk' where id=$1",[paper]);
assert.equal((await revise({sessionId:actual})).status,"forbidden");
await db.query("update conference_submissions set owner_user_id=null where id=$1",[paper]);
await db.query("update conference_guest_authors set claimed_user_id='fixture_claimed' where id=(select guest_author_id from conference_submissions where id=$1)",[paper]);
assert.equal((await revise({sessionId:actual})).status,"forbidden"); // claimed guest identity, even with null paper owner
await db.query("update conference_guest_authors set claimed_user_id=null where id=(select guest_author_id from conference_submissions where id=$1)",[paper]);
await db.query("update conference_submissions set revision_due_at=now()-interval '1 day' where id=$1",[paper]);
assert.equal((await revise({sessionId:actual})).status,"closed");
await db.query("update conference_submissions set revision_due_at=now()+interval '1 day' where id=$1",[paper]);
assert.equal((await revise({sessionId:actual,expected:2})).status,"stale");
const created=await revise({sessionId:actual});
assert.equal(created.status,"created");assert.equal(created.version,2);
const retry=await revise({sessionId:actual});assert.equal(retry.status,"existing");assert.equal(retry.id,created.id);assert.equal(retry.path,created.path);
assert.equal((await revise({sessionId:actual,note:"Different point-by-point response for stale version"})).status,"stale");
assert.equal((await one("select count(*)::int n from conference_submissions")).n,1);
assert.equal((await one("select count(*)::int n from conference_submission_versions where submission_id=$1",[paper])).n,2);
assert.equal((await one("select count(*)::int n from conference_submission_events where event_type='revision_submitted'")).n,1);
assert.equal((await one("select count(*)::int n from conference_email_outbox where template_key='revision_received'")).n,1);
assert.equal((await one("select idempotency_key from conference_email_outbox where template_key='revision_received'")).idempotency_key,"revision_received:"+paper+":"+created.id);
assert.equal((await one("select submission_number,decision_status,review_status from conference_submissions where id=$1",[paper])).decision_status,"pending");
await db.query("insert into conference_review_assignments(submission_id,reviewer_user_id) values($1,'reviewer')",[paper]);
await db.query("update conference_submissions set decision_status='major_revision' where id=$1",[paper]);
assert.equal((await revise({sessionId:actual,expected:2,note:"Fixture response for the second requested revision."})).version,3);
assert.equal((await one("select review_status from conference_submissions where id=$1",[paper])).review_status,"assigned");
assert.equal((await one("select count(*)::int n from conference_submission_versions where submission_id=$1",[paper])).n,3);
assert.equal((await one("select count(*)::int n from conference_email_outbox where template_key='revision_received'")).n,2);
assert.equal((await one("select has_function_privilege('anon','public.sv_guest_submit_revision(uuid,uuid,uuid,integer,uuid,jsonb,text)','EXECUTE') as ok")).ok,false);
assert.equal((await one("select has_function_privilege('authenticated','public.sv_guest_submit_revision(uuid,uuid,uuid,integer,uuid,jsonb,text)','EXECUTE') as ok")).ok,false);
assert.equal((await one("select has_function_privilege('service_role','public.sv_guest_submit_revision(uuid,uuid,uuid,integer,uuid,jsonb,text)','EXECUTE') as ok")).ok,true);
console.log("PASS: guest revision transaction, ownership, unverified/revoked/expired session, cross-edition, deadline, stale/retry, v2/v3, events, outbox, grants.");
await db.close();
