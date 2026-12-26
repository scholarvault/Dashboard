import assert from "node:assert/strict";
import test from "node:test";
import {nativeCheckoutAction,openNativeConferenceCheckout} from "../../worker/conference-native-checkout.ts";
const now=Date.parse("2026-12-26T08:00:00Z");
const reservation={id:"fixture-reservation",state:"reserved",registration_id:"fixture-reg",product_id:"fixture-product",currency:"USD",billing_currency:"MYR",environment:"live_mode",amount:129,idempotency_key:"sv-conf-native:fixture-reservation",provider_checkout_id:null,checkout_url:null,created_at:new Date(now-1000).toISOString()};
const sess={session_id:"cks_Fixture123456",checkout_url:"https://checkout.dodopayments.com/session/cks_Fixture123456"};
const open={...reservation,state:"open",provider_checkout_id:sess.session_id,checkout_url:sess.checkout_url};
test("reserve before creating; persistence failure never exposes URL and retry reuses same durable key",async()=>{
 let attempt=reservation,keys=[],finishFails=true;
 const provider=new Map();
 const deps={now:()=>now,reserve:async()=>attempt,retrieve:async()=>({id:sess.session_id,payment_status:null,expires_at:new Date(now+60000).toISOString()}),
 create:async key=>{keys.push(key);if(!provider.has(key))provider.set(key,sess);return provider.get(key)},
 finish:async()=>{if(finishFails)return null;attempt=open;return attempt}};
 assert.deepEqual(await openNativeConferenceCheckout(deps),{status:"unavailable"});
 finishFails=false;
 const result=await openNativeConferenceCheckout(deps);
 assert.equal(result.status,"ready");assert.equal(result.sessionId,sess.session_id);
 assert.deepEqual(keys,[reservation.idempotency_key,reservation.idempotency_key]);assert.equal(provider.size,1);
 const reuse=await openNativeConferenceCheckout(deps);
 assert.equal(reuse.status,"ready");assert.equal(keys.length,2);
});
test("missing/expired reservation and processing or succeeded session never creates another",async()=>{
 let calls=0;
 const deps={reserve:async()=>null,retrieve:async()=>null,create:async()=>{calls++;return sess},finish:async()=>open,now:()=>now};
 assert.equal((await openNativeConferenceCheckout(deps)).status,"unavailable");
 assert.equal(nativeCheckoutAction({...reservation,created_at:new Date(now-24*3600000).toISOString()},null,now),"wait");
 for(const payment_status of ["succeeded","processing","requires_capture","partially_captured"])
   assert.equal((await openNativeConferenceCheckout({...deps,reserve:async()=>open,retrieve:async()=>({id:sess.session_id,payment_status,expires_at:new Date(now-1000).toISOString()})})).status,"wait");
 assert.equal(calls,0);
});
test("expired unused session replacement takes new reserved key, unknown state fails closed",async()=>{
 assert.equal(nativeCheckoutAction(open,{id:sess.session_id,payment_status:null,payment_id:null,expires_at:new Date(now-1000).toISOString()},now),"replace");
 assert.equal(nativeCheckoutAction(open,{id:"wrong",payment_status:null,expires_at:new Date(now-1000).toISOString()},now),"wait");
 assert.equal(nativeCheckoutAction(open,{id:sess.session_id,payment_status:"requires_customer_action",payment_id:"pay_fixture123456",expires_at:new Date(now-1000).toISOString()},now),"wait");
 const replacement={...reservation,id:"next",idempotency_key:"sv-conf-native:next"},nextSession={session_id:"cks_Another123456",checkout_url:"https://checkout.dodopayments.com/session/cks_Another123456"};
 const calls=[];
 const result=await openNativeConferenceCheckout({now:()=>now,reserve:async replace=>{calls.push(replace);return replace?replacement:open},retrieve:async()=>({id:sess.session_id,payment_status:null,expires_at:new Date(now-1000).toISOString()}),create:async key=>{assert.equal(key,replacement.idempotency_key);return nextSession},finish:async()=>({...replacement,state:"open",provider_checkout_id:nextSession.session_id,checkout_url:nextSession.checkout_url})});
 assert.equal(result.status,"ready");assert.deepEqual(calls,[null,open.id]);
});
