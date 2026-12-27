import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const read=f=>stripTypeScriptTypes(readFileSync(new URL('../worker/'+f,import.meta.url),'utf8'),{mode:'transform'});
const mod=read('quickpay-email.ts').replace(/^import .*Resend.*$/m,()=>read('prod/shim/resend.ts'));
const {emailQuickPay,recordQuickPayDelivery}=await import("data:text/javascript;base64,"+Buffer.from(mod).toString('base64'));
const link={id:"SVL-TEST01",recipient_email:"qa@example.invalid",title:"Test",amount:10,amount_locked:true,status:"active",paid_at:null,email_delivery:{}};
const docs={id:"mock-doc",provider_message_id:"receipt-id",delivery_status:"sent"};
const tables={quickpay_links:[link],quickpay_documents:[docs],conference_email_provider_events:[]};
const val=(r,k)=>k.includes("->>")?r[k.split("->>")[0]]?.[k.split("->>")[1]]:r[k];
class Query {constructor(name){this.name=name;this.conditions=[];this.patch=null;this.max=Infinity}
select(){return this}update(p){this.patch=p;return this}eq(k,v){this.conditions.push(r=>val(r,k)===v);return this}is(k,v){return this.eq(k,v)}
in(k,vals){this.conditions.push(r=>vals.includes(val(r,k)));return this}order(){return this}limit(n){this.max=n;return this}
run(){let rows=tables[this.name].filter(r=>this.conditions.every(f=>f(r))).slice(0,this.max);if(this.patch)rows.forEach(r=>Object.assign(r,structuredClone(this.patch)));return {data:rows,error:null}}
maybeSingle(){let r=this.run();return Promise.resolve({data:r.data[0]??null,error:null})}
then(res,rej){return Promise.resolve(this.run()).then(res,rej)}}
const db={from(name){return new Query(name)}};
let calls=[],success=false;global.fetch=async(url,options)=>{calls.push({url,...options});return success?Response.json({id:"mock-link"}):Response.json({message:"service error"},{status:500})};
const send=()=>emailQuickPay(db,link.id,'mock');
for(const status of ['paid','deactivated']){link.status=status;assert.equal((await send()).ok,false)}
link.status='active';link.expires_at='2000-01-01';assert.equal((await send()).ok,false);
link.expires_at=null;assert.equal(calls.length,0);
assert.equal((await send()).ok,false);assert.equal(link.email_delivery.status,"failed");
success=true;assert.ok((await send()).ok);assert.equal(link.email_delivery.status,"sent");assert.equal(link.email_delivery.provider_message_id,"mock-link");
assert.ok((await send()).ok);assert.equal(calls.length,2);
assert.equal(calls[0].url,'https://api.resend.com/emails');assert.equal(calls[0].headers['Idempotency-Key'],calls[1].headers['Idempotency-Key']);
const msg=JSON.parse(calls[1].body);assert.deepEqual(msg.to,[link.recipient_email]);assert.ok(msg.text.includes('https://pay.scholarvault.in/q/SVL-TEST01'));
await recordQuickPayDelivery(db,"mock-link","email.delivered","2026-12-28T05:00:00Z");assert.equal(link.email_delivery.status,"delivered");
await recordQuickPayDelivery(db,"mock-link","email.bounced","2026-12-28T04:59:00Z");assert.equal(link.email_delivery.status,"delivered");
await recordQuickPayDelivery(db,"receipt-id","email.delivered","2026-12-28T05:00:00Z");assert.equal(docs.delivery_status,"delivered");
await recordQuickPayDelivery(db,"different-id","email.bounced","2026-12-28T05:01:00Z");assert.equal(link.email_delivery.status,"delivered");
console.log('QuickPay email retry, persistence, delivery events and deduplication passed without network');