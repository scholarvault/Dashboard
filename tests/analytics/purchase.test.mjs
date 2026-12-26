import test from "node:test";
import assert from "node:assert/strict";
import {verifyCheckout, verifiedReceipt} from "../../worker/purchase-analytics.ts";
import {rememberCheckout,verifyAndDeliver,pendingCheckout,sanitizeReceipt} from "../../src/lib/purchase-delivery.ts";
const now=Date.parse("2026-12-25T10:00:00Z");
const created=new Date(now-60000).toISOString();
const a={id:"fixture-attempt",user_id:"fixture-user",environment:"live",origin:"https://app.scholarvault.in",created_at:created,checkout_session_id:"cks_ABCDEFGHIJKLMNO",product_id:"fixture-product",checkout_group:"pack:starter",currency:"INR"};
const req={sessionId:a.checkout_session_id,userId:a.user_id,origin:a.origin,mode:"live"};
const session={id:req.sessionId,payment_status:"succeeded",payment_id:"pay_QWERTYUIOPASD"};
const payment={payment_id:session.payment_id,checkout_session_id:req.sessionId,status:"succeeded",currency:"INR",created_at:created,total_amount:11800,tax:1800,metadata:{attempt_id:a.id,user_id:a.user_id,currency:"INR",catalog:"ai-v2",pack:"starter"},product_cart:[{product_id:a.product_id,quantity:1}]};
const fixture=(changes={})=>({findAttempt:async()=>a,readProvider:async path=>path.startsWith("/checkouts/")?session:payment,now:()=>now,...changes});
test("paid receipt uses actual provider amount excluding tax, hashes transaction and strips private fields",async()=>{
 const receipt=await verifyCheckout(req,fixture());
 assert.equal(receipt.value,100);assert.equal(receipt.tax,18);
 assert.deepEqual(receipt.items,[{item_id:"ai_credits_starter",price:100,quantity:1}]);
 assert.match(receipt.transaction_id,/^sv-[a-f0-9]{64}$/);
 assert.equal(receipt.transaction_id,(await verifyCheckout(req,fixture())).transaction_id);
 assert.doesNotMatch(JSON.stringify(receipt),/fixture-user|fixture-attempt|fixture-product|pay_QWERTY|cks_ABC/);
});
test("test, preview, stale, wrong owner or session rejected before provider lookup",async()=>{
 let calls=0;
 for(const r of [{...req,mode:"test"},{...req,origin:"https://preview.workers.dev"},{...req,userId:"other"},{...req,sessionId:"cks_ZYXWVUTSRQPONML"}]){
  assert.equal(await verifyCheckout(r,fixture({readProvider:async()=>{calls++;return null}})),null);
 }
 assert.equal(await verifyCheckout(req,fixture({findAttempt:async()=>({...a,created_at:new Date(now-86400001).toISOString()}),readProvider:async()=>{calls++;return null}})),null);
 assert.equal(calls,0)
});
test("unconfirmed or mismatched session cannot become purchase",async()=>{
 for(const s of [{...session,payment_status:"processing"},{...session,id:"cks_WRONGSESSION"},{...session,payment_id:null}]){
  let n=0;
  assert.equal(await verifyCheckout(req,fixture({readProvider:async()=>{n++;return s}})),null);
  assert.equal(n,1);
 }
});
test("reject failed/reversed/malformed/unowned/mismatched or zero-value provider payment",async()=>{
 const variants=[{status:"failed"},{status:"requires_capture"},{checkout_session_id:"cks_WRONGSESSION"},{payment_id:"pay_WRONGPAYMENT"},{currency:"USD"},{tax:null},{tax:11800},{tax:-1},{total_amount:0},{total_amount:11800.1},{refund_status:"full"},{refunds:[{status:"succeeded"}]},{disputes:[{id:"test"}]},{metadata:{...payment.metadata,user_id:"other"}},{metadata:{...payment.metadata,attempt_id:"other"}},{product_cart:[{product_id:"other",quantity:1}]},{product_cart:[{product_id:a.product_id,quantity:2}]},{product_cart:null}];
 for(const variant of variants)assert.equal(await verifiedReceipt(a,session.payment_id,{...payment,...variant},now),null,JSON.stringify(variant));
});
test("Gold initial subscription only, not renewal or setup",async()=>{
 const g={...a,checkout_group:"gold"};
 const p={...payment,product_cart:null,subscription_id:"sub_fixture",charge_type:"new",metadata:{attempt_id:g.id,userId:g.user_id,currency:g.currency,type:"scholarvault_gold",expectedProductId:g.product_id,plan:"gold_yearly"}};
 assert.equal((await verifiedReceipt(g,session.payment_id,p,now)).items[0].item_id,"gold_yearly");
 assert.equal(await verifiedReceipt(g,session.payment_id,{...p,charge_type:"renewal"},now),null);
 assert.equal(await verifiedReceipt(g,session.payment_id,{...p,is_update_payment_method:true},now),null);
});
class Memory {data=new Map();getItem(k){return this.data.get(k)??null}setItem(k,v){this.data.set(k,v)}removeItem(k){this.data.delete(k)}}
test("consent denied, revoked, invalid, expired and duplicate return handling",async()=>{
 const s=new Memory(),p=new Memory();let consent=false,emits=0,verifies=0;
 const receipt=await verifyCheckout(req,fixture());
 const d={session:s,persistent:p,canMeasure:()=>consent,verify:async()=>{verifies++;return receipt},emit:()=>{emits++;return true},now:()=>now};
 const ctrl=new AbortController();
 rememberCheckout(s,req.sessionId,d.canMeasure,now);
 assert.equal(await verifyAndDeliver(d,ctrl.signal),"off");assert.equal(verifies,0);
 consent=true;rememberCheckout(s,req.sessionId,d.canMeasure,now);
 assert.equal(await verifyAndDeliver({...d,verify:async()=>{consent=false;return receipt}},ctrl.signal),"off");assert.equal(emits,0);
 consent=true;rememberCheckout(s,req.sessionId,d.canMeasure,now);
 assert.equal(await verifyAndDeliver({...d,verify:async()=>null},ctrl.signal),"pending");
 assert.ok(pendingCheckout(s,d.canMeasure,now));
 assert.equal(await verifyAndDeliver(d,ctrl.signal),"sent");assert.equal(emits,1);
 rememberCheckout(s,req.sessionId,d.canMeasure,now);
 assert.equal(await verifyAndDeliver(d,ctrl.signal),"duplicate");assert.equal(emits,1);
 rememberCheckout(s,req.sessionId,d.canMeasure,now-86400001);
 assert.equal(await verifyAndDeliver(d,ctrl.signal),"off");
 assert.equal(sanitizeReceipt({...receipt,email:"private@example.test"}).email,undefined);
 assert.equal(sanitizeReceipt({...receipt,value:-1}),null);
});
