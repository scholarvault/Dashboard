import assert from "node:assert/strict";
import test from "node:test";
import {matchConferenceSettlement,validateNativeConferencePayment} from "../../worker/conference-dodo-settlement.ts";
import {conferenceReceiptFromVerifiedData} from "../../worker/conference-purchase-receipt.ts";
import {verifiedReceipt} from "../../worker/purchase-analytics.ts";
import {sanitizeReceipt} from "../../src/lib/purchase-delivery.ts";
const reg={id:"r-fixture",user_id:"guest_REG-fixture",conference_edition_id:"ed-fixture",registration_number:"REG-fixture",amount_due:129,currency:"USD",payment_status:"awaiting_payment",registration_status:"pending",attendee_snapshot:{email:"fixture@example.test",name:"Fixture"},edition:{name:"Fixture conference",organization_id:"org-fixture"},custom_answers:{}};
const pay={id:"row-fixture",registration_id:reg.id,registration:reg,provider:"dodo",provider_checkout_id:"cks_fixture123456",provider_payment_id:null,amount:129,currency:"USD",status:"pending",metadata:{product_id:"pdt_fixture",environment:"live_mode",native_dashboard_checkout:true}};
const data={payment_id:"pay_fixture123456",checkout_session_id:pay.provider_checkout_id,status:"succeeded",currency:"MYR",total_amount:57240,tax:3240,settlement_currency:"USD",settlement_amount:13674,settlement_tax:774,metadata:{type:"scholarvault_conference",registrationId:reg.id,conferenceEditionId:reg.conference_edition_id,conferenceUserId:reg.user_id,expectedProductId:"pdt_fixture",expectedAmount:"129.00",expectedCurrency:"USD",goldBundle:"false"},product_cart:[{product_id:"pdt_fixture",quantity:1}]};
test("production parity: verified MYR customer subtotal mapped to correct USD merchant settlement, no FX estimate",()=>{
 assert.deepEqual(matchConferenceSettlement(data,"USD",129),{customerCurrency:"MYR",customerSubtotalMinor:54000,customerTaxMinor:3240,adaptive:true,settlementCurrency:"USD",settlementSubtotalMinor:12900});
 assert.equal(matchConferenceSettlement({...data,currency:"USD",total_amount:13674,tax:774},"USD",129).adaptive,false);
 assert.equal(matchConferenceSettlement({...data,currency:"INR",total_amount:295000,tax:45000},"INR",2500).customerSubtotalMinor,250000);
});
test("fails closed on invalid or missing settlement/tax, mismatch, invented FX, unsupported currency or wrong checkout",()=>{
 for(const patch of [{settlement_amount:13673},{settlement_currency:"MYR"},{settlement_tax:null},{settlement_amount:null},{tax:null},{tax:-1},{total_amount:0},{total_amount:3240},{currency:"SGD"},{currency:"MYR",settlement_tax:"774"}])
  assert.equal(matchConferenceSettlement({...data,...patch},"USD",129),null,JSON.stringify(patch));
 for(const patch of [{status:"processing"},{payment_id:""},{checkout_session_id:"another"},{metadata:{...data.metadata,conferenceUserId:"other"}},{metadata:{...data.metadata,registrationId:"other"}},{metadata:{...data.metadata,expectedAmount:"1.00"}},{product_cart:[{product_id:"other",quantity:1}]},{product_cart:[{product_id:"pdt_fixture",quantity:2}]}])
  assert.equal(validateNativeConferencePayment(pay,reg,{...data,...patch}),null);
 assert.ok(validateNativeConferencePayment(pay,reg,data));
 assert.equal(validateNativeConferencePayment({...pay,metadata:{...pay.metadata,environment:"test_mode"}},reg,data),null);
});
test("native and legacy canonical confirmed receipts preserve USD ledger but report actual MYR; never infer paid from redirect",async()=>{
 const now=Date.parse("2026-12-26T08:00:00Z"),at=new Date(now-1000).toISOString();
 const paid={...pay,status:"paid",paid_at:at,provider_payment_id:data.payment_id};
 const confirmed={...reg,payment_status:"paid",registration_status:"confirmed"};
 const session={id:pay.provider_checkout_id,payment_id:data.payment_id,payment_status:"succeeded"};
 const provider={...data,created_at:at};
 const r=await conferenceReceiptFromVerifiedData(paid,confirmed,session,provider,now);
 assert.equal(r.currency,"MYR");assert.equal(r.value,540);assert.equal(r.tax,32.4);
 assert.equal(r.items[0].item_id,"conference_registration");assert.equal(paid.currency,"USD");assert.equal(paid.amount,129);
 // Legacy canonical e4a74365 upsert stores provider metadata rather than
 // retaining native pending-row flags. Our checkout metadata is preserved.
 const legacyPaid={...paid,metadata:{product_id:"pdt_fixture",nativeDashboardCheckout:"v1",checkoutEnvironment:"live_mode"}};
 assert.equal((await conferenceReceiptFromVerifiedData(legacyPaid,confirmed,session,provider,now)).transaction_id,r.transaction_id);
 for(const [p,g,se,pr] of [
   [{...paid,status:"pending"},confirmed,session,provider],
   [paid,{...confirmed,payment_status:"awaiting_payment"},session,provider],
   [paid,confirmed,{...session,payment_status:"processing"},provider],
   [paid,confirmed,session,{...provider,settlement_amount:1}],
   [paid,confirmed,session,{...provider,tax:null}],
   [paid,confirmed,session,{...provider,refund_status:"full"}],
   [paid,confirmed,session,{...provider,metadata:{...provider.metadata,conferenceUserId:"other"}}],
 ])assert.equal(await conferenceReceiptFromVerifiedData(p,g,se,pr,now),null);
});
test("verified MYR platform purchase reports actual customer currency and excludes tax (never USD converted guess)",async()=>{
 const now=Date.parse("2026-12-26T08:00:00Z"),created_at=new Date(now-1000).toISOString(),attempt={id:"attempt",user_id:"u",environment:"live",origin:"https://app.scholarvault.in",created_at,checkout_session_id:data.checkout_session_id,product_id:"pdt_fixture",checkout_group:"pack:starter",currency:"USD",amount_minor:12900};
 const p={...data,created_at,metadata:{attempt_id:"attempt",user_id:"u",currency:"USD",catalog:"ai-v2",pack:"starter"}};
 const result=await verifiedReceipt(attempt,data.payment_id,p,now);
 assert.equal(result.currency,"MYR");assert.equal(result.value,540);assert.equal(result.tax,32.4);
 assert.equal(sanitizeReceipt(result).currency,"MYR");
 assert.equal(await verifiedReceipt(attempt,data.payment_id,{...p,settlement_amount:1},now),null);
 assert.equal(await verifiedReceipt(attempt,data.payment_id,{...p,tax:null},now),null);
});
