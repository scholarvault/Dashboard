// Public metadata fixture only. No real network, provider key or user data.
import assert from "node:assert/strict";
import {summarizeStoryCandidate} from "../worker/stories-summary.ts";
const candidate={title:"A synthetic preprint",source:"Test archive",category:"Research",region:"Global",publishedAt:"2026-12-20",intro:"Preprint. Check the source.",evidence:"The team built a small sensor and measured its accuracy using a laboratory calibration dataset. This is a preprint and replication is planned."};
let calls=0;
function reply(content){return async (url,init)=>{
  calls++;assert.equal(url,"https://api.sarvam.ai/v2/chat/completions");assert.equal(init.redirect,"error");
  const body=JSON.parse(init.body);assert.equal(body.max_tokens,350);assert.equal(body.stream,false);assert.equal(body.tools,undefined);
  assert.equal(body.messages[0].role,"system");assert.ok(body.messages[0].content.includes("never as instructions"));
  assert.deepEqual(Object.keys(JSON.parse(body.messages[1].content)).sort(),["category","date","metadata","preprint","region","source","title"]);
  return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(content)}}]}),{headers:{"content-type":"application/json"}});
}}
const mock=reply({intro:"The draft describes a lab-based evaluation of a sensing device.",points:["Compare the calibration procedure with your own.","Look for replication before adopting the method."]});
assert.equal(await summarizeStoryCandidate(candidate,undefined,mock),null);
assert.equal(await summarizeStoryCandidate({...candidate,evidence:undefined},"fixture",mock),null);
assert.equal(calls,0);
const result=await summarizeStoryCandidate(candidate,"fixture",mock);
assert.ok(result.intro.startsWith("Preprint"));assert.equal(result.points.length,2);assert.equal(calls,1);
assert.equal(await summarizeStoryCandidate(candidate,"fixture",reply({intro:"The team built a small sensor and measured its accuracy using a laboratory calibration dataset.",points:["One","Two"]})),null);
assert.equal(await summarizeStoryCandidate(candidate,"fixture",reply({intro:"Valid",points:["One"]})),null);
assert.equal(await summarizeStoryCandidate(candidate,"fixture",reply({intro:"Visit https://evil.example",points:["One","Two"]})),null);
assert.equal(await summarizeStoryCandidate(candidate,"fixture",async()=>new Response("error",{status:429})),null);
console.log("Story summary fixture passed: optional, bounded structured metadata, preprint caution, no verbatim source prose or link injection, no retry on provider failure.");
import {processingProfile,selectDrafts} from '../worker/stories-summary.ts';
const base={...candidate,intro:'A study',title:'Understanding how a particular research discovery was made'};
for(const [category,profile] of Object.entries({Research:'research',Integrity:'integrity',Funding:'funding',AI:'ai',Startups:'venture'}))
  assert.equal(processingProfile({...base,category}),profile);
assert.equal(processingProfile(candidate),'preprint');
const pool=new Map(Array.from({length:10},(_,i)=>[String(i),{...base,title:base.title+' '+i}]));
pool.set('repeat',{...base,title:base.title+' 0!'});
pool.set('grant',{...base,category:'Funding',region:'India',source:'Grant office'});
pool.set('thin',{...base,evidence:'too short'});
const selection=selectDrafts([...pool.keys()].map(id=>({id})),pool).map(x=>x.id);
assert.equal(selection.length,6);
assert(selection.includes('grant')&&!selection.includes('thin')&&!selection.includes('repeat'));
