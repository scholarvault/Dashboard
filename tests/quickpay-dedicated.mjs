import assert from "node:assert/strict";
import {isDedicatedQuickPay,renderDedicatedQuickPay,handleDedicatedQuickPay} from "../worker/quickpay-dedicated.ts";
const PAY="https://pay.scholarvault.in", PREVIEW="https://123abc-dashboard.thescholarvault.workers.dev", APP="https://app.scholarvault.in", CODE="SVL-ABCDEF", PATH="/q/"+CODE;
const fixture={id:CODE,title:"Fixture <script>alert(1)</script>",description:"Test registration <b>not HTML</b>",amount:10,amountLocked:true,purpose:"registration",status:"active",expired:false,recipientName:'Fixture "Payer"',expiresAt:"2099-01-01",paidAt:null,utr:null,orderId:"SV-QP-123456-ABCD",createdAt:"2026-12-27"};
assert.equal(isDedicatedQuickPay(new URL(PAY+PATH)),true);
assert.equal(isDedicatedQuickPay(new URL(PREVIEW+PATH)),true);
assert.equal(isDedicatedQuickPay(new URL(APP+PATH)),false);
assert.equal(isDedicatedQuickPay(new URL(PAY+"/")),false);
assert.equal(isDedicatedQuickPay(new URL(PAY+"/assets/logo.svg")),false);
assert.equal(isDedicatedQuickPay(new URL("https://fake-dashboard.thescholarvault.workers.dev.evil.example"+PATH)),false);
let queries=0,checkouts=0,limits=0,current=fixture;
const deps={find:async code=>{queries++;return code===CODE?{ok:true,link:current}:{ok:false,error:"That payment link does not exist."}},gatewayAvailable:true,limit:async()=>{limits++;return true;},checkout:async(code,body)=>{checkouts++;if(body.amount!=="10.00")return {ok:false,status:409,error:"Amount mismatch"};assert.equal(code,CODE);assert.equal(body.name,"Fixture Payer");return {ok:true,form_action:"https://pgbiz.omniware.in/v2/paymentrequest",form_fields:{amount:"10.00",hash:"A".repeat(128),udf1:PAY+PATH}}}};
const get=(origin,path=PATH)=>handleDedicatedQuickPay(new Request(origin+path),deps);
let res=await get(PAY,PATH+"?amount=10000&status=success");let html=await res.text();
assert.equal(res.status,200);assert.match(html,/data-state="active"/);assert.match(html,/data-amount="10"/);assert.match(html,/name="amount" value="10.00"/);assert.match(html,/Pay ₹10 securely/);assert.ok(html.includes(APP+"/icons/favicon-180.png"));assert.ok(html.includes("Federal Bank · Secure payment gateway"));assert.ok(!html.includes("Omniware"));assert.ok(res.headers.get("Content-Security-Policy").includes(APP+"/icons/favicon-180.png"));
assert.ok(!html.includes("<script>alert(1)</script>"));assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));assert.ok(!html.includes("10000"));
assert.equal(res.headers.get("Cache-Control"),"private, no-store, max-age=0");assert.equal(res.headers.get("Referrer-Policy"),"same-origin");assert.ok(html.includes('<meta name="referrer" content="same-origin">'));assert.match(res.headers.get("Content-Security-Policy"),/frame-ancestors 'none'/);
assert.equal(checkouts,0);
assert.match(html,/class="amount foil"/);assert.match(html,/@media\(prefers-reduced-motion:reduce\)/);assert.match(html,/@keyframes qp-foil-sweep/);assert.match(html,/data-amount="10"/);
assert.match(html,/class="card ticket"/);assert.match(html,/aria-label="Payment progress"/);assert.match(html,/aria-current="step"><span class="stepnum">1/);assert.ok(html.includes("Protect your payment"));
assert.ok(html.includes('name="email" type="email" autocomplete="email"'));assert.ok(html.includes('name="phone" inputmode="tel"'));assert.ok(html.includes("Federal Bank · Secure payment gateway"));
const unlocked=renderDedicatedQuickPay({...fixture,amountLocked:false},true);assert.match(unlocked,/name="amount" type="number" min="10" max="100000" step="0.01"/);assert.match(unlocked,/Suggested amount/);assert.ok(!unlocked.includes('class="amount foil"'));assert.match(unlocked,/Continue to secure payment/);
const paidView=renderDedicatedQuickPay({...fixture,status:"paid",paidAt:"2026-12-27"},true);assert.ok(!paidView.includes('aria-label="Payment progress"'));assert.ok(!paidView.includes('name="email"'));assert.match(paidView,/Payment recorded/);assert.ok(!paidView.includes('class="amount foil"'));
for(const state of [{status:"deactivated",expired:false},{status:"paid",expired:false},{status:"active",expired:true}]){
 current={...fixture,...state};res=await get(PAY,PATH+"?status=success&amount=10000");html=await res.text();assert.equal(res.status,200);assert.ok(!html.includes('action="'+PATH+'/checkout"'));assert.match(html,/data-amount="10"/);assert.ok(!html.includes('class="amount foil"'));
 assert.ok(html.includes(state.status==="deactivated"?"Link cancelled":state.status==="paid"?"Payment recorded":"Link expired"));
}
current={...fixture,status:"expired"};res=await get(PAY);assert.match(await res.text(),/Link expired/);
current={...fixture,status:"unknown"};res=await get(PAY);html=await res.text();assert.match(html,/Link unavailable/);assert.ok(!html.includes('action="'+PATH+'/checkout"'));
current=fixture;res=await get(PREVIEW);html=await res.text();assert.equal(res.status,200);assert.match(html,/fieldset disabled/);assert.match(html,/Online checkout is disabled here/);
res=await get(PAY,"/q/SVL-ZZZZZZ");assert.equal(res.status,404);assert.ok((await res.text()).includes("does not exist"));
res=await get(PAY,"/q/../../assets/logo.svg");assert.equal(res.status,404);
const payload=new URLSearchParams({amount:"10.00",name:"Fixture Payer",email:"payer@example.test",phone:"9876543210"});
const post=(origin,header=origin,body=payload)=>handleDedicatedQuickPay(new Request(origin+PATH+"/checkout",{method:"POST",headers:{Origin:header,"Content-Type":"application/x-www-form-urlencoded"},body}),deps);
res=await post(PREVIEW);assert.equal(res.status,403);assert.equal(checkouts,0);assert.equal(limits,0);
res=await post(PAY,"https://evil.example");assert.equal(res.status,403);assert.equal(checkouts,0);assert.equal(limits,0);
current={...fixture,status:"deactivated"};res=await post(PAY);assert.equal(res.status,410);assert.equal(checkouts,0);
current=fixture;const altered=new URLSearchParams(payload);altered.set("amount","10000");res=await post(PAY,PAY,altered);assert.equal(res.status,409);assert.ok(!(await res.text()).includes('id="bank-form"'));
res=await post(PAY);html=await res.text();assert.equal(res.status,200);assert.match(html,/action="https:\/\/pgbiz\.omniware\.in\/v2\/paymentrequest"/);assert.match(html,/name="amount" value="10.00"/);assert.ok(!html.includes("Payment successful"));
assert.match(res.headers.get("Content-Security-Policy"),/script-src 'nonce-/);
assert.match(html,/aria-current="step"><span class="stepnum">2/);
res=await handleDedicatedQuickPay(new Request(PAY+PATH,{method:"HEAD"}),deps);assert.equal(res.status,200);assert.equal(await res.text(),"");
assert.equal(checkouts,2);
const malicious=renderDedicatedQuickPay({...fixture,title:"<script>alert(9)</script>",recipientName:'"><script>alert(10)</script>'},true);
assert.ok(!malicious.includes("<script>alert"));assert.ok(malicious.includes("&lt;script&gt;alert"));
console.log("Dedicated Pay fixture passed: host/path isolation, safe render, exact amount, blocked preview/cross-origin, closed states, signed-form handoff, no query overrides, XSS escape, no cache.");

assert.ok(renderDedicatedQuickPay(fixture,true).includes("Billing details / GSTIN (optional)"));
assert.ok(renderDedicatedQuickPay({...fixture,invoicePolicy:{mode:"tax_invoice_inclusive"}},true).includes("The amount does not change."));
for(const [bankState,label] of [["cancelled","Checkout cancelled"],["failed","Payment not completed"],["processing","Payment processing"],["verification","Payment status pending"],["confirmed","Payment status pending"]]){
 current={...fixture,checkoutStarted:true,bankState};const before=checkouts;
 res=await get(PAY,PATH+"?status=success");html=await res.text();
 assert.ok(html.includes(label));assert.ok(html.includes("Check status"));assert.ok(!html.includes('name="email"'));
 res=await post(PAY);assert.equal(res.status,409);assert.equal(checkouts,before);
}
current=fixture;const duplicate=new URLSearchParams(payload);duplicate.append("gstin","A");duplicate.append("gstin","B");
res=await post(PAY,PAY,duplicate);assert.equal(res.status,400);
console.log("Dedicated billing controls, backend state and duplicate checkout guard passed.");
