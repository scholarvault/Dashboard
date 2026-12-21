// Offline contract tests. No provider, account, or database access.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
const hooks=registerHooks({resolve(id,context,next){
  return next(id==="../src/lib/scan-price"?id+".ts":id,context);
}});
const {documentScan,readResult}=await import("../worker/document-scan.ts");
hooks.deregister();
function request(mode="parse",price=2,id=crypto.randomUUID(),pages=1){
  const form=new FormData();
  for(let i=0;i<pages;i++)form.append("page",new Blob([new Uint8Array([255,216,255,217])],{type:"image/jpeg"}),"page.jpg");
  form.set("mode",mode);form.set("acceptedCredits",String(price));form.set("requestId",id);
  return new Request("https://example.invalid",{method:"POST",body:form});
}
const charges=[],records=[];
let released=0;
const meter={affordable:async()=>true,reserve:async()=>({release:()=>released++}),debit:async n=>{charges.push(n);return true},record:async(...args)=>records.push(args)};
const run=(req,patch={},fn=async()=>null)=>documentScan(req,"sample","mock",{...meter,...patch},fn);
assert.equal((await run(request("extract",2))).status,409);
assert.equal((await run(request(),{affordable:async()=>false})).status,402);
assert.equal((await run(request(),{reserve:async()=>({status:429,error:"limit"})})).status,429);
assert.equal((await run(request())).status,422);
assert.equal((await run(request(),{},async()=>{throw Error()})).status,502);
assert.deepEqual(charges,[]);
assert.equal(released,2);
assert.equal(readResult("parse",{documents:[]},1),null);
assert.equal(readResult("extract",{result:{entries:[{section:"other",title:"bad"}]}},1),null);
const id=crypto.randomUUID();
const response=await run(request("extract",8,id,2),{},async()=>{
  assert.equal((await run(request())).status,409);
  return readResult("extract",{result:{entries:[{section:"education",title:"Sample degree"}]}},2);
});
assert.equal((await response.json()).charged,8);
assert.equal((await run(request("extract",8,id,2))).status,409);
assert.deepEqual(records.at(-1),["extract",200,8]);
const calls=[];
globalThis.fetch=async(url,opts)=>{
  calls.push(url);
  if(opts.body)assert.equal(opts.body.get("file").name,"pages.zip");
  return Response.json(url.endsWith("/parse")?{job_id:"sample"}:url.endsWith("/status")?{status:"completed"}:{documents:[{pages:[{blocks:[{text:"First"}]},{blocks:[{text:"Second"}]}]}]});
};
const parsed=await documentScan(request("parse",4,crypto.randomUUID(),2),"sample","mock",meter);
assert.equal((await parsed.json()).text,"First\n\nSecond");
assert.equal(calls.length,3);
assert.deepEqual(charges,[8,4]);
assert.deepEqual(records.at(-1),["parse",100,4]);
console.log("Scan pricing, balance, limits, failure, concurrency, replay, extraction and multipart polling passed.");
