import {guestAccessToken,clearGuestAccessToken} from "./guest-access-token";
import {ContactChoice,emptyChoice} from "./ContactChoice";
import {normalizeContact} from "@/lib/abstractContact";
import {CountryField,InstitutionField} from "@/app/public/fields";
import type { ComboboxOption } from "@/components/hairline/combobox";
import { RegistrationBillingCountry } from "./RegistrationBillingCountry";
import { useLocalRegistrationPrice, formatLocalQuote } from "./use-local-registration-price";
import { billingForCountry, ledgerForBilling, initialBillingCountry } from "./registration-billing-country";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useParams } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, CheckCircle2, Mail, ShieldCheck, Ticket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePublicConference, OfficialForm } from "./real-edition";
import { canMeasurePurchase, emitVerifiedPurchase, rememberAnalyticsCheckout, trackCompleted } from "@/lib/analytics";
import { verifyAndDeliver } from "@/lib/purchase-delivery";
import { AbstractContentInput, useAbstractContent, abstractContentProblem } from "./AbstractContentInput";

type GuestOptions={enabled:boolean;open:{abstracts:boolean;registration:boolean};abstractWords:{min:number;max:number}|null;website:string|null};
const field="w-full min-w-0 rounded-xl border border-line bg-paper px-3 py-2.5 text-base text-ink outline-none focus:border-brand sm:text-sm";
function Field({label,children,hint}:{label:string;children:ReactNode;hint?:string}){return <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium text-ink">{label}{children}{hint&&<span className="text-xs font-normal text-ink-3">{hint}</span>}</label>;}
function Card({children,title,description}:{children:ReactNode;title:string;description:string}){return <main className="mx-auto w-full max-w-xl px-4 py-6 sm:py-10"><div className="rounded-2xl border border-line bg-surface p-4 sm:p-6"><p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-brand"><ShieldCheck className="size-4"/>Hosted securely on ScholarVault</p><h1 className="text-xl font-semibold text-ink">{title}</h1><p className="mt-1 text-sm leading-relaxed text-ink-3">{description}</p><div className="mt-5">{children}</div></div></main>}
function fallback(website:string|null,kind:"submit"|"register"){return website?`${website.replace(/\/$/,"")}/${kind==="submit"?"submit-paper":"register"}`:null;}
function OfficialLink({website,kind}:{website:string|null;kind:"submit"|"register"}){const url=fallback(website,kind);return url?<a href={url} className="flex items-center justify-center gap-1 text-xs font-medium text-ink-3 underline-offset-4 hover:underline">Use the official conference form <ArrowUpRight className="size-3.5"/></a>:null;}
function useSlug(){return (useParams({strict:false}) as {slug?:string}).slug??"";}
async function call(path:string,init?:RequestInit){const r=await fetch(path,{...init,credentials:"same-origin"});const j=await r.json().catch(()=>({}));if(!r.ok||j.ok===false)throw new Error(typeof j.error==="string"?j.error:"Could not complete the request. Try again.");return j;}
function endpoint(slug:string,suffix:string){return `/api/conferences/${encodeURIComponent(slug)}/guest/${suffix}`;}
function options(slug:string){return {queryKey:["guest-options",slug],queryFn:()=>call(endpoint(slug,"options")) as Promise<GuestOptions>,enabled:!!slug,retry:false};}
export function NativeGuestFlow({kind}:{kind:"submit"|"register"}){
 const slug=useSlug(),opts=useQuery(options(slug)),conf=usePublicConference(slug);
 if(opts.isLoading||conf.isLoading)return <Card title="Opening your form" description="Checking the conference's submission and registration settings."><p role="status" className="text-sm text-ink-3">One moment…</p></Card>;
 if(!opts.data?.enabled||!conf.data)return <OfficialForm kind={kind}/>;
 if(kind==="submit"&&!opts.data.open.abstracts||kind==="register"&&!opts.data.open.registration)return <OfficialForm kind={kind}/>;
 const reference = kind === "register" ? new URLSearchParams(location.search).get("paper") : null;
 return kind==="submit"?<GuestAbstract slug={slug} config={opts.data} conference={conf.data}/>:reference?<VerifiedPresenterRegistration slug={slug} reference={reference} config={opts.data} conference={conf.data}/>:<GuestRegistration slug={slug} config={opts.data} conference={conf.data}/>;
}
function VerifiedPresenterRegistration({slug,reference,config,conference}:{slug:string;reference:string;config:GuestOptions;conference:Conference}) {
 const q=useQuery({queryKey:["guest-presenter-access",slug,reference],retry:false,queryFn:()=>call(endpoint(slug,`submissions/${encodeURIComponent(reference)}`),{cache:"no-store"})});
 if(q.isLoading)return <Card title="Presenter registration" description="Checking your author access."><p role="status" className="text-sm text-ink-3">One moment…</p></Card>;
 if(q.data?.data?.decision_status==="accepted"&&q.data?.data?.email_verification_status==="verified")return <GuestRegistration slug={slug} config={config} conference={conference}/>;
 return <Card title="Verify your author access" description="Presenter registration is available only to an authorized author of an accepted submission.">
  <p className="text-sm leading-relaxed text-ink-2">Open the secure submission link sent to your corresponding email address, then choose Register as presenter. If you no longer have that link, open the author desk to recover access.</p>
  <div className="mt-4 flex flex-wrap gap-2">
   <Button render={<a href={`/conference/${encodeURIComponent(slug)}/submission/${encodeURIComponent(reference)}?author=1`}/>}><Mail className="size-4" /> Open author access</Button>
   <Button variant="outline" render={<a href={`/p/${encodeURIComponent(reference)}`}/>}>Back to paper record</Button>
  </div>
 </Card>;
}
type Conference=NonNullable<ReturnType<typeof usePublicConference>["data"]>;
function GuestAbstract({slug,config,conference}:{slug:string;config:GuestOptions;conference:Conference}){
 const [attemptId]=useState(()=>crypto.randomUUID()),[text,setText]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[reference,setReference]=useState("");
 const [country,setCountry]=useState<ComboboxOption|null>(null),[institution,setInstitution]=useState<ComboboxOption|null>(null),[contact,setContact]=useState(emptyChoice);
 const limits=config.abstractWords;
 const content=useAbstractContent(text,setText);
 async function submit(ev:FormEvent<HTMLFormElement>){
  ev.preventDefault();setError("");
  const form=new FormData(ev.currentTarget);
  const title=String(form.get("title")??"").trim();
  if(title.length<5||title.length>500){setError("Enter a separate paper title of 5 to 500 characters.");return;}
  const problem=abstractContentProblem(content,text,limits);
  if(problem){setError(problem);return;}
  const normalized=(v:string)=>v.trim().replace(/\s+/gu," ").toLowerCase();
  if(normalized(title)===normalized(text)){setError("The paper title and abstract must be different.");return;}
  form.set("country",country?.label||"");form.set("institution",institution?.label||"");
  try{const c=normalizeContact(contact.method,contact.raw,contact.code);if(c){form.set("contact_method",c.method);form.set("contact_value",c.value)}}catch(e){setError((e as Error).message);return}
  form.set("title",title);
  form.set("abstract",text.trim());
  form.set("attempt_id",attemptId);
  form.delete("paper");
  if(content.mode==="upload"&&content.file)form.set("paper",content.file);
  setBusy(true);
  try{const j=await call(endpoint(slug,"submissions"),{method:"POST",body:form});setReference(j.data.reference);}
  catch(e){setError((e as Error).message);}
  finally{setBusy(false);}
 }
 if(reference)return <Card title="Check your email" description="Your abstract was received. Confirm your email address using the link to complete your submission."><div className="rounded-xl border border-line bg-paper p-4"><Mail className="mb-2 size-6 text-brand"/><p className="text-xs text-ink-3">Submission reference</p><p className="text-lg font-semibold text-ink">{reference}</p><p className="mt-2 text-sm text-ink-3">If the message has not arrived, check your spam folder. The verification link expires after seven days.</p></div></Card>;
 return <Card title="Submit your abstract" description={`${conference.name} · No ScholarVault account is required. Your email will be verified after submitting.`}>
 <form className="flex flex-col gap-4" onSubmit={submit}>
 <div className="grid gap-3 sm:grid-cols-2"><Field label="Full name"><input name="author_name" required maxLength={150} className={field} autoComplete="name"/></Field><Field label="Email"><input name="author_email" type="email" required maxLength={254} className={field} autoComplete="email"/></Field><Field label="Institution"><InstitutionField value={institution} onChange={setInstitution}/></Field><Field label="Country"><CountryField value={country} onChange={setCountry}/></Field></div>
 <ContactChoice country={country?.value} value={contact} onChange={setContact}/>
 <Field label="Conference track"><select name="track_id" required defaultValue="" className={field}><option value="" disabled>Select a track</option>{conference.tracks.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
 <Field label="Abstract title"><input name="title" minLength={5} maxLength={500} required className={field}/></Field>
 <AbstractContentInput state={content} text={text} setText={setText} limits={limits} allowVault={false}/>
 <Field label="Keywords" hint="3–8 keywords, separated by commas."><input name="keywords" required maxLength={500} className={field}/></Field>
 <Field label="Co-authors (optional)"><textarea name="coauthors" rows={2} maxLength={3000} className={field}/></Field>

 <label className="flex items-start gap-2 text-sm text-ink-2"><input type="checkbox" name="student_grant" value="yes" className="mt-1"/>Apply for a student grant, if eligible.</label>
 <label className="flex items-start gap-2 text-sm text-ink-2"><input type="checkbox" name="ethics_confirmed" value="true" required className="mt-1"/>All authors agreed to submit this original work and it follows the conference's ethics policy.</label>
 {error&&<p role="alert" className="rounded-xl bg-bad-wash p-3 text-sm text-bad">{error}</p>}
 <Button type="submit" disabled={busy||content.busy}>{busy?"Submitting…":"Submit abstract"}</Button>
 <OfficialLink website={config.website} kind="submit"/>
 </form></Card>;
}
function GuestRegistration({slug,config,conference}:{slug:string;config:GuestOptions;conference:Conference}){
 const query=new URLSearchParams(location.search);
 const [attemptId]=useState(()=>crypto.randomUUID()),[billingCountry,setBillingCountry]=useState<ComboboxOption|null>(initialBillingCountry),[category,setCategory]=useState(""),[provider,setProvider]=useState("online"),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [preferUsd,setPreferUsd]=useState(false);
 const currency=billingForCountry(billingCountry?.value,preferUsd),ledger=ledgerForBilling(currency),fees=billingCountry?conference.fees.filter(f=>f.currency.toUpperCase()===ledger&&!(currency==="MYR"&&/(?:student|(?:^|[^a-z])scholar(?:[^a-z]|$))/i.test(f.name))):[],fee=fees.find(f=>f.id===category);
 const localPrice=useLocalRegistrationPrice(slug,currency);
 const quote=fee?localPrice.quote(fee.id,fee.amount):undefined;
 async function submit(ev:FormEvent<HTMLFormElement>){ev.preventDefault();setError("");setBusy(true);try{if(!billingCountry)throw new Error("Choose your billing country.");const data=Object.fromEntries(new FormData(ev.currentTarget));if(currency==="INR"&&provider!=="bank_transfer"&&!/^(?:91)?[6-9]\d{9}$/.test(String(data.phone??"").replace(/\D/g,"")))throw new Error("Enter a valid 10-digit Indian mobile number (with optional +91) for online INR payment.");const j=await call(endpoint(slug,"registrations"),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...data,country:billingCountry.label,billing_country:billingCountry.value,attempt_id:attemptId,category_id:category,currency,payment_method:provider==="bank_transfer"?"bank_transfer":currency==="INR"?"federal_omniware":"dodo"})});location.assign(j.data.returnPath);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <Card title="Register as a guest" description={`${conference.name} · Choose an available pass and complete the payment securely. No account needed.`}>
 <form className="flex flex-col gap-4" onSubmit={submit}>
 <RegistrationBillingCountry value={billingCountry} preferUsd={preferUsd} onCurrencyChange={setPreferUsd} onChange={next=>{if(ledgerForBilling(billingForCountry(next?.value))!==ledger||!next)setCategory("");setBillingCountry(next);setPreferUsd(false);setProvider("online");setError("");}}/>
 {currency==="MYR"&&<p className="text-xs text-ink-2">Choose USD for student registration. Ringgit checkout is temporarily unavailable for this pass.</p>}
 <Field label="Registration pass"><select value={category} onChange={e=>setCategory(e.target.value)} className={field} required><option value="" disabled>Choose your pass</option>{fees.map(f=><option key={f.id} value={f.id}>{f.name} · {(() => {const q=localPrice.quote(f.id,f.amount);return q?`≈ ${formatLocalQuote(q)}`:new Intl.NumberFormat("en",{style:"currency",currency:ledger}).format(f.amount)+(currency==="MYR"?" USD base":"");})()}</option>)}</select></Field>
 {billingCountry&&!fees.length&&<p className="text-xs text-ink-3">No passes are available for this payment route. Use the official conference form or contact the organizer.</p>}
 <div className="grid gap-3 sm:grid-cols-2"><Field label="Full name"><input className={field} name="name" required autoComplete="name"/></Field><Field label="Email"><input className={field} type="email" name="email" required autoComplete="email"/></Field><Field label="Phone" hint={currency==="INR"&&provider!=="bank_transfer"?"10-digit Indian mobile number, optional +91.":undefined}><input className={field} name="phone" type="tel" required autoComplete="tel" inputMode="tel"/></Field><Field label="City"><input className={field} name="city"/></Field><Field label="Institution"><input className={field} name="institution"/></Field></div>
 <Field label="Accepted abstract reference" hint="Required for presenter passes. Confirm your submission email before using this reference."><input className={field} name="submission_reference" defaultValue={query.get("paper")||""}/></Field>
 <Field label="Grant code (optional)" hint="An eligible verified accepted abstract is needed for a grant code."><input className={field} name="coupon_code"/></Field>
 <Field label="Payment method"><select className={field} value={provider} onChange={e=>setProvider(e.target.value)}><option value="online">{currency==="INR"?"Federal Bank · UPI, cards, net banking":"Dodo · International cards"}</option>{currency==="INR"&&<option value="bank_transfer">Already made a bank transfer</option>}</select></Field>
 {provider==="bank_transfer"&&<><p className="text-xs text-ink-3">Only choose this if you have paid using the conference's official bank instructions. Your transfer is verified by the organizers.</p><Field label="Transfer reference / UTR"><input className={field} required name="utr_number"/></Field><Field label="Bank name"><input className={field} required name="bank_name"/></Field></>}
 {fee&&<div className="rounded-xl border border-line bg-paper p-3 text-sm text-ink"><div className="flex justify-between gap-2"><span>{currency==="MYR"?"USD base fee":"Listed price"}</span><strong>{new Intl.NumberFormat("en",{style:"currency",currency:ledger}).format(fee.amount)}</strong></div>{quote&&<div className="mt-2 flex justify-between gap-2 border-t border-line pt-2"><span>Estimated MYR total</span><strong>{formatLocalQuote(quote)}</strong></div>}{currency==="MYR"&&<p className="mt-1 text-xs text-ink-3">{localPrice.loading?"Checking ringgit prices…":quote?"Before any grant. Confirm the final amount at Dodo checkout.":"Ringgit estimate unavailable. Dodo confirms the final MYR total before you pay."}</p>}</div>}
 {error&&<p role="alert" className="rounded-xl bg-bad-wash p-3 text-sm text-bad">{error}</p>}
 <Button type="submit" disabled={busy||!fee||!billingCountry}>{busy?"Preparing registration…":<><Ticket className="size-4"/>Continue to registration</>}</Button><OfficialLink website={config.website} kind="register"/>
 </form></Card>;
}
export function NativeGuestAccess(){
 const slug=useSlug(),[busy,setBusy]=useState(false),[error,setError]=useState(""),[token]=useState(()=>guestAccessToken());
 async function confirm(){setBusy(true);setError("");try{const j=await call(endpoint(slug,"access/confirm"),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token}),referrerPolicy:"no-referrer"});clearGuestAccessToken();location.replace(`/c/${encodeURIComponent(slug)}/guest/submission/${encodeURIComponent(j.data.reference)}`);}catch(e){setError((e as Error).message);setBusy(false);}}
 return <Card title="Confirm your email" description="Verify your submission and open your private tracking page.">{!token&&<p role="alert" className="mb-3 text-sm text-ink-3">Open the complete verification link from your latest email.</p>}<Button disabled={busy||!token} onClick={confirm}>{busy?"Verifying…":"Verify and view submission"}</Button>{error&&<p role="alert" className="mt-3 text-sm text-bad">{error}</p>}</Card>;
}
function RequestTracker({slug,reference}:{slug:string;reference:string}){
 const [state,set]=useState<"ready"|"working"|"sent"|"failed">("ready");
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const email=new FormData(event.currentTarget).get("email");
  set("working");
  try{
   await call(endpoint(slug,"submissions/"+encodeURIComponent(reference)),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email})});
   set("sent");
  }catch{set("failed")}
 }
 if(state==="sent")return <p role="status">If the address matches the corresponding author, a private link will arrive by email. Check your inbox and spam folder.</p>;
 return <form onSubmit={submit} className="space-y-3">
  <label className="block text-sm">Corresponding author’s email<input required type="email" name="email" autoComplete="email" maxLength={254} className={field+" mt-2"}/></label>
  <p className="text-xs text-ink-2">Open your submission and editorial status with a private link. New verification links last seven days. Returning access links last 24 hours.</p>
  {state==="failed"&&<p role="alert">The link could not be requested. Please try again later.</p>}
  <Button type="submit" disabled={state==="working"}><Mail className="size-4"/>{state==="working"?"Requesting…":"Email a private link"}</Button>
  <a className="block text-sm underline" href={"/p/"+encodeURIComponent(reference)}>View public paper record</a>
 </form>
}
type GuestVersion={version_number:number;version_type:string;original_filename:string;file_size:number;created_at:string};
type GuestRecord={linkedReference?:string;id:string;title:string;abstract?:string;decision_status:string;screening_status:string;email_verification_status:string;revision_due_at?:string;revisionAllowed:boolean;latestVersion:number;revisionFeedback?:string;versions:GuestVersion[]};
function GuestRevisionForm({slug,reference,version,onReceived}:{slug:string;reference:string;version:number;onReceived:(version:number)=>void}){
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 async function submit(ev:FormEvent<HTMLFormElement>){
  ev.preventDefault();setError("");
  const form=new FormData(ev.currentTarget),file=form.get("paper");
  if(!(file instanceof File)||!file.size||file.size>20*1024*1024||!/\.pdf$/i.test(file.name)){setError("Attach a PDF up to 20 MB.");return;}
  if(String(form.get("response")||"").trim().length<20){setError("Add at least 20 characters explaining your changes.");return;}
  form.set("expected_version",String(version));setBusy(true);
  try{
   const j=await call(endpoint(slug,`submissions/${encodeURIComponent(reference)}/revision`),{method:"POST",body:form});
   onReceived(j.data.version);
  }catch(e){setError((e as Error).message);}
  finally{setBusy(false);}
 }
 return <form onSubmit={submit} className="space-y-4 rounded-xl border border-line bg-paper p-4">
  <h2 className="font-semibold">Send your revision</h2>
  <p className="text-sm text-ink-3">Upload your revised PDF and response. Your paper reference and earlier versions stay the same.</p>
  <Field label="Revised PDF" hint="PDF · up to 20 MB"><input name="paper" type="file" accept=".pdf,application/pdf" required className={field}/></Field>
  <Field label="Point-by-point response" hint="Explain how you addressed the committee's comments."><textarea name="response" minLength={20} maxLength={10000} rows={5} required className={field}/></Field>
  {error&&<p role="alert" className="text-sm text-bad">{error}</p>}
  <Button type="submit" disabled={busy||version<1}>{busy?"Sending your revision…":"Upload revised paper"}</Button>
 </form>;
}
export function NativeGuestSubmissionRecord(){
 const slug=useSlug(),{reference}=useParams({strict:false}) as {reference:string};
 const [received,setReceived]=useState<number|null>(null);
 const q=useQuery({queryKey:["guest-submission-record",slug,reference],queryFn:()=>call(endpoint(slug,`submissions/${encodeURIComponent(reference)}`),{cache:"no-store"}),retry:false}),d=q.data?.data as GuestRecord|undefined;
 useEffect(()=>{if(d?.email_verification_status==="verified")void trackCompleted("abstract_submission_completed",reference);},[d?.email_verification_status,reference]);
 const asking=d?.screening_status==="revision_required"||d?.decision_status==="minor_revision"||d?.decision_status==="major_revision";
 const status=asking?"Changes requested":d?.decision_status==="pending"?"Awaiting review":d?.decision_status==="accepted"?"Accepted for presentation":d?.decision_status==="rejected"?"Not accepted":d?.decision_status;
 return <Card title="Your abstract submission" description={reference}><div className="space-y-3">
  {q.isLoading?<p role="status">Opening your submission.</p>:d?<><p className="flex items-center gap-2 text-sm text-ok"><CheckCircle2 className="size-5"/>Email verified</p><p className="font-semibold text-ink">{d.title}</p>
  {d.abstract&&<details><summary className="cursor-pointer text-sm font-medium">Submitted abstract</summary><p className="mt-2 whitespace-pre-wrap break-words text-sm">{d.abstract}</p></details>}
  <p className="text-sm text-ink-3">Status: {d.linkedReference?"Linked as co-author":status}</p>
  {d.linkedReference&&<div className="rounded-xl border border-line bg-paper p-3 text-sm space-y-2"><p>Your submission is retained and linked to accepted paper {d.linkedReference}. You are listed as co-author; a separate presenter registration is not required. If you wish to attend, select the co-author pass on the registration page.</p><Button variant="outline" render={<a href={`/c/${encodeURIComponent(slug)}/register`}/>}>Separate optional co-author registration</Button><Button variant="outline" render={<a href={`/api/conferences/${encodeURIComponent(slug)}/submissions/${encodeURIComponent(reference)}/acceptance-letter`}/>}>Download your acceptance letter</Button></div>}
  {received!==null&&<p role="status" className="rounded-xl bg-ok-wash p-3 text-sm text-ok">Revision v{received} received under {reference}. Your earlier versions are retained.</p>}
  {asking&&d.revision_due_at&&<p className="text-sm">Revision due {new Date(d.revision_due_at).toLocaleDateString()}</p>}
  {asking&&d.revisionFeedback&&<blockquote className="whitespace-pre-wrap rounded-xl border-l-2 border-warn bg-warn-wash/40 p-3 text-sm text-ink">{d.revisionFeedback}</blockquote>}
  {d.revisionAllowed&&received!==d.latestVersion+1&&<GuestRevisionForm key={d.latestVersion} slug={slug} reference={reference} version={d.latestVersion} onReceived={v=>{setReceived(v);void q.refetch();}}/>}
  {asking&&!d.revisionAllowed&&<p className="text-sm text-ink-3">Online revision is unavailable. If the deadline or access has expired, please contact the organizer.</p>}
  {!!d.versions?.length&&<details><summary className="cursor-pointer text-sm font-medium">Manuscript versions ({d.versions.length})</summary>
  <ul className="mt-2 space-y-2">{d.versions.map(v=><li key={v.version_number} className="rounded-lg border border-line p-2 text-sm"><strong>v{v.version_number}</strong> · {v.version_type==="original"?"Original":"Revision"}<span className="block break-words text-xs text-ink-3">{v.original_filename} · {new Date(v.created_at).toLocaleDateString()}</span></li>)}</ul></details>}
  {d.decision_status==="accepted"&&<div className="flex flex-wrap gap-2"><Button render={<a href={`/c/${encodeURIComponent(slug)}/register?paper=${encodeURIComponent(reference)}`}/>}>Register as presenter</Button><Button variant="outline" render={<a href={`/api/conferences/${encodeURIComponent(slug)}/submissions/${encodeURIComponent(reference)}/acceptance-letter`}/>}>Download acceptance letter</Button></div>}
  </>:<RequestTracker slug={slug} reference={reference}/>}
 </div></Card>;
}
export function NativeGuestRegistrationRecord(){
 const slug=useSlug(),{reference}=useParams({strict:false}) as {reference:string},[busy,setBusy]=useState(false),[error,setError]=useState(""),q=useQuery({queryKey:["guest-registration",slug,reference],queryFn:()=>call(endpoint(slug,`registrations/${encodeURIComponent(reference)}`)),retry:false}),d=q.data?.data;
 async function reminder(enabled:boolean){setBusy(true);setError("");try{
   await call(endpoint(slug,`registrations/${encodeURIComponent(reference)}`),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:enabled?"recovery_opt_in":"recovery_opt_out"})});
   await q.refetch();
 }catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function checkout(){setBusy(true);setError("");try{const j=await call(endpoint(slug,`registrations/${encodeURIComponent(reference)}`),{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});if(j.data.url){rememberAnalyticsCheckout(j.data.sessionId);location.assign(j.data.url);}else await q.refetch();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 useEffect(()=>{if(d?.reference===reference)void trackCompleted("registration_created",reference);},[d?.reference,reference]);
 useEffect(()=>{
  if(d?.status!=="paid"||!canMeasurePurchase())return;
  const ctrl=new AbortController();
  try{void verifyAndDeliver({session:sessionStorage,persistent:localStorage,canMeasure:canMeasurePurchase,emit:emitVerifiedPurchase,async verify(sessionId,signal){if(!canMeasurePurchase())return null;const r=await fetch(endpoint(slug,`registrations/${encodeURIComponent(reference)}`),{method:"POST",signal,cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"analytics_receipt",sessionId})});return r.ok?(await r.json()).receipt??null:null;}},ctrl.signal).catch(()=>undefined);}catch{/* optional measurement */}
  return()=>ctrl.abort();
 },[d?.status,slug,reference]);
 return <Card title="Your registration" description={reference}>{d?<div className="space-y-3"><p className="text-lg font-semibold text-ink">{new Intl.NumberFormat("en",{style:"currency",currency:d.currency}).format(d.amount)}</p><p className="text-sm text-ink-3">{d.status==="paid"||d.status==="waived"?"Registration confirmed":d.transferStatus?"Bank transfer awaiting verification":"Awaiting payment"}</p>{d.status==="awaiting_payment"&&d.recoveryAbandoned&&<p className="rounded-xl border border-line bg-paper p-3 text-sm text-ink-3">Your earlier checkout expired without a payment. If registration is still open, you can review the price and start a new checkout.</p>}
 {d.status==="awaiting_payment"&&(d.recoveryEmailAvailable||d.recoveryOptedIn)&&<label className="flex items-start gap-2 rounded-xl border border-line bg-paper p-3 text-sm text-ink-2"><input className="mt-1" type="checkbox" checked={!!d.recoveryOptedIn} disabled={busy} onChange={e=>void reminder(e.target.checked)}/><span>Email me one optional reminder if this checkout expires unpaid. You can turn this off at any time here.</span></label>}
 {d.status!=="paid"&&d.status!=="waived"&&!d.transferStatus&&<Button disabled={busy} onClick={checkout}>{busy?"Opening secure checkout…":d.billingCurrency==="MYR"?"Continue to MYR checkout":"Continue to payment"}</Button>}<Button variant="outline" onClick={()=>q.refetch()}>Refresh status</Button>{error&&<p role="alert" className="text-sm text-bad">{error}</p>}</div>:<p role={q.isLoading?"status":"alert"} className="text-sm text-ink-3">{q.isLoading?"Checking registration…":q.error?.message||"Access unavailable."}</p>}</Card>;
}
