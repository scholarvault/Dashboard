// Node 24. No network calls, real identities, payment changes or database writes.
import assert from "node:assert/strict";
import {canEnter,registrations,stageDate,verified,owns,eligible} from "../worker/registration-access.ts";
const id="user_1",email="a_b+test@example.org";
const account={id,emailAddresses:[{emailAddress:"unverified@example.org",verification:{status:"unverified"}},{emailAddress:email.toUpperCase(),verification:{status:"verified"}}]};
const today=new Date().toISOString();
const edition={id:"e",name:"Example",slug:"event",delivery_mode:"hybrid",starts_at:today,status:"published"};
const guest={id:"a",registration_number:"R1",user_id:"guest_R1",email,registration_status:"confirmed",payment_status:"paid",participation_mode:"virtual",conference_edition_id:"e",edition,created_at:today};
const rooms=[{id:"s",conference_edition_id:"e",livekit_room_name:"Event_Main",is_main_room:true,status:"scheduled"}];
const records={conference_editions:[edition],conference_live_sessions:rooms,conference_members:[],stage_meetings:[],conference_registrations:[guest]};
const db={from(table){
  return {data:records[table],select(){return this},order(){return this},range(a,b){return {data:this.data.slice(a,b+1)}},
    eq(k,v){this.data=this.data.filter(x=>x[k]===v);return this},like(){this.data=this.data.filter(x=>x.user_id.startsWith("guest_"));return this},
    ilike(k,v){assert.equal(k,"attendee_snapshot->>email");assert.equal(v,"a\\_b+test@example.org");return this},
    in(k,v){this.data=this.data.filter(x=>v.includes(x[k]));return this},limit(n){return {data:this.data.slice(0,n)}},maybeSingle(){return {data:this.data[0]}}}
}};
const check=(key="event-main",user=account)=>canEnter(db,id,{},key,user);
assert.deepEqual(verified(id,account),[email]);
assert.equal(owns({...guest,user_id:"user_other"},id,[email]),false);
assert.equal(owns({...guest,email:"unverified@example.org"},id,[email]),false);
assert.equal(owns({...guest,email:"axb+test@example.org"},id,[email]),false);
assert.equal(owns({...guest,user_id:"guest_other"},id,[email]),false);
assert.equal(await check(),true);
assert.equal(await check("EVENT_MAIN"),true);
assert.equal(await check("event"),false);
assert.equal(await check("unknown"),false);
assert.equal(await check("event-main",{...account,id:"user_other"}),false);
assert.equal(await check("event-main",{id,emailAddresses:[]}),false);
for(const change of [{registration_status:"cancelled"},{registration_status:"pending"},{payment_status:"refunded"},{payment_status:"refund_pending"},{payment_status:"failed"},{payment_status:"awaiting_payment"},{participation_mode:"physical"},{conference_edition_id:"other"},{user_id:"user_other"}]){
  records.conference_registrations=[{...guest,...change}];assert.equal(await check(),false,JSON.stringify(change));
}
assert.equal(eligible({...guest,payment_status:"waived"}),true);
records.conference_members=[{conference_edition_id:"e",role:"speaker",user_id:id,status:"active"}];
assert.equal(await check(),true);
records.conference_members[0].role="reviewer";
assert.equal(await check(),false);
records.conference_registrations=[{...guest,user_id:id,email:"other@example.org"},{...guest,id:"b",conference_edition_id:"second"}];
assert.equal((await registrations(db,id,{},account)).data.length,2);
assert.equal(await check("event-main",{id,emailAddresses:[]}),true);
rooms[0].status="ended";assert.equal(await check(),false);
records.conference_live_sessions=[];assert.equal(await check("event"),true);
records.stage_meetings=[{room_key:"private",status:"live"}];assert.equal(await check("private"),true);
edition.lifecycle_status="completed";assert.equal(await check("event"),false);
assert.equal(stageDate({...edition,lifecycle_status:"published",starts_at:"2027-02-06"},new Date("2027-02-05T18:30:00Z")),"today");
assert.equal(stageDate({...edition,lifecycle_status:"published",starts_at:"2027-02-06"},new Date("2027-02-06T18:30:00Z")),null);
console.log("Verified guest linking, existing ownership, registration states, shared rooms, event roles, IST boundaries and personal meetings passed.");
