import type { PublicLink } from "./quickpay";
import { PAY_ORIGIN, GST_REGIONS } from "./quickpay-saved.ts";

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
:root{color-scheme:light;--paper:#faf8f4;--surface:#fff;--sunken:#f3f0ea;--ink:#1b1a17;--ink2:#5e5a51;--ink3:#716c62;--line:#e9e5dd;--line-strong:#d9d3c7;--brand:#b06e16;--brand-ink:#7a4a0c;--brand-wash:#f7ecdb;--ok:#266d45;--ok-wash:#e6f2ea;--bad:#a73626;--bad-wash:#f8e5e1}
*{box-sizing:border-box}html{background:var(--paper);-webkit-text-size-adjust:100%}body{margin:0;color:var(--ink);font:14px/1.5 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}
header{background:var(--surface);border-bottom:1px solid var(--line);padding:14px 24px}.top{max-width:1000px;margin:auto;display:flex;align-items:center;justify-content:space-between;gap:12px}.brand{display:flex;align-items:center;gap:10px;min-width:0}.brand img{width:40px;height:40px;object-fit:cover;border-radius:22%;flex:none}.brand strong{display:block;font-size:17px;line-height:1.25;letter-spacing:-.035em}.brand span{display:block;font-size:12px;color:var(--ink2);margin-top:3px}.seal{display:inline-flex;align-items:center;gap:6px;white-space:nowrap;font-size:12px;font-weight:650;color:var(--ok);background:var(--ok-wash);border:1px solid #cbded1;border-radius:99px;padding:7px 10px}.ico{width:16px;height:16px;flex:none;display:inline-block;vertical-align:middle;stroke:currentColor;stroke-width:1.7;fill:none;stroke-linecap:round;stroke-linejoin:round}
main{max-width:1000px;margin:40px auto 0;padding:0 24px 24px}.layout{display:grid;gap:16px;grid-template-columns:minmax(0,1fr);align-items:start}.card{min-width:0;background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:24px;box-shadow:0 1px 2px #1b1a1708}.ticket{overflow:hidden;padding:0}.tickethead{padding:23px 24px 20px}.label{display:flex;align-items:center;gap:6px;margin:0 0 10px;font-size:11px;line-height:1.4;letter-spacing:.075em;text-transform:uppercase;font-weight:700;color:var(--brand-ink)}h1{font-size:25px;line-height:1.19;letter-spacing:-.038em;margin:0 0 8px;overflow-wrap:anywhere}h2{font-size:21px;line-height:1.25;letter-spacing:-.025em;margin:0}.muted{color:var(--ink2);margin:6px 0 0;font-size:13px;overflow-wrap:anywhere}.amount{margin:0 14px;border:1px solid #e9d9bf;border-radius:12px;padding:18px;background:linear-gradient(145deg,#fcf8ef,#f7ecdb)}.amount small{display:block;font-size:11px;font-weight:650;letter-spacing:.055em;text-transform:uppercase;color:var(--brand-ink)}.value{color:var(--ink);font-size:clamp(36px,5vw,48px);font-weight:690;line-height:1.11;margin:5px 0 9px;letter-spacing:-.055em;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.amountline{display:flex;justify-content:space-between;align-items:end;gap:8px;flex-wrap:wrap}.currency{font-size:11px;font-weight:650;color:var(--ink2);padding-bottom:12px}.pill{display:inline-flex;align-items:center;gap:6px;font-size:11px;font-weight:650;border-radius:999px;padding:5px 9px;color:var(--brand-ink);background:#fff7e9;border:1px solid #e7d5b8}.pill:before{content:"";width:7px;height:7px;flex:none;border-radius:50%;background:var(--brand)}.pill.closed{background:var(--sunken);color:var(--ink2);border-color:var(--line-strong)}.pill.closed:before{background:var(--ink3)}.pill.paid{background:var(--ok-wash);color:var(--ok);border-color:#cbded1}.pill.paid:before{background:var(--ok)}
/* Holo-inspired gold foil: an ornamental finish, never an animated monetary value. */
.amount.foil{position:relative;isolation:isolate;overflow:hidden;border-color:#cda86b;background:linear-gradient(129deg,#fffcf2 0%,#f8e9ca 35%,#f3dcac 60%,#fff1d5 77%,#e9cc91 100%);box-shadow:inset 0 1px 0 #fffdf7,inset 0 0 0 2px #ffffff52,0 3px 9px #8b5b1412}
.amount.foil::before,.amount.foil::after{content:"";position:absolute;inset:0;pointer-events:none;border-radius:inherit;z-index:0}
.amount.foil::before{background:repeating-radial-gradient(ellipse at 100% -10%,transparent 0 7px,#a8752b29 7.5px 8.5px,transparent 9px 14px),repeating-linear-gradient(118deg,transparent 0 7px,#ffffff2e 7px 8px,transparent 8px 13px);mask-image:linear-gradient(105deg,transparent 23%,#0009 65%,#000 100%);opacity:.85}
.amount.foil::after{background:linear-gradient(112deg,transparent 28%,#fffdf827 39%,#fffdf7c7 49%,#ffffff40 54%,transparent 66%);transform:translateX(-115%);opacity:0}
.amount.foil>*{position:relative;z-index:1}
.amount.foil .pill{background:#fff8e8e6;border-color:#d5b681}
@keyframes qp-foil-sweep{0%{transform:translateX(-115%);opacity:0}12%{opacity:.9}82%{opacity:.8}100%{transform:translateX(115%);opacity:0}}
@keyframes qp-foil-frame{0%{box-shadow:inset 0 1px 0 #fffdf7,inset 0 0 0 2px #ffffff52,0 0 0 0 #d3a24e45}100%{box-shadow:inset 0 1px 0 #fffdf7,inset 0 0 0 2px #ffffff52,0 3px 9px #8b5b1412}}
@media(prefers-reduced-motion:no-preference){.amount.foil{animation:qp-foil-frame 900ms ease-out both}.amount.foil::after{animation:qp-foil-sweep 1200ms 100ms ease-in-out both}}
@media(prefers-reduced-motion:reduce){.amount.foil,.amount.foil::after{animation:none!important}.amount.foil::after{display:none}}
.perf{border-top:1px dashed var(--line-strong);margin:19px 0 0;position:relative}.perf:before,.perf:after{content:"";position:absolute;width:16px;height:16px;top:-9px;background:var(--paper);border:1px solid var(--line);border-radius:50%}.perf:before{left:-9px}.perf:after{right:-9px}.meta{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:15px;margin:0;padding:19px 24px 22px}.meta div{min-width:0}.meta dt{font-size:11px;color:var(--ink3);margin-bottom:3px}.meta dd{font-size:13px;font-weight:620;line-height:1.4;overflow-wrap:anywhere;margin:0}.meta dd[data-ref]{font:600 12px/1.4 ui-monospace,SFMono-Regular,Consolas,monospace;letter-spacing:-.02em}.notice{border-radius:10px;padding:12px 14px;background:var(--sunken);border:1px solid var(--line);margin-top:14px;font-size:13px}.notice.error{background:var(--bad-wash);border-color:#edcbc2;color:var(--bad)}.ticket>.notice{margin:0 14px 14px}
.steps{display:flex;align-items:center;gap:9px;flex-wrap:wrap;list-style:none;margin:0 0 23px;padding:0}.steps li{display:flex;align-items:center;gap:7px;color:var(--ink2);font-size:12px;line-height:1.3;font-weight:550}.steps li[aria-current]{color:var(--ink);font-weight:700}.stepnum{display:grid;place-items:center;width:23px;height:23px;flex:none;border-radius:50%;border:1px solid var(--line-strong);color:var(--ink2);background:var(--surface);font:650 11px/1 system-ui}.steps li[aria-current] .stepnum{background:var(--ink);border-color:var(--ink);color:white}.stepsep{flex:1;min-width:10px;border-top:1px solid var(--line-strong)}
.billing{border:1px solid var(--line);border-radius:10px;margin:0 0 15px;padding:12px 14px;background:var(--paper)}.billing summary{cursor:pointer;font-weight:650;outline-offset:4px}.billing .check{display:flex;align-items:center;gap:9px;margin:12px 0}.billing input[type=checkbox]{width:18px;min-height:18px;height:18px;flex:none;margin:0;accent-color:var(--brand)}.billing select,.billing textarea{display:block;width:100%;font:inherit;font-size:16px;background:var(--surface);color:var(--ink);border:1px solid var(--line-strong);border-radius:9px;padding:10px 12px;margin-top:6px;min-height:46px}.billing textarea{resize:vertical}.status-actions{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-top:18px}.status-actions .paybtn{width:auto;text-decoration:none}.status-actions a:not(.paybtn){padding:8px 0}fieldset{margin:19px 0 0;padding:0;border:0;min-width:0}label{display:block;font-size:13px;font-weight:650;margin:0 0 13px;min-width:0}input{display:block;width:100%;min-width:0;margin-top:6px;font:inherit;font-size:16px;font-weight:450;min-height:46px;border:1px solid var(--line-strong);padding:11px 12px;border-radius:9px;background:var(--paper);color:var(--ink);outline-offset:2px}input::placeholder{color:#787268}input:disabled{background:var(--sunken);color:var(--ink2)}.grid{display:grid;grid-template-columns:minmax(0,1fr);gap:0}.paybtn{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;border:1px solid var(--ink);border-radius:10px;background:var(--ink);color:#fff;font:inherit;font-size:15px;font-weight:700;min-height:48px;padding:12px;cursor:pointer;text-align:center}.paybtn:disabled{background:var(--sunken);color:var(--ink2);border-color:var(--line-strong);cursor:not-allowed}.paybtn .ico{margin-left:auto}.paybtn span{flex:1}.bankline{margin-top:14px;display:flex;align-items:center;justify-content:center;gap:6px;font-size:11px;font-weight:600;color:var(--ink2);text-align:center}.bankline .ico{color:var(--ok)}
.methods{display:flex;gap:5px;flex-wrap:wrap;margin-top:8px;justify-content:center}.methods span{border:1px solid var(--line);background:var(--paper);border-radius:5px;padding:3px 7px;font-size:10px;font-weight:600;color:var(--ink2)}.safe{display:flex;align-items:flex-start;gap:9px;border-top:1px solid var(--line);padding:15px 0 0;margin:22px 3px 0;font-size:12px;color:var(--ink2);line-height:1.55}.safe .ico{color:var(--ok);margin-top:2px}.safe strong{display:block;color:var(--ink);font-size:12px;margin-bottom:2px}footer{max-width:1000px;margin:auto;color:var(--ink2);font-size:12px;padding:0 24px 24px;display:flex;gap:12px;justify-content:space-between;flex-wrap:wrap}a{color:var(--brand-ink);text-underline-offset:3px}button,a,input{touch-action:manipulation}button:focus-visible,a:focus-visible,input:focus-visible{outline:2px solid var(--brand-ink);outline-offset:3px}#bank-form{margin-top:18px}
@media(min-width:700px){.layout:has(.ticket){grid-template-columns:minmax(0,.9fr) minmax(0,1.1fr)}.layout{gap:22px}.safe{max-width:780px}}@media(min-width:960px){.grid{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px}}@media(max-width:699px){header{padding:12px 16px}main{margin:16px auto 0;padding:0 16px 22px}.brand img{width:35px;height:35px}.seal{font-size:11px;padding:6px 8px}.card{padding:18px}.ticket{padding:0}.tickethead{padding:17px 18px 14px}.tickethead .muted{font-size:12px}.meta{padding:13px 18px 16px;gap:12px}.amount{padding:12px;margin:0 12px}.value{font-size:35px}.perf{margin-top:14px}h1{font-size:22px}.steps{margin-bottom:14px}fieldset{margin-top:15px}label{margin-bottom:11px}input{padding-block:10px}footer{padding:0 16px 24px}.safe{margin-top:18px}}
@media(max-width:359px){header{padding-inline:12px}.brand{gap:7px}.brand strong{font-size:15px}.brand span{font-size:10px}.seal{font-size:10px;gap:4px;padding:5px 7px}.seal .ico{width:13px;height:13px}main{padding-inline:12px}.card{padding:16px}.ticket{padding:0}.tickethead{padding:15px 16px 12px}.meta{padding:12px 16px 15px;gap:10px}.value{font-size:33px}.steps{gap:5px}.steps li{font-size:11px;gap:5px}}
`;

const shield='<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z"/><path d="m9 12 2 2 4-4"/></svg>';
const ticketIcon='<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8V5h18v3a4 4 0 0 0 0 8v3H3v-3a4 4 0 0 0 0-8Z"/><path d="M12 5v2m0 4v2m0 4v2"/></svg>';
const arrow='<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-7-7 7 7-7 7"/></svg>';
function steps(current:1|2){return `<ol class="steps" aria-label="Payment progress"><li${current===1?' aria-current="step"':''}><span class="stepnum">1</span>Payment details</li><li class="stepsep" aria-hidden="true"></li><li${current===2?' aria-current="step"':''}><span class="stepnum">2</span>Bank payment</li></ol>`;}


function shell(title:string,inside:string,nonce?:string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="same-origin"><title>${esc(title)} | ScholarVault Pay</title><link rel="icon" href="${BRAND_ICON}" type="image/png"><style>${CSS}</style></head><body><header><div class="top"><div class="brand"><img src="${BRAND_ICON}" width="42" height="42" alt=""><div><strong>ScholarVault</strong><span>Official payment portal</span></div></div><span class="seal">${shield}Secure checkout</span></div></header><main><div class="layout">${inside}</div><aside class="safe">${shield}<div><strong>Protect your payment</strong>ScholarVault will never ask for your card number, UPI PIN or OTP on this page. Enter payment credentials only on the official Federal Bank gateway.</div></aside></main><footer><span>ScholarVault · Official payment portal</span><span><a href="https://scholarvault.in">ScholarVault</a> · <a href="mailto:hello@scholarvault.in">Payment assistance</a></span></footer>${nonce?'<script nonce="'+esc(nonce)+'">document.getElementById("bank-form").submit();</script>':""}</body></html>`;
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
  const started=Boolean(link.checkoutStarted||link.bankState);
  const bankState=link.bankState==="confirmed"?"verification":link.bankState||"verification";
  const bankStatus={processing:"Payment processing",cancelled:"Checkout cancelled",failed:"Payment not completed",verification:"Payment status pending"}[bankState];
  const status=paid?"Payment recorded":state==="cancelled"?"Link cancelled":state==="expired"?"Link expired":started?bankStatus:active?"Awaiting payment":"Link unavailable";
  const amountOk=Number.isFinite(link.amount) && link.amount>=0;
  const amountDisplay=amountOk?money(link.amount):"Unavailable";
  const canPay=active && !started && available && amountOk && link.amount>=10 && link.amount<=100000 && Boolean(link.orderId);
  const showPayment=active && amountOk && link.amount>=10 && link.amount<=100000 && Boolean(link.orderId);
  const recipient=link.recipientName?`<div><dt>For</dt><dd>${esc(link.recipientName)}</dd></div>`:"";
  const date=paid?day(link.paidAt):day(link.expiresAt);
  const details=`<section class="card ticket" data-state="${state}"><div class="tickethead"><p class="label">${ticketIcon}Official payment link</p><h1>${esc(link.title)}</h1>${link.description?`<p class="muted">${esc(link.description)}</p>`:""}</div><div class="amount${active&&link.amountLocked&&amountOk?" foil":""}"><small>${paid?"Amount recorded":link.amountLocked?"Total payable · Fixed amount":"Suggested amount"}</small><div class="amountline"><div class="value" data-amount="${amountOk?esc(link.amount):""}">${esc(amountDisplay)}</div>${amountOk?'<span class="currency">INR</span>':""}</div><span class="pill ${paid?"paid":active?"":"closed"}">${status}</span></div><div class="perf" aria-hidden="true"></div><dl class="meta"><div><dt>Payment reference</dt><dd data-ref>${esc(link.id)}</dd></div>${recipient}${date?`<div><dt>${paid?"Recorded":"Expires"} (IST)</dt><dd>${esc(date)}</dd></div>`:""}${paid&&link.utr?`<div><dt>Bank reference</dt><dd>${esc(link.utr)}</dd></div>`:""}</dl>${error?`<div class="notice error" role="alert">${esc(error)}</div>`:""}</section>`;
  if(started&&!paid) {
    const information={processing:"Your bank is still processing this payment. Check its status before making another payment.",cancelled:"The bank reported that checkout was cancelled. If your account was debited, contact us with the payment reference.",failed:"The bank reported that this payment did not complete. Verify its status before requesting a replacement link.",verification:"No successful payment has been confirmed. Do not make another payment until the status is verified."}[bankState];
    return shell(link.title,details+`<section class="card" data-bank-state="${bankState}"><h2>${bankStatus}</h2><p class="muted">${information}</p><div class="notice">A new checkout is disabled to protect against duplicate payments.</div><div class="status-actions"><a class="paybtn" href="/q/${esc(link.id)}">Check status</a><a href="mailto:hello@scholarvault.in">Contact payment support</a></div></section>`);
  }
  if(!active) return shell(link.title,details+`<section class="card"><h2>${paid?"This payment is recorded":state==="cancelled"?"This payment link was cancelled":state==="expired"?"This payment link has expired":"This payment link is unavailable"}</h2><p class="muted">${paid?"No additional payment can be made through this link. Keep this page for your records. Your payment receipt or eligible invoice will be sent to the email supplied during payment. Contact payment assistance if you do not receive it.":"No new payment can be made through this link. Ask the organizer for a replacement."}</p></section>`);
  if(!showPayment) return shell(link.title,details+`<section class="card"><h2>Online payment unavailable</h2><p class="muted">Ask the organizer to check this link before you pay.</p></section>`);
  const taxEligible=link.invoicePolicy?.mode==="tax_invoice_inclusive";
  const billing=`<details class="billing"><summary>Billing details / GSTIN (optional)</summary><p class="muted">${taxEligible?"Supply your billing details if you require a tax invoice. The amount does not change.":"Add billing details for your records. Tax invoices are issued only when applicable."}</p><label class="check"><input type="checkbox" name="requestedInvoice" value="true">Save billing details / request invoice</label><label>Billing name or organization<input name="billingName" maxlength="150" autocomplete="organization"></label><label>Billing address<textarea name="billingAddress" maxlength="500" autocomplete="street-address" rows="3"></textarea></label><label>State or union territory (place of supply)<select name="placeOfSupplyCode"><option value="">Select a state or territory</option>${Object.entries(GST_REGIONS).map(([code,name])=>`<option value="${esc(code)}">${esc(name)}</option>`).join("")}</select></label><label>GSTIN (if applicable)<input name="gstin" maxlength="15" autocapitalize="characters" spellcheck="false" placeholder="15-character GSTIN"></label></details>`;
  const form=`<section class="card payment">${steps(1)}<h2>Payment details</h2><p class="muted">Next, complete payment securely with Federal Bank.</p>${!canPay?`<div class="notice">Online checkout is disabled here. No payment can be initiated.</div>`:""}<form method="post" action="/q/${esc(link.id)}/checkout" autocomplete="on"><fieldset ${canPay?"":"disabled"}>${link.amountLocked?`<input type="hidden" name="amount" value="${esc(link.amount.toFixed(2))}">`:`<label>Amount (INR)<input name="amount" type="number" min="10" max="100000" step="0.01" value="${esc(link.amount.toFixed(2))}" required></label>`}<label>Full name<input name="name" autocomplete="name" maxlength="100" value="${esc(link.recipientName??"")}" required></label><div class="grid"><label>Email address<input name="email" type="email" autocomplete="email" maxlength="100" required></label><label>Indian mobile number<input name="phone" inputmode="tel" autocomplete="tel" maxlength="16" placeholder="10 digits" required></label></div>${billing}<button class="paybtn" type="submit" ${canPay?"":"disabled"}><span>${link.amountLocked?"Pay "+esc(amountDisplay)+" securely":"Continue to secure payment"}</span>${arrow}</button></fieldset></form><div class="bankline">${shield}Federal Bank · Secure payment gateway</div><div class="methods" aria-label="Accepted payment methods"><span>UPI</span><span>Cards</span><span>Net banking</span></div></section>`;
  return shell(link.title,details+form);
}

function handoff(form:Extract<CheckoutResult,{ok:true}>,method:string) {
  if(form.form_action!==BANK_ACTION || !form.form_fields || !/^[A-F0-9]{128}$/.test(form.form_fields.hash||"")) return response(renderDedicatedQuickPay(null,false,"Secure payment response is unavailable."),503,method);
  const nonce=crypto.randomUUID().replace(/-/g,"");
  const entries=Object.entries(form.form_fields);
  if(entries.some(([k,v])=>!/^[a-z0-9_]+$/.test(k)||typeof v!=="string"||v.length>1000)) return response(renderDedicatedQuickPay(null,false,"Secure payment response is unavailable."),503,method);
  const inputs=entries.map(([k,v])=>`<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join("");
  const html=shell("Opening Federal Bank",`<section class="card">${steps(2)}<p class="label">${shield}Secure handoff</p><h1>Opening Federal Bank</h1><p class="muted">Complete your payment on the official hosted payment page. No payment has been confirmed yet.</p><form id="bank-form" method="post" action="${BANK_ACTION}">${inputs}<button class="paybtn" type="submit">Continue to Federal Bank</button></form></section>`,nonce);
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
  if(found.link.checkoutStarted||found.link.bankState) return response(renderDedicatedQuickPay(found.link,false,"A checkout already exists. Check its status."),409,method);
  if(!request.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded") || Number(request.headers.get("Content-Length")||0)>8192)
    return response(renderDedicatedQuickPay(found.link,true,"Enter your payment details on this page."),400,method);
  let body:string;try{body=await request.text()}catch{return response(renderDedicatedQuickPay(found.link,true,"Invalid payment details."),400,method);}
  if(body.length>8192) return response(renderDedicatedQuickPay(found.link,true,"Invalid payment details."),400,method);
  const params=new URLSearchParams(body), keys=["amount","name","email","phone"], optional=["requestedInvoice","billingName","billingAddress","gstin","placeOfSupplyCode"];
  if(keys.some(k=>params.getAll(k).length!==1)||optional.some(k=>params.getAll(k).length>1)) return response(renderDedicatedQuickPay(found.link,true,"Enter your payment details."),400,method);
  let result:CheckoutResult;
  try{result=await deps.checkout(code,Object.fromEntries([...keys,...optional].filter(k=>params.has(k)).map(k=>[k,params.get(k)!])));}catch{return response(renderDedicatedQuickPay(found.link,false,"Secure payment is temporarily unavailable."),503,method);}
  if(result.ok) return handoff(result,method);
  let current:PublicLink|null=null;try{const latest=await deps.find(code);if(latest.ok&&latest.link?.id===code)current=latest.link;}catch{/* fail closed */}
  return response(renderDedicatedQuickPay(current,Boolean(current)&&result.status===400,result.error),result.status,method);
}
