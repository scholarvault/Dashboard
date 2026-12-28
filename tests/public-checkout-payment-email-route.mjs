/* The exact public HTML API handler runs against an in-memory database and a
 * deliberately intercepted provider SDK. No actual network, payment or email. */
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
registerHooks({resolve(spec,ctx,next){try{return next(spec,ctx)}catch(e){if(spec.startsWith('.')&&!/\.[tj]sx?$/.test(spec)){for(const ext of ['.ts','.tsx','.js'])try{return next(spec+ext,ctx)}catch{} }throw e;}}});
const PAY_ID='cks_Fixture123456';const BANK_ID='cb590b53-53ff-4cdc-8e15-d347d372373a';
const APP='https://app.scholarvault.in';const WEB='https://official.example.invalid';const PREVIEW='https://preview.app.scholarvault.in';
const providerCalls=[],mailCalls=[];let providerReturnsValid=true;
const origFetch=globalThis.fetch;
globalThis.fetch=async(input,init)=>{
 const request=new Request(input,init);const url=new URL(request.url);
 if(url.hostname==='live.dodopayments.com'&&request.method==='POST'){
  const data=await request.json();providerCalls.push({provider:'dodo',billing:data.billing_currency,metadata:data.metadata});
  return Response.json({session_id:PAY_ID,checkout_url:providerReturnsValid?`https://checkout.dodopayments.com/session/${PAY_ID}`:null});
 }
 if(url.hostname==='pgbiz.omniware.in'&&url.pathname==='/v2/getpaymentrequesturl'&&request.method==='POST'){
  const data=new URLSearchParams(await request.text());providerCalls.push({provider:'federal',currency:data.get('currency'),amount:data.get('amount')});
  return Response.json({data:{url:`https://pgbiz.omniware.in/v2/executepaymentrequesturl/${BANK_ID}`,uuid:BANK_ID}});
 }
 if(url.hostname==='api.resend.com'&&url.pathname==='/emails'&&request.method==='POST'){
  const data=await request.json();mailCalls.push({to:data.to,subject:data.subject,html:data.html,key:request.headers.get('Idempotency-Key')});return Response.json({id:'fixture-message-id'});
 }
 throw Error('No external network permitted by public checkout fixture');
};
const {POST}=await import('../worker/prod/compat/site-checkout.ts');
const {runInRequest}=await import('../worker/prod/shim/context.ts');
const {renderConferenceEmail}=await import('../worker/prod/src/features/conferences/emailOutbox.ts');
const {scheduleConferenceEmail}=await import('../worker/prod/src/features/conferences/emailDelivery.ts');
const fixtures={FEDERAL_OMNIWARE_MERCHANT_ID:'fixture-merchant',FEDERAL_OMNIWARE_API_KEY:'fixture-key-not-real',FEDERAL_OMNIWARE_SALT:'fixture-salt-not-real',FEDERAL_OMNIWARE_ENVIRONMENT:'live'};
const priorEnv=Object.fromEntries(Object.keys(fixtures).map(k=>[k,process.env[k]]));Object.assign(process.env,fixtures);
const oldNodeEnv=process.env.NODE_ENV;delete process.env.NODE_ENV;
const e={id:randomUUID(),organization_id:randomUUID(),slug:'fixture',name:'Synthetic Conference',short_name:'FIX',status:'registration_open',year:2027,allowed_embed_origins:[WEB],website_url:WEB};
const cats=[{id:randomUUID(),conference_edition_id:e.id,name:'Listener',code:'listener',is_active:true,participant_type:'attendee',amount:99,currency:'USD',payment_config:{dodo_product_id:'pdt_FixtureNoRealProduct'}},{id:randomUUID(),conference_edition_id:e.id,name:'Faculty',code:'faculty_researcher',is_active:true,participant_type:'attendee',amount:4999,currency:'INR'}];
const env={CONFERENCE_EMAIL_DELIVERY_ENABLED:'true',DODO_PAYMENTS_API_KEY:'dodo_live_fixture_not_real',DODO_PAYMENTS_ENVIRONMENT:'live_mode'}; // no real Resend key
function dbFixture(failPayment=false){
 const tables={conference_editions:[e],conference_registration_categories:cats,conference_registrations:[],conference_payments:[],conference_email_outbox:[],conference_email_provider_events:[]};
 class Query {
  constructor(table){this.table=table;this.filters=[];this.predicates=[];this.op='read';this.value=null;this.one=false;}
  select(){return this;} eq(key,value){this.filters.push([key,value]);return this;} is(key,value){this.filters.push([key,value]);return this;}
  in(key,values){this.predicates.push(row=>values.includes(row[key]));return this;} lt(key,value){this.predicates.push(row=>row[key]<value);return this;} or(){return this;} order(){return this;} limit(){return this;}
  insert(value){this.op='insert';this.value=value;return this;} update(value){this.op='update';this.value=value;return this;}
  upsert(value,options){this.op='upsert';this.value=value;assert.deepEqual(options,{onConflict:'idempotency_key',ignoreDuplicates:true});return this;}
  single(){this.one=true;return this;} maybeSingle(){this.one=true;return this;}
  then(resolve,reject){return this.run().then(resolve,reject);}
  async run(){const table=tables[this.table];assert.ok(table,`unexpected fixture table ${this.table}`);let rows=[];
    if(this.op==='insert'||this.op==='upsert'){
      if(failPayment&&this.table==='conference_payments')return {data:null,error:{message:'fixture persistence failure'}};
      if(this.op==='upsert'&&table.some(row=>row.idempotency_key===this.value.idempotency_key))return {data:[],error:null};
      const row={id:randomUUID(),...structuredClone(this.value),...(this.table==='conference_email_outbox'?{status:'pending',attempts:0}: {})};table.push(row);rows=[row];
    }else{rows=table.filter(row=>this.filters.every(([key,value])=>(key==='metadata->>hosted_session_id'?(row.metadata?.hosted_session_id??null):row[key])===value)&&this.predicates.every(predicate=>predicate(row)));if(this.op==='update')rows.forEach(row=>Object.assign(row,structuredClone(this.value)));}
    return {data:this.one?structuredClone(rows[0]??null):structuredClone(rows),error:null};
  }
 }
 return {tables,db:{from:table=>new Query(table)}};
}
async function send(f,body,origin=APP,mail=false){
 const request=new Request(`${origin}/api/conferences/fixture/guest-checkout`,{method:'POST',headers:{'Content-Type':'application/json','Origin':WEB},body:JSON.stringify({name:'Synthetic QA',email:'qa@example.invalid',phone:'0000000000',country:'India',...body})});
 Object.defineProperty(request,'nextUrl',{value:new URL(request.url)});
 const scope={userId:null,env:mail?{...env,RESEND_API_KEY:"fixture-mail-key-not-real"}:env,db:f.db,request,cookies:new Map(),background:[]};
 const res=await runInRequest(scope,()=>POST(request,{params:Promise.resolve({slug:e.slug})}));
 await Promise.allSettled(scope.background);
 return {status:res.status,data:await res.json()};
}
const originalWarn=console.warn,originalError=console.error;console.warn=()=>{};console.error=()=>{};
try {
 test('actual public HTML USD listener endpoint persists one session and exactly one USD payment-required email',async()=>{
  const f=dbFixture();const out=await send(f,{category_id:cats[0].id,payment_method:'dodo',currency:'USD'});
  assert.equal(out.status,200,JSON.stringify(out));assert.equal(out.data.checkout_url,`https://checkout.dodopayments.com/session/${PAY_ID}`);assert.equal(out.data.currency,'USD');assert.equal(out.data.amount,99);
  assert.equal(f.tables.conference_registrations.length,1);assert.equal(f.tables.conference_payments.length,1);assert.equal(f.tables.conference_email_outbox.length,1);const mail=f.tables.conference_email_outbox[0];
  assert.equal(mail.template_key,'payment_required');assert.equal(mail.template_data.actionUrl,out.data.checkout_url);assert.equal(mail.template_data.amount,99);assert.equal(mail.template_data.currency,'USD');assert.equal(mail.recipient_email,'qa@example.invalid');assert.equal(mail.status,'pending');
  assert.equal(f.tables.conference_payments[0].metadata.hosted_session_id,PAY_ID);assert.equal(f.tables.conference_payments[0].status,'pending');assert.equal(f.tables.conference_registrations[0].registration_status,'pending');
  const rendered=renderConferenceEmail(mail);assert.match(rendered.subject,/Complete Payment for Registration/);assert.match(rendered.html,/USD 99/);assert.match(rendered.html,/resume your existing hosted payment session/);assert.match(rendered.html,/do not submit a second registration or payment/);assert.match(rendered.html,/checkout.dodopayments.com/);
 });
 test('actual public HTML local MYR checkout retains USD base without claiming final converted amount',async()=>{
  const f=dbFixture();const out=await send(f,{category_id:cats[0].id,payment_method:'dodo',currency:'MYR'});assert.equal(out.status,200,JSON.stringify(out));assert.equal(out.data.billing_currency,'MYR');const mail=f.tables.conference_email_outbox[0];assert.equal(mail.template_data.currency,'USD');assert.equal(mail.template_data.billingCurrency,'MYR');const rendered=renderConferenceEmail(mail);assert.match(rendered.html,/base fee is USD 99/);assert.match(rendered.html,/checkout shows the final MYR amount/);
 });
 test('actual public HTML INR Federal hosted checkout uses exact gateway URL, INR amount, and known expiry',async()=>{
  const f=dbFixture();const out=await send(f,{category_id:cats[1].id,payment_method:'federal_omniware',currency:'INR'});assert.equal(out.status,200,JSON.stringify(out));assert.equal(out.data.amount,4999);const mail=f.tables.conference_email_outbox[0];assert.equal(mail.template_data.currency,'INR');assert.equal(mail.template_data.amount,4999);assert.equal(mail.template_data.actionUrl,out.data.payment_url);assert.ok(Date.parse(mail.template_data.checkoutExpiresAt)>Date.now());assert.equal(f.tables.conference_payments[0].metadata.hosted_session_id,BANK_ID);
 });
 test('mounted checkout schedules exactly one intercepted Resend event, a repeated schedule does not resend',async()=>{
  const f=dbFixture();const before=mailCalls.length;const out=await send(f,{category_id:cats[0].id,payment_method:'dodo',currency:'USD'},APP,true);
  assert.equal(out.status,200);assert.equal(mailCalls.length,before+1);const row=f.tables.conference_email_outbox[0];assert.equal(row.status,'sent');assert.equal(row.attempts,1);assert.equal(mailCalls.at(-1).key,`conference-outbox/${row.id}`);assert.deepEqual(mailCalls.at(-1).to,['qa@example.invalid']);assert.match(mailCalls.at(-1).html,/USD 99/);
  const scope={userId:null,env:{...env,RESEND_API_KEY:'fixture-mail-key-not-real'},db:f.db,request:new Request(APP),cookies:new Map(),background:[]};await runInRequest(scope,()=>scheduleConferenceEmail(row.idempotency_key));await Promise.allSettled(scope.background);assert.equal(mailCalls.length,before+1);
 });
 test('preview, unpersisted payment or missing checkout URL cannot enqueue public payment mail',async()=>{
  const f=dbFixture();const preview=await send(f,{category_id:cats[0].id,payment_method:'dodo',currency:'USD'},PREVIEW);assert.equal(preview.status,200);assert.equal(f.tables.conference_email_outbox.length,0);
  const noPay=dbFixture(true);const before=providerCalls.length;const missing=await send(noPay,{category_id:cats[0].id,payment_method:'dodo',currency:'USD'});assert.equal(missing.status,503);assert.equal(providerCalls.length,before);assert.equal(noPay.tables.conference_email_outbox.length,0);
  providerReturnsValid=false;const bad=dbFixture();const out=await send(bad,{category_id:cats[0].id,payment_method:'dodo',currency:'USD'});providerReturnsValid=true;assert.equal(out.status,502);assert.equal(bad.tables.conference_email_outbox.length,0);
 });
} finally { /* test runner executes callbacks after this module; restore on process exit instead */ }
process.on('exit',()=>{globalThis.fetch=origFetch;console.warn=originalWarn;console.error=originalError;for(const [k,v]of Object.entries(priorEnv))v===undefined?delete process.env[k]:process.env[k]=v;oldNodeEnv===undefined?delete process.env.NODE_ENV:process.env.NODE_ENV=oldNodeEnv;});
