import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const code=fs.readFileSync(new URL("../../public/sv-analytics.js",import.meta.url),"utf8");
const frameCode=fs.readFileSync(new URL("../../public/sv-measurement.js",import.meta.url),"utf8");
function fixture(url,consent=false,internal=false,frame=false,deferFrame=false){
 const loc=new URL(url),events=[],scripts=[],frames=[],listeners=new Map(),store=new Map(),cookies=[];
 if(consent)store.set("sv:cookies",JSON.stringify({necessary:true,analytics:true}));
 if(internal)store.set("sv-internal","1");
 const localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
 const window={addEventListener:(k,fn)=>listeners.set(k,fn)};window.top=frame?{}:window;
 const document={referrer:"https://example.test/private?q=secret@example.test",get cookie(){return "_ga=website;svapp_ga=app"},set cookie(value){cookies.push(value)},
   createElement:tag=>{assert.equal(tag,"iframe");return {setAttribute(){},addEventListener(name,fn){this[name]=fn},remove(){this.removed=true},contentWindow:{parent:window,dataLayer:{push(x){events.push(Array.from(x))}}}};},
   body:{appendChild:f=>{frames.push(f);if(!deferFrame)loadFrame(f)}}};
 function loadFrame(f){
   if(f.removed)return;
   const frameDocument={createElement:()=>({}),head:{appendChild:x=>scripts.push(x)}};
   vm.runInNewContext(frameCode,{window:f.contentWindow,localStorage,location:new URL(f.src,loc.origin),document:frameDocument,Array,Object,JSON,Date});
   f.load();
 }
 vm.runInNewContext(code,{window,localStorage,sessionStorage:localStorage,location:loc,document,history:{state:{},replaceState(){}},URL,URLSearchParams,Array,Object,JSON,Number,Date,Set});
 return {window,ga:window.SVAnalytics,events,scripts,frames,cookies,store,load:()=>loadFrame(frames.at(-1)),change:(c)=>{store.set("sv:cookies",JSON.stringify({analytics:c}));listeners.get("sv:analytics-consent")()}};
}
const receipt={transaction_id:"sv-"+"a".repeat(64),currency:"INR",value:100,tax:18,items:[{item_id:"gold_monthly",price:100,quantity:1,customer_email:"secret@example.com"}],email:"secret@example.test"};
test("consent opt in and whitelist excludes local, preview, iframe and internal tagging",()=>{
 for(const f of [fixture("http://localhost:5000/research",true),fixture("https://preview.workers.dev",true),fixture("https://app.scholarvault.in/research",true,true),fixture("https://app.scholarvault.in/research",true,false,true),fixture("https://app.scholarvault.in/?sv_internal=1",true),fixture("https://app.scholarvault.in/research")]){
  assert.equal(f.ga.purchase(receipt),false);assert.equal(f.scripts.length,0);assert.equal(f.events.length,0);
 }
});
test("only allowed event schema, no raw URL or sensitive fields and no tag duplication",()=>{
 const f=fixture("https://app.scholarvault.in/p/SECRET-MANUSCRIPT?code=secret@example.test",true);
 assert.equal(f.ga.purchase(receipt),true);
 assert.equal(f.ga.purchase({...receipt,transaction_id:"email@example.test"}),false);
 assert.equal(f.ga.purchase({...receipt,currency:""}),false);
 assert.equal(f.ga.purchase({...receipt,items:[{item_id:"private-paper",price:100,quantity:1}]}),false);
 assert.equal(f.ga.send("research_tool_completed",{tool_type:"ask_ai",query:"secret@example.test"}),true); assert.equal(f.ga.send("research_tool_completed",{tool_type:"conference_finder",query:"secret@example.test"}),true);
 assert.equal(f.ga.send("research_tool_completed",{tool_type:"secret@example.test"}),false);
 assert.equal(f.ga.send("unknown",{}),false);
 assert.equal(f.scripts.length,1);
 const payload=f.events.find(x=>x[0]==="event"&&x[1]==="purchase")[2];
 assert.equal(payload.page_location,"https://app.scholarvault.in/measurement/paper");
 assert.equal(payload.page_referrer,"https://example.test/");
 assert.equal(payload.items[0].item_id,"gold_monthly");
 assert.doesNotMatch(JSON.stringify(f.events),/SECRET-MANUSCRIPT|secret@example|customer_email|private-paper/);
});
test("revoking consent blocks later events; opt-in initially sends one sanitized pageview",()=>{
 const f=fixture("https://app.scholarvault.in/research/conferences?private=abc");
 assert.equal(f.ga.page("/research/conferences"),false);
 f.change(true);assert.equal(f.scripts.length,1);assert.equal(f.ga.purchase(receipt),true);
 f.change(false);assert.equal(f.frames[0].contentWindow["ga-disable-G-NBGSGZV5D1"],true);assert.equal(f.frames[0].removed,true);assert.equal(f.ga.purchase(receipt),false);
 assert.equal(f.events.filter(x=>x[0]==="event"&&x[1]==="purchase").length,1);
});
test("known campaign categories can be attributed without copying arbitrary query values",()=>{
 const f=fixture("https://app.scholarvault.in/research/home?utm_source=facebook&utm_medium=paid_social&utm_campaign=svacs-2027&private=secret@example.test",true);
 f.ga.page("/research/home");
 const data=f.events.find(x=>x[0]==="event"&&x[1]==="page_view")[2];
 assert.equal(data.campaign_source,"facebook");assert.equal(data.campaign_medium,"paid_social");assert.equal(data.campaign_name,"svacs-2027");
 assert.doesNotMatch(JSON.stringify(data),/private|secret@example/);
 const poisoned=fixture("https://app.scholarvault.in/research?utm_source=secret@example.test&utm_campaign=private-paper",true);
 poisoned.ga.page("/research");
 assert.doesNotMatch(JSON.stringify(poisoned.events),/secret@example|private-paper/);
});

test("enhanced measurement stays on the isolated fixed-URL document, not the private SPA",()=>{
 const f=fixture("https://app.scholarvault.in/research/private?search=secret@example.test",true,false,false,true);
 assert.equal(f.ga.page("/research/private"),true);
 assert.equal(f.ga.send("research_tool_completed",{tool_type:"citation_audit"}),true);
 assert.equal(f.scripts.length,0);
 assert.equal(f.frames[0].src,"/sv-measurement.html");assert.equal(f.frames[0].referrerPolicy,"no-referrer");
 assert.equal(f.window.gtag,undefined);
 f.load();assert.equal(f.scripts.length,1);assert.equal(f.events.filter(x=>x[0]==="event").length,2);
 assert.doesNotMatch(JSON.stringify(f.events),/secret@example|search=/);
 assert.equal(f.events.find(x=>x[0]==="config")[2].cookie_prefix,"svapp");
 f.change(false);assert.equal(f.cookies.some(x=>x.startsWith("_ga=")),false);
 const preview=fixture("https://preview.app.scholarvault.in/research",true);assert.equal(preview.cookies.length,0);
 const revoked=fixture("https://app.scholarvault.in/research",true,false,false,true);revoked.ga.page("/research");revoked.change(false);revoked.load();assert.equal(revoked.scripts.length,0);
});
