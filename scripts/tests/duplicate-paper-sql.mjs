import assert from "node:assert/strict";
import fs from "node:fs";
import {randomUUID} from "node:crypto";
const {PGlite}=await import(process.env.SV_PGLITE_ENTRY||"@electric-sql/pglite");
const db=new PGlite();
await db.exec(fs.readFileSync(new URL("../../tests/fixtures/native-guest-schema.sql",import.meta.url),"utf8"));
await db.exec("create table public.conference_review_assignments(submission_id uuid);create table public.conference_reviewer_invitations(submission_id uuid);create table public.conference_decisions(submission_id uuid);");
await db.exec(fs.readFileSync(new URL("../../supabase/migrations/pending/20261228_duplicate_paper.sql",import.meta.url),"utf8"));
const one=async(sql,args=[])=> (await db.query(sql,args)).rows[0];
const e=randomUUID(),track=randomUUID(),c=randomUUID(),d=randomUUID();
const a=randomUUID(),b=randomUUID(),ca=randomUUID(),da=randomUUID();
const pair=["presenter@example.invalid","coauthor@example.invalid"];
for(const [id,email,name] of [[a,pair[0],"Presenter"],[b,pair[1],"Coauthor"]]){
 await db.query("insert into conference_guest_authors(id,email,full_name,email_verified_at) values($1,$2,$3,now())",[id,email,name]);
}
for(const [id,g,ref,title,state,screen] of [[c,a,"SV-FIX-C","Incorrect title","accepted","passed"],[d,b,"SV-FIX-D","Correct title","pending","pending"]]){
 await db.query("insert into conference_submissions(id,conference_edition_id,track_id,guest_author_id,submission_number,title,abstract,decision_status,screening_status,email_verification_status) values($1,$2,$3,$4,$5,$6,'Identical abstract',$7,$8,'verified')",[id,e,track,g,ref,title,state,screen]);
}
await db.query("insert into conference_submission_authors(id,submission_id,name,email,is_corresponding,is_presenting) values($1,$2,'Presenter',$3,true,true),($4,$5,'Coauthor',$6,true,true)",[ca,c,pair[0],da,d,pair[1]]);
const link=async({edition=e,reverse=false,emails=pair}={})=>(await one("select sv_link_duplicate_paper($1,$2,$3,'organizer',$4,true,$5) x",[edition,c,d,reverse,emails])).x;
assert.equal((await link({edition:randomUUID()})).status,"not_found");
assert.equal((await link({emails:[pair[0],"wrong@example.invalid"]})).status,"identity_unverified");
await db.query("update conference_guest_authors set email_verified_at=null where id=$1",[b]);
assert.equal((await link()).status,"identity_unverified");
await db.query("update conference_guest_authors set email_verified_at=now() where id=$1",[b]);
await db.query("insert into conference_review_assignments values($1)",[d]);assert.equal((await link()).status,"review_exists");await db.query("delete from conference_review_assignments");
await db.query("insert into conference_registrations(conference_edition_id,submission_id,user_id,registration_number,participant_type,participation_mode,payment_status) values($1,$2,'guest','R','presenter','virtual','paid')",[e,c]);
assert.equal((await link()).status,"registration_exists");await db.query("delete from conference_registrations");
assert.equal((await link()).status,"linked");assert.equal((await link()).status,"existing");
assert.equal((await one("select count(*)::int n from conference_submission_authors where submission_id=$1",[c])).n,2);
assert.equal((await one("select count(*)::int n from conference_submission_authors where submission_id=$1 and is_presenting",[c])).n,1);
assert.equal((await one("select title from conference_submissions where id=$1",[c])).title,"Correct title");
assert.equal((await one("select decision_status, withdrawn_at is not null as hidden from conference_submissions where id=$1",[d])).hidden,true);
await assert.rejects(db.query("insert into conference_registrations(conference_edition_id,submission_id,user_id,registration_number,participant_type,participation_mode) values($1,$2,'guest','R','presenter','virtual')",[e,d]),/Linked duplicate/);
assert.equal((await link({reverse:true})).status,"unlinked");
assert.equal((await one("select title from conference_submissions where id=$1",[c])).title,"Incorrect title");
assert.equal((await one("select count(*)::int n from conference_submission_authors where submission_id=$1",[c])).n,1);
assert.equal((await one("select withdrawn_at from conference_submissions where id=$1",[d])).withdrawn_at,null);
assert.equal((await link()).status,"linked");
assert.equal((await one("select sv_record_duplicate_letter_issue($1,$2,$3,$4,'organizer',null) ok",[e,c,d,ca])).ok,true);
assert.equal((await link({reverse:true})).status,"letter_or_decision_exists");
assert.equal((await one("select has_function_privilege('authenticated','sv_link_duplicate_paper(uuid,uuid,uuid,text,boolean,boolean,text[])','execute') ok")).ok,false);
assert.equal((await one("select has_function_privilege('service_role','sv_link_duplicate_paper(uuid,uuid,uuid,text,boolean,boolean,text[])','execute') ok")).ok,true);
assert.equal((await one("select count(*)::int n from conference_email_outbox")).n,0);
console.log("PASS duplicate paper link/idempotency, verified authors, review/payment protections, single presenter, reversal, no email and service-only RPC.");
await db.close();

