import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({resolve(spec,ctx,next){try{return next(spec,ctx)}catch(e){if(spec.startsWith(".")&&!/\.[tj]sx?$/.test(spec))return next(spec+".ts",ctx);throw e;}}});
const { runInRequest } = await import("../worker/prod/shim/context.ts");
const { withEditionMailIdentity, prepareOfficialAcceptanceAttachment } = await import("../worker/prod/src/features/conferences/acceptanceLetterMail.ts");
const { dispatchConferenceEmailOutbox } = await import("../worker/prod/src/features/conferences/emailDelivery.ts");
const { renderConferenceEmail } = await import("../worker/prod/src/features/conferences/emailOutbox.ts");
const { GET: download } = await import("../worker/prod/src/app/api/conferences/[slug]/submissions/[reference]/acceptance-letter/route.ts");
const { hashSecret, guestSessionCookie } = await import("../worker/prod/src/features/conferences/guestAccess.ts");
const { Resend } = await import("../worker/prod/shim/resend.ts");
const edition = {id:"ed",slug:"svacs-2027",name:"International Conference on Applied AI & Cyber Security 2027",short_name:"SVACS 2027",starts_at:"2027-02-06",ends_at:"2027-02-06",delivery_mode:"virtual",series:{acronym:"SVACS"},settings:{}};
const paper = {id:"paper",submission_number:"SV-SVACS-TEST",conference_edition_id:edition.id,decision_status:"accepted",owner_user_id:"user_owner",guest_author_id:"guest_id",title:"Synthetic Test Paper",authors:[{name:"Test Author",email:"qa@example.invalid",is_corresponding:true,author_order:1,institution:"Test University",country:"India"}]};
const row = {id:"mail1",conference_edition_id:edition.id,template_key:"submission_accepted",recipient_email:"qa@example.invalid",template_data:{submissionNumber:paper.submission_number,paperTitle:paper.title,conferenceName:edition.name},attempts:0,status:"pending"};
const receipt = {...row,template_key:"submission_received",template_data:{...row.template_data,conferenceTag:"ICOAACS 2027"}};
assert.match(renderConferenceEmail(withEditionMailIdentity(receipt,edition)).subject,/^\[SVACS 2027\]/);
assert.match(renderConferenceEmail(withEditionMailIdentity(receipt,{...edition,short_name:"SVRIAS 2026",name:"Research Integrity Summit",starts_at:"2026-11-14",series:{acronym:"SVRIAS"}})).subject,/^\[SVRIAS 2026\]/);
assert.match(renderConferenceEmail(withEditionMailIdentity(receipt,{...edition,short_name:null})).subject,/^\[SVACS 2027\]/);
assert.match(renderConferenceEmail({...row,template_key:"revision_received",template_data:{...row.template_data,version:2}}).text,/Version: 2/);
const data = {conference_editions:[edition],conference_submissions:[paper],conference_email_outbox:[row],conference_email_provider_events:[],conference_submission_events:[],conference_decisions:[{submission_id:paper.id,decision:"accepted",decided_at:"2026-12-28T10:00:00Z"}],conference_guest_sessions:[{id:"guestsession",submission_id:paper.id,session_hash:hashSecret("testsecret"),revoked_at:null,expires_at:"2099-01-01"}],conference_members:[],user_profiles:[]};
class Query {
  constructor(table){this.table=table;this.conds=[];this.patch=null;this.val=null;}
  select(){return this}
  eq(k,v){this.conds.push(x=>x[k]===v);return this}
  is(k,v){return this.eq(k,v)}
  in(k,values){this.conds.push(x=>values.includes(x[k]));return this}
  lt(k,v){this.conds.push(x=>x[k]<v);return this}
  or(){return this}
  order(){return this}
  limit(){return this}
  range(){return this}
  update(v){this.patch=v;return this}
  insert(v){this.val=v;return this}
  run(){let list=data[this.table].filter(x=>this.conds.every(c=>c(x)));if(this.val){data[this.table].push(this.val);return {data:[this.val],error:null}} if(this.patch){list.forEach(x=>Object.assign(x,this.patch));}return {data:list,error:null}}
  maybeSingle(){return Promise.resolve({data:this.run().data[0]??null,error:null})}
  then(a,b){return Promise.resolve(this.run()).then(a,b)}
}
const db={from(t){return new Query(t)}};
const requests=[];
global.fetch=async(url,opts)=>{assert.equal(url,"https://api.resend.com/emails");requests.push(JSON.parse(opts.body));return Response.json({id:"mock-accepted"})};
const attachment=await prepareOfficialAcceptanceAttachment(db,edition,row);
assert.equal(attachment.length,1);
assert.deepEqual(await prepareOfficialAcceptanceAttachment(db,edition,row),attachment);
assert.equal(Buffer.from(attachment[0].content,"base64").subarray(0,5).toString(),"%PDF-");
assert.equal(attachment[0].filename,"Acceptance_Letter_SV-SVACS-TEST.pdf");
assert.ok((await prepareOfficialAcceptanceAttachment(db,edition,receipt)).length===0);
await assert.rejects(prepareOfficialAcceptanceAttachment(db,edition,{...row,recipient_email:"wrong@example.invalid"}));
await assert.rejects(prepareOfficialAcceptanceAttachment(db,{...edition,id:"other"},row));
paper.decision_status="minor_revision";
await assert.rejects(prepareOfficialAcceptanceAttachment(db,edition,row));
paper.decision_status="accepted";
const env={RESEND_API_KEY:"fake-for-local",CONFERENCE_EMAIL_DELIVERY_ENABLED:"true"};
const request=new Request("https://app.scholarvault.in");
let result;
await runInRequest({userId:null,env,db,request,cookies:new Map(),background:[]},async()=>{result=await dispatchConferenceEmailOutbox()});
assert.equal(result.sent,1);
assert.equal(requests.length,1);
assert.equal(requests[0].attachments.length,1);
assert.match(requests[0].text,/official acceptance letter is attached/);
assert.match(requests[0].subject,/^\[SVACS 2027\]/);
const legacy = new Resend("fake");
await legacy.emails.send({from:"x",to:["qa@example.invalid"],subject:"Legacy",attachments:attachment},{idempotencyKey:"legacy"});
assert.equal(requests.at(-1).attachments,undefined);
let getReq=Object.assign(new Request("https://app.scholarvault.in/api/conferences/svacs-2027/submissions/SV-SVACS-TEST/acceptance-letter"),{nextUrl:new URL("https://app.scholarvault.in/api/conferences/svacs-2027/submissions/SV-SVACS-TEST/acceptance-letter")});
const get=(userId,cookies=new Map())=>{const req=Object.assign(new Request(getReq.url,{headers:{cookie:[...cookies].map(([k,v])=>k+"="+v).join("; ")}}),{nextUrl:getReq.nextUrl});return runInRequest({userId,env,db,request:req,cookies:new Map(),background:[]},()=>download(req,{params:Promise.resolve({slug:edition.slug,reference:paper.submission_number})}));};
assert.equal((await get(null)).status,404);
const owner=await get("user_owner");assert.equal(owner.status,200);assert.equal(Buffer.from(await owner.arrayBuffer()).toString("base64"),attachment[0].content);
const guest=await get(null,new Map([[guestSessionCookie(paper.id),"testsecret"]]));assert.equal(guest.status,200);
paper.decision_status="pending";assert.equal((await get("user_owner")).status,403);
assert.equal(data.conference_submission_events.length,2); // never count attachment generation as download
console.log("PASS: edition/historical branding, revision receipt, real PDF attachment, fail-closed recipient/edition/decision, outbox Resend payload, legacy no-attachment, owner/guest downloads, public denied and actual download events");
