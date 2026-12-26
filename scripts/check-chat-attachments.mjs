// Offline regression fixture: no real provider credentials, file, or database.
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
const hooks=registerHooks({resolve(id,ctx,next){
  if (id.startsWith(".") && !/\.[cm]?[jt]sx?$/.test(id)) { try{return next(id+".ts",ctx)}catch{} }
  return next(id,ctx);
}});
const {creditQuote,prepareFiles}=await import("../src/chat/price.ts");
const {readAttachment}=await import("../src/chat/attachments.ts");
const {runChat}=await import("../worker/ai.ts");
const originalFetch=globalThis.fetch;
const payloads=[];
globalThis.fetch=async (url, init)=>{
  assert.equal(url,"https://api.sarvam.ai/v2/chat/completions"); // never fetch remotely
  payloads.push(JSON.parse(init.body));
  return new Response('data: '+JSON.stringify({choices:[{delta:{content:"Fixture reply"}}],usage:{prompt_tokens:12,completion_tokens:5}})+'\n\ndata: [DONE]\n\n');
};
try{
  const source="SYNTHETIC CV\nAlex Example\nResearch Assistant at Example Institute\n2024 MSc Physics";
  const file=await readAttachment(new File([source],"example-cv.txt",{type:"text/plain"}));
  assert.equal(file.text,source);
  const docs=prepareFiles([file]);assert.equal(docs.length,1);
  const question="Create a resume and update the employer to Example Labs";
  const followup="Make it shorter";
  for(const prompt of [question, followup]) {
    assert.equal(creditQuote("ask",prompt,docs.length,docs[0].text.length),2);
    const messages=prompt===question?[{role:"user",content:prompt}]:[{role:"user",content:question},{role:"assistant",content:"Fixture reply"},{role:"user",content:prompt}];
    const events=[];for await(const e of runChat({SARVAM_API_KEY:"mock-only"},{mode:"ask",messages,attachments:docs}))events.push(e);
    assert(events.some(e=>e.type==="usage"));
    assert(payloads.at(-1).messages.at(-1).content.includes(source));
    assert(payloads.at(-1).messages.at(-1).content.includes(prompt));
  }
  const empty=await readAttachment(new File(["  \n"],"blank.txt"));
  assert(empty.error);assert.equal(empty.text,"");
  const unknown=await readAttachment(new File(["source"],"bad.bin"));
  assert(unknown.error);assert.equal(unknown.text,"");
  const long=await readAttachment(new File(["A".repeat(30001)],"long.txt"));
  assert(long.truncated);assert.equal(long.text.length,30000);
  console.log("PASS readable and invalid documents; bounded extraction; exact first/follow-up mock provider payload; ordinary Ask tariff");
}finally {globalThis.fetch=originalFetch;hooks.deregister()}
