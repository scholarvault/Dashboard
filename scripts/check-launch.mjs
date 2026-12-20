// Node 24. Pure fixtures, no browser credentials or production connections.
import assert from "node:assert/strict";
import {creditPacks,goldProduct,liveGold,livePacks} from "../worker/credit-packs.ts";
import {christmasOfferOpen,giftForCheckout,giftVisit} from "../worker/gift.ts";
import {monthlyGrant,monthStart,getWallet,spendCredits} from "../worker/credits.ts";
import {createWhatsAppAdapter} from "../worker/whatsapp.ts";

const current="2026-12-01";
assert.equal(monthlyGrant(false,current,current,false),250);
assert.equal(monthlyGrant(false,current,current,true),100);
assert.equal(monthlyGrant(false,"2026-11-01",current,false),100);
assert.equal(monthlyGrant(true,current,current,false),1000);
assert.equal(monthlyGrant(false,null,current,false),100);
const env={DODO_MODE:"live", DODO_API_KEY:"fake",DODO_WEBHOOK_KEY:"fake"};
assert.equal(creditPacks(env,"INR").some(p=>p.offer.ready),false);
const enabled={...env,DODO_AI_PACKS_ENABLED:"true"};
assert.deepEqual(creditPacks(enabled,"INR").map(p=>[p.offer.price,p.offer.credits,p.offer.ready]),[[99,150,true],[249,500,true],[599,1500,true]]);
assert.deepEqual(creditPacks(enabled,"USD").map(p=>p.offer.price),[2.99,5.99,12.99]);
assert.equal(creditPacks({...enabled,DODO_AI_500_USD:livePacks.INR[500]},"INR")[1].offer.ready,false);
assert.equal(creditPacks({...enabled,DODO_AI_500_INR:"stale"},"INR")[1].offer.ready,false);
for(const c of ["INR","USD"]){
  assert.equal(goldProduct("live",c,"monthly"),null);
  assert.equal(goldProduct("live",c,"monthly","old-id","true"),null);
  assert.equal(goldProduct("live",c,"monthly",undefined,"true"),liveGold[c].monthly);
  assert.equal(goldProduct("live",c,"yearly"),liveGold[c].yearly);
  assert.equal(goldProduct("test",c,"monthly"),null);
  assert.ok(creditPacks({...enabled,DODO_MODE:"test"},c).every(p=>!p.productId));
  assert.ok(creditPacks(enabled,c).every(p=>p.productId===livePacks[c][p.offer.credits] && p.offer.ready));
}
assert.equal(christmasOfferOpen("2026-12-31"),true);
assert.equal(christmasOfferOpen("2027-01-01"),false);
const clock = Date.now;
try {
  Date.now = () => Date.parse("2026-12-31T18:29:59Z");
  const f = {key:"christmas-2026",theme:"snow",name:"Christmas",starts_on:"2026-12-15",ends_on:"2026-12-30",regions:["ALL"],enabled:true};
  let reward;
  const days = Array.from({length:6},(_,i)=>({day:"2026-12-"+(20+i)}));
  const accounts = {from(name){
    const filters={};
    return {
      select(){return this},eq(k,v){filters[k]=v;return this},is(k,v){filters[k]=v;return this},
      gte(){return this},lte(){return this},order(){return this},limit(){return this},
      async upsert(entry){days.push(entry);return {error:null}},
      insert(entry){reward={...entry,used_at:null};return this},
      async maybeSingle(){
        if(name==="platform_festivals")return {data:f};
        if(name==="user_profiles")return {data:{plan_tier:"free",email:"test@example.invalid"}};
        if(name==="festival_gifts")return {data:reward && Object.entries(filters).every(([k,v])=>reward[k]===v)?reward:null};
        return {data:null};
      },
      then(done){done({data:name==="festival_gift_visits"?days:[f]})},
    };
  }};
  assert.equal(await giftForCheckout(accounts,"sample"),null);
  await giftVisit(accounts,"sample","IN",f.key,true);
  assert.equal(days.length,6);
  const unlocked=await giftVisit(accounts,"sample","IN",undefined,true);
  assert.equal(unlocked.gift.ready,true);
  assert.equal(unlocked.gift.until,"2026-12-31");
  assert.equal(unlocked.gift.percent,20);
  await giftVisit(accounts,"sample","IN",undefined,true);
  assert.equal(days.length,7);
  assert.equal((await giftForCheckout(accounts,"sample")).key,f.key);
  assert.equal(await giftForCheckout(accounts,"other"),null);
  reward.used_at="2026-12-31";
  assert.equal(await giftForCheckout(accounts,"sample"),null);
  reward.used_at=null;
  Date.now = () => Date.parse("2026-12-31T18:30:00Z");
  assert.equal(await giftForCheckout(accounts,"sample"),null);
  console.log("Passed Christmas eligibility, account isolation, redemption and midnight IST cutoff fixtures");
} finally { Date.now = clock; }

const now=monthStart();
let row;
const db={from(name){
  const match={};let patch;
  return {
    select(){return this},eq(k,v){match[k]=v;return this},lt(k,v){match.before=v;return this},
    order(k,options){assert.equal(k,"period_start");assert.equal(options.ascending,false);return this},
    limit(){return this},
    async maybeSingle(){
      if(name==="user_profiles")return {data:{plan_tier:"free",created_at:"2020-02-01"}};
      if(match.before){assert.equal(match.before,now);return {data:{purchased:11}}}
      return {data:row && {...row}};
    },
    async insert(next){row=next;return {error:null}},
    update(next){patch=next;return this},
    then(resolve){
      const ok=Object.keys(match).every(k=>row[k]===match[k]);
      if(ok)Object.assign(row,patch);
      resolve({data:ok?[row]:[]});
    },
  };
}};
assert.equal((await getWallet(db,"sample")).remaining,111);
assert.deepEqual(await Promise.all([spendCredits(db,"sample",1),spendCredits(db,"sample",2)]),[true,true]);
assert.equal(row.used,3);
assert.equal(await spendCredits(db,"sample",108),true);
assert.equal(row.purchased,0);
assert.equal(await spendCredits(db,"sample",1),false);
console.log("Passed grant, pack configuration, carry-over and concurrent debit fixtures");

const original=globalThis.fetch;
const adapter=createWhatsAppAdapter({provider:"evolution",instance:"sample",apiKey:"fixture",baseUrl:"https://mock.invalid"});
let state="connecting", qr=0;
try {
  globalThis.fetch=async url=>{
    const path=new URL(url).pathname;
    if(path==="/")return Response.json({version:"2.3.7"});
    if(path==="/instance/connectionState/sample")return Response.json({instance:{state}});
    if(path==="/instance/connect/sample"){qr++;return Response.json({base64:"simulated"})}
    throw new Error("Unexpected request");
  };
  assert.equal((await adapter.checkConnection()).state,"connecting");
  assert.equal(qr,0);
  const pending=await adapter.checkConnection(true);
  assert.equal(pending.ok,false);
  assert.equal(pending.qrBase64,"simulated");
  assert.equal((await adapter.checkConnection("current")).qrBase64,"simulated");
  state="close";
  assert.equal((await adapter.checkConnection("current")).qrBase64,undefined);
  state="open";
  assert.equal((await adapter.checkConnection(true)).ok,true);
  assert.equal(qr,2);
  console.log("Passed status-only, pairing, rotation, closed and already-linked fixtures");
} finally {globalThis.fetch=original}
