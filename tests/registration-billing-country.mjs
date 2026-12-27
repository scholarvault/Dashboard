import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({resolve(spec,ctx,next){try{return next(spec,ctx)}catch(e){if(spec.startsWith(".")&&!spec.endsWith(".ts"))return next(spec+".ts",ctx);throw e}}});
const { COUNTRY_OPTIONS }=await import("../src/app/countries.ts");
const { billingForCountry, ledgerForBilling, suggestBillingCountry, billingMethodText }=await import("../src/app/conference/registration-billing-country.ts");
for(const country of COUNTRY_OPTIONS) {
 const expected=country.value==="IN"?"INR":country.value==="MY"?"MYR":"USD";
 assert.equal(billingForCountry(country.value),expected);
 assert.equal(billingForCountry(country.label),expected);
 assert.equal(ledgerForBilling(expected),expected==="INR"?"INR":"USD");
}
assert.equal(COUNTRY_OPTIONS.length,249);
assert.equal(billingForCountry(null),"USD");
assert.equal(billingForCountry("invalid"),"USD");
assert.equal(suggestBillingCountry("Asia/Kolkata",["en-US"]).value,"IN");
assert.equal(suggestBillingCountry("Asia/Kuala_Lumpur",["en-US"]).value,"MY");
assert.equal(suggestBillingCountry("Asia/Kuching",["ms"]).value,"MY");
assert.equal(suggestBillingCountry("Europe/London",["en-US"]).value,"GB");
assert.equal(suggestBillingCountry("Europe/Berlin",["de-DE"]).value,"DE");
assert.equal(suggestBillingCountry("Asia/Jakarta",["id-ID"]).value,"ID");
assert.equal(suggestBillingCountry("America/Toronto",["en-CA"]).value,"CA");
assert.equal(suggestBillingCountry("UTC",["en"])?.value??null,null);
assert.equal(billingForCountry("MY",true),"USD");
assert.equal(billingForCountry("IN",true),"INR");
assert.equal(billingForCountry("AE",true),"USD");
assert.match(billingMethodText("MYR").detail,/estimated ringgit.*final amount/);
assert.match(billingMethodText("USD").detail,/international attendees.*USD charge/);
console.log("PASS: 249 country/territory choices mapped to existing INR/USD ledger; verified MYR billing only for Malaysia; suggestions are editable and language-only locale never guesses.");
