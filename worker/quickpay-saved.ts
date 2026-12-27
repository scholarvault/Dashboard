import type { SupabaseClient } from "@supabase/supabase-js";

const APP = "https://app.scholarvault.in";
export const PAY_ORIGIN = "https://pay.scholarvault.in";
export const SAVED_QUICKPAY_MARKER = "quickpay_saved_v1";
const ACTION = "https://pgbiz.omniware.in/v2/paymentrequest";
export const SAVED_QUICKPAY_CHANNEL = "Federal Bank Omniware (saved link)";
const CHANNEL = SAVED_QUICKPAY_CHANNEL;
const CODE = /^SVL-[A-Z0-9]{6}$/;
const ORDER = /^SV-QP-[A-Z0-9-]{8,24}$/;
const MIN = 1000, MAX = 10000000; // paise; legacy QuickPay checkout limit
export type SavedQuickPayEnv = { FEDERAL_OMNIWARE_API_KEY?: string; FEDERAL_OMNIWARE_SALT?: string; FEDERAL_OMNIWARE_ENVIRONMENT?: string };

export function savedGatewayConfigured(env: SavedQuickPayEnv, origin: string) {
  return (origin === APP || origin === PAY_ORIGIN) && Boolean(env.FEDERAL_OMNIWARE_API_KEY?.trim() && env.FEDERAL_OMNIWARE_SALT?.trim()) &&
    ["live", "production"].includes((env.FEDERAL_OMNIWARE_ENVIRONMENT || "live").trim().toLowerCase());
}

export function moneyPaise(value: unknown): number | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const s = String(value).trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(s)) return null;
  const [whole, fraction=""] = s.split(".");
  const n = Number(whole) * 100 + Number(fraction.padEnd(2,"0"));
  return Number.isSafeInteger(n) && n >= MIN && n <= MAX ? n : null;
}

type Row = { id: string; title: string; amount: unknown; amount_locked: boolean; status: string; expires_at: string | null; order_id: string | null };
type BillingDetails = {requestedInvoice:boolean; billingName?:string; billingAddress?:string; gstin?:string; placeOfSupplyCode?:string};
type Attempt = {billing_details?:BillingDetails; bank_result?:Record<string,unknown>; checkout_expires_at?:string; order_id: string; link_id: string | null; amount: unknown; payer_name: string; payer_email: string; payer_phone: string; purpose: string; channel: string; status: string; gateway_reference?: string; created_at?: string };
type Payer = { payer_name: string; payer_email: string; payer_phone: string };
type Rejected = { ok: false; status: 400|404|409|410|503; error: string };
const rejected = (status: Rejected["status"], error: string): Rejected => ({ok:false,status,error});
const text = (v:unknown) => typeof v==="string" ? v.trim() : "";

export const GST_REGIONS: Record<string,string> = {"01":"Jammu and Kashmir","02":"Himachal Pradesh","03":"Punjab","04":"Chandigarh","05":"Uttarakhand","06":"Haryana","07":"Delhi","08":"Rajasthan","09":"Uttar Pradesh","10":"Bihar","11":"Sikkim","12":"Arunachal Pradesh","13":"Nagaland","14":"Manipur","15":"Mizoram","16":"Tripura","17":"Meghalaya","18":"Assam","19":"West Bengal","20":"Jharkhand","21":"Odisha","22":"Chhattisgarh","23":"Madhya Pradesh","24":"Gujarat","26":"Dadra and Nagar Haveli and Daman and Diu","27":"Maharashtra","29":"Karnataka","30":"Goa","31":"Lakshadweep","32":"Kerala","33":"Tamil Nadu","34":"Puducherry","35":"Andaman and Nicobar Islands","36":"Telangana","37":"Andhra Pradesh","38":"Ladakh","97":"Other territory"};

export function billingPolicy(body:Record<string,unknown>): BillingDetails | Rejected {
  if(["billingName","billingAddress","gstin","placeOfSupplyCode"].some(k=>body[k]!==undefined&&typeof body[k]!=="string")) return rejected(400,"Invalid billing details.");
  const raw=body.requestedInvoice, billingName=text(body.billingName), billingAddress=text(body.billingAddress), gstin=text(body.gstin).toUpperCase(), placeOfSupplyCode=text(body.placeOfSupplyCode);
  if(raw!==undefined && raw!==false && raw!==true && raw!=="" && raw!=="on" && raw!=="true" && raw!=="false") return rejected(400,"Invalid billing details.");
  const requestedInvoice=raw===true || raw==="true" || raw==="on";
  if(!requestedInvoice && !billingName && !billingAddress && !gstin && !placeOfSupplyCode) return {requestedInvoice:false};
  if(!requestedInvoice) return rejected(400,"Select the billing-details checkbox to save your billing information.");
  if(!billingName || billingName.length>150 || !billingAddress || billingAddress.length>500 || !Object.prototype.hasOwnProperty.call(GST_REGIONS,placeOfSupplyCode) ||
    (gstin && (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin) || !Object.prototype.hasOwnProperty.call(GST_REGIONS,gstin.slice(0,2)))))
    return rejected(400,"Enter the billing name, address, state or union territory and a valid GSTIN if applicable.");
  return {requestedInvoice:true,billingName,billingAddress,placeOfSupplyCode,...(gstin?{gstin}:{})};
}

export function checkoutPolicy(link: Row, code: string, body: Record<string, unknown>, now = Date.now()): {ok:true; amount:number; payer:Payer; billing:BillingDetails; order:string} | Rejected {
  if (!CODE.test(code) || link.id !== code) return rejected(404, "This payment link does not exist.");
  if (link.status !== "active") return rejected(410, link.status==="paid" ? "This payment link is already paid." : "This payment link is no longer active.");
  const expiry = link.expires_at ? Date.parse(link.expires_at) : null;
  if (expiry !== null && (!Number.isFinite(expiry) || expiry <= now)) return rejected(410,"This payment link has expired.");
  if (!link.order_id || !ORDER.test(link.order_id)) return rejected(409,"Ask the organizer to issue a replacement link.");
  const stored = moneyPaise(link.amount), supplied = moneyPaise(body.amount);
  if (stored===null || supplied===null) return rejected(400,"Payment amount must be between ₹10 and ₹1,00,000 with up to two decimals.");
  if (link.amount_locked !== true && link.amount_locked !== false) return rejected(409,"This link has invalid payment settings.");
  if (link.amount_locked && stored !== supplied) return rejected(409,"The amount does not match this payment link. Refresh the page.");
  const name = text(body.name), email = text(body.email).toLowerCase(), raw = text(body.phone);
  const phone = raw.replace(/^\+91[\s-]*/, "").replace(/[\s-]/g,"");
  if (!name || name.length>100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>100 || !/^[6-9]\d{9}$/.test(phone))
    return rejected(400,"Enter your name, a valid email, and a 10-digit Indian mobile number.");
  const billing=billingPolicy(body); if("ok" in billing) return billing;
  return {ok:true,billing,amount:link.amount_locked ? stored : supplied,order:link.order_id,payer:{payer_name:name,payer_email:email,payer_phone:phone}};
}

export function sameAttempt(a:Attempt, b:Attempt, now=Date.now()) {
  const started=Date.parse(a.created_at || "");
  return a.status==="pending" && a.channel===CHANNEL && a.order_id===b.order_id && a.link_id===b.link_id &&
    moneyPaise(a.amount)===moneyPaise(b.amount) && a.payer_name===b.payer_name && a.payer_email===b.payer_email &&
    a.payer_phone===b.payer_phone && a.purpose===b.purpose && Number.isFinite(started) && started+30*60_000>now;
}

async function sign(fields: Record<string,string>, salt:string) {
  const values=Object.keys(fields).filter(k=>k!=="hash"&&k!=="checksum").sort().map(k=>fields[k].trim()).filter(Boolean);
  const bytes=await crypto.subtle.digest("SHA-512",new TextEncoder().encode([salt,...values].join("|")));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("").toUpperCase();
}

export async function createSavedQuickPayCheckout(db: SupabaseClient, env: SavedQuickPayEnv, origin:string, code:string, body:Record<string,unknown>) {
  if (!savedGatewayConfigured(env,origin)) return rejected(503,"Secure online payment is not available here.");
  if (!CODE.test(code)) return rejected(404,"This payment link does not exist.");
  const columns="id,title,amount,amount_locked,status,expires_at,order_id";
  const initial=await db.from("quickpay_links").select(columns).eq("id",code).maybeSingle();
  if (initial.error) return rejected(503,"Payment link is temporarily unavailable.");
  if (!initial.data) return rejected(404,"This payment link does not exist.");
  const policy=checkoutPolicy(initial.data as Row,code,body);
  if (!policy.ok) return policy;
  const row=initial.data as Row;
  const now = new Date().toISOString();
  const candidate:Attempt={order_id:policy.order,link_id:code,amount:policy.amount/100,...policy.payer,
    purpose:String(row.title||"ScholarVault payment").trim().slice(0,200),channel:CHANNEL,status:"pending",created_at:now,billing_details:policy.billing,checkout_expires_at:new Date(Date.now()+30*60_000).toISOString()};
  const found=await db.from("quickpay_transactions").select("order_id,link_id,amount,payer_name,payer_email,payer_phone,purpose,channel,status,created_at").eq("order_id",policy.order).maybeSingle();
  if(found.error) return rejected(503,"Payment checkout is temporarily unavailable.");
  if(found.data) return rejected(409,"A checkout already exists for this link. Check its payment status or ask the organizer before retrying.");
  const inserted=await db.from("quickpay_transactions").insert(candidate);
  if(inserted.error) return rejected(inserted.error.code==="23505"?409:503,inserted.error.code==="23505"?"A checkout already exists for this link. Check its payment status before retrying.":"Payment checkout is temporarily unavailable.");
  // Re-check the persisted link before signing a form; never use stale client or cached price.
  const current=await db.from("quickpay_links").select(columns).eq("id",code).maybeSingle();
  if(current.error || !current.data) return rejected(503,"Payment link is temporarily unavailable.");
  const fresh=checkoutPolicy(current.data as Row,code,body);
  if(!fresh.ok) return fresh;
  if(fresh.amount!==policy.amount || fresh.order!==policy.order || current.data.title!==row.title) return rejected(409,"This link changed. Contact the organizer.");
  const remaining=Math.floor((Date.parse(candidate.checkout_expires_at!)-Date.now())/60_000);
  if(remaining<15) return rejected(409,"This checkout expired. Ask the organizer to verify its status.");
  const fields:Record<string,string>={
    api_key:env.FEDERAL_OMNIWARE_API_KEY!.trim(),order_id:policy.order,mode:"LIVE",
    amount:(policy.amount/100).toFixed(2),currency:"INR",description:candidate.purpose,
    name:policy.payer.payer_name,email:policy.payer.payer_email,phone:policy.payer.payer_phone,
    city:"Chennai",country:"IND",zip_code:"600001",return_url:APP+"/api/payments/federal/return",
    payment_options:"upi,cc,dc,nb",payment_page_display_text:candidate.purpose,
    expiry_in_minutes:String(Math.min(30,remaining+1)),enable_auto_refund:"y",udf1:origin+"/q/"+code,
    udf2:SAVED_QUICKPAY_MARKER,udf3:policy.payer.payer_email,udf4:policy.payer.payer_name,udf5:candidate.purpose
  };
  fields.hash=await sign(fields,env.FEDERAL_OMNIWARE_SALT!.trim());
  return {ok:true as const, form_action:ACTION, form_fields:fields};
}

function canonicalSavedLink(value:string|undefined) {
  try {
    const url=new URL(value||"");
    const code=url.pathname.match(/^\/q\/(SVL-[A-Z0-9]{6})$/)?.[1];
    return [APP,PAY_ORIGIN].includes(url.origin) && !url.search && !url.hash && !url.username && !url.password && code ? {code,redirect:url.origin+"/q/"+code} : null;
  } catch {return null}
}

export function savedReturnMatches(link:Row, attempt:Attempt, payload:Record<string,string>,requireTransaction=true) {
  const code=canonicalSavedLink(payload.udf1)?.code;
  const actual=moneyPaise(payload.amount), expected=moneyPaise(attempt.amount);
  return payload.udf2===SAVED_QUICKPAY_MARKER && code===link.id && attempt.link_id===link.id &&
    link.order_id===payload.order_id && attempt.order_id===payload.order_id && attempt.channel===CHANNEL &&
    actual!==null && actual===expected && (link.amount_locked===false || moneyPaise(link.amount)===actual) &&
    (!payload.currency || payload.currency==="INR") && (!requireTransaction || !!payload.transaction_id?.trim());
}

/** Call only after verifying the Federal Bank signature. Never infer paid from a browser query. */
export async function reconcileSavedQuickPay(db:SupabaseClient,payload:Record<string,string>) {
  const target=canonicalSavedLink(payload.udf1);
  const code=target?.code;
  const redirect=target?.redirect ?? PAY_ORIGIN+"/";
  const fail={state:"verification" as const,redirect};
  if(!code || !ORDER.test(payload.order_id||"")) return fail;
  const tx=await db.from("quickpay_transactions").select("*").eq("order_id",payload.order_id).maybeSingle();
  const lr=await db.from("quickpay_links").select("*").eq("id",code).maybeSingle();
  if(tx.error || lr.error || !tx.data || !lr.data) return fail;
  const attempt=tx.data as Attempt, link=lr.data as Row & {utr?:string};
  const successful=["0","SUCCESS"].includes(String(payload.response_code));
  if(!savedReturnMatches(link,attempt,payload,successful)) return fail;
  const bankCode=String(payload.response_code||"").trim().toUpperCase();
  const safeCode=/^[A-Z0-9_-]{1,30}$/.test(bankCode)?bankCode:"UNKNOWN";
  const at=new Date().toISOString();
  if(!successful){
    if(attempt.status==="confirmed") return {state:link.status==="paid"?"already" as const:"verification" as const,redirect};
    if(attempt.status!=="pending") return fail;
    const state=bankCode==="1043"||bankCode==="CANCELLED"||bankCode==="CANCELED"?"cancelled":bankCode==="1088"||bankCode==="PENDING"||bankCode==="PROCESSING"?"processing":bankCode==="FAILED"||bankCode==="DECLINED"?"failed":"verification";
    const updated=await db.from("quickpay_transactions").update({bank_result:{state,code:safeCode,at},updated_at:at}).eq("order_id",attempt.order_id).eq("link_id",code).eq("amount",Number(attempt.amount)).eq("channel",CHANNEL).eq("status","pending").select("order_id").maybeSingle();
    if(updated.error||!updated.data) return fail;
    return {state,redirect};
  }
  if(link.status==="paid" && link.utr===payload.transaction_id && attempt.status==="confirmed" && attempt.gateway_reference===payload.transaction_id)
    return {state:"already" as const,redirect};
  if(attempt.status!=="pending" && !(attempt.status==="confirmed" && attempt.gateway_reference===payload.transaction_id)) return fail;
  // Two safe, retryable writes: a confirmed transaction always has an exact signed bank result.
  // The stable unique order prevents another payment even if the final link update needs retrying.
  let first=false;
  if(attempt.status==="pending"){
    const update=await db.from("quickpay_transactions").update({status:"confirmed",gateway_reference:payload.transaction_id,utr:payload.transaction_id,updated_at:at,failure_reason:"",bank_result:{state:"confirmed",code:safeCode,at}})
      .eq("order_id",attempt.order_id).eq("link_id",code).eq("amount",Number(attempt.amount)).eq("channel",CHANNEL).eq("status","pending").select("order_id").maybeSingle();
    if(update.error) return fail;
    if(!update.data) return fail; // another callback may be finishing; no duplicate receipt
    first=true;
  }
  if(link.status!=="active") return fail; // an inactive link is not silently reactivated
  let query=db.from("quickpay_links").update({status:"paid",paid_at:at,utr:payload.transaction_id,amount:Number(attempt.amount)})
      .eq("id",code).eq("order_id",attempt.order_id).eq("status","active").eq("amount_locked",link.amount_locked);
  if(link.amount_locked) query=query.eq("amount",Number(link.amount));
  const updated=await query.select("id").maybeSingle();
  if(updated.error || !updated.data) return fail;
  return {state:first?"confirmed" as const:"already" as const,redirect};
}

/** Old signed callbacks with a saved-link marker must also match an actual tracked attempt. */
export async function legacyLinkedReturnAllowed(db:SupabaseClient,payload:Record<string,string>) {
  let code:string|null=null;
  try {
    const url=new URL(payload.udf1||"");
    if(url.origin==="https://pay.scholarvault.in" && url.searchParams.getAll("lid").length===1) code=url.searchParams.get("lid");
  } catch { /* invalid */ }
  if(!code || !CODE.test(code) || !payload.order_id || !payload.transaction_id) return false;
  const tx=await db.from("quickpay_transactions").select("link_id,amount,status,channel").eq("order_id",payload.order_id).maybeSingle();
  const link=await db.from("quickpay_links").select("id,status,amount,amount_locked").eq("id",code).maybeSingle();
  const got=moneyPaise(payload.amount);
  return !tx.error && !link.error && tx.data?.link_id===code && tx.data.status==="pending" && tx.data.channel!==CHANNEL && link.data?.status==="active" &&
    got!==null && got===moneyPaise(tx.data.amount) && (link.data.amount_locked===false || got===moneyPaise(link.data.amount)) &&
    (!payload.currency || payload.currency==="INR");
}

/** An organizer can attach a verified saved payment to one matching INR registration; never promote a pending attempt. */
export function savedMatchReady(tx:Record<string,unknown>, reg:Record<string,unknown>, link:Record<string,unknown> | null) {
  const paid=moneyPaise(tx.amount), due=moneyPaise(reg.amount_due);
  return tx.channel===CHANNEL && tx.status==="confirmed" && typeof tx.gateway_reference==="string" &&
    !!tx.gateway_reference.trim() && tx.utr===tx.gateway_reference && link!==null && link.id===tx.link_id && link.status==="paid" &&
    link.order_id===tx.order_id && link.utr===tx.gateway_reference && moneyPaise(link.amount)===paid &&
    paid!==null && due===paid && reg.currency==="INR" && !["paid","waived"].includes(String(reg.payment_status)) &&
    reg.registration_status!=="cancelled";
}
