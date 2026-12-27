import {readFileSync} from "node:fs";
import {strict as assert} from "node:assert";
import {stripTypeScriptTypes} from "node:module";
import {createHmac} from "node:crypto";
const read=f=>readFileSync(f,"utf8");
const worker=read("worker/index.ts");
assert.doesNotMatch(worker+read("wrangler.jsonc"),/SV_QA_EXPIRE|expireCompanyQa/);
const load=src=>import("data:text/javascript,"+encodeURIComponent(stripTypeScriptTypes(src,{mode:"transform"})));
const {dodoSignatureOk}=await load("export "+worker.slice(worker.indexOf("async function dodoSignatureOk"),worker.indexOf('app.post("/billing/dodo/webhook"')));
const raw='{"type":"test","data":{}}',key="fixture only",secret="whsec_"+Buffer.from(key).toString("base64");
for(const age of [0,450,-450]){
 const stamp=Math.floor(Date.now()/1000)-age;
 const signature=createHmac("sha256",key).update("evt."+stamp+"."+raw).digest("base64");
 const h=new Headers({"webhook-id":"evt","webhook-timestamp":String(stamp),"webhook-signature":"v1,"+signature});
 assert.equal(await dodoSignatureOk(raw,h,secret),age===0);
 assert.equal(await dodoSignatureOk(raw+" ",h,secret),false);
}
const cat=await load(read("worker/prod/billing-catalog.ts").replace('import {scope} from "./shim/context";','const scope=()=>({env:{DODO_MODE:"live"}});'));
for(const [currency,id] of [["INR","pdt_0NuPvz6NLvOcH1hU4Gveq"],["USD","pdt_0NuPvd0HQwqTeQ0IBR0HJ"]]){
 for(const [period,product] of Object.entries({...cat.DODO_PRODUCTS.gold[currency],alias:id})){
 const match=cat.resolveDodoBillingProduct(product);
 assert.equal(match.currency,currency);
 assert.equal(match.period,period==="alias"?"monthly":period);
 }
}
assert.equal(cat.resolveDodoBillingProduct("unknown"),null);
assert.equal(cat.goldMonthlyCreditAmount(),1000);
console.log("PASS QA removal, webhook signature, timestamp, tampered body, six Gold mappings and monthly allowance");
