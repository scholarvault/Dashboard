import assert from "node:assert/strict";
import {checkoutPolicy, billingPolicy, moneyPaise, sameAttempt, createSavedQuickPayCheckout, savedReturnMatches, reconcileSavedQuickPay, legacyLinkedReturnAllowed,savedMatchReady,PAY_ORIGIN} from "../worker/quickpay-saved.ts";

const BASE="https://app.scholarvault.in", TEST_CODE="SVL-RRQHQU", TEST_ORDER="SV-QP-278305-WFUZ";
const row={id:TEST_CODE,title:"Fixture",amount:"10.00",amount_locked:true,status:"active",expires_at:"2099-01-01T00:00:00Z",order_id:TEST_ORDER};
const body={amount:"10",name:"Fixture Payer",email:"payer@example.test",phone:"+91 9876543210"};
const env={FEDERAL_OMNIWARE_API_KEY:"fixture-key",FEDERAL_OMNIWARE_SALT:"fixture-not-live",FEDERAL_OMNIWARE_ENVIRONMENT:"LIVE"};
assert.equal(moneyPaise("10.01"),1001); assert.equal(moneyPaise("0.01"),null);assert.equal(moneyPaise("10.001"),null);assert.equal(moneyPaise("1e2"),null);
let result=checkoutPolicy(row,TEST_CODE,body);assert.equal(result.ok,true);assert.equal(result.amount,1000);
for(const input of [{...row,status:"paid"},{...row,status:"deactivated"},{...row,status:"unexpected"},{...row,expires_at:"2000-01-01"},{...row,expires_at:"bad"},{...row,order_id:null}]) assert.equal(checkoutPolicy(input,TEST_CODE,body).ok,false);
assert.equal(checkoutPolicy(row,TEST_CODE,{...body,amount:"10000"}).ok,false);
assert.equal(checkoutPolicy(row,TEST_CODE,{...body,amount:"11"}).ok,false);
assert.equal(checkoutPolicy(row,TEST_CODE,{...body,phone:"123"}).ok,false);
assert.equal(checkoutPolicy({...row,amount_locked:false},TEST_CODE,{...body,amount:"11.35"}).amount,1135);
assert.equal(checkoutPolicy(row,"SVL-AAAAAA",body).ok,false);

class Fake {
  constructor(){this.links=[{...row}];this.tx=[];this.writes=0}
  from(name){const self=this;const list=name==="quickpay_links"?this.links:this.tx;let where=[],action="select",patch,project;
    const q={
      select(cols){project=cols;return q},eq(k,v){where.push([k,v]);return q},
      insert(r){action="insert";patch=r;return q},update(r){action="update";patch=r;return q},
      async maybeSingle(){let chosen=list.filter(r=>where.every(([k,v])=>k==="amount"?Number(r[k])===Number(v):String(r[k])===String(v)));
        if(action==="update"){for(const r of chosen){Object.assign(r,patch);self.writes++}}
        return {data:chosen.length?{...chosen[0]}:null,error:null}},
      then(resolve){if(action==="insert"){if(list.some(r=>r.order_id===patch.order_id)){resolve({error:{code:"23505"}});return}list.push({...patch});self.writes++;resolve({error:null});return}resolve({error:null})}
    };return q;
  }
}
const fake=new Fake();
let out=await createSavedQuickPayCheckout(fake,env,"https://preview.example.test",TEST_CODE,body);
assert.equal(out.ok,false);assert.equal(fake.writes,0);
out=await createSavedQuickPayCheckout(fake,env,BASE,TEST_CODE,{...body,amount:"10000"});assert.equal(out.ok,false);assert.equal(fake.writes,0);
out=await createSavedQuickPayCheckout(fake,env,BASE,TEST_CODE,body);assert.equal(out.ok,true);
assert.equal(out.form_action,"https://pgbiz.omniware.in/v2/paymentrequest");
assert.equal(out.form_fields.amount,"10.00");assert.equal(out.form_fields.order_id,TEST_ORDER);assert.equal(out.form_fields.udf2,"quickpay_saved_v1");
assert.equal(out.form_fields.udf1,BASE+"/q/"+TEST_CODE);assert.match(out.form_fields.hash,/^[A-F0-9]{128}$/);
assert.equal(fake.tx.length,1);
const again=await createSavedQuickPayCheckout(fake,env,BASE,TEST_CODE,body);assert.equal(again.ok,false);assert.equal(again.status,409);assert.equal(fake.tx.length,1);
assert.equal((await createSavedQuickPayCheckout(fake,env,BASE,TEST_CODE,{...body,email:"other@example.test"})).ok,false);
const payload={udf1:BASE+"/q/"+TEST_CODE,udf2:"quickpay_saved_v1",order_id:TEST_ORDER,amount:"10.00",transaction_id:"FIXTURE-BANK-1",currency:"INR",response_code:"0"};
assert.equal(savedReturnMatches(fake.links[0],fake.tx[0],payload),true);
for(const changed of [{amount:"10000"},{amount:"11"},{transaction_id:""},{currency:"USD"},{order_id:"SV-QP-UNKNOWN"},{udf1:BASE+"/q/SVL-AAAAAA"}]) {
  const result=await reconcileSavedQuickPay(fake,{...payload,...changed});assert.equal(result.state,"verification");assert.equal(fake.links[0].status,"active");
}
assert.equal((await reconcileSavedQuickPay(fake,{...payload,response_code:"1043"})).state,"cancelled");
assert.equal(fake.links[0].status,"active");assert.equal(fake.tx[0].status,"pending");assert.equal(fake.tx[0].bank_result.state,"cancelled");
assert.equal((await reconcileSavedQuickPay(fake,{...payload,response_code:"1088",transaction_id:""})).state,"processing");
assert.equal((await reconcileSavedQuickPay(fake,{...payload,response_code:"DECLINED"})).state,"failed");
assert.equal((await reconcileSavedQuickPay(fake,{...payload,response_code:"UNKNOWN"})).state,"verification");
assert.equal((await reconcileSavedQuickPay(fake,{...payload,response_code:"1043",amount:"11"})).state,"verification");
assert.equal(fake.tx[0].bank_result.state,"verification");
assert.equal((await createSavedQuickPayCheckout(fake,env,BASE,TEST_CODE,body)).status,409);
assert.equal((await reconcileSavedQuickPay(fake,payload)).state,"confirmed");
assert.equal(fake.links[0].status,"paid");assert.equal(fake.tx[0].status,"confirmed");
assert.equal((await reconcileSavedQuickPay(fake,payload)).state,"already");
assert.equal((await createSavedQuickPayCheckout(fake,env,BASE,TEST_CODE,body)).ok,false);
const legacyFake=new Fake();legacyFake.tx.push({...fake.tx[0],status:"pending",channel:"Federal Bank Omniware"});
const legacy={...payload,udf1:"https://pay.scholarvault.in/?lid="+TEST_CODE};
assert.equal(await legacyLinkedReturnAllowed(legacyFake,legacy),true);
assert.equal(await legacyLinkedReturnAllowed(legacyFake,{...legacy,amount:"10000"}),false);
assert.equal(await legacyLinkedReturnAllowed(legacyFake,{...legacy,udf1:"https://evil.example/?lid="+TEST_CODE}),false);
const reg={amount_due:"10.00",currency:"INR",payment_status:"awaiting_payment",registration_status:"pending"};
assert.equal(savedMatchReady(fake.tx[0],reg,fake.links[0]),true);
assert.equal(savedMatchReady({...fake.tx[0],status:"pending"},reg,fake.links[0]),false);
assert.equal(savedMatchReady(fake.tx[0],{...reg,amount_due:"1250"},fake.links[0]),false);
assert.equal(savedMatchReady(fake.tx[0],{...reg,currency:"USD"},fake.links[0]),false);
assert.equal(savedMatchReady(fake.tx[0],reg,{...fake.links[0],status:"active"}),false);
assert.equal(await legacyLinkedReturnAllowed(new Fake(),legacy),false);
console.log("Saved QuickPay fixture: amount, invalid/closed/expired, exact pending order, repeated request, callback mismatch/replay and legacy link guard passed.");

const payFake=new Fake();const payOut=await createSavedQuickPayCheckout(payFake,env,PAY_ORIGIN,TEST_CODE,body);
assert.equal(payOut.ok,true);assert.equal(payOut.form_fields.udf1,PAY_ORIGIN+"/q/"+TEST_CODE);assert.equal(payOut.form_fields.return_url,BASE+"/api/payments/federal/return");
const payPayload={...payload,udf1:PAY_ORIGIN+"/q/"+TEST_CODE,transaction_id:"PAY-HOST-BANK-1"};
assert.equal(savedReturnMatches(payFake.links[0],payFake.tx[0],payPayload),true);
assert.equal(savedReturnMatches(payFake.links[0],payFake.tx[0],{...payPayload,udf1:"https://pay.scholarvault.in.evil.example/q/"+TEST_CODE}),false);
const payResult=await reconcileSavedQuickPay(payFake,payPayload);assert.equal(payResult.state,"confirmed");assert.equal(payResult.redirect,PAY_ORIGIN+"/q/"+TEST_CODE);
console.log("Saved pay hostname callback stays on pay.scholarvault.in.");

const billing={requestedInvoice:"true",billingName:"Research Institution",billingAddress:"123 Test Road",placeOfSupplyCode:"33",gstin:"33ABCDE1234A1Z9"};
assert.deepEqual(billingPolicy(billing),{...billing,requestedInvoice:true});
assert.deepEqual(billingPolicy({}),{requestedInvoice:false});
for(const changed of [{gstin:"invalid"},{billingName:""},{billingAddress:""},{placeOfSupplyCode:"44"},{requestedInvoice:"false"}]) assert.equal(billingPolicy({...billing,...changed}).ok,false);
const billingFake=new Fake();
assert.equal((await createSavedQuickPayCheckout(billingFake,env,PAY_ORIGIN,TEST_CODE,{...body,...billing})).ok,true);
assert.deepEqual(billingFake.tx[0].billing_details,{...billing,requestedInvoice:true});
assert.ok(Date.parse(billingFake.tx[0].checkout_expires_at)>Date.now());
assert.equal((await createSavedQuickPayCheckout(billingFake,env,PAY_ORIGIN,TEST_CODE,{...body,...billing,billingName:"Changed"})).ok,false);
assert.equal(billingFake.tx[0].billing_details.billingName,"Research Institution");
assert.equal((await reconcileSavedQuickPay(fake,{...payload,response_code:"1043"})).state,"already");
assert.equal(fake.tx[0].bank_result.state,"confirmed");
console.log("Billing snapshot, non-success state, late success and duplicate rejection passed.");
