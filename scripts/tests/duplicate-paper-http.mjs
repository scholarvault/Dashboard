/* Runs real mounted HTTP handlers against local PostgreSQL-WASM and in-memory storage;
 * no real mail, providers or external HTTP. See SV_PGLITE_ENTRY in test README. */
import {registerHooks} from 'node:module';
registerHooks({resolve(spec,ctx,next){try{return next(spec,ctx)}catch(e){if(spec.startsWith('.')&&!/\.[tj]sx?$/.test(spec)){for(const ext of ['.ts','.tsx','.js'])try{return next(spec+ext,ctx)}catch{} }throw e;}}});
const {PGlite}=await import(process.env.SV_PGLITE_ENTRY || '@electric-sql/pglite');
const {Hono}=await import('hono');
const {mountConferenceWorkflow}=await import('../../worker/prod/mount.ts');
const {mountExtras}=await import('../../worker/prod/extras.ts');
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
process.env.NODE_ENV="test"; // Existing mail dispatcher remains dry-run regardless of native flag.
const database=new PGlite();
await database.exec(fs.readFileSync(new URL('../../tests/fixtures/native-guest-schema.sql',import.meta.url),'utf8'));
await database.exec(fs.readFileSync(new URL('../../supabase/migrations/pending/20261226_native_guest_intake.sql',import.meta.url),'utf8'));
await database.exec("create table public.conference_review_assignments(submission_id uuid not null, reviewer_user_id text not null)");
await database.exec("create table public.conference_decisions(submission_id uuid not null, decision text, public_comments text, decided_at timestamptz)");
await database.exec(fs.readFileSync(new URL('../../supabase/migrations/pending/20261228_guest_revision.sql',import.meta.url),'utf8'));
await database.exec('create table public.conference_reviewer_invitations(submission_id uuid);create table public.conference_members(conference_edition_id uuid,user_id text,status text,role text);create table public.user_profiles(clerk_id text,name text,email text);');
await database.exec(fs.readFileSync(new URL('../../supabase/migrations/pending/20261228_duplicate_paper.sql',import.meta.url),'utf8'));
const ed=randomUUID(),track=randomUUID(),cat=randomUUID();
await database.query("insert into conference_editions(id,series_id,organization_id,name,slug,short_name,status,created_by,website_url,allowed_embed_origins) values($1,$2,$3,'Synthetic conference','fixture','FIX','submission_open','fixture_user','https://official.example.invalid',array['https://official.example.invalid'])",[ed,randomUUID(),randomUUID()]);
await database.query("insert into conference_tracks(id,conference_edition_id,name,code) values($1,$2,'Fixture track','fixture')",[track,ed]);
await database.query("insert into conference_registration_categories(id,conference_edition_id,name,code,participant_type,amount,currency) values($1,$2,'Delegate','fixture_delegate','delegate',2500,'INR')",[cat,ed]);
const files=new Map();
const sqlName=x=>{if(!/^[a-z_]+$/.test(x))throw Error('bad fixture name');return '"'+x+'"'};
class Query {
 constructor(table){this.table=table;this.conditions=[];this.params=[];this.limitN=null;this.single=false;this.updateData=null;}
 select(){return this;}
 eq(key,val){this.conditions.push(sqlName(key)+'=$'+(this.params.push(val)));return this;}
 gt(key,val){this.conditions.push(sqlName(key)+'>$'+(this.params.push(val)));return this;}
 lt(key,val){this.conditions.push(sqlName(key)+'<$'+(this.params.push(val)));return this;}
 is(key,val){if(val!==null)throw Error('fixture is');this.conditions.push(sqlName(key)+' is null');return this;}
 in(key,vals){this.conditions.push(sqlName(key)+' in ('+vals.map(v=>'$'+this.params.push(v)).join(',')+')');return this;}
 or(){return this;} order(){return this;} range(){return this;} limit(n){this.limitN=n;return this;}
 update(data){this.updateData=data;return this;}
 maybeSingle(){this.single=true;return this;}
 then(resolve,reject){return this.run().then(resolve,reject);}
 async run(){try{
  const where=this.conditions.length?' where '+this.conditions.join(' and '):'';
  let sql='select * from '+sqlName(this.table)+where+(this.limitN?' limit '+this.limitN:'');
  if(this.updateData)sql='update '+sqlName(this.table)+' set '+Object.entries(this.updateData).map(([k,v])=>sqlName(k)+'=$'+this.params.push(v)).join(',')+where+' returning *';
  let rows=(await database.query(sql,this.params)).rows;
  if(this.table==='conference_submissions')rows=rows.map(r=>({...r,paper_access_owner:r.owner_user_id}));
  if(this.table==='conference_editions')rows=rows.map(r=>({...r,series:{acronym:'FIX'},organization:{name:'Fixture'}}));
  if(this.table==='conference_submissions')for(const r of rows){r.authors=(await database.query('select * from conference_submission_authors where submission_id=$1',[r.id])).rows;r.track={name:'Fixture track'};r.versions=(await database.query('select version_number,version_type,original_filename,file_size,created_at from conference_submission_versions where submission_id=$1',[r.id])).rows;r.decisions=(await database.query('select * from conference_decisions where submission_id=$1',[r.id])).rows;r.events=(await database.query('select event_type,reason,created_at,visible_to_author from conference_submission_events where submission_id=$1',[r.id])).rows;}
  if(this.table==='conference_registrations')for(const r of rows){r.category=(await database.query('select * from conference_registration_categories where id=$1',[r.category_id])).rows[0];r.edition={slug:'fixture',name:'Synthetic conference'};}
  return {data:this.single?rows[0]??null:rows,error:null};
 }catch(e){return {data:null,error:{code:e.code||'fixture',message:e.message}};}}
}
const db={from:t=>new Query(t),rpc:async(name,args={})=>{try{let values=Object.values(args),params=Object.keys(args).map((k,i)=>sqlName(k)+' => $'+(i+1));const {rows}=await database.query('select '+sqlName(name)+'('+params.join(',')+') as result',values);return {data:rows[0]?.result??null,error:null}}catch(e){return {data:null,error:{code:e.code||'fixture',message:e.message}}}},
 storage:{from:()=>({upload:async(path,bytes)=>{if(files.has(path))return{error:{code:'duplicate'}};files.set(path,bytes);return{error:null}},remove:async(paths)=>{paths.forEach(p=>files.delete(p));return{error:null}}})}};
const app=new Hono().basePath('/api');app.use('*',async(c,next)=>{c.set('db',db);c.set('userId',c.req.header('x-fixture-user')||null);return next();});mountConferenceWorkflow(app);mountExtras(app);
const origin='https://preview.example.invalid',env={SUPABASE_SERVICE_ROLE_KEY:'fixture-service-role-key-not-real-1234567890',GUEST_NATIVE_ENABLED:'true',GUEST_NATIVE_EMAIL_ENABLED:'true',GUEST_NATIVE_PUBLIC_ORIGIN:origin,RESEND_API_KEY:'fixture-resend-key-not-real',NEXT_PUBLIC_SUPABASE_URL:'https://database.example.invalid',NODE_ENV:'test'};
const queued=[];const context={waitUntil(p){queued.push(p)},passThroughOnException(){}};
let external=0;const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{external++;throw Error('External network prohibited in fixture');};
const send=async(path,method='GET',body,cookie='',originHeader=origin,customEnv=env,user='')=>{
 const headers=new Headers({'CF-Connecting-IP':'192.0.2.44'});if(method!=='GET')headers.set('Origin',originHeader);if(cookie)headers.set('Cookie',cookie);if(user)headers.set('x-fixture-user',user);
 if(body&&!(body instanceof FormData)){headers.set('Content-Type','application/json');body=JSON.stringify(body);}
 return app.fetch(new Request(origin+'/api/conferences/'+path,{method,headers,body}),customEnv,context);
};

await database.query("insert into conference_members values($1,'organizer','active','organizer')",[ed]);
const p=randomUUID(),d=randomUUID(),g1=randomUUID(),g2=randomUUID(),a1=randomUUID(),a2=randomUUID();
const {hashSecret,guestSessionCookie}=await import("../../worker/prod/src/features/conferences/guestAccess.ts");
for(const [id,g,author,ref,email,name,status,screen] of [[p,g1,a1,"SV-FIX-PRIMARY","a@example.invalid","Alice Presenter","accepted","passed"],[d,g2,a2,"SV-FIX-DUPLICATE","b@example.invalid","Bea Coauthor","pending","pending"]]){
 await database.query("insert into conference_guest_authors(id,email,full_name,email_verified_at) values($1,$2,$3,now())",[g,email,name]);
 await database.query("insert into conference_submissions(id,conference_edition_id,track_id,guest_author_id,submission_number,title,abstract,decision_status,screening_status,email_verification_status) values($1,$2,$3,$4,$5,'Synthetic linked research paper','Identical abstract',$6,$7,'verified')",[id,ed,track,g,ref,status,screen]);
 await database.query("insert into conference_submission_authors(id,submission_id,name,email,is_corresponding,is_presenting) values($1,$2,$3,$4,true,true)",[author,id,name,email]);
 await database.query("insert into conference_guest_sessions(submission_id,session_hash,expires_at) values($1,$2,now()+interval '1 day')",[id,hashSecret("secret-"+g)]);
}
await database.query("insert into conference_decisions values($1,'accepted','Synthetic decision',now())",[p]);
const payload={action:"link_duplicate",canonical_id:p,duplicate_id:d,confirmed:true,confirmed_emails:["a@example.invalid","b@example.invalid"]};
assert.equal((await send("organizer/fixture/submissions","PATCH",payload)).status,401);
assert.equal((await send("organizer/fixture/submissions","PATCH",payload,"",origin,env,"other")).status,403);
const link=await send("organizer/fixture/submissions","PATCH",payload,"",origin,env,"organizer");assert.equal(link.status,200,await link.clone().text());
const ca=guestSessionCookie(p)+"=secret-"+g1,cb=guestSessionCookie(d)+"=secret-"+g2;
const privateB=await send("fixture/guest/submissions/SV-FIX-DUPLICATE","GET",undefined,cb);
assert.equal(privateB.status,200);const record=await privateB.json();assert.equal(record.data.linkedReference,"SV-FIX-PRIMARY");assert.equal(record.data.revisionAllowed,false);assert.equal(record.data.custom_answers,undefined);assert.equal(record.data.guest_author_id,undefined);
assert.equal((await send("fixture/guest/submissions/SV-FIX-DUPLICATE","GET",undefined,ca)).status,404);
const aPath="fixture/submissions/SV-FIX-PRIMARY/acceptance-letter",bPath="fixture/submissions/SV-FIX-DUPLICATE/acceptance-letter";
assert.equal((await send(aPath)).status,404);
assert.equal((await send(aPath,"GET",undefined,cb)).status,404);
assert.equal((await send(bPath,"GET",undefined,ca)).status,404);
const aa=await send(aPath,"GET",undefined,ca);assert.equal(aa.status,200,await aa.clone().text());
const bb=await send(bPath,"GET",undefined,cb);assert.equal(bb.status,200,await bb.clone().text());assert.match(bb.headers.get("content-disposition"),/Coauthor_Acceptance_SV-FIX-PRIMARY/);
const [{id:authorB}]= (await database.query("select id from conference_submission_authors where submission_id=$1 and is_presenting=false",[p])).rows;
const byAuthor=aPath+"?author="+authorB;
assert.equal((await send(byAuthor,"GET",undefined,ca)).status,403);
assert.equal((await send(byAuthor,"GET",undefined,"",origin,env,"other")).status,403);
const orgB=await send(byAuthor,"GET",undefined,"",origin,env,"organizer");assert.equal(orgB.status,200,await orgB.clone().text());
const orgA=await send(aPath+"?author="+a1,"GET",undefined,"",origin,env,"organizer");assert.equal(orgA.status,200,await orgA.clone().text());
assert.equal(Buffer.from(await aa.arrayBuffer()).subarray(0,5).toString(),"%PDF-");
assert.equal(Buffer.from(await bb.arrayBuffer()).subarray(0,5).toString(),"%PDF-");
assert.deepEqual(Buffer.from(await orgB.arrayBuffer()).subarray(0,5).toString(),"%PDF-");
// Later independently claimed co-author: direct owner proof remains scoped to
// the duplicate, never canonical. Old anonymous cookie fails closed.
await database.query("update conference_submissions set owner_user_id='claimed_coauthor' where id=$1",[d]);
await database.query("update conference_guest_authors set claimed_user_id='claimed_coauthor' where id=$1",[g2]);
assert.equal((await send(bPath,"GET",undefined,cb)).status,404);
assert.equal((await send(bPath,"GET",undefined,"",origin,env,"claimed_coauthor")).status,200);
assert.equal((await send(aPath,"GET",undefined,"",origin,env,"claimed_coauthor")).status,404);
const summary=await app.fetch(new Request(origin+"/api/me/papers",{headers:{"x-fixture-user":"claimed_coauthor"}}),env,context);
assert.equal(summary.status,200,await summary.clone().text());
const authorPapers=await summary.json();
assert.equal(authorPapers.papers.length,1);
assert.equal(authorPapers.papers[0].reference,"SV-FIX-DUPLICATE");
assert.equal(authorPapers.papers[0].linkedReference,"SV-FIX-PRIMARY");
assert.equal(authorPapers.papers[0].authors[0].presenting,false);
assert.ok(!JSON.stringify(authorPapers).includes("Alice Presenter"));
const rawAuthor=await send("fixture/submissions","GET",undefined,"",origin,env,"claimed_coauthor");
assert.equal(rawAuthor.status,200,await rawAuthor.clone().text());
const raw=await rawAuthor.json();
assert.equal(raw.submissions.length,1);
assert.equal(raw.submissions[0].linked_reference,"SV-FIX-PRIMARY");
assert.equal(raw.submissions[0].custom_answers.duplicate_link,undefined);

assert.equal((await database.query("select count(*)::int n from conference_email_outbox")).rows[0].n,0);
await Promise.allSettled(queued);assert.equal(external,0);
console.log("PASS real mounted Hono organizer linking/authorization, independently scoped guest tracker, dual guest PDF, organizer selected authors, cross-session/public/wrong-organizer denials, no email or external request.");
globalThis.fetch=originalFetch;await database.close();
