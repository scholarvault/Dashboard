import assert from "node:assert/strict";
import { parseMalaysiaQuote } from "../worker/conference-local-quote.ts";
const product={productId:"pdt_example",amount:99};
// Sanitized shape observed from the actual Dodo live read-only preview on 27 Dec.
const detail={product_id:product.productId,is_recurring:false,price:{type:"one_time_price",price:9900,currency:"USD",discount:0,discount_bps:0,purchasing_power_parity:false,pay_what_you_want:false}};
const sample={currency:"MYR",billing_country:"MY",is_byop:false,product_cart:[{product_id:product.productId,quantity:1,og_currency:"USD",og_price:42816,currency:"MYR",is_subscription:false,is_usage_based:false,addons:null}],total_price:42816,current_breakup:{total_amount:42816,tax:null,discount:0}};
assert.deepEqual(parseMalaysiaQuote(sample,product,detail),{currency:"MYR",baseUsd:99,totalMinor:42816,taxMinor:null});
const wrong=[{currency:"USD"},{billing_country:"SG"},{total_price:0},{total_price:1},{total_price:-22},{total_price:1.4},{current_breakup:{total_amount:42816,tax:-1}},{current_breakup:{total_amount:42816,tax:42816}},{product_cart:[]},{product_cart:[{...sample.product_cart[0],product_id:"other"}]},{product_cart:[{...sample.product_cart[0],og_price:-1}]},{product_cart:[{...sample.product_cart[0],quantity:2}]},{product_cart:[{...sample.product_cart[0],is_subscription:true}]},{product_cart:[{...sample.product_cart[0],currency:"USD"}]},{product_cart:[{...sample.product_cart[0],addons:[{}]}]}];
for(const patch of wrong) assert.equal(parseMalaysiaQuote({...sample,...patch},product,detail),null,JSON.stringify(patch));
assert.equal(parseMalaysiaQuote(sample,{...product,amount:109},detail),null);
assert.equal(parseMalaysiaQuote(null,product,detail),null);
for (const patch of [{price:9899},{currency:"MYR"},{discount:1},{purchasing_power_parity:true},{pay_what_you_want:true},{type:"recurring_price"}]) assert.equal(parseMalaysiaQuote(sample,product,{...detail,price:{...detail.price,...patch}}),null);
assert.equal(parseMalaysiaQuote(sample,product,null),null);
assert.equal(parseMalaysiaQuote(sample,product,{...detail,product_id:"other"}),null);
console.log("PASS: 26 quote scenarios including the live response shape; independently verified USD product price and localized preview.");
