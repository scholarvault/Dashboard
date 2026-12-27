/** Executes the actual quote handler and SDK under a fake DB/provider; never uses live credentials or network. */
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({resolve(spec,ctx,next){try{return next(spec,ctx)}catch(e){if(spec.startsWith(".")&&!/\.[tj]sx?$/.test(spec))return next(spec+".ts",ctx);throw e;}}});
const { runInRequest }=await import("../worker/prod/shim/context.ts");
const { GET }=await import("../worker/prod/compat/conference-local-price.ts");
let dbCalls=0, providerCalls=0, productReads=0;
const sample={id:"fixture",status:"registration_open",registration_opens_at:null,registration_closes_at:null,categories:[
 {id:"allowed",code:"test_fixture",amount:99,currency:"USD",payment_config:{dodo_products:{USD:{product_id:"pdt_fixture_standard",amount:99}},gold:{product_id:"pdt_fixture_gold",amount:89}},is_active:true},
 {id:"inactive",code:"test_fixture",amount:100,currency:"USD",payment_config:{dodo_product_id:"pdt_inactive"},is_active:false},
 {id:"indian",code:"test_fixture",amount:1999,currency:"INR",payment_config:{dodo_product_id:"pdt_inr"},is_active:true},
]};
const db={from(table){assert.equal(table,"conference_editions");dbCalls++;return {select(){return this},eq(k,v){assert.equal(k,"slug");assert.equal(v,"svacs-2027");return this},async maybeSingle(){return {data:sample,error:null}}}}};
const originalFetch=globalThis.fetch;
globalThis.fetch=async(input,init)=>{const req=new Request(input,init);
 if(req.method==="GET"&&req.url.startsWith("https://live.dodopayments.com/products/")){productReads++;const id=req.url.split("/").pop();assert.ok(["pdt_fixture_standard","pdt_fixture_gold"].includes(id));const price=id.endsWith("gold")?8900:9900;return Response.json({product_id:id,is_recurring:false,price:{type:"one_time_price",currency:"USD",price,discount:0,discount_bps:0,purchasing_power_parity:false,pay_what_you_want:false}})}
 assert.equal(req.url,"https://live.dodopayments.com/checkouts/preview");assert.equal(req.method,"POST");providerCalls++;const body=await req.json();assert.deepEqual(body.billing_address,{country:"MY"});assert.equal(body.billing_currency,"MYR");assert.equal(body.customer,undefined);const product=body.product_cart[0];assert.equal(product.quantity,1);assert.ok(["pdt_fixture_standard","pdt_fixture_gold"].includes(product.product_id));const base=product.product_id.endsWith("gold")?8900:9900;return Response.json({currency:"MYR",billing_country:"MY",product_cart:[{product_id:product.product_id,quantity:1,og_currency:"USD",og_price:base*4,currency:"MYR",is_subscription:false}],total_price:base*4,current_breakup:{total_amount:base*4,tax:0}})};
const env={DODO_API_KEY:"fixture_not_a_real_key",DODO_MODE:"live"};
const send=(slug="svacs-2027",country="MY",e=env)=>{const req=new Request(`https://fixture.invalid/api/conferences/${slug}/local-price?country=${country}`);return runInRequest({userId:null,env:e,db,request:req,cookies:new Map(),background:[]},()=>GET(req,{params:Promise.resolve({slug})}));};
try {
 assert.equal((await send("other")).status,404);assert.equal((await send("svacs-2027","AE")).status,404);
 assert.equal((await send("svacs-2027","MY",{...env,DODO_MODE:"test"})).status,503);
 assert.equal(dbCalls,0);assert.equal(providerCalls,0);
 const [a,b]=await Promise.all([send(),send()]);assert.equal(a.status,200);assert.equal(b.status,200);
 const data=await a.json();assert.deepEqual(Object.keys(data.categories),["allowed"]);
 assert.equal(data.categories.allowed.standard.totalMinor,39600);assert.equal(data.categories.allowed.gold.totalMinor,35600);
 assert.equal(dbCalls,1);assert.equal(providerCalls,2);assert.equal(productReads,2);
 const cached=await send();assert.equal(cached.status,200);assert.equal(providerCalls,2);assert.equal(productReads,2);assert.equal(dbCalls,1);
 console.log("PASS: actual quote handler rejects unsupported requests, uses SDK preview only, filters active USD categories, deduplicates and caches; zero real network or writes.");
} finally {globalThis.fetch=originalFetch;}
