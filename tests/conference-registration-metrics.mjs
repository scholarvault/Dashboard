import assert from "node:assert/strict";
import {test} from "node:test";
import {
  summarizeRegistrations, isConfirmedRegistration, isAwaitingRegistrationPayment,
  confirmedSubmissionIds, conferenceRevenueByCurrency, formatConferenceRevenue,
  registrationRevenue, orderedRevenueEntries,
} from "../src/lib/conference-registration-metrics.ts";

const row=(id, registration_status, payment_status, currency="INR", amount_due=0, extras={})=>({
  id, registration_status, payment_status, currency, amount_due, ...extras,
});
const actual=[
  row("a","confirmed","paid","INR",4999),
  row("b","confirmed","paid","USD",109),
  row("c","pending","awaiting_payment","MYR",420),
  row("d","pending","not_started","USD",99),
  row("e","pending","awaiting_payment","INR",2500),
  row("f","cancelled","awaiting_payment","USD",99),
];
test("actual five active rows mean two confirmed and three awaiting, not five confirmed",()=>{
  const m=summarizeRegistrations(actual);
  assert.equal(m.active.length,5);
  assert.equal(m.confirmed.length,2);
  assert.equal(m.awaiting.length,3);
  assert.deepEqual(m.revenueByCurrency,{INR:4999,USD:109});
  assert.equal(formatConferenceRevenue(m.revenueByCurrency),"₹4,999 + $109");
});
test("paid/waived confirmed states are exact, never pending or cancelled",()=>{
  for (const status of ["pending","confirmed","cancelled"]) {
    for (const payment of ["not_started","awaiting_payment","paid","waived","failed","cancelled","refund_pending","refunded"]) {
      const r=row("x",status,payment);
      assert.equal(isConfirmedRegistration(r),status==="confirmed"&&["paid","waived"].includes(payment));
      assert.equal(isAwaitingRegistrationPayment(r),status==="pending"&&["not_started","awaiting_payment"].includes(payment));
    }
  }
});
test("transition increments confirmed once; duplicate canonical ID cannot inflate revenue",()=>{
  const pending=row("x","pending","awaiting_payment","INR",1250);
  const paid=row("x","confirmed","paid","INR",1250);
  const m=summarizeRegistrations([pending,paid,paid]);
  assert.equal(m.confirmed.length,1);
  assert.equal(m.awaiting.length,0);
  assert.deepEqual(m.revenueByCurrency,{INR:1250});
});
test("paid amount groups currencies without summing duplicate payment records, no rounding INR to rupees",()=>{
  const m=registrationRevenue([
    row("a","confirmed","paid","INR",21472.5,{payments:[{amount:21472.5},{amount:21472.5}]}),
    row("b","confirmed","paid","USD",109), row("c","confirmed","paid","USD",0.1),
    row("d","confirmed","paid","MYR",420.25), row("e","confirmed","waived","INR",2500),
    row("f","cancelled","paid","USD",129), row("g","pending","refunded","USD",99),
  ]);
  assert.deepEqual(m,{INR:21472.5,USD:109.1,MYR:420.25});
  assert.equal(formatConferenceRevenue({INR:21472.5,USD:109}),"₹21,472.50 + $109");
  assert.deepEqual(orderedRevenueEntries(m).map(([key])=>key),["INR","USD","MYR"]);
});
test("accepted funnel uses unique accepted paper ids, never listeners, unpaid authors or withdrawn papers",()=>{
  const linked=(id, paper, type, state="confirmed", payment="paid")=>row(id,state,payment,"INR",0,{submission_id:paper,participant_type:type});
  const rows=[
    linked("1","a","presenter"),linked("2","a","co_author"),linked("3","b","listener"),
    linked("4","b","delegate","pending","awaiting_payment"),linked("5","c","delegate","confirmed","waived"),
    linked("6","withdrawn","presenter"),linked("7",null,"delegate"),linked("8","b","delegate","cancelled","paid"),
  ];
  assert.deepEqual([...confirmedSubmissionIds(rows,new Set(["a","b","c"]))],["a","c"]);
});
test("legacy API numeric fields remain separate and grouped totals take priority",()=>{
  assert.deepEqual(conferenceRevenueByCurrency({revenue:4999,revenueUsd:109}),{INR:4999,USD:109});
  assert.deepEqual(conferenceRevenueByCurrency({revenue:1,revenueByCurrency:{MYR:3}}),{MYR:3});
  assert.deepEqual(summarizeRegistrations(actual.filter(row=>row.registration_status==="confirmed")).awaiting,[]);
});
