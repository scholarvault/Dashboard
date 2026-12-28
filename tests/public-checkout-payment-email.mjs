import assert from 'node:assert/strict';
import test from 'node:test';
import {validatedHostedSession, queueWebsiteCheckoutEmail, websiteCheckoutMailEnabled, hostedPaymentEmailEligibility} from '../worker/prod/compat/site-checkout-payment-email.ts';

const ID='cks_Fixture123456', ORDER='SV-FIX-001', REG='d332a98b-e422-4dad-9e67-87702577d5d7';
const PID='23231518-1df2-433e-8ae1-f30ecbaa1bc6', EDITION='2fd8be2e-1722-4fe2-8c9e-cc79dd7b51a5';
const BANK='cb590b53-53ff-4cdc-8e15-d347d372373a';
const A='qa@example.invalid', NOW=new Date('2026-12-28T10:00:00Z');
const dodo={provider:'dodo',url:`https://checkout.dodopayments.com/session/${ID}`,sessionId:ID,dodoEnvironment:'live_mode',billingCurrency:'USD'};
const federal={provider:'federal_omniware',url:`https://pgbiz.omniware.in/v2/executepaymentrequesturl/${BANK}`,sessionId:BANK,billingCurrency:'INR',expiresAt:'2026-12-28T10:30:00Z'};
const clone=x=>structuredClone(x);
function fixture(hosted=dodo) {
 const currency=hosted.provider==='dodo'?'USD':'INR', amount=currency==='USD'?99:4898;
 const reg={id:REG,registration_number:'SV-FIX-261228-AB12AB',conference_edition_id:EDITION,amount_due:amount,currency,payment_status:'awaiting_payment',registration_status:'pending',attendee_snapshot:{email:A}};
 const meta={order_id:ORDER,attendee_email:A};
 const payment={id:PID,registration_id:REG,provider:hosted.provider,provider_checkout_id:ORDER,status:'pending',amount,currency,metadata:clone(meta)};
 let rows=new Map(), scheduled=[], upserts=0, persisted=0, failUpserts=0;
 const db={from(table){
   let filters=[],values=null;
   const field=(row,key)=>key==='metadata->>hosted_session_id'?row.metadata?.hosted_session_id??null:row[key];
   const result=()=>{
    const row=table==='conference_payments'?payment:reg;
    if(!filters.every(([key,val])=>field(row,key)===val))return {data:null,error:null};
    if(values) {Object.assign(row, clone(values));persisted++;}
    return {data:clone(row),error:null};
   };
   const query={select(){return query;},eq(key,val){filters.push([key,val]);return query;},is(key,val){filters.push([key,val]);return query;},update(value){assert.equal(table,'conference_payments');values=value;return query;},async maybeSingle(){return result();},async upsert(row,options){assert.equal(table,'conference_email_outbox');assert.deepEqual(options,{onConflict:'idempotency_key',ignoreDuplicates:true});upserts++;if(failUpserts-->0)return{error:{message:'fixture queue failure'}};if(!rows.has(row.idempotency_key))rows.set(row.idempotency_key,{...clone(row),status:'pending',attempts:0});return {error:null};}};
   return query;
 }};
 const data={registration:clone(reg),edition:{id:EDITION,name:'Synthetic Conference',short_name:'FIX'},recipient:{email:A,name:'QA'},paymentId:PID,orderId:ORDER,paymentMetadata:meta,hosted};
 const schedule=async key=>{scheduled.push(key);const row=rows.get(key);if(row.status!=='sent'){row.attempts++;row.status='sent';}};
 return {data,reg,payment,rows,scheduled,db,schedule,stats:()=>({upserts,persisted}),failUpserts:n=>failUpserts=n,send:(scheduler=schedule)=>queueWebsiteCheckoutEmail(db,data,scheduler,NOW)};
}

test('accept only hosted HTTPS provider session URL + exact session, not arbitrary URLs',()=>{
 assert.equal(validatedHostedSession(dodo)?.id,ID);assert.equal(validatedHostedSession(federal)?.id,BANK);
 for(const url of ['http://checkout.dodopayments.com/session/'+ID,'https://checkout.dodopayments.com.evil.invalid/session/'+ID,'https://evil@checkout.dodopayments.com/session/'+ID,'https://checkout.dodopayments.com/session/cks_Other123456','https://test.checkout.dodopayments.com/session/'+ID])assert.equal(validatedHostedSession({...dodo,url}),null);
 assert.equal(validatedHostedSession({...federal,url:'https://pgbiz.omniware.in/v2/paymentrequest'}),null);
 assert.equal(validatedHostedSession({...federal,sessionId:'other'}),null);
 assert.equal(validatedHostedSession({...dodo,billingCurrency:'INR'}),null);
 assert.equal(validatedHostedSession({...federal,billingCurrency:'USD'}),null);
});
test('live production delivery gate; preview and dry-run never enqueue live mail',()=>{
 const env={CONFERENCE_EMAIL_DELIVERY_ENABLED:'true'};
 assert.equal(websiteCheckoutMailEnabled('https://app.scholarvault.in',env),process.env.NODE_ENV!=='test');
 assert.equal(websiteCheckoutMailEnabled('https://preview.app.scholarvault.in',env),false);
 assert.equal(websiteCheckoutMailEnabled('https://app.scholarvault.in',{}),false);
 assert.equal(websiteCheckoutMailEnabled('https://app.scholarvault.in',{...env,CONFERENCE_EMAIL_DRY_RUN:'true'}),false);
 assert.equal(websiteCheckoutMailEnabled('https://app.scholarvault.in',{...env,NODE_ENV:'test'}),false);
});
for(const hosted of [dodo,federal,{...dodo,billingCurrency:'MYR'}])test(`${hosted.billingCurrency} hosted pending registration queues one durable event, repeated opens cannot reset sent status`,async()=>{
 const f=fixture(hosted);
 assert.equal(await f.send(),true);assert.equal(await f.send(),true);
 assert.equal(f.rows.size,1);assert.equal(f.stats().persisted,1);
 const row=[...f.rows.values()][0];assert.equal(row.event_key,'payment_required');assert.equal(row.template_key,'payment_required');assert.equal(row.recipient_email,A);assert.equal(row.template_data.currency,hosted.provider==='dodo'?'USD':'INR');assert.equal(row.template_data.billingCurrency,hosted.billingCurrency);assert.equal(row.template_data.amount,hosted.provider==='dodo'?99:4898);assert.equal(row.template_data.actionUrl,hosted.url);assert.equal(row.status,'sent');assert.equal(row.attempts,1);
 assert.equal(f.payment.provider_checkout_id,ORDER);assert.equal(f.payment.metadata.hosted_session_id,hosted.sessionId);assert.equal(f.payment.status,'pending');assert.equal(f.reg.payment_status,'awaiting_payment');assert.equal(f.reg.registration_status,'pending');assert.ok(!('checkout_url' in f.payment.metadata));
});
test('different session on same order, expired link, paid callback, mismatched email/amount and nonpending payment cannot generate a second email',async()=>{
 const f=fixture();await f.send();f.data.hosted={...dodo,sessionId:'cks_Other123456',url:'https://checkout.dodopayments.com/session/cks_Other123456'};assert.equal(await f.send(),false);assert.equal(f.rows.size,1);assert.equal(f.payment.metadata.hosted_session_id,ID);
 const stale=fixture({...federal,expiresAt:'2026-12-28T09:59:59Z'});assert.equal(await stale.send(),false);assert.equal(stale.rows.size,0);
 for(const mutate of [x=>x.reg.payment_status='paid',x=>x.reg.registration_status='cancelled',x=>x.payment.status='paid',x=>x.reg.attendee_snapshot.email='other@example.invalid',x=>x.payment.amount=100,x=>x.reg.currency='INR']){const x=fixture();mutate(x);assert.equal(await x.send(),false);assert.equal(x.rows.size,0);}
});
test('queue failure is retried once safely, delivery failure does not cancel held checkout, next schedule retains same row',async()=>{
 const f=fixture();f.failUpserts(1);assert.equal(await f.send(async()=>{throw Error('no external delivery in fixture');}),true);assert.equal(f.stats().upserts,2);assert.equal(f.rows.size,1);assert.equal([...f.rows.values()][0].status,'pending');assert.equal(f.reg.payment_status,'awaiting_payment');assert.equal(await f.send(),true);assert.equal([...f.rows.values()][0].attempts,1);
 const failed=fixture();failed.failUpserts(2);assert.equal(await failed.send(),false);assert.equal(failed.rows.size,0);assert.equal(failed.payment.status,'pending');
});

test('delivery retries recheck exact pending recipient/payment and expiry before sending',async()=>{
 const f=fixture();assert.equal(await f.send(),true);
 const row=[...f.rows.values()][0];
 assert.equal(await hostedPaymentEmailEligibility(f.db,row,NOW),'send');
 f.reg.payment_status='paid';assert.equal(await hostedPaymentEmailEligibility(f.db,row,NOW),'cancel');
 f.reg.payment_status='awaiting_payment';f.payment.status='failed';assert.equal(await hostedPaymentEmailEligibility(f.db,row,NOW),'cancel');
 f.payment.status='pending';f.reg.attendee_snapshot.email='another@example.invalid';assert.equal(await hostedPaymentEmailEligibility(f.db,row,NOW),'cancel');
 assert.equal(await hostedPaymentEmailEligibility(f.db,{...row,template_data:{...row.template_data,registrationId:null}},NOW),'cancel');
 const bank=fixture(federal);await bank.send();const bankRow=[...bank.rows.values()][0];
 assert.equal(await hostedPaymentEmailEligibility(bank.db,bankRow,NOW),'send');assert.equal(await hostedPaymentEmailEligibility(bank.db,bankRow,new Date('2026-12-28T10:31:00Z')),'cancel');
});
