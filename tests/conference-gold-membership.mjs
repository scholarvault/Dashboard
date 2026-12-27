/** Executes real registration routes with fake DB and checkout provider.
 * No credentials, real network, production writes or charges. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
registerHooks({resolve(spec,ctx,next){try{return next(spec,ctx)}catch(e){if(spec.startsWith(".")&&!/\.[tj]sx?$/.test(spec))return next(spec+".ts",ctx);throw e;}}});
const {runInRequest}=await import("../worker/prod/shim/context.ts");
const {POST:register}=await import("../worker/prod/src/app/api/conferences/[slug]/registrations/route.ts");
const {GET:options}=await import("../worker/prod/src/app/api/conferences/[slug]/registration-options/route.ts");
const {POST:siteRegister,GET:siteCoupon}=await import("../worker/prod/compat/site-checkout.ts");
const {GET:publicOptions}=await import("../worker/prod/compat/conferences-public-registration-options.ts");
const {guestRegistrations,guestRegistrationRecord}=await import("../worker/prod/src/features/conferences/native-guest/routes.ts");
const {beginConferenceCheckout}=await import("../worker/prod/src/app/api/conferences/registrations/[id]/checkout/route.ts");
const {conferenceMemberPrice,conferenceGoldPrice,conferenceProductPrice}=await import("../worker/prod/src/features/conferences/paymentPricing.ts");
const {hashSecret}=await import("../worker/prod/src/features/conferences/guestAccess.ts");
const editionId="aaaaaaaa-aaaa-4444-aaaa-aaaaaaaaaaaa",categoryId="bbbbbbbb-bbbb-4444-bbbb-bbbbbbbbbbbb";
const userId="user_fixture", origin="https://fixture.invalid";
const slug="svacs-2027",params=Promise.resolve({slug});
const category=(currency)=>({id:categoryId,code:currency==="INR"?"listener_inr":"student_scholar_usd",name:"Fixture pass",participant_type:"attendee",participation_mode:"virtual",amount:currency==="INR"?1999:129,currency,is_active:true,payment_config:{}});
const held={id:"cccccccc-cccc-4444-cccc-cccccccccccc",registration_number:"SV-FIXTURE-HELD",user_id:userId,conference_edition_id:editionId,category_id:categoryId,registration_status:"pending",payment_status:"awaiting_payment",currency:"USD",amount_due:109,custom_answers:{pricing:{tier:"gold_bundle"}},attendee_snapshot:{email:"fixture@example.invalid"},category:category("USD"),edition:{slug}};
const sessionId="cks_FixtureCheckout1234",checkoutUrl="https://checkout.dodopayments.com/session/"+sessionId;
let network=0;
const originalFetch=globalThis.fetch;
globalThis.fetch=async(input,init)=>{
 const req=new Request(input,init);network++;
 assert.equal(req.method,"GET");assert.equal(req.url,"https://live.dodopayments.com/checkouts/"+sessionId);
 return Response.json({id:sessionId,payment_status:null,payment_id:null,expires_at:new Date(Date.now()+60_000).toISOString()});
};
function fixture({currency="USD",member=false,existing=null,guestHeld=null}={}){
 const c=category(currency),e={id:editionId,name:"Fixture conference",slug,currency,status:"registration_open",allowed_embed_origins:[origin],website_url:origin,categories:[c]};
 let guestRow=null,guestSessionHash=null;
 const writes=[],rpcs=[],reads=[],cookies=new Map(),background=[];
 const db={
  from(table){
   let columns="",inserted=null;
   const query={
    select(v){columns=v??"*";return this},eq(){return this},neq(){return this},is(){return this},gt(){return this},limit(){return this},order(){return this},
    insert(v){inserted=v;writes.push([table,v]);return this},
    async maybeSingle(){
     reads.push([table,columns]);
     if(table==="conference_editions")return {data:e,error:null};
     if(table==="conference_registration_categories")return {data:c,error:null};
     if(table==="user_profiles")return {data:columns==="name,email"?{name:"Fixture",email:null}:columns==="phone"?{phone:"9876543210"}:{plan_tier:member?"gold":"free"},error:null};
     if(table==="conference_registrations")return {data:guestHeld??guestRow??existing,error:null};
     if(table==="conference_native_guest_requests")return {data:{record_id:guestHeld?.id,email_session_hash:guestHeld?hashSecret("f".repeat(64)):guestSessionHash},error:null};
     throw Error("Unexpected query: "+table);
    },
    async single(){assert.equal(table,"conference_registrations");assert.ok(inserted);return {data:{...inserted,id:held.id},error:null}},
    then(resolve,reject){return Promise.resolve({data:table==="conference_registration_categories"?[c]:[],error:null}).then(resolve,reject)}
   };return query;
  },
  async rpc(name,args){
   rpcs.push([name,args]);
   if(name==="sv_guest_reserve")return {data:{status:"reserved"},error:null};
   if(name==="sv_guest_complete_registration"){
    guestSessionHash=args.p_session_hash;
    guestRow={id:args.p_record,user_id:"guest_"+args.p_reference,registration_number:args.p_reference,amount_due:args.p_amount,currency:args.p_currency,payment_status:"awaiting_payment",registration_status:"pending",category:c};
    return {data:{free:false,transfer:false},error:null};
   }
   if(name==="reserve_native_conference_checkout"){
    assert.equal(args.p_product,"pdt_0Nku0BduIVjuNwudshlhg");assert.equal(args.p_amount,109);
    return {data:{id:"existing_attempt",registration_id:held.id,product_id:args.p_product,amount:109,currency:"USD",billing_currency:"USD",environment:"live_mode",idempotency_key:"fixture",provider_checkout_id:sessionId,checkout_url:checkoutUrl,state:"open",created_at:new Date().toISOString()},error:null};
   }
   throw Error("Unexpected RPC "+name);
  }
 };
 const env={DODO_API_KEY:"fixture_not_a_real_key",DODO_MODE:"live",GUEST_NATIVE_ENABLED:"true",GUEST_NATIVE_EMAIL_ENABLED:"true",GUEST_NATIVE_PUBLIC_ORIGIN:origin,GUEST_NATIVE_SIGNING_SECRET:"fixture-only-secret-abcdefghijklmnopqrstuvwxyz",RESEND_API_KEY:"fixture",CONFERENCE_EMAIL_DELIVERY_ENABLED:"false"};
 const call=(handler,path,payload,opts={})=>{
  const req=new Request(origin+path,{method:payload===undefined?"GET":"POST",headers:{"content-type":"application/json",origin,...opts.headers},body:payload===undefined?undefined:JSON.stringify(payload)});
  req.nextUrl=new URL(req.url);
  return runInRequest({userId:opts.guest?null:userId,env,db,request:req,cookies,background},()=>handler(req,{params:opts.params??params}));
 };
 return {call,writes,rpcs,reads,cookies,c,db,env,background};
}
const payload={category_id:categoryId,participation_mode:"virtual",custom_answers:{phone:"9876543210"}};
const guestPayload={attempt_id:"dddddddd-dddd-4444-dddd-dddddddddddd",name:"Fixture Guest",email:"fixture@example.invalid",phone:"+919876543210",country:"India",city:"",institution:"",category_id:categoryId,currency:"USD",payment_method:"dodo"};

try{
 // Price selection exact IDs, historical bundles retained only for held rows.
 assert.deepEqual(conferenceProductPrice(category("USD"),"USD"),{currency:"USD",productId:"pdt_0Nd5mroA8YckMQG8DFVpq",amount:129});
 assert.equal(conferenceMemberPrice(category("USD"),"USD",true),null);
 assert.equal(conferenceMemberPrice(category("INR"),"INR",false),null);
 assert.equal(conferenceMemberPrice(category("INR"),"INR",true).amount,1898);
 assert.equal(conferenceGoldPrice(category("USD"),"USD").amount,109);

 for(const currency of ["INR","USD"]){
  for(const member of [false,true]){
   const fx=fixture({currency,member});
   const opt=await fx.call(options,"/registration-options");
   assert.equal(opt.status,200);assert.equal(opt.headers.get("Cache-Control"),"private, no-store");
   const od=await opt.json(),discount=currency==="INR"&&member;
   assert.equal(od.goldMember,member);
   assert.equal(od.categories[0].gold_available,discount);
   assert.equal(od.categories[0].gold_amount,discount?1898:null);
   const result=await fx.call(register,"/registrations",payload);
   assert.equal(result.status,201);const row=(await result.json()).registration;
   assert.equal(row.amount_due,currency==="USD"?129:discount?1898:1999);
   assert.equal(row.custom_answers.pricing.tier,discount?"gold":"standard");
   assert.equal(fx.writes.filter(([t])=>t==="conference_registrations").length,1);
  }
 }
 // Hand-edited or stale nonmember bundle request fails before any registration writes.
 for(const currency of ["USD","INR"]){
  const fx=fixture({currency});
  const response=await fx.call(register,"/registrations",{...payload,gold_addon:true});
  assert.equal(response.status,409);assert.match((await response.json()).error,/no longer available/);
  assert.deepEqual(fx.writes,[]);assert.deepEqual(fx.rpcs,[]);
 }
 // Existing genuine member with old payload is never sold a new USD bundle.
 const existingGold=fixture({member:true});
 let r=await existingGold.call(register,"/registrations",{...payload,gold_addon:true});
 assert.equal(r.status,201);assert.equal((await r.json()).registration.amount_due,129);
 // A previously held owned bundle returns the original unchanged record, even from an old form.
 const prior=fixture({existing:held});
 r=await prior.call(register,"/registrations",{...payload,gold_addon:true});
 assert.equal(r.status,200);assert.deepEqual((await r.json()).registration,held);assert.deepEqual(prior.writes,[]);
 // The public site, native guest and public options all prohibit future optional bundles.
 const publicFx=fixture();
 r=await publicFx.call(publicOptions,"/public-registration-options",undefined,{guest:true});
 assert.equal(r.status,200);assert.equal((await r.json()).categories[0].gold_available,false);
 r=await publicFx.call(siteRegister,"/guest-checkout",{gold_addon:true},{guest:true});
 assert.equal(r.status,409);assert.match((await r.json()).error,/no longer available/);
 // Retain legacy INR coupon semantics, but never promise an international Gold discount.
 for(const coupon of ["GOLD","GOLDMEMBER"]){
  const inr=await publicFx.call(siteCoupon,"/guest-checkout?coupon="+coupon+"&currency=INR",undefined,{guest:true});
  assert.equal(inr.status,200);assert.equal((await inr.json()).discount_percent,5);
  for(const currency of ["USD","MYR"]){
   const check=await publicFx.call(siteCoupon,"/guest-checkout?coupon="+coupon+"&currency="+currency,undefined,{guest:true});
   assert.equal(check.status,400);assert.equal((await check.json()).valid,false);
   const declined=await publicFx.call(siteRegister,"/guest-checkout",{...guestPayload,currency,coupon_code:coupon},{guest:true});
   assert.equal(declined.status,400);assert.match((await declined.json()).error,/INR registration only/);
  }
 }
 r=await publicFx.call(guestRegistrations.POST,"/guest/registrations",{...guestPayload,gold_addon:true},{guest:true});
 assert.equal(r.status,409);assert.match((await r.json()).error,/no longer available/);assert.deepEqual(publicFx.writes,[]);assert.deepEqual(publicFx.rpcs,[]);
 // Native guest standard registration stores the normal USD ledger amount.
 const guest=fixture();
 r=await guest.call(guestRegistrations.POST,"/guest/registrations",guestPayload,{guest:true});
 assert.equal(r.status,201);assert.equal((await r.json()).data.amount,129);
 const complete=guest.rpcs.find(([name])=>name==="sv_guest_complete_registration")[1];
 assert.equal(complete.p_data.priceTier,"standard");assert.equal(complete.p_amount,129);
 // A held guest record remains accessible via its owned reference/cookie unchanged.
 const guestHeld={...held,user_id:"guest_"+held.registration_number};
 const oldGuest=fixture({guestHeld});
 r=await oldGuest.call(guestRegistrationRecord.GET,"/guest/registrations/"+held.registration_number,undefined,{guest:true,headers:{cookie:"sv_guest_reg_"+held.registration_number+"="+"f".repeat(64)},params:Promise.resolve({slug,reference:held.registration_number})});
 assert.equal(r.status,200);assert.equal((await r.json()).data.amount,109);
 // Previously held USD bundle can reuse its verified provider session without new payment creation.
 const checkout=fixture();
 const request=new Request(origin+"/checkout");
 r=await runInRequest({userId,env:checkout.env,db:checkout.db,request,cookies:new Map(),background:[]},()=>beginConferenceCheckout(held,null,userId));
 assert.equal(r.status,200);assert.deepEqual(await r.json(),{url:checkoutUrl,sessionId});assert.equal(network,1);
 assert.deepEqual(checkout.rpcs.map(([name])=>name),["reserve_native_conference_checkout"]);
 assert.deepEqual(checkout.writes,[]);
 // UI cannot render an optional bundle or send its legacy field.
 const jsx=readFileSync(new URL("../src/app/conference/RegisterFlow.tsx",import.meta.url),"utf8");
 assert.doesNotMatch(jsx,/Add ScholarVault Gold|gold_addon|goldAddon|Gold bundle/);
 assert.match(jsx,/Gold member price/);
 console.log("PASS: actual signed/options/public/native routes, four member/currency cases, old-client rejection, USD standard product, existing held registered price and checkout, no real network or writes.");
} finally {globalThis.fetch=originalFetch;}
