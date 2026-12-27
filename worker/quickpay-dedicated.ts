import type { PublicLink } from "./quickpay";
import { PAY_ORIGIN } from "./quickpay-saved.ts";

const VALID_CODE=/^SVL-[A-Z0-9]{6}$/;
const BRAND_ICON="https://app.scholarvault.in/icons/favicon-180.png";
const BANK_ACTION="https://pgbiz.omniware.in/v2/paymentrequest";

export function isDedicatedQuickPay(url:URL) {
  return url.pathname.startsWith("/q/") &&
    (url.hostname==="pay.scholarvault.in" || url.hostname==="preview.app.scholarvault.in" ||
      /^(?:[a-z0-9-]+-)?dashboard\.thescholarvault\.workers\.dev$/.test(url.hostname));
}

const esc=(v:unknown)=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
const money=(n:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",minimumFractionDigits:Number.isInteger(n)?0:2,maximumFractionDigits:2}).format(n);
const day=(iso:string|null)=>iso && Number.isFinite(Date.parse(iso)) ? new Date(iso).toLocaleString("en-IN",{dateStyle:"medium",timeZone:"Asia/Kolkata"}) : null;

const CSS=`
*{box-sizing:border-box}html{color-scheme:light}body{margin:0;background:#f6f8fb;color:#101b2e;font:15px/1.5 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}header{background:#fff;border-bottom:1px solid #e2e8f0;padding:13px 20px}
.top{max-width:780px;margin:auto;display:flex;align-items:center;justify-content:space-between;gap:10px}.brand{display:flex;align-items:center;gap:10px;min-width:0}.brand img{width:42px;height:42px;object-fit:cover;border-radius:22%}.brand strong{display:block;font-size:17px}.brand span{display:block;font-size:11px;color:#516178}.seal{white-space:nowrap;font-size:11px;font-weight:700;color:#0b6853;background:#edf9f5;border:1px solid #c4e5d9;border-radius:20px;padding:6px 9px}
main{max-width:620px;margin:28px auto;padding:0 16px 20px}.card{background:#fff;border:1px solid #dce4ed;border-radius:18px;padding:24px;box-shadow:0 8px 24px #14283d0a;margin-bottom:14px}.label{margin:0 0 8px;text-transform:uppercase;font-size:11px;letter-spacing:.09em;font-weight:750;color:#07699d}h1{font-size:24px;line-height:1.22;letter-spacing:-.03em;margin:0 0 7px;overflow-wrap:anywhere}h2{font-size:17px;line-height:1.3;margin:0}.muted{color:#65748a;margin:5px 0 0;font-size:13px;overflow-wrap:anywhere}.amount{background:#eff5fb;border:1px solid #d9e5f2;border-radius:13px;margin:19px 0 14px;padding:15px}.amount small{display:block;letter-spacing:.05em;text-transform:uppercase;font-size:11px;font-weight:650;color:#44617e}.value{font-size:31px;font-weight:780;line-height:1.2;margin:4px 0;color:#11253d;font-variant-numeric:tabular-nums}
.meta{display:grid;grid-template-columns:1fr 1fr;gap:12px;font-size:13px}.meta dt{font-size:11px;color:#65748a}.meta dd{font-weight:600;margin:2px 0 0;overflow-wrap:anywhere}.pill{display:inline-block;font-size:11px;border-radius:999px;padding:5px 9px;font-weight:700;background:#eff5fb;color:#235980}.pill.closed{background:#f3f0ee;color:#775548}.pill.paid{background:#e9f8f0;color:#17623d}.notice{border-radius:12px;padding:12px 14px;background:#f1f5f9;border:1px solid #d5e1ec;margin-top:14px;font-size:13px}.notice.error{background:#fff4f3;border-color:#f2cdca;color:#8f2e27}.notice p{margin:4px 0 0}
fieldset{margin:16px 0 0;padding:0;border:0;min-width:0}label{display:block;font-size:13px;font-weight:650;margin:0 0 12px}input{display:block;width:100%;margin-top:5px;font:inherit;font-size:16px;border:1px solid #c7d4e4;padding:12px 11px;border-radius:10px;background:#fff;color:#14283d;outline-offset:2px}input:disabled{background:#f5f7fa;color:#526279}.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.paybtn{width:100%;border:0;border-radius:11px;background:#075b8e;color:#fff;font:inherit;font-weight:750;min-height:48px;padding:12px;cursor:pointer}.paybtn:disabled{background:#94a5b7;cursor:not-allowed}.bankline{margin-top:10px;font-size:12px;color:#53657b;text-align:center}.safe{display:flex;gap:8px;align-items:flex-start;font-size:11px;color:#66758b;line-height:1.5;margin:0 5px}footer{text-align:center;color:#65748a;font-size:11px;padding:4px 16px 24px}a{color:#075b8e;text-underline-offset:3px}.errcode{overflow-wrap:anywhere}button:focus-visible,a:focus-visible,input:focus-visible{outline:2px solid #075b8e;outline-offset:2px}
@media(max-width:480px){header{padding:10px 12px}.brand img{width:34px;height:34px}.brand strong{font-size:15px}.brand span{font-size:10px}.seal{font-size:10px;padding:5px 7px}main{margin:14px auto;padding:0 12px 18px}.card{padding:17px;border-radius:15px}.amount{margin-top:15px}.grid{grid-template-columns:1fr;gap:0}h1{font-size:21px}.value{font-size:28px}}
@media(max-width:340px){.brand span{display:none}.meta{grid-template-columns:1fr}.seal{white-space:normal;text-align:right}}
`;

function shell(title:string,inside:string,nonce?:string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="same-origin"><title>${esc(title)} | ScholarVault Pay</title><link rel="icon" href="${BRAND_ICON}" type="image/png"><style>${CSS}</style></head><body><header><div class="top"><div class="brand"><img src="${BRAND_ICON}" width="42" height="42" alt=""><div><strong>ScholarVault</strong><span>Official payment portal</span></div></div><span class="seal">Secure checkout</span></div></header><main>${inside}<p class="safe">ScholarVault will never ask for your card number, UPI PIN or OTP on this page. Enter payment credentials only on the official Federal Bank gateway.</p></main><footer><a href="https://scholarvault.in">ScholarVault</a> · <a href="mailto:hello@scholarvault.in">Payment assistance</a></footer>${nonce?'<script nonce="'+esc(nonce)+'">document.getElementById("bank-form").submit();</script>':""}</body></html>`;
}

function response(html:string,status:number,method:string,nonce?:string) {
  return new Response(method==="HEAD"?null:html,{status,headers:{
    "Content-Type":"text/html; charset=utf-8","Cache-Control":"private, no-store, max-age=0","Pragma":"no-cache",
    "Referrer-Policy":"same-origin","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","X-Robots-Tag":"noindex, nofollow",
    "Content-Security-Policy":`default-src 'none'; img-src ${PAY_ORIGIN} ${BRAND_ICON}; style-src 'unsafe-inline'; script-src ${nonce?"'nonce-"+nonce+"'":"'none'"}; form-action 'self' https://pgbiz.omniware.in; frame-ancestors 'none'; base-uri 'none'`
  }});
}

type FindResult={ok:boolean; link?:PublicLink; error?:string};
type CheckoutResult={ok:true;form_action:string;form_fields:Record<string,string>}|{ok:false;status:number;error:string};
export type DedicatedQuickPayDeps={find:(code:string)=>Promise<FindResult>;checkout:(code:string,body:Record<string,unknown>)=>Promise<CheckoutResult>;gatewayAvailable:boolean;limit:()=>Promise<boolean>};

export function renderDedicatedQuickPay(link:PublicLink|null,available:boolean,error?:string,notFound=false) {
  if(!link) return shell("Payment link unavailable",`<section class="card" data-state="${notFound?"missing":"unavailable"}"><p class="label">Payment link</p><h1>${notFound?"This payment link does not exist":"Payment link unavailable"}</h1><p class="muted">${esc(error || "Ask the organizer for a new payment link.")}</p></section>`);
  const expiry=link.expiresAt?Date.parse(link.expiresAt):null;
  const expired=link.expired || (expiry!==null && (!Number.isFinite(expiry)||expiry<=Date.now()));
  const dbStatus=String(link.status);
  const active=dbStatus==="active" && !expired;
  const paid=dbStatus==="paid";
  const state=paid?"paid":["deactivated","cancelled"].includes(dbStatus)?"cancelled":dbStatus==="expired"||expired?"expired":active?"active":"unavailable";
  const status=paid?"Payment recorded":state==="cancelled"?"Link cancelled":state==="expired"?"Link expired":active?"Awaiting payment":"Link unavailable";
  const amountOk=Number.isFinite(link.amount) && link.amount>=0;
  const amountDisplay=amountOk?money(link.amount):"Unavailable";
  const canPay=active && available && amountOk && link.amount>=10 && link.amount<=100000 && Boolean(link.orderId);
  const showPayment=active && amountOk && link.amount>=10 && link.amount<=100000 && Boolean(link.orderId);
  const recipient=link.recipientName?`<div><dt>For</dt><dd>${esc(link.recipientName)}</dd></div>`:"";
  const date=paid?day(link.paidAt):day(link.expiresAt);
  const details=`<section class="card" data-state="${state}"><p class="label">Official payment link</p><h1>${esc(link.title)}</h1>${link.description?`<p class="muted">${esc(link.description)}</p>`:""}<div class="amount"><small>${paid?"Amount recorded":link.amountLocked?"Total payable · Fixed amount":"Suggested amount"}</small><div class="value" data-amount="${amountOk?esc(link.amount):""}">${esc(amountDisplay)}</div><span class="pill ${paid?"paid":active?"":"closed"}">${status}</span></div><dl class="meta"><div><dt>Payment reference</dt><dd>${esc(link.id)}</dd></div>${recipient}${date?`<div><dt>${paid?"Recorded":"Expires"} (IST)</dt><dd>${esc(date)}</dd></div>`:""}${paid&&link.utr?`<div><dt>Bank reference</dt><dd>${esc(link.utr)}</dd></div>`:""}</dl>${error?`<div class="notice error" role="alert">${esc(error)}</div>`:""}</section>`;
  if(!active) return shell(link.title,details+`<section class="card"><h2>${paid?"This payment is recorded":state==="cancelled"?"This payment link was cancelled":state==="expired"?"This payment link has expired":"This payment link is unavailable"}</h2><p class="muted">${paid?"No additional payment can be made through this link. Keep this page for your records.":"No new payment can be made through this link. Ask the organizer for a replacement."}</p></section>`);
  if(!showPayment) return shell(link.title,details+`<section class="card"><h2>Online payment unavailable</h2><p class="muted">Ask the organizer to check this link before you pay.</p></section>`);
  const form=`<section class="card"><h2>Payment details</h2><p class="muted">Your payment is processed through Federal Bank’s secure payment gateway via UPI, card or net banking.</p>${!canPay?`<div class="notice">Online checkout is disabled here. No payment can be initiated.</div>`:""}<form method="post" action="/q/${esc(link.id)}/checkout" autocomplete="on"><fieldset ${canPay?"":"disabled"}>${link.amountLocked?`<input type="hidden" name="amount" value="${esc(link.amount.toFixed(2))}">`:`<label>Amount (INR)<input name="amount" type="number" min="10" max="100000" step="0.01" value="${esc(link.amount.toFixed(2))}" required></label>`}<label>Full name<input name="name" autocomplete="name" maxlength="100" value="${esc(link.recipientName??"")}" required></label><div class="grid"><label>Email address<input name="email" type="email" autocomplete="email" maxlength="100" required></label><label>Indian mobile number<input name="phone" inputmode="tel" autocomplete="tel" maxlength="16" placeholder="10 digits" required></label></div><button class="paybtn" type="submit" ${canPay?"":"disabled"}>${link.amountLocked?"Pay "+esc(amountDisplay)+" securely":"Continue to secure payment"}</button></fieldset></form><div class="bankline">Federal Bank · Secure payment gateway</div></section>`;
  return shell(link.title,details+form);
}

function handoff(form:Extract<CheckoutResult,{ok:true}>,method:string) {
  if(form.form_action!==BANK_ACTION || !form.form_fields || !/^[A-F0-9]{128}$/.test(form.form_fields.hash||"")) return response(renderDedicatedQuickPay(null,false,"Secure payment response is unavailable."),503,method);
  const nonce=crypto.randomUUID().replace(/-/g,"");
  const entries=Object.entries(form.form_fields);
  if(entries.some(([k,v])=>!/^[a-z0-9_]+$/.test(k)||typeof v!=="string"||v.length>1000)) return response(renderDedicatedQuickPay(null,false,"Secure payment response is unavailable."),503,method);
  const inputs=entries.map(([k,v])=>`<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join("");
  const html=shell("Opening Federal Bank",`<section class="card"><p class="label">Secure handoff</p><h1>Opening Federal Bank</h1><p class="muted">Complete your payment on the official hosted payment page. No payment has been confirmed yet.</p><form id="bank-form" method="post" action="${BANK_ACTION}">${inputs}<button class="paybtn" type="submit">Continue to Federal Bank</button></form></section>`,nonce);
  return response(html,200,method,nonce);
}

export async function handleDedicatedQuickPay(request:Request,deps:DedicatedQuickPayDeps) {
  const url=new URL(request.url),method=request.method;
  const route=url.pathname.match(/^\/q\/(SVL-[A-Z0-9]{6})(\/checkout)?\/?$/);
  const code=route?.[1];
  if(!route || !code || !VALID_CODE.test(code)) return response(renderDedicatedQuickPay(null,false,undefined,true),404,method);
  const isCheckout=Boolean(route[2]);
  if(isCheckout?method!=="POST":!(["GET","HEAD"].includes(method))) return response(renderDedicatedQuickPay(null,false,"This request is not supported."),405,method);
  // Same-origin only. Never initiate checkout on a preview URL regardless of bindings.
  if(isCheckout && (request.headers.get("Origin")!==url.origin || url.origin!==PAY_ORIGIN || !deps.gatewayAvailable))
    return response(renderDedicatedQuickPay(null,false,"Online checkout is unavailable on this address."),403,method);
  if(isCheckout){
    try{if(!await deps.limit()) return response(renderDedicatedQuickPay(null,false,"Please wait before trying again."),429,method);}
    catch{return response(renderDedicatedQuickPay(null,false,"Secure payment is temporarily unavailable."),503,method);}
  }
  let found:FindResult;
  try{found=await deps.find(code);}catch{return response(renderDedicatedQuickPay(null,false,"Payment link is temporarily unavailable."),503,method);}
  if(!found.ok || !found.link || found.link.id!==code){
    const missing=found.error==="That payment link does not exist.";
    return response(renderDedicatedQuickPay(null,false,missing?undefined:"Payment link is temporarily unavailable.",missing),missing?404:503,method);
  }
  if(!isCheckout) return response(renderDedicatedQuickPay(found.link,deps.gatewayAvailable && url.origin===PAY_ORIGIN),200,method);
  if(found.link.status!=="active" || found.link.expired || (found.link.expiresAt && Date.parse(found.link.expiresAt)<=Date.now()))
    return response(renderDedicatedQuickPay(found.link,false,"This link is no longer accepting payments."),410,method);
  if(!request.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded") || Number(request.headers.get("Content-Length")||0)>8192)
    return response(renderDedicatedQuickPay(found.link,true,"Enter your payment details on this page."),400,method);
  let body:string;try{body=await request.text()}catch{return response(renderDedicatedQuickPay(found.link,true,"Invalid payment details."),400,method);}
  if(body.length>8192) return response(renderDedicatedQuickPay(found.link,true,"Invalid payment details."),400,method);
  const params=new URLSearchParams(body), keys=["amount","name","email","phone"];
  if(keys.some(k=>params.getAll(k).length!==1)) return response(renderDedicatedQuickPay(found.link,true,"Enter your payment details."),400,method);
  let result:CheckoutResult;
  try{result=await deps.checkout(code,Object.fromEntries(keys.map(k=>[k,params.get(k)!])));}catch{return response(renderDedicatedQuickPay(found.link,false,"Secure payment is temporarily unavailable."),503,method);}
  if(result.ok) return handoff(result,method);
  let current:PublicLink|null=null;try{const latest=await deps.find(code);if(latest.ok&&latest.link?.id===code)current=latest.link;}catch{/* fail closed */}
  return response(renderDedicatedQuickPay(current,Boolean(current)&&result.status===400,result.error),result.status,method);
}
