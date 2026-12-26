import { matchConferenceSettlement } from "./conference-dodo-settlement.ts";
// Read only analytics verification. Never grants access, records payment or calls a mutating provider API.
export const PURCHASE_ORIGINS = new Set(["https://app.scholarvault.in"]);
export const SESSION_ID = /^cks_[A-Za-z0-9]{10,100}$/;
const PAYMENT_ID = /^pay_[A-Za-z0-9]{10,100}$/;
const TTL = 24*60*60*1000;
const ITEM_IDS: Record<string,string> = {gold_monthly:"gold_monthly",gold_yearly:"gold_yearly","pack:starter":"ai_credits_starter","pack:research":"ai_credits_research","pack:thesis":"ai_credits_thesis"};
type RecordObject=Record<string,unknown>;
const obj=(v:unknown):RecordObject => v!==null&&typeof v==="object"&&!Array.isArray(v)?v as RecordObject:{};
export type Attempt = {id:string;user_id:string;environment:string;origin:string;created_at:string;checkout_session_id:string;product_id:string;checkout_group:string;currency:string;amount_minor:number};
export type Receipt = {transaction_id:string;currency:"INR"|"USD"|"MYR";value:number;tax:number;items:[{item_id:string;price:number;quantity:1}]};
function recent(value:unknown,now:number){
  if(typeof value!=="string") return false;
  const time=Date.parse(value);
  return Number.isFinite(time)&&time<=now+60_000&&time>=now-TTL;
}
export function eligibleAttempt(a:Attempt|null,request:{sessionId:string;userId:string;origin:string;mode:string},now=Date.now()):a is Attempt{
  return Boolean(a && request.mode==="live" && a.environment==="live" && PURCHASE_ORIGINS.has(request.origin) && a.origin===request.origin && a.user_id===request.userId && SESSION_ID.test(request.sessionId) && a.checkout_session_id===request.sessionId && recent(a.created_at,now) && (a.checkout_group==="gold"||["pack:starter","pack:research","pack:thesis"].includes(a.checkout_group)) && ["INR","USD"].includes(a.currency));
}
export function matchSession(a:Attempt,raw:unknown):string|null{
  const s=obj(raw);
  return s.id===a.checkout_session_id&&s.payment_status==="succeeded"&&typeof s.payment_id==="string"&&PAYMENT_ID.test(s.payment_id)?s.payment_id:null;
}
export async function verifiedReceipt(a:Attempt,paymentId:string,raw:unknown,now=Date.now()):Promise<Receipt|null>{
  const p=obj(raw),m=obj(p.metadata),cart=p.product_cart;
  if(!PAYMENT_ID.test(paymentId)||p.payment_id!==paymentId||p.checkout_session_id!==a.checkout_session_id||p.status!=="succeeded"||!recent(p.created_at,now)||Date.parse(String(p.created_at))<Date.parse(a.created_at)-60_000) return null;
  // Provider status alone does not prove account or product. These values were set by the server at checkout creation.
  if(m.attempt_id!==a.id||(m.user_id??m.userId)!==a.user_id||m.currency!==a.currency) return null;
  // Don't report reversal, setup, multi-subscription, usage or dispute as a new purchase.
  if(p.refund_status||p.is_update_payment_method===true||p.is_multi_subscription===true||p.includes_usage===true||(Array.isArray(p.refunds)&&p.refunds.some(x=>obj(x).status==="succeeded"))||(Array.isArray(p.disputes)&&p.disputes.length>0)) return null;
  let itemId:string|undefined;
  if(a.checkout_group==="gold"){
    if(m.type!=="scholarvault_gold"||m.expectedProductId!==a.product_id||p.charge_type!=="new"||typeof p.subscription_id!=="string"||!p.subscription_id) return null;
    if(Array.isArray(cart)&&(cart.length!==1||obj(cart[0]).product_id!==a.product_id||obj(cart[0]).quantity!==1))return null;
    itemId=ITEM_IDS[String(m.plan)];
    if(!["gold_monthly","gold_yearly"].includes(String(m.plan))) return null;
  }else{
    if(m.catalog!=="ai-v2"||"pack:"+m.pack!==a.checkout_group||p.subscription_id||!Array.isArray(cart)||cart.length!==1||obj(cart[0]).product_id!==a.product_id||obj(cart[0]).quantity!==1||(Array.isArray(obj(cart[0]).addons)&&(obj(cart[0]).addons as unknown[]).length>0)) return null;
    itemId=ITEM_IDS[a.checkout_group];
  }
  if(!itemId)return null;
  // Dodo's total includes tax. Null/missing tax is unknown, not zero. Fail closed.
  const total=p.total_amount,tax=p.tax;
  if(typeof total!=="number"||typeof tax!=="number"||!Number.isSafeInteger(total)||!Number.isSafeInteger(tax)||tax<0||total<=tax||total>100_000_000)return null;
  if(a.currency!=="INR"&&a.currency!=="USD") return null;
  // MYR is a customer currency, not a catalog currency. Verify the provider's
  // USD settlement against the actual tracked checkout price; preserve original
  // same-currency acceptance rules for already-verified matching product purchases.
  const adaptive=p.currency==="MYR" ? matchConferenceSettlement(p,a.currency,a.amount_minor/100) : null;
  if(p.currency!==a.currency&&!adaptive)return null;
  const actual=adaptive?.customerCurrency??a.currency;
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("scholarvault-ga4-purchase-v1:dodo:"+paymentId));
  const transaction_id="sv-"+Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,"0")).join("");
  const value=(total-tax)/100;
  return {transaction_id,currency:actual,value,tax:tax/100,items:[{item_id:itemId,price:value,quantity:1}]};
}
export type VerifyDeps={findAttempt:(sessionId:string,userId:string,origin:string)=>Promise<Attempt|null>; readProvider:(path:string)=>Promise<unknown>; now?:()=>number};
export async function verifyCheckout(request:{sessionId:string;userId:string;origin:string;mode:string},deps:VerifyDeps):Promise<Receipt|null>{
  if(request.mode!=="live"||!PURCHASE_ORIGINS.has(request.origin)||!SESSION_ID.test(request.sessionId)||!request.userId)return null;
  const a=await deps.findAttempt(request.sessionId,request.userId,request.origin);
  const now=deps.now?.()??Date.now();
  if(!eligibleAttempt(a,request,now))return null;
  const session=await deps.readProvider("/checkouts/"+encodeURIComponent(request.sessionId));
  const paymentId=matchSession(a,session);
  if(!paymentId)return null;
  const payment=await deps.readProvider("/payments/"+encodeURIComponent(paymentId));
  return verifiedReceipt(a,paymentId,payment,now);
}
