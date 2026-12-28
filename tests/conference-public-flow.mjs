import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
registerHooks({resolve(spec,ctx,next){try{return next(spec,ctx)}catch(e){if(spec.startsWith(".")&&!/\.[tj]sx?$/.test(spec))return next(spec+".ts",ctx);throw e;}}});
const {runInRequest}=await import("../worker/prod/shim/context.ts");
const {POST:submit}=await import("../worker/prod/compat/site-submissions.ts");
const {POST:lead}=await import("../worker/prod/compat/conferences-leads.ts");
const {renderConferenceEmail}=await import("../worker/prod/src/features/conferences/emailOutbox.ts");
const origin="https://example.scholarvault.in",edition={id:"abc",slug:"svacs-2027",short_name:"QA",name:"Test conference",status:"submission_open",allowed_embed_origins:[origin],settings:{abstract_words:{min:3,max:20}}};
const writes=[];
const db={storage:{from:()=>({upload:async()=>({error:null})})},from(table){
 const result={data:table==="conference_editions"?edition:{id:"qa"},error:null};
 return {select(){return this},eq(){return this},single(){return result},maybeSingle(){return result},insert(data){writes.push({table,data});return this},upsert(data){return this.insert(data)}}
}};
globalThis.fetch=async()=>{throw Error("Unexpected network")};
async function run(handler,body){
 const request=new Request("https://example.invalid/api/test",{method:"POST",headers:{origin},body});
 return runInRequest({userId:null,env:{NODE_ENV:"test"},db,request,cookies:new Map(),background:[]},()=>handler(request,{params:Promise.resolve({slug:"qa"})}));
}
const form=new FormData();
for(const [k,v] of Object.entries({title:"Local sample",author_email:"qa@example.invalid",author_name:"Test",abstract:"Short"}))form.append(k,v);
assert.equal((await run(submit,form)).status,422);
form.set("abstract","A synthetic abstract example for a local test with enough characters");
edition.submission_opens_at="2099-01-01T00:00:00Z";
assert.equal((await run(submit,form)).status,409);
assert.equal(writes.length,0);
delete edition.submission_opens_at;
form.set("title","x".repeat(501));
assert.equal((await run(submit,form)).status,422);
form.set("title",String(form.get("abstract")));
assert.equal((await run(submit,form)).status,422);
assert.equal(writes.length,0);
form.set("title","Local sample");
const response=await run(submit,form);
assert.ok(response.ok,await response.text());
assert.ok(writes.some(w=>w.table==="conference_submissions"));
assert.ok(writes.some(w=>w.data.template_key==="guest_submission_confirmation"));
for(const source of ["newsletter","brochure_download"]){
 const r=await run(lead,JSON.stringify({source,email:"qa@example.invalid"}));
 const message=renderConferenceEmail(writes.at(-1).data);
 assert.ok(message.html.includes(source==="newsletter"?"request for updates":"SVACS-2027-Conference-Brochure.pdf"));
 assert.equal(r.status,200);assert.equal((await r.json()).emailSent,false);
 assert.ok(writes.some(w=>w.table==="conference_inbound_leads"&&w.data.source===source));
}
const keys=[...readFileSync("worker/prod/src/features/conferences/emailOutbox.ts","utf8").matchAll(/case "([^"]+)"/g)];
assert.ok(keys.length>=27);
for(const [,template_key] of keys){
 const email=renderConferenceEmail({template_key,recipient_email:"qa@example.invalid",template_data:{conferenceName:"Local",actionUrl:"https://example.invalid/check"}},{email_design:{accent:"#123456",signature:"<test>",logo:"https://example.scholarvault.in/logo.png"}});
 assert.ok(email.html.includes("#123456")&&email.html.includes("&lt;test&gt;")&&email.html.includes("logo.png")&&email.text&&email.subject,template_key);
}
console.log("Passed abstract, opening time, word limits, newsletter, brochure and",keys.length,"email cases");
