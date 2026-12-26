/** Scratch-only PostgreSQL fixture. Install PGlite in a temporary directory,
 * then set PGLITE_MODULE to its absolute dist/index.js. Never uses network or
 * production DB; all fixture identities are synthetic. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
if (!process.env.PGLITE_MODULE) throw Error('Set PGLITE_MODULE to local PGlite installation');
const { PGlite }=await import(pathToFileURL(process.env.PGLITE_MODULE).href);
const db=new PGlite();
await db.exec(`
create role anon; create role authenticated; create role service_role;
create table conference_editions(id uuid primary key,slug text,name text,status text,registration_opens_at timestamptz,registration_closes_at timestamptz);
create table conference_registration_categories(id uuid primary key,conference_edition_id uuid,is_active boolean,opens_at timestamptz,closes_at timestamptz);
create table conference_guest_authors(id uuid primary key,email text,email_verified_at timestamptz,claimed_user_id text);
create table conference_submissions(id uuid primary key,conference_edition_id uuid,guest_author_id uuid,email_verification_status text,decision_status text,custom_answers jsonb);
create table conference_guest_sessions(id uuid primary key,submission_id uuid,expires_at timestamptz,revoked_at timestamptz);
create table user_profiles(clerk_id text,notification_preferences jsonb);
create table conference_registrations(id uuid primary key,conference_edition_id uuid,category_id uuid,submission_id uuid,user_id text,registration_number text,attendee_snapshot jsonb,custom_answers jsonb,currency text,amount_due numeric,payment_status text,registration_status text);
create table conference_native_guest_requests(edition_id uuid,flow text,record_id uuid,reference text,state text,email_session_hash text,email_session_expires_at timestamptz);
create table conference_native_checkout_attempts(id uuid primary key,registration_id uuid,environment text,state text,provider_checkout_id text,amount numeric,currency text,created_at timestamptz,updated_at timestamptz);
create table conference_payments(registration_id uuid);
create table conference_participants(registration_id uuid);
create table conference_notifications(user_id text,conference_edition_id uuid,notification_type text,title text,body text,action_label text,audience text,severity text,dedupe_key text,created_by text,expires_at timestamptz,unique(user_id,dedupe_key));
`);
await db.exec(await fs.readFile(new URL('../supabase/migrations/pending/20261226_conference_guest_checkout_recovery.sql',import.meta.url),'utf8'));
const E='10000000-0000-4000-8000-000000000001',C='10000000-0000-4000-8000-000000000002';
await db.query("insert into conference_editions values($1,'fixture-conference','Synthetic QA','published',now()-interval '1 day',now()+interval '1 day')",[E]);
await db.query("insert into conference_registration_categories values($1,$2,true,now()-interval '1 day',now()+interval '1 day')",[C,E]);
function id(n){return '20000000-0000-4000-8000-'+String(n).padStart(12,'0')}
async function fixture(n,{verified=true,age=61,environment='live_mode',attemptState='open',payment=false,participant=false}={}){
 const reg=id(n),author=id(n+100),sub=id(n+200),session=id(n+300),attempt=id(n+400);
 const email='fixture-'+n+'@example.test',ref='SV-FIXTURE-'+n,provider='cks_FixtureSession'+n+12345678,hash='fixture-cookie-'+n;
 if(verified){
   await db.query("insert into conference_guest_authors values($1,$2,now(),'fixture-user-'||$3)",[author,email,String(n)]);
   await db.query("insert into conference_submissions values($1,$2,$3,'verified','accepted',jsonb_build_object('author_email',$4::text))",[sub,E,author,email]);
   await db.query("insert into conference_guest_sessions values($1,$2,now()+interval '1 day',null)",[session,sub]);
 }
 await db.query("insert into conference_registrations values($1,$2,$3,$4,'guest_'||$5,$5,jsonb_build_object('email',$6::text),'{\"source\":\"native_guest\"}','USD',99,'awaiting_payment','pending')",[reg,E,C,verified?sub:null,ref,email]);
 await db.query("insert into conference_native_guest_requests values($1,'registration',$2,$3,'ready',$4,now()+interval '1 day')",[E,reg,ref,hash]);
 await db.query("insert into conference_native_checkout_attempts values($1,$2,$3,$4,$5,99,'USD',now()-($6::int*interval '1 minute'),now()-($6::int*interval '1 minute'))",[attempt,reg,environment,attemptState,provider,age]);
 if(payment)await db.query("insert into conference_payments values($1)",[reg]);
 if(participant)await db.query("insert into conference_participants values($1)",[reg]);
 return {reg,session:verified?session:null,author,sub,attempt,provider,hash,email,ref};
}
async function call(sql,args){return (await db.query("select "+sql+" as v",args)).rows[0].v}
const track=(f,intent='track',origin='https://app.scholarvault.in',hash=f.hash,session=f.session)=>call('sv_guest_recovery_track($1,$2,$3,$4,$5,$6)',[E,f.reg,hash,intent,session,origin]);
const notify=(f,admins=['fixture_admin'],email=true)=>call('sv_guest_recovery_notify($1,$2,$3,$4,$5)',[f.reg,f.attempt,f.provider,admins,email]);
const claim=f=>call('sv_guest_recovery_claim_email($1,$2,$3)',[f.reg,f.attempt,f.provider]);
const A=await fixture(1);
assert.equal(await track(A,'opt_in','https://preview.app.scholarvault.in'),false);
assert.equal(await track(A,'opt_in',undefined,'wrong-cookie'),false);
assert.equal(await track(A,'opt_in',undefined,A.hash,id(999)),false);
assert.equal(await track(A,'opt_in'),true);
assert.equal(await notify(A,[]),false);
assert.equal(await notify(A,['fixture_admin','fixture_admin']),true);
assert.equal(await notify(A),false);
const m=await claim(A);assert.deepEqual(m,{email:A.email,slug:'fixture-conference',reference:A.ref});
assert.equal(await claim(A),null);
const count=await call("(select count(*)::int from conference_notifications where user_id='fixture_admin')",[]);
assert.equal(count,1);
const B=await fixture(2,{verified:false});
assert.equal(await track(B,'opt_in'),false);
assert.equal(await track(B),true);
assert.equal(await notify(B),true);
assert.equal(await claim(B),null); // admin-only, no unverified email reminder
const C1=await fixture(3,{age:59});assert.equal(await track(C1,'opt_in'),true);assert.equal(await notify(C1),false);
const D=await fixture(4,{environment:'test_mode'});assert.equal(await track(D,'opt_in'),true);assert.equal(await notify(D),false);
const F=await fixture(5,{attemptState:'reserved'});assert.equal(await track(F),true);assert.equal(await notify(F),false);
const G=await fixture(6,{payment:true});assert.equal(await track(G,'opt_in'),true);assert.equal(await notify(G),false);
const H=await fixture(7,{participant:true});assert.equal(await track(H),true);assert.equal(await notify(H),false);
const I=await fixture(8);assert.equal(await track(I,'opt_in'),true);assert.equal(await notify(I),true);assert.equal(await track(I,'opt_out'),true);assert.equal(await claim(I),null);
const J=await fixture(9);assert.equal(await track(J,'opt_in'),true);assert.equal(await notify(J),true);await db.query("update conference_registrations set payment_status='paid' where id=$1",[J.reg]);assert.equal(await claim(J),null);
const K=await fixture(10);assert.equal(await track(K,'opt_in'),true);assert.equal(await notify(K),true);await db.query("update conference_guest_sessions set revoked_at=now() where id=$1",[K.session]);assert.equal(await claim(K),null);
const L=await fixture(11);assert.equal(await track(L,'opt_in'),true);assert.equal(await notify(L),true);await db.query("insert into user_profiles values('fixture-user-11','{\"email\":false}')");assert.equal(await claim(L),null);
const M=await fixture(12);assert.equal(await track(M,'opt_in'),true);assert.equal(await notify(M),true);await db.query("update conference_native_checkout_attempts set state='closed' where id=$1",[M.attempt]);assert.equal(await claim(M),null);
const N=await fixture(13);assert.equal(await track(N,'opt_in'),true);assert.equal(await notify(N,undefined,false),true);assert.equal(await claim(N),null);
for (const role of ['anon','authenticated']){
 const privileges=await db.query("select has_table_privilege($1,'conference_guest_checkout_recovery','SELECT') t,has_function_privilege($1,'sv_guest_recovery_claim_email(uuid,uuid,text)','EXECUTE') f",[role]);
 assert.deepEqual(privileges.rows,[{t:false,f:false}]);
}
assert.equal((await db.query("select has_function_privilege('service_role','sv_guest_recovery_notify(uuid,uuid,text,text[],boolean)','EXECUTE') as ok")).rows[0].ok,true);
await db.close();
console.log('PASS local PostgreSQL recovery schema: 13 synthetic groups including authorization, preview, 59/61 min, opt-in/out, paid and active provider replacement, atomic claims and dedupe, RLS/grants.');
