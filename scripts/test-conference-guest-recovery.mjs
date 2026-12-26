import test from 'node:test';
import assert from 'node:assert/strict';
import {guestAbandoned,guestRecoveryEnabled,guestReminder} from '../worker/conference-guest-checkout-recovery-core.ts';
import {recoveryCohortAllowed} from '../worker/checkout-recovery-core.ts';
const now=Date.parse('2026-12-26T18:00:00Z');
const email='qa@example.test',sessionId='cks_QaSession1234567';
const attempt={id:'fixture',provider_checkout_id:sessionId,state:'open',environment:'live_mode',updated_at:new Date(now-61*60_000).toISOString()};
const expired={id:sessionId,expires_at:new Date(now-31*60_000).toISOString(),customer_email:email,payment_id:null,payment_status:null};
test('native recovery waits one hour and requires actual provider expiry',()=>{
 assert.equal(guestAbandoned(attempt,expired,email,now),true);
 assert.equal(guestAbandoned({...attempt,updated_at:new Date(now-59*60_000).toISOString()},expired,email,now),false);
 assert.equal(guestAbandoned(attempt,{...expired,expires_at:new Date(now+1).toISOString()},email,now),false);
});
test('no payment object, no paid, processing, cancelled, failed, or unknown status',()=>{
 for(const state of ['succeeded','processing','cancelled','failed','requires_customer_action','requires_merchant_action','requires_confirmation','requires_capture','partially_captured','future_unknown'])
   assert.equal(guestAbandoned(attempt,{...expired,payment_status:state,payment_id:'pay_example'},email,now),false);
 assert.equal(guestAbandoned(attempt,{...expired,payment_id:'pay_example'},email,now),false);
 assert.equal(guestAbandoned(attempt,{...expired,payment_id:undefined},email,now),false);
 assert.equal(guestAbandoned(attempt,{...expired,payment_status:undefined},email,now),false);
});
test('missing provider, mismatch, unknown state, email, active replacement or preview/test all fail closed',()=>{
 for(const provider of [null,{}, {...expired,id:'different'}, {...expired,expires_at:'bad'}, {...expired,customer_email:null}, {...expired,customer_email:'other@example.test'}])
   assert.equal(guestAbandoned(attempt,provider,email,now),false);
 for(const a of [{...attempt,state:'reserved'},{...attempt,state:'closed'},{...attempt,environment:'test_mode'},{...attempt,provider_checkout_id:null},{...attempt,updated_at:'bad'}])
   assert.equal(guestAbandoned(a,expired,email,now),false);
});
test('existing and guest recovery pilots are explicit and exact; preview and disabled flags fail closed',()=>{
 assert.equal(recoveryCohortAllowed(email,undefined,undefined),false);
 assert.equal(recoveryCohortAllowed(email,'other@example.test',undefined),false);
 assert.equal(recoveryCohortAllowed(email,' QA@example.test ',undefined),true);
 assert.equal(recoveryCohortAllowed(email,undefined,'true'),true);
 const flags={CONFERENCE_GUEST_RECOVERY_ENABLED:'true',CONFERENCE_GUEST_RECOVERY_PILOT_EMAILS:email};
 assert.equal(guestRecoveryEnabled(flags,email,'https://app.scholarvault.in'),true);
 assert.equal(guestRecoveryEnabled(flags,'other@example.test','https://app.scholarvault.in'),false);
 assert.equal(guestRecoveryEnabled(flags,email,'https://preview.app.scholarvault.in'),false);
 assert.equal(guestRecoveryEnabled({...flags,CONFERENCE_GUEST_RECOVERY_ENABLED:'false'},email,'https://app.scholarvault.in'),false);
});
test('resume link is exact production registration route; no provider URL, token or PII, malformed path rejected',()=>{
 const mail=guestReminder('svacs-2027','SV-SVACS-TEST123');
 assert.match(mail.html,/https:\/\/app\.scholarvault\.in\/c\/svacs-2027\/guest\/registration\/SV-SVACS-TEST123/);
 assert.doesNotMatch(mail.html,/checkout\.dodopay|token=|session=|qa@example\.test/);
 assert.throws(()=>guestReminder('../other','SV-SVACS-TEST123'));
 assert.throws(()=>guestReminder('svacs-2027','<script>'));
 assert.match(mail.text,/same browser/);
 assert.match(mail.text,/turn off reminders/);
});
