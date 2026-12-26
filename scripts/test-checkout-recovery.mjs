import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyCheckout, emailRecoveryAllowed, recoveryEmail } from '../worker/checkout-recovery-core.ts';

test('Dodo null payment status is incomplete; an existing payment remains pending', () => {
  assert.deepEqual(classifyCheckout({ payment_status: null, payment_id: null }), {status:'abandoned'});
  assert.deepEqual(classifyCheckout({ payment_status: null, payment_id:'pay_waiting' }), {status:'processing'});
  assert.equal(classifyCheckout({payment_status:null}),null);
  assert.equal(classifyCheckout({}), null);
});
test('never nudge when processing, capturing or customer action is in progress', () => {
  for (const payment_status of ['processing','requires_customer_action','requires_merchant_action','requires_payment_method','requires_capture','requires_confirmation','partially_captured','partially_captured_and_capturable']) {
    assert.deepEqual(classifyCheckout({payment_status,payment_id:'pay_pending'}),{status:'processing'});
  }
});
test('failed, cancelled and verified successful states are distinct', () => {
  assert.deepEqual(classifyCheckout({payment_status:'failed',payment_id:'pay_failed'}),{status:'failed'});
  assert.equal(classifyCheckout({payment_status:'failed'}),null);
  assert.deepEqual(classifyCheckout({payment_status:'cancelled'}),{status:'failed',suppress:true});
  assert.deepEqual(classifyCheckout({payment_status:'succeeded',payment_id:'pay_complete'}),{status:'paid'});
  assert.equal(classifyCheckout({payment_status:'succeeded'}),null);
  assert.equal(classifyCheckout({payment_status:'future_unknown'}),null);
});
test('optional billing recovery email respects master email, recovery and marketing opt-outs', () => {
  assert.equal(emailRecoveryAllowed({}),false);
  assert.equal(emailRecoveryAllowed({email:true}),false);
  assert.equal(emailRecoveryAllowed({email:true,marketing:true}),true);
  assert.equal(emailRecoveryAllowed({email:true,checkout_recovery:true}),true);
  assert.equal(emailRecoveryAllowed({email:false,marketing:true,checkout_recovery:true}),false);
  assert.equal(emailRecoveryAllowed({email:true,marketing:false,checkout_recovery:true}),false);
  assert.equal(emailRecoveryAllowed({email:true,marketing:true,checkout_recovery:false}),false);
});
test('premium branded reminder links to authenticated app plan, not a Dodo session or raw token', () => {
  const m=recoveryEmail('Gold monthly','abandoned');
  assert.match(m.subject,/ScholarVault Gold monthly/);
  assert.match(m.html,/href="https:\/\/app\.scholarvault\.in\/research\/plan"/);
  assert.match(m.html,/href="https:\/\/app\.scholarvault\.in\/research\/settings#notifications"/);
  assert.doesNotMatch(m.html,/dodo|token=|<script/i);
  assert.match(recoveryEmail('<img src=x>','failed').html,/&lt;img src=x&gt;/);
});
