/** Legacy e4a74365 prices conference products in USD/INR. The MYR customer
 * charge is adaptive, not an interchangeable catalog price. No exchange-rate
 * guesses: compare the provider's verified settlement subtotal. */
export type CustomerCurrency="USD"|"INR"|"MYR";
export type MatchedSettlement={
  customerCurrency:CustomerCurrency;
  customerSubtotalMinor:number;
  customerTaxMinor:number;
  adaptive:boolean;
  settlementCurrency:"USD"|"INR";
  settlementSubtotalMinor:number;
};
const money=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
const currency=(v:unknown)=>typeof v==="string"?v.trim().toUpperCase():"";
export function matchConferenceSettlement(raw:unknown, expectedCurrency:unknown, expectedAmount:unknown):MatchedSettlement|null{
  if(!raw||typeof raw!=="object")return null;
  const p=raw as Record<string,unknown>, expected=currency(expectedCurrency), actual=currency(p.currency);
  if(expected!=="USD"&&expected!=="INR")return null;
  if(actual!=="USD"&&actual!=="INR"&&actual!=="MYR")return null;
  if(typeof expectedAmount!=="number"&&typeof expectedAmount!=="string")return null;
  const expectedMinor=Math.round(Number(expectedAmount)*100);
  if(!Number.isSafeInteger(expectedMinor)||expectedMinor<=0)return null;
  if(!money(p.total_amount)||!money(p.tax)||p.total_amount<=p.tax)return null;
  const customerSubtotalMinor=p.total_amount-p.tax;
  if(actual===expected){
    if(customerSubtotalMinor!==expectedMinor)return null;
    return {customerCurrency:actual,customerSubtotalMinor,customerTaxMinor:p.tax,adaptive:false,settlementCurrency:expected,settlementSubtotalMinor:expectedMinor};
  }
  // Existing production MYR behavior: USD product, charged in MYR, verified
  // USD settlement exactly equals the price excluding settlement tax.
  if(actual!=="MYR"||expected!=="USD"||currency(p.settlement_currency)!==expected||
     !money(p.settlement_amount)||!money(p.settlement_tax)||p.settlement_amount<=p.settlement_tax||
     p.settlement_amount-p.settlement_tax!==expectedMinor)return null;
  return {customerCurrency:actual,customerSubtotalMinor,customerTaxMinor:p.tax,adaptive:true,settlementCurrency:expected,settlementSubtotalMinor:expectedMinor};
}

/** Pure validation for the existing canonical Vercel Dodo receipt. No payment writes. */
type Obj=Record<string,any>;
const asObj=(x:unknown):Obj=>x&&typeof x==="object"&&!Array.isArray(x)?x as Obj:{};
const id=(x:unknown)=>typeof x==="string"&&x.length>0&&x.length<=200?x:"";
export const nativeTracked=(m:Obj)=>m.native_dashboard_checkout===true||m.nativeDashboardCheckout==="v1";
export const nativeLive=(m:Obj)=>(m.environment??m.checkoutEnvironment)==="live_mode";
export function validateNativeConferencePayment(payment:Obj,registration:Obj,data:Obj){
  const m=asObj(data.metadata),tracked=asObj(payment.metadata);
  const cart=data.product_cart;
  if(payment.provider!=="dodo"||!nativeTracked(tracked)||!nativeLive(tracked)||
     registration.id!==payment.registration_id||m.type!=="scholarvault_conference"||
     m.registrationId!==registration.id||m.conferenceEditionId!==registration.conference_edition_id||
     m.conferenceUserId!==registration.user_id||!id(payment.provider_checkout_id)||
     data.checkout_session_id!==payment.provider_checkout_id||!id(data.payment_id)||
     (payment.provider_payment_id&&payment.provider_payment_id!==data.payment_id))return null;
  if(!id(tracked.product_id)||m.expectedProductId!==tracked.product_id||
     !Array.isArray(cart)||cart.length!==1||cart[0]?.product_id!==tracked.product_id||cart[0]?.quantity!==1||
     (Array.isArray(cart[0]?.addons)&&cart[0].addons.length))return null;
  const due=Number(registration.amount_due);
  if(registration.currency!=="USD"||payment.currency!==registration.currency||m.expectedCurrency!==registration.currency||
     typeof m.expectedAmount!=="string"||!/^\d+(?:\.\d{1,2})?$/.test(m.expectedAmount)||
     Math.round(Number(m.expectedAmount)*100)!==Math.round(due*100)||
     Math.round(Number(payment.amount)*100)!==Math.round(due*100)||
     data.status!=="succeeded"||registration.registration_status==="cancelled"||["refunded","partially_refunded"].includes(payment.status)||
     ["waived","refunded"].includes(registration.payment_status))return null;
  return matchConferenceSettlement(data,registration.currency,due);
}
