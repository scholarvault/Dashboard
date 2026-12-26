import assert from "node:assert/strict";
import test from "node:test";
import {resolveConferenceDodoConfig} from "../../worker/conference-dodo-config.ts";
import {nativeGuestOrigin,openNativeConferenceCheckout} from "../../worker/conference-native-checkout.ts";
test("native checkout and receipt share one explicit Dodo configuration; existing Dashboard bindings work",()=>{
 const live=resolveConferenceDodoConfig({DODO_API_KEY:"dodo_live_fixture",DODO_MODE:"live"});
 assert.deepEqual(live,{key:"dodo_live_fixture",environment:"live_mode",base:"https://live.dodopayments.com"});
 assert.equal(resolveConferenceDodoConfig({DODO_API_KEY:"dodo_test_fixture",DODO_MODE:"test"}).environment,"test_mode");
 assert.equal(resolveConferenceDodoConfig({DODO_PAYMENTS_API_KEY:"legacy-fixture",DODO_PAYMENTS_ENVIRONMENT:"live_mode",DODO_API_KEY:"dodo_live_fixture",DODO_MODE:"live"}).key,"legacy-fixture");
 for(const env of [{DODO_API_KEY:"fixture"},{DODO_MODE:"live"},{DODO_API_KEY:"fixture",DODO_MODE:"unknown"},
  {DODO_PAYMENTS_API_KEY:"legacy",DODO_API_KEY:"fixture",DODO_MODE:"live"},
  {DODO_PAYMENTS_ENVIRONMENT:"live_mode",DODO_API_KEY:"fixture",DODO_MODE:"live"},
  {DODO_PAYMENTS_API_KEY:"legacy",DODO_PAYMENTS_ENVIRONMENT:"test_mode",DODO_API_KEY:"fixture",DODO_MODE:"live"},
  {DODO_API_KEY:"dodo_test_fixture",DODO_MODE:"live"}]) assert.equal(resolveConferenceDodoConfig(env),null);
});
test("native guest checkout returns only to trusted configured native origin; reject arbitrary, HTTP, path and credentials",()=>{
 assert.equal(nativeGuestOrigin("https://preview.app.scholarvault.in"),"https://preview.app.scholarvault.in");
 assert.equal(nativeGuestOrigin("https://app.scholarvault.in/"),"https://app.scholarvault.in");
 for(const v of [null,"https://evil.invalid","http://preview.app.scholarvault.in","https://preview.app.scholarvault.in/path","https://preview.app.scholarvault.in/?q=x","https://u:p@preview.app.scholarvault.in","https://preview.app.scholarvault.in:8443","https://preview.app.scholarvault.in.evil.invalid"]) assert.equal(nativeGuestOrigin(v),null);
});
test("wrong-mode provider URL is never persisted or returned",async()=>{
 const a={id:"fixture",registration_id:"fixture",environment:"live_mode",state:"reserved",idempotency_key:"fixture",provider_checkout_id:null,checkout_url:null,created_at:new Date().toISOString()};
 let writes=0;
 const out=await openNativeConferenceCheckout({reserve:async()=>a,retrieve:async()=>null,create:async()=>({session_id:"cks_Fixture123456",checkout_url:"https://test.checkout.dodopayments.com/session/cks_Fixture123456"}),finish:async()=>{writes++;return null}});
 assert.equal(out.status,"unavailable");assert.equal(writes,0);
});
