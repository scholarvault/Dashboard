/** Analytics only: no collection, fulfillment, status mutation or receipt email.
 * Guest callers MUST prove opaque HttpOnly cookie ownership first. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { validateNativeConferencePayment } from "./conference-dodo-settlement.ts";
import { resolveConferenceDodoConfig } from "./conference-dodo-config.ts";
import type { Receipt } from "./purchase-analytics";
const sessionPattern=/^cks_[A-Za-z0-9]{10,100}$/;
const paymentPattern=/^pay_[A-Za-z0-9]{10,100}$/;
const ttl=24*60*60*1000;
type Obj=Record<string,any>;
function recent(v:unknown,now:number){const at=typeof v==="string"?Date.parse(v):NaN;return Number.isFinite(at)&&at<=now+60000&&at>=now-ttl}
export async function conferenceReceiptFromVerifiedData(payment:Obj,registration:Obj,session:Obj,provider:Obj,now=Date.now()):Promise<Receipt|null>{
  if(payment.status!=="paid"||registration.payment_status!=="paid"||registration.registration_status!=="confirmed"||
     !recent(payment.paid_at,now)||!recent(provider.created_at,now)||!sessionPattern.test(String(payment.provider_checkout_id||""))||
     !paymentPattern.test(String(payment.provider_payment_id||""))||session.id!==payment.provider_checkout_id||
     session.payment_status!=="succeeded"||session.payment_id!==payment.provider_payment_id||
     provider.payment_id!==payment.provider_payment_id||provider.refund_status||provider.is_update_payment_method===true||
     (Array.isArray(provider.refunds)&&provider.refunds.some(x=>x?.status==="succeeded"))||
     (Array.isArray(provider.disputes)&&provider.disputes.length))return null;
  const match=validateNativeConferencePayment(payment,registration,provider);
  if(!match)return null;
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("scholarvault-ga4-purchase-v1:dodo:"+provider.payment_id));
  const transaction_id="sv-"+Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,"0")).join("");
  const value=match.customerSubtotalMinor/100;
  return {transaction_id,currency:match.customerCurrency,value,tax:match.customerTaxMinor/100,items:[{item_id:"conference_registration",price:value,quantity:1}]};
}
export async function verifyConferencePurchaseReceipt(db:SupabaseClient, registrationId:string|null, ownerUserId:string, sessionId:string, env:{DODO_MODE?:string;DODO_API_KEY?:string;DODO_PAYMENTS_ENVIRONMENT?:string;DODO_PAYMENTS_API_KEY?:string}):Promise<Receipt|null>{
  // Use exactly the same explicit account/mode as checkout; no test/source mix.
  const config=resolveConferenceDodoConfig(env);
  if(!config||config.environment!=="live_mode"||!ownerUserId||!sessionPattern.test(sessionId))return null;
  const providerBase=config.base, providerKey=config.key;
  let tracked=db.from("conference_native_checkout_attempts").select("registration_id,product_id,amount,currency,billing_currency,environment,provider_checkout_id,state,registration:conference_registrations!inner(id,user_id)")
    .eq("provider_checkout_id",sessionId).eq("environment","live_mode").eq("state","open").eq("registration.user_id",ownerUserId);
  if(registrationId)tracked=tracked.eq("registration_id",registrationId);
  const known=await tracked.maybeSingle();
  if(known.error||!known.data)return null;
  const attempt=known.data as Obj;
  if(!attempt.registration||Array.isArray(attempt.registration)||attempt.registration.user_id!==ownerUserId||attempt.currency!=="USD")return null;
  const row=await db.from("conference_payments").select("id,registration_id,provider,provider_checkout_id,provider_payment_id,amount,currency,status,metadata,paid_at,registration:conference_registrations!inner(id,user_id,conference_edition_id,amount_due,currency,payment_status,registration_status)")
    .eq("registration_id",attempt.registration_id).eq("provider","dodo").eq("provider_checkout_id",sessionId).eq("registration.user_id",ownerUserId).eq("status","paid").maybeSingle();
  if(row.error||!row.data)return null; // webhook has not confirmed the canonical row
  const payment=row.data as Obj, registration=payment.registration as Obj;
  if(!registration||Array.isArray(registration)||registration.user_id!==ownerUserId||payment.metadata?.product_id!==attempt.product_id||
     Number(payment.amount)!==Number(attempt.amount)||payment.currency!==attempt.currency)return null;
  if(!paymentPattern.test(String(payment.provider_payment_id||""))||!recent(payment.paid_at,Date.now()))return null;
  async function get(path:string){
    const response=await fetch(providerBase+path,{headers:{Authorization:"Bearer "+providerKey},signal:AbortSignal.timeout(8000),redirect:"error"});
    return response.ok?await response.json() as Obj:null;
  }
  try{
    const session=await get("/checkouts/"+encodeURIComponent(sessionId));
    if(!session||session.id!==sessionId||session.payment_status!=="succeeded"||session.payment_id!==payment.provider_payment_id)return null;
    const provider=await get("/payments/"+encodeURIComponent(payment.provider_payment_id));
    return provider?conferenceReceiptFromVerifiedData(payment,registration,session,provider):null;
  }catch{return null}
}
