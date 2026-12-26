/** Read-only provider status decides whether an existing checkout can be reused
 * or replaced. No status guess and no new session while payment may complete. */
export type NativeCheckoutAttempt={
  id:string;registration_id:string;product_id:string;amount:number|string;currency:string;billing_currency:string;
  environment:string;idempotency_key:string;provider_checkout_id:string|null;checkout_url:string|null;
  state:"reserved"|"open"|"closed";created_at:string;
};
export type CheckoutAction="create"|"reuse"|"replace"|"wait";
const SESSION=/^cks_[A-Za-z0-9]{10,100}$/;
const LIMIT=23*60*60*1000; // Dodo keeps idempotency keys for 24h.
export function nativeCheckoutAction(a:NativeCheckoutAttempt,provider:unknown,now=Date.now()):CheckoutAction{
  if(a.state==="reserved"){
    const age=now-Date.parse(a.created_at);
    return Number.isFinite(age)&&age>=0&&age<LIMIT&&!a.provider_checkout_id&&!a.checkout_url?"create":"wait";
  }
  if(a.state!=="open"||!a.provider_checkout_id||!SESSION.test(a.provider_checkout_id)||!a.checkout_url||!provider||typeof provider!=="object")return "wait";
  const s=provider as Record<string,unknown>;
  if(s.id!==a.provider_checkout_id)return "wait";
  const expiry=typeof s.expires_at==="string"?Date.parse(s.expires_at):NaN;
  if(!Number.isFinite(expiry))return "wait";
  if(s.payment_status==="succeeded"||["processing","requires_capture","partially_captured","partially_captured_and_capturable"].includes(String(s.payment_status)))return "wait";
  if(s.payment_status==="cancelled")return "replace";
  if(expiry<=now){
    if((!s.payment_id&&s.payment_status===null)||s.payment_status==="failed")return "replace";
    return "wait";
  }
  if(s.payment_status===null||["failed","requires_customer_action","requires_merchant_action","requires_payment_method","requires_confirmation"].includes(String(s.payment_status)))return "reuse";
  return "wait";
}
export type NativeCheckoutDeps={
 reserve:(replace:string|null)=>Promise<NativeCheckoutAttempt|null>;
 retrieve:(sessionId:string)=>Promise<unknown>;
 create:(key:string)=>Promise<{checkout_url?:string|null;session_id?:string|null}>;
 finish:(attemptId:string,sessionId:string,url:string)=>Promise<NativeCheckoutAttempt|null>;
 now?:()=>number;
};
export type NativeCheckoutOutcome={status:"ready";url:string;sessionId:string}|{status:"wait"|"unavailable"};
function providerUrl(a:NativeCheckoutAttempt,url:unknown):url is string{
  if(typeof url!=="string")return false;
  try{
    const expected=a.environment==="live_mode"?"https://checkout.dodopayments.com":a.environment==="test_mode"?"https://test.checkout.dodopayments.com":"";
    const u=new URL(url);
    return !!expected&&u.origin===expected&&!u.username&&!u.password&&u.pathname.startsWith("/session/");
  }catch{return false}
}
function ready(a:NativeCheckoutAttempt):NativeCheckoutOutcome{
  return a.state==="open"&&typeof a.provider_checkout_id==="string"&&SESSION.test(a.provider_checkout_id)&&providerUrl(a,a.checkout_url)
    ?{status:"ready",url:a.checkout_url,sessionId:a.provider_checkout_id}:{status:"unavailable"};
}
export async function openNativeConferenceCheckout(d:NativeCheckoutDeps):Promise<NativeCheckoutOutcome>{
  try{
    let a=await d.reserve(null);
    if(!a)return {status:"unavailable"}; // no provider call without a persisted reservation
    for(let i=0;i<3;i++){
      const provider=a.state==="open"&&a.provider_checkout_id?await d.retrieve(a.provider_checkout_id):null;
      const action=nativeCheckoutAction(a,provider,d.now?.()??Date.now());
      if(action==="wait")return {status:"wait"};
      if(action==="reuse")return ready(a);
      if(action==="replace"){
        const next=await d.reserve(a.id);
        if(!next||next.id===a.id)return {status:"wait"};
        a=next;continue;
      }
      if(!a.idempotency_key)return {status:"unavailable"};
      const session=await d.create(a.idempotency_key);
      if(!session.session_id||!SESSION.test(session.session_id)||!providerUrl(a,session.checkout_url))return {status:"unavailable"};
      // Never expose the provider URL until its exact session is durably associated
      // with the reservation. A retry reuses the persisted key if this step fails.
      const saved=await d.finish(a.id,session.session_id,session.checkout_url);
      if(!saved||saved.id!==a.id||saved.provider_checkout_id!==session.session_id||saved.checkout_url!==session.checkout_url)return {status:"unavailable"};
      return ready(saved);
    }
    return {status:"wait"};
  }catch{return {status:"unavailable"}}
}
/** Guest session cookies only exist on the explicitly configured native host. */
export function nativeGuestOrigin(value:unknown):string|null{
  if(typeof value!=="string"||!value)return null;
  try{
    const u=new URL(value);
    if(u.protocol!=="https:"||u.username||u.password||u.port||u.pathname!=="/"||u.search||u.hash||
       !["preview.app.scholarvault.in","app.scholarvault.in"].includes(u.hostname))return null;
    return u.origin;
  }catch{return null}
}

/** The signed-in return is computed from the owned registration, not an arbitrary URL. */
export function nativeSignedRegistrationPath(slug: unknown, id: unknown): string | null {
  if (typeof slug !== "string" || !/^[a-z0-9-]{1,120}$/i.test(slug)
    || typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  return `/c/${encodeURIComponent(slug)}/register?registration=${encodeURIComponent(id)}`;
}
/** Called only after a verified Federal callback and exact order lookup. */
export function nativeSignedFederalReturn(origin: unknown, payment: unknown, udf1: unknown, isQuickPay: boolean): string | null {
  if (isQuickPay || !payment || typeof payment !== "object") return null;
  const p = payment as { provider?: unknown; registration_id?: unknown; registration?: { id?: unknown; user_id?: unknown; edition?: { slug?: unknown } }; metadata?: { native_return_path?: unknown; native_return_origin?: unknown } };
  const r = p.registration;
  const base = nativeGuestOrigin(origin);
  if (!base || p.provider !== "federal_omniware" || !r || r.id !== p.registration_id
    || typeof r.user_id !== "string" || !r.user_id || r.user_id.startsWith("guest_")) return null;
  const path = nativeSignedRegistrationPath(r.edition?.slug, r.id);
  if (!path) return null;
  if (p.metadata?.native_return_path === path && p.metadata.native_return_origin === base) return base + path;
  // Migration-only compatibility: old signed-in checkout used exactly this
  // own-origin URL. Never trust a general return URL supplied by the caller.
  if (p.metadata?.native_return_path == null && udf1 === `${base}/dashboard/registrations?registration=${r.id}`) return base + path;
  return null;
}
export function nativeFederalReturnWithStatus(url: string, status: "success" | "processing" | "failed" | "cancelled" | "verification"): string {
  const u = new URL(url);
  u.searchParams.set("payment", status);
  return u.toString();
}
