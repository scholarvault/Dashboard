/* Runs real mounted HTTP handlers against local PostgreSQL-WASM and in-memory storage;
 * no real mail, providers or external HTTP. See SV_PGLITE_ENTRY in test README. */
import {registerHooks} from 'node:module';
registerHooks({resolve(spec,ctx,next){try{return next(spec,ctx)}catch(e){if(spec.startsWith('.')&&!/\.[tj]sx?$/.test(spec)){for(const ext of ['.ts','.tsx','.js'])try{return next(spec+ext,ctx)}catch{} }throw e;}}});
const {PGlite}=await import(process.env.SV_PGLITE_ENTRY || '@electric-sql/pglite');
const {Hono}=await import('hono');
const {mountConferenceWorkflow}=await import('../../worker/prod/mount.ts');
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
 or(){return this;} order(){return this;} limit(n){this.limitN=n;return this;}
 update(data){this.updateData=data;return this;}
 maybeSingle(){this.single=true;return this;}
 then(resolve,reject){return this.run().then(resolve,reject);}
 async run(){try{
  const where=this.conditions.length?' where '+this.conditions.join(' and '):'';
  let sql='select * from '+sqlName(this.table)+where+(this.limitN?' limit '+this.limitN:'');
  if(this.updateData)sql='update '+sqlName(this.table)+' set '+Object.entries(this.updateData).map(([k,v])=>sqlName(k)+'=$'+this.params.push(v)).join(',')+where+' returning *';
  let rows=(await database.query(sql,this.params)).rows;
  if(this.table==='conference_editions')rows=rows.map(r=>({...r,series:{acronym:'FIX'},organization:{name:'Fixture'}}));
  if(this.table==='conference_submissions')for(const r of rows){r.versions=(await database.query('select version_number,version_type,original_filename,file_size,created_at from conference_submission_versions where submission_id=$1',[r.id])).rows;r.decisions=(await database.query('select * from conference_decisions where submission_id=$1',[r.id])).rows;r.events=(await database.query('select event_type,reason,created_at,visible_to_author from conference_submission_events where submission_id=$1',[r.id])).rows;}
  if(this.table==='conference_registrations')for(const r of rows){r.category=(await database.query('select * from conference_registration_categories where id=$1',[r.category_id])).rows[0];r.edition={slug:'fixture',name:'Synthetic conference'};}
  return {data:this.single?rows[0]??null:rows,error:null};
 }catch(e){return {data:null,error:{code:e.code||'fixture',message:e.message}};}}
}
const db={from:t=>new Query(t),rpc:async(name,args={})=>{try{let values=Object.values(args),params=Object.keys(args).map((k,i)=>sqlName(k)+' => $'+(i+1));const {rows}=await database.query('select '+sqlName(name)+'('+params.join(',')+') as result',values);return {data:rows[0]?.result??null,error:null}}catch(e){return {data:null,error:{code:e.code||'fixture',message:e.message}}}},
 storage:{from:()=>({upload:async(path,bytes)=>{if(files.has(path))return{error:{code:'duplicate'}};files.set(path,bytes);return{error:null}},remove:async(paths)=>{paths.forEach(p=>files.delete(p));return{error:null}}})}};
const app=new Hono().basePath('/api');app.use('*',async(c,next)=>{c.set('db',db);return next();});mountConferenceWorkflow(app);
const origin='https://preview.example.invalid',env={SUPABASE_SERVICE_ROLE_KEY:'fixture-service-role-key-not-real-1234567890',GUEST_NATIVE_ENABLED:'true',GUEST_NATIVE_EMAIL_ENABLED:'true',GUEST_NATIVE_PUBLIC_ORIGIN:origin,RESEND_API_KEY:'fixture-resend-key-not-real',NEXT_PUBLIC_SUPABASE_URL:'https://database.example.invalid',NODE_ENV:'test'};
const queued=[];const context={waitUntil(p){queued.push(p)},passThroughOnException(){}};
let external=0;const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{external++;throw Error('External network prohibited in fixture');};
const send=async(path,method='GET',body,cookie='',originHeader=origin,customEnv=env)=>{
 const headers=new Headers({'CF-Connecting-IP':'192.0.2.44'});if(method!=='GET')headers.set('Origin',originHeader);if(cookie)headers.set('Cookie',cookie);
 if(body&&!(body instanceof FormData)){headers.set('Content-Type','application/json');body=JSON.stringify(body);}
 return app.fetch(new Request(origin+'/api/conferences/fixture/guest/'+path,{method,headers,body}),customEnv,context);
};
const options=await send('options');assert.equal((await options.json()).enabled,true);
assert.equal((await (await send('options','GET',undefined,'',origin,{...env,GUEST_NATIVE_PUBLIC_ORIGIN:'https://wrong.example.invalid'})).json()).enabled,false);
const form=new FormData();for(const [k,v]of Object.entries({attempt_id:randomUUID(),title:'Native fixture abstract',abstract:'Synthetic fixture research abstract used to validate the secure mounted guest intake workflow.',author_name:'Fixture Author',author_email:'fixture@example.invalid',track_id:track,keywords:'fixture,test,research',institution:'Fixture',country:'India',ethics_confirmed:'true'}))form.set(k,v);
const bad=await send('submissions','POST',form,'','https://evil.example.invalid');assert.equal(bad.status,403);
const submitted=await send('submissions','POST',form);const data=await submitted.json();assert.equal(submitted.status,201,JSON.stringify(data));assert.equal(data.data.status,'email_pending');const ref=data.data.reference;assert.match(ref,/^SV-/);assert.equal(files.size,1);
const duplicate=await send('submissions','POST',form);assert.equal(duplicate.status,200);assert.equal((await duplicate.json()).data.reference,ref);assert.equal(files.size,1);
assert.equal((await send('submissions/'+ref)).status,404);
const {rows:[out]}=await database.query("select template_data from conference_email_outbox where event_key='guest_submission_confirmation'");
const token=new URL(out.template_data.actionUrl).searchParams.get('token');
const verified=await send('access/confirm','POST',{token});assert.equal(verified.status,200,await verified.clone().text());
const cookie=verified.headers.get('set-cookie').split(';')[0];assert.match(verified.headers.get('set-cookie'),/HttpOnly; Secure; SameSite=Lax/);
assert.equal((await send('access/confirm','POST',{token})).status,410);
const record=await send('submissions/'+ref,'GET',undefined,cookie);assert.equal(record.status,200);assert.equal((await record.json()).data.email_verification_status,'verified');
const revisionForm=new FormData();revisionForm.set("expected_version","1");revisionForm.set("paper",new File(["%PDF-1.7\n%%EOF"],"revision.pdf",{type:"application/pdf"}));revisionForm.set("response","Synthetic point by point rebuttal for the fixture.");
assert.equal((await send('submissions/'+ref+'/revision','POST',revisionForm)).status,404);
assert.equal((await send('submissions/'+ref+'/revision','POST',revisionForm,cookie,'https://evil.example.invalid')).status,403);
await database.query("update conference_submissions set decision_status='minor_revision' where submission_number=$1",[ref]);
await database.query("insert into conference_decisions select id,'minor_revision','Clarify the synthetic methodology.',now() from conference_submissions where submission_number=$1",[ref]);
const beforeRevision=await(await send('submissions/'+ref,'GET',undefined,cookie)).json();assert.equal(beforeRevision.data.revisionAllowed,true);assert.equal(beforeRevision.data.latestVersion,1);assert.equal(beforeRevision.data.revisionFeedback,"Clarify the synthetic methodology.");
const sentRevision=await send('submissions/'+ref+'/revision','POST',revisionForm,cookie);assert.equal(sentRevision.status,201,await sentRevision.clone().text());assert.equal((await sentRevision.json()).data.version,2);
assert.equal(files.size,2);
const again=await send('submissions/'+ref+'/revision','POST',revisionForm,cookie);assert.equal(again.status,200,await again.clone().text());assert.equal((await again.json()).data.version,2);assert.equal(files.size,2);
const afterRevision=await (await send('submissions/'+ref,'GET',undefined,cookie)).json();assert.equal(afterRevision.data.latestVersion,2);assert.equal(afterRevision.data.revisionAllowed,false);assert.equal(afterRevision.data.decision_status,"pending");
const regInput={attempt_id:randomUUID(),name:'Fixture Author',email:'fixture@example.invalid',phone:'9876543210',country:'India',category_id:cat,currency:'INR',payment_method:'bank_transfer',utr_number:'FIXTURE1234',bank_name:'Fixture Bank'};
const reg=await send('registrations','POST',regInput);const regData=await reg.json();assert.equal(reg.status,201,JSON.stringify(regData));const regRef=regData.data.reference,regCookie=reg.headers.get('set-cookie').split(';')[0];
assert.equal((await send('registrations/'+regRef)).status,404);
const owned=await send('registrations/'+regRef,'GET',undefined,regCookie);assert.equal(owned.status,200);assert.equal((await owned.json()).data.transferStatus,'awaiting_verification');
const dupReg=await send('registrations','POST',regInput);assert.equal((await dupReg.json()).data.reference,regRef);
const counts=await database.query('select (select count(*) from conference_submissions) as submissions,(select count(*) from conference_registrations) as registrations,(select count(*) from conference_payments) as payments,(select count(*) from conference_email_outbox) as outbox');
assert.deepEqual(Object.values(counts.rows[0]).map(Number),[1,1,1,3]);
await Promise.allSettled(queued);assert.equal(external,0);
console.log('PASS: actual Hono mounted guest options, cross-origin denial, optional text PDF storage + transactional receipt, duplicate retry, email-token confirmation scope/cookie/replay, guest revision upload/retry, guest bank transfer and private registration status; zero network calls.');
globalThis.fetch=originalFetch;await database.close();
