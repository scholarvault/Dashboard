import assert from "node:assert/strict";
import {acceptPolicyMessage,mergePolicy,policyValues,validPolicyValue} from "../src/app/stage/host/room-policy.ts";
const now=Date.now(),host={id:"host-peer",presetName:"sv_stage_host"},guest={id:"guest-peer",presetName:"sv_stage_attendee"};
const lookup=id=>id===host.id?host:id===guest.id?guest:undefined;
const event=(peer,key,value,stamp=now)=>({type:"sv-stage-policy",payload:{json:JSON.stringify({key,value,claimedHost:"host-peer"})},peerId:peer,timestamp:stamp});
let p={};assert.deepEqual(acceptPolicyMessage(p,event(guest.id,"locked",true),lookup),{});assert.deepEqual(acceptPolicyMessage(p,event("unverified","locked",true),lookup),{});
p=acceptPolicyMessage(p,event(host.id,"locked",true),lookup);assert.equal(policyValues(p).locked,true);
p=acceptPolicyMessage(p,event(host.id,"locked",false,now-1000),lookup);assert.equal(policyValues(p).locked,true);
p=acceptPolicyMessage(p,event(host.id,"timer",{endsAt:now+60000,minutes:1}),lookup);assert.equal(policyValues(p).timer.minutes,1);
assert.equal(validPolicyValue("timer",{endsAt:Infinity,minutes:1}),false);assert.equal(validPolicyValue("chat","arbitrary"),false);
const snapshot={type:"sv-stage-policy-snapshot",payload:{json:JSON.stringify({policy:p})},peerId:host.id,timestamp:now+100};
assert.equal(policyValues(acceptPolicyMessage({},snapshot,lookup)).locked,true);
assert.deepEqual(acceptPolicyMessage({},{...snapshot,peerId:guest.id},lookup),{});
assert.deepEqual(acceptPolicyMessage({},{...snapshot,payload:{json:"not-json"}},lookup),{});
const changed=mergePolicy(p,"locked",false,now+1000,host.id);assert.equal(policyValues(acceptPolicyMessage(changed,snapshot,lookup)).locked,false);
console.log("PASS authenticated host policy, spoofed guest rejection, stale update rejection, late-join snapshot and malformed payload guards");

const board={owner:host.id,round:"demo",phase:"collect",prompt:"Questions?",notes:[],ink:[]};
for(const [key,value] of [["slides",true],["board",board]]){
 assert.deepEqual(acceptPolicyMessage({},event(guest.id,key,value),lookup),{});
 assert.deepEqual(policyValues(acceptPolicyMessage({},event(host.id,key,value),lookup))[key],value);
}
assert(!validPolicyValue("board",{...board,phase:"other"}));
assert(!validPolicyValue("board",{...board,notes:[{text:"a".repeat(121),votes:0}]}));
assert(!validPolicyValue("slides","true"));
