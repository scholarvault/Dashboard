// @ts-nocheck -- legacy conference schema is dynamic; explicit input, origin and ownership checks below.
import {randomUUID} from "node:crypto";
import {NextResponse} from "../../../../shim/next-server";
import {scope,keepAlive} from "../../../../shim/context";
import {cookies} from "../../../../shim/next-headers";
import {supabaseAdmin as db} from "../../../../shim/supabase-admin";
import {getEditionBySlug,createReference,checksum} from "../server";
import {createGuestSecret,hashSecret,guestSessionCookie,getGuestSession} from "../guestAccess";
import {prepareAbstractFile,AbstractFileError} from "../abstract-file";
import {dispatchConferenceEmailOutbox,scheduleConferenceEmail} from "../emailDelivery";
import {conferenceProductPrice,CONFERENCE_GOLD_BUNDLE_UNAVAILABLE} from "../paymentPricing";
import {verifyConferencePurchaseReceipt} from "../../../../../conference-purchase-receipt";
import {beginConferenceCheckout} from "../../../app/api/conferences/registrations/[id]/checkout/route";
import {guestRecoveryEnabled} from "../../../../../conference-guest-checkout-recovery-core";
import {GuestError,UUID,TOKEN,hash,sign,normEmail,string,attempt,requestOrigin,cors,isOpen,abstractWords,validateAbstract,bounded} from "./policy";

const json=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"no-store"}});
const fail=(message:string,status=400)=>json({ok:false,error:message},status);
function active(){const env=scope().env;return env.GUEST_NATIVE_ENABLED==="true"&&env.GUEST_NATIVE_EMAIL_ENABLED==="true"&&env.CONFERENCE_EMAIL_DRY_RUN!=="true"&&!!env.RESEND_API_KEY&&typeof (env.GUEST_NATIVE_SIGNING_SECRET||env.SUPABASE_SERVICE_ROLE_KEY)==="string"&&String(env.GUEST_NATIVE_SIGNING_SECRET||env.SUPABASE_SERVICE_ROLE_KEY).length>=32&&env.GUEST_NATIVE_PUBLIC_ORIGIN===new URL(scope().request.url).origin;}
function key(){return sign(String(scope().env.GUEST_NATIVE_SIGNING_SECRET||scope().env.SUPABASE_SERVICE_ROLE_KEY||""),"scholarvault:native-guest:v1");}
function abuse(req:Request){return sign(key(),req.headers.get("CF-Connecting-IP")||"no-ip");}
function fallback(e:any){return e.website_url?String(e.website_url).replace(/\/$/,""):null;}
function currentOrigin(req:Request){return new URL(req.url).origin;}
function registrationCookie(ref:string){return `sv_guest_reg_${ref.replace(/[^a-zA-Z0-9_-]/g,"")}`;}
function validReference(v:string){return /^[A-Za-z0-9_-]{6,80}$/.test(v);}
async function body(req:Request,max:number){
 bounded(req,max);
 if(!req.body)throw new GuestError("Missing form data.");
 const reader=req.body.getReader(),chunks:Uint8Array[]=[];let count=0;
 try{while(true){const r=await reader.read();if(r.done)break;count+=r.value.byteLength;if(count>max){await reader.cancel();throw new GuestError("Request is too large.",413);}chunks.push(r.value);}}
 finally{reader.releaseLock();}
 const bytes=Buffer.concat(chunks);return new Response(bytes,{headers:{"content-type":req.headers.get("content-type")||"application/json"}});
}
async function edition(slug:string){
 const {data,error}=await getEditionBySlug(slug);if(error)throw new GuestError("Conference is temporarily unavailable.",503);if(!data)throw new GuestError("Conference not found.",404);return data;
}
async function ready(){
 if(!active())return false;
 const {error}=await db.from("conference_native_guest_requests").select("edition_id").limit(1);
 return !error;
}
async function handle(req:Request,slug:string,fn:(e:any)=>Promise<Response>,sameOriginOnly=false){
 let a:string|null=null;
 try{
  const e=await edition(slug);
  a=requestOrigin(req,e,sameOriginOnly);
  if(req.method==="OPTIONS")return cors(new Response(null,{status:204}),a);
  if(!active())return cors(fail("Use the official conference form while native guest intake is unavailable.",503),a);
  return cors(await fn(e),a);
 }catch(err){if(err instanceof GuestError||err instanceof AbstractFileError)return cors(fail(err.message,err.status),a);console.error("native guest route",err?.code||err?.name||"failure");return cors(fail("We could not complete this request. Please retry or use the official conference form.",503),a);}
}
async function reserve(e:any,flow:string,id:string,email:string,payloadHash:string,req:Request){
 const lease=randomUUID();
 const {data,error}=await db.rpc("sv_guest_reserve",{p_edition:e.id,p_flow:flow,p_attempt:id,p_payload:payloadHash,p_email:sign(key(),email),p_abuse:abuse(req),p_lease:lease});
 if(error)throw new GuestError("Guest intake is not ready. Use the official form.",503);
 if(data?.status==="limited")throw new GuestError("Too many requests. Try again in an hour.",429);
 if(data?.status==="busy")throw new GuestError("We are still processing this attempt. Try again shortly.",409);
 if(data?.status==="conflict")throw new GuestError("This attempt already contains different details. Start a new attempt.",409);
 if(!["ready","reserved"].includes(data?.status))throw new GuestError("Guest intake is temporarily unavailable.",503);
 return {...data,lease};
}
async function release(e:any,flow:string,id:string,lease:string){
 await db.from("conference_native_guest_requests").update({state:"failed",updated_at:new Date().toISOString()}).eq("edition_id",e.id).eq("flow",flow).eq("attempt_id",id).eq("lease_id",lease).eq("state","reserved");
}
async function schedule(k:string){await keepAlive(dispatchConferenceEmailOutbox({idempotencyKey:k,limit:1,nativeGuest:true}).catch(()=>undefined));}

export const guestOptions={
 GET:async(req:Request,{params}:any)=>{try{const {slug}=await params,e=await edition(slug);const enabled=await ready();return json({enabled,open:{abstracts:enabled&&isOpen(e,"submission"),registration:enabled&&isOpen(e,"registration")},abstractWords:abstractWords(e),website:fallback(e)});}catch{return fail("Conference is unavailable.",404);}}
};
export const guestSubmissions={
 OPTIONS:async(req:Request,{params}:any)=>handle(req,(await params).slug,async()=>json({})),
 POST:async(req:Request,{params}:any)=>handle(req,(await params).slug,async e=>{
  if(!isOpen(e,"submission"))throw new GuestError("Abstract submission is not open.",409);
  const form=await (await body(req,22*1024*1024)).formData().catch(()=>{throw new GuestError("Invalid submission form.");});
  const d=validateAbstract(form,e);
  const {data:track,error:trackError}=await db.from("conference_tracks").select("id").eq("id",d.track).eq("conference_edition_id",e.id).maybeSingle();
  if(trackError||!track)throw new GuestError("Choose a valid conference track.",422);
  const sourceFile=form.get("paper");
  const file=await prepareAbstractFile(sourceFile,d.title,d.abstract);
  // Generated PDFs include document timestamps/IDs, so dedupe on exact submitted text, not generated bytes.
  const fileHash=checksum(file.bytes),payloadHash=hash(JSON.stringify({...d,source:sourceFile instanceof File?{checksum:fileHash,name:file.name,mime:file.mime}:"text-only"}));
  const r=await reserve(e,"abstract",d.attemptId,d.email,payloadHash,req);
  if(r.status==="ready")return json({ok:true,data:{reference:r.reference,status:"email_pending",existing:true}},200);
  const ref=createReference("SV",e.series?.acronym||e.short_name),id=randomUUID();
  const path=`${e.id}/guest/${id}/v1-${file.name.replace(/[^A-Za-z0-9._-]/g,"_").slice(-140)||"abstract."+file.extension}`;
  const token=createGuestSecret();
  const actionUrl=new URL(`/c/${encodeURIComponent(e.slug)}/guest/access`,currentOrigin(req));actionUrl.searchParams.set("token",token);
  let uploaded=false;
  try{
   const up=await db.storage.from("conference-submissions").upload(path,file.bytes,{contentType:file.mime,upsert:false});
   if(up.error)throw new Error("storage");
   uploaded=true;
   const result=await db.rpc("sv_guest_complete_abstract",{p_edition:e.id,p_attempt:d.attemptId,p_lease:r.lease,p_reference:ref,p_record:id,p_data:d,p_file:{path,name:file.name,mime:file.mime,size:file.bytes.length,checksum:fileHash},p_token_hash:hashSecret(token),p_action_url:actionUrl.toString()});
   if(result.error||!result.data) {
    // A response could be lost after commit. Check authoritative state before deleting a file.
    const check=await db.from("conference_native_guest_requests").select("state,reference,record_id").eq("edition_id",e.id).eq("flow","abstract").eq("attempt_id",d.attemptId).maybeSingle();
    if(check.data?.state==="ready"&&check.data.record_id===id){await schedule(`guest_submission_confirmation:${id}`);return json({ok:true,data:{reference:check.data.reference,status:"email_pending"}},201);}
    // Only delete after confirmed transaction did not commit; otherwise leave recovery-safe orphan.
    if(!check.error&&check.data?.state==="reserved"){await db.storage.from("conference-submissions").remove([path]);uploaded=false;await release(e,"abstract",d.attemptId,r.lease);}
    throw new Error("abstract transaction");
   }
   await schedule(`guest_submission_confirmation:${id}`);
   return json({ok:true,data:{reference:ref,status:"email_pending"}},201);
  }catch(err){if(!uploaded)await release(e,"abstract",d.attemptId,r.lease).catch(()=>undefined);throw err;}
 })
};
export const guestConfirm={
 POST:async(req:Request,{params}:any)=>handle(req,(await params).slug,async e=>{
  const b=await(await body(req,2048)).json().catch(()=>null),token=String(b?.token||"");
  if(!TOKEN.test(token))throw new GuestError("This access link is invalid or expired.",410);
  const session=createGuestSecret();
  const {data,error}=await db.rpc("sv_guest_confirm",{p_edition:e.id,p_token_hash:hashSecret(token),p_session_hash:hashSecret(session)});
  if(error)throw new GuestError("Unable to verify this link. Try again later.",503);
  if(!data?.id||!data.reference)throw new GuestError("This access link is invalid, expired, or has already been used.",410);
  (await cookies()).set(guestSessionCookie(data.id),session);
  return json({ok:true,data:{reference:data.reference}});
 },true)
};
export const guestSubmissionRecord={
 POST:async(req:Request,{params}:any)=>{const {slug,reference}=await params;return handle(req,slug,async e=>{
  const input=await (await body(req,2048)).json().catch(()=>null);
  const email=String(input?.email??"").trim().toLowerCase();
  if(!validReference(reference)||!/^\S+@\S+\.\S+$/.test(email)||email.length>254||input?.action) return fail("Enter the corresponding author's email.");
  const {data:s,error}=await db.from("conference_submissions")
   .select("id,title,submission_number,email_verification_status,guest_author_id,authors:conference_submission_authors(name,email,is_corresponding)")
   .eq("conference_edition_id",e.id).eq("submission_number",reference).maybeSingle();
  if(error)return fail("Could not check author access. Try again.",503);
  const author=s?.authors?.find(a=>a.is_corresponding&&a.email?.trim().toLowerCase()===email);
  if(author){
   const recent=await db.from("conference_guest_access_tokens").select("id").eq("submission_id",s.id).eq("purpose","tracker_access").gt("created_at",new Date(Date.now()-120000).toISOString()).limit(1);
   if(!recent.error&&!recent.data?.length){
    const token=createGuestSecret();
    const issued=await db.from("conference_guest_access_tokens").insert({submission_id:s.id,purpose:"tracker_access",token_hash:hashSecret(token),expires_at:new Date(Date.now()+(s.email_verification_status==="pending"?7:1)*86400000).toISOString()});
    if(!issued.error){
     const idempotencyKey="guest_access_token:"+s.id+":"+randomUUID();
     const url=new URL("/conference/"+encodeURIComponent(slug)+"/access",currentOrigin(req));url.searchParams.set("token",token);
     const queued=await db.from("conference_email_outbox").insert({conference_edition_id:e.id,event_key:"guest_access_token",template_key:"guest_access_token",recipient_email:email,idempotency_key:idempotencyKey,template_data:{conferenceName:e.name,conferenceTag:e.short_name,submissionNumber:s.submission_number,paperTitle:s.title,recipientName:author.name,actionUrl:url.href}});
     if(!queued.error)void scheduleConferenceEmail(idempotencyKey);
     else console.error("Tracker email could not be queued");
    }else console.error("Tracker token unavailable");
   }else if(recent.error)console.error("Tracker cooldown unavailable");
  }
  return json({ok:true});
 },true);},
 GET:async(req:Request,{params}:any)=>{const {slug,reference}=await params;return handle(req,slug,async e=>{
  if(!validReference(reference))return fail("Submission not found.",404);
  const {data:s}=await db.from("conference_submissions").select("id,submission_number,title,abstract,submission_status,screening_status,review_status,decision_status,email_verification_status,submitted_at,revision_due_at,guest_author_id,owner_user_id,custom_answers,versions:conference_submission_versions(version_number,version_type,original_filename,file_size,created_at),decisions:conference_decisions(decision,public_comments,decided_at),events:conference_submission_events(event_type,reason,created_at,visible_to_author)").eq("conference_edition_id",e.id).eq("submission_number",reference).maybeSingle();
  if(!s||!await getGuestSession(req,s.id))return fail("Submission not found or access expired.",404);
  const {guest_author_id,owner_user_id,custom_answers,versions,decisions,events,...record}=s;
  const duplicate=custom_answers?.duplicate_link;
  if(duplicate)return json({ok:true,data:{...record,linkedReference:duplicate.canonical_reference,revisionAllowed:false,latestVersion:0,versions:[]}});
  const asking=s.screening_status==="revision_required"||["minor_revision","major_revision"].includes(s.decision_status);
  const latestDecision=(decisions||[]).filter(d=>d.decision===s.decision_status).sort((a,b)=>String(b.decided_at).localeCompare(String(a.decided_at)))[0];
  const latestScreening=(events||[]).filter(x=>x.visible_to_author&&x.event_type==="screening.updated").sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)))[0];
  const ordered=(versions||[]).sort((a,b)=>b.version_number-a.version_number);
  const guestIdentity=guest_author_id?await db.from("conference_guest_authors").select("claimed_user_id").eq("id",guest_author_id).maybeSingle():null;
  const revisionAllowed=!!guestIdentity?.data&&!guestIdentity.error&&!guestIdentity.data.claimed_user_id&&!owner_user_id&&s.email_verification_status==="verified"&&s.submission_status==="submitted"&&asking&&["published","submission_open","registration_open","live"].includes(e.status)&&(!s.revision_due_at||new Date(s.revision_due_at)>=new Date());
  return json({ok:true,data:{...record,versions:ordered,revisionAllowed,latestVersion:ordered[0]?.version_number??0,revisionFeedback:asking?(latestDecision?.public_comments||latestScreening?.reason||null):null}});
 },true);}
};

/** A guest may append only to the exact verified, unclaimed paper when a revision was requested. */
export const guestRevision={
 POST:async(req:Request,{params}:any)=>{const {slug,reference}=await params;return handle(req,slug,async e=>{
  if(!validReference(reference))return fail("Submission not found.",404);
  const {data:s,error}=await db.from("conference_submissions").select("id,submission_number,title,abstract,guest_author_id,owner_user_id,email_verification_status").eq("conference_edition_id",e.id).eq("submission_number",reference).maybeSingle();
  if(error||!s||!s.guest_author_id||s.owner_user_id||s.email_verification_status!=="verified")return fail("Submission not found or access expired.",404);
  const session=await getGuestSession(req,s.id);
  const guestIdentity=await db.from("conference_guest_authors").select("claimed_user_id").eq("id",s.guest_author_id).maybeSingle();
  if(!session||guestIdentity.error||!guestIdentity.data||guestIdentity.data.claimed_user_id)return fail("Submission not found or access expired.",404);
  const form=await(await body(req,22*1024*1024)).formData().catch(()=>{throw new GuestError("Invalid revision form.");});
  const version=Number(form.get("expected_version"));
  if(!Number.isSafeInteger(version)||version<1||version>1000)throw new GuestError("Refresh your submission and try again.",409);
  const response=string(form.get("response"),20,10000,"point-by-point response (20–10,000 characters)");
  const source=form.get("paper");
  if(!(source instanceof File)||!/\.pdf$/i.test(source.name)||source.name.length>255)throw new GuestError("Attach the revised PDF (up to 20 MB).");
  const file=await prepareAbstractFile(source,s.title,s.abstract||"");
  const revision=randomUUID();
  const path=`${e.id}/guest/${s.id}/revisions/${revision}-${file.name.replace(/[^A-Za-z0-9._-]/g,"_").slice(-140)||"revision.pdf"}`;
  const upload=await db.storage.from("conference-submissions").upload(path,file.bytes,{contentType:file.mime,upsert:false});
  if(upload.error)throw new GuestError("The revised file could not be uploaded. Please retry.",503);
  const result=await db.rpc("sv_guest_submit_revision",{p_edition:e.id,p_submission:s.id,p_session:session.id,p_expected_version:version,p_revision:revision,p_file:{name:file.name,path,mime:file.mime,size:file.bytes.length,checksum:checksum(file.bytes)},p_response:response});
  if(result.error){
   // The transaction may have committed before the response was lost. Don't
   // remove any object until positively confirmed not referenced.
   const persisted=await db.from("conference_submission_versions").select("id,version_number,storage_path").eq("id",revision).eq("submission_id",s.id).maybeSingle();
   if(persisted.error)throw new GuestError("Check your submission before retrying; the result could not be confirmed.",503);
   if(persisted.data){await scheduleConferenceEmail("revision_received:"+s.id+":"+revision).catch(()=>undefined);return json({ok:true,data:{version:persisted.data.version_number}},201);}
   await db.storage.from("conference-submissions").remove([path]);
   throw new GuestError("Could not save the revision. Please retry.",503);
  }
  const saved=result.data;
  if(saved?.status!=="created"&&saved?.status!=="existing"){
   await db.storage.from("conference-submissions").remove([path]);
   if(saved?.status==="forbidden")return fail("Submission not found or access expired.",404);
   return fail(saved?.status==="stale"?"A newer version already exists. Refresh the submission.":"This paper is not currently accepting a revision.",409);
  }
  if(saved.path!==path)await db.storage.from("conference-submissions").remove([path]);
  await scheduleConferenceEmail("revision_received:"+s.id+":"+saved.id).catch(()=>undefined);
  if(saved.status==="created"){
   // Best effort on top of the durable version, public event and outbox row.
   try{
    const members=await db.from("conference_members").select("user_id").eq("conference_edition_id",e.id).eq("status","active").in("role",["chair","organizer"]);
    for(const uid of new Set((members.data||[]).map(m=>m.user_id).filter(Boolean))){
     await db.from("conference_notifications").insert({user_id:uid,conference_edition_id:e.id,notification_type:"organizer_revision_received",title:"Revision received",body:`${reference}: version ${saved.version}`,action_url:"/organize/abstracts",audience:"user",severity:"info",dedupe_key:`revision_received:${saved.id}:${uid}`,created_by:"dashboard"});
    }
   }catch{/* revision stays saved; organizer queue is authoritative */}
  }
  return json({ok:true,data:{version:saved.version}},saved.status==="created"?201:200);
 },true);}
};

async function guestRegistrationRow(e:any,id:string){const {data,error}=await db.from("conference_registrations").select("*, category:conference_registration_categories(*), edition:conference_editions(slug,name)").eq("conference_edition_id",e.id).eq("id",id).maybeSingle();if(error||!data||data.user_id!==`guest_${data.registration_number}`)throw new GuestError("Registration is unavailable.",404);return data;}
function recoveryEnabled(req:Request,row:any){
 return String(row.currency).toUpperCase()==="USD"&&guestRecoveryEnabled(scope().env,row.attendee_snapshot?.email,currentOrigin(req));
}
async function recoveryView(req:Request,row:any){
 if(currentOrigin(req)!=="https://app.scholarvault.in"||String(row.currency).toUpperCase()!=="USD")return {recoveryEmailAvailable:false,recoveryOptedIn:false,recoveryAbandoned:false};
 const enabled=recoveryEnabled(req,row);
 const {data:g,error}=await db.from("conference_guest_checkout_recovery").select("consented_at,revoked_at,notified_at,attempt_id").eq("registration_id",row.id).maybeSingle();
 if(error)return {recoveryEmailAvailable:false,recoveryOptedIn:false,recoveryAbandoned:false};
 const verified=enabled?await getGuestSession(req,row.submission_id):null;
 const available=enabled&&!!verified&&(await db.rpc("sv_guest_recovery_consent_verified",{p_registration:row.id,p_submission_session:verified.id})).data===true;
 const opted=!!g?.consented_at&&!g.revoked_at;
 let abandoned=false;
 if(enabled&&g?.notified_at&&g.attempt_id&&row.payment_status==="awaiting_payment"&&row.registration_status==="pending"){
  const {data:a}=await db.from("conference_native_checkout_attempts").select("id").eq("registration_id",row.id).eq("environment","live_mode").in("state",["open","reserved"]).maybeSingle();
  abandoned=a?.id===g.attempt_id;
 }
 return {recoveryEmailAvailable:available,recoveryOptedIn:opted,recoveryAbandoned:abandoned};
}
async function setRecovery(e:any,row:any,session:string,req:Request,intent:"track"|"opt_in"|"opt_out"){
 // Only the owned registration cookie permits preference changes. Email consent
 // also needs a verified linked abstract session (checked again in SQL).
 if(intent!=="opt_out"&&!recoveryEnabled(req,row))return false;
 const verified=intent==="opt_in"?await getGuestSession(req,row.submission_id):null;
 if(intent==="opt_in"&&!verified)return false;
 const r=await db.rpc("sv_guest_recovery_track",{p_edition:e.id,p_registration:row.id,p_session_hash:hashSecret(session),p_intent:intent,p_submission_session:verified?.id??null,p_origin:currentOrigin(req)});
 return !r.error&&r.data===true;
}
async function guestCheckout(e:any,row:any,session:string,req:Request){
 const path=`/c/${encodeURIComponent(e.slug)}/guest/registration/${encodeURIComponent(row.registration_number)}`;
 if(["paid","waived"].includes(row.payment_status)||row.custom_answers?.transfer_status==="awaiting_verification")return {reference:row.registration_number,status:row.payment_status,returnPath:path};
 // Dodo has its own protected provider-session reservation and 30-minute reuse policy.
 if(String(row.currency).toUpperCase()==="USD"){
  const resp=await beginConferenceCheckout(row,null,row.user_id,{returnPath:path});const b=await resp.json().catch(()=>null);
  if(!resp.ok||!b?.url)throw new GuestError(b?.error||"Checkout could not be opened.",resp.status||502);
  const url=new URL(String(b.url));if(url.protocol!=="https:")throw new GuestError("Checkout returned an invalid URL.",502);
  // Tracking is an optional post-checkout operation, never a payment failure.
  if(recoveryEnabled(req,row))try{await setRecovery(e,row,session,req,"track");}catch{/* fail closed: no recovery */}
  return {reference:row.registration_number,url:url.toString(),sessionId:b.sessionId,returnPath:path,status:"awaiting_payment"};
 }
 const {data:claim,error}=await db.rpc("sv_guest_claim_checkout",{p_edition:e.id,p_record:row.id,p_session_hash:hashSecret(session)});
 if(error||claim?.status==="forbidden")throw new GuestError("Registration is unavailable.",403);
 if(claim?.status==="ready"&&claim.url)return {reference:row.registration_number,url:claim.url,returnPath:path,status:"awaiting_payment"};
 if(claim?.status!=="claimed")throw new GuestError("A checkout attempt is already in progress. Please check your registration before trying again.",409);
 // Shared existing provider flow: persisted category, currency, amount, and synthetic guest owner.
 // On provider ambiguity retain checkout lease: do not accidentally create a second charge.
 const resp=await beginConferenceCheckout(row,null,row.user_id,{returnPath:path});
 const b=await resp.json().catch(()=>null);
 if(!resp.ok||!b?.url)throw new GuestError(b?.error||"Checkout could not be opened. Use the registration reference to contact support.",resp.status||502);
 const url=new URL(String(b.url));if(url.protocol!=="https:")throw new GuestError("Checkout returned an invalid URL.",502);
 const update=await db.from("conference_native_guest_requests").update({checkout_url:url.toString()}).eq("edition_id",e.id).eq("flow","registration").eq("record_id",row.id).eq("email_session_hash",hashSecret(session));
 if(update.error)throw new GuestError("Checkout is temporarily unavailable. Check your registration before trying again.",503);
 return {reference:row.registration_number,url:url.toString(),returnPath:path,status:"awaiting_payment"};
}
export const guestRegistrations={
 POST:async(req:Request,{params}:any)=>handle(req,(await params).slug,async e=>{
  if(!isOpen(e,"registration"))throw new GuestError("Registration is not open.",409);
  const b=await(await body(req,25*1024)).json().catch(()=>null);if(!b||typeof b!=="object")throw new GuestError("Invalid registration form.");
  // New guest intake cannot buy a Gold bundle; existing owned registration
  // record/checkout handlers still honor a previously held price.
  if(b.gold_addon===true)throw new GuestError(CONFERENCE_GOLD_BUNDLE_UNAVAILABLE,409);
  const id=attempt(b.attempt_id),name=string(b.name,2,150,"name"),email=normEmail(b.email),phone=string(b.phone,7,30,"phone"),country=string(b.country,2,100,"country"),city=string(b.city,0,100,"city"),institution=string(b.institution,0,250,"institution");
  if(!/^[+0-9 ()-]+$/.test(phone))throw new GuestError("Enter a valid phone number.");
  const catId=String(b.category_id||"");if(!UUID.test(catId))throw new GuestError("Choose a valid registration category.");
  const billing=String(b.currency||"").toUpperCase();if(!["INR","USD","MYR"].includes(billing))throw new GuestError("Choose INR, USD or MYR.");
  const currency=billing==="MYR"?"USD":billing;
  const {data:cat,error:catError}=await db.from("conference_registration_categories").select("*").eq("id",catId).eq("conference_edition_id",e.id).eq("is_active",true).maybeSingle();
  if(catError||!cat||String(cat.currency).toUpperCase()!==currency||cat.opens_at&&new Date(cat.opens_at)>new Date()||cat.closes_at&&new Date(cat.closes_at)<new Date())throw new GuestError("This registration category or currency is not available.");
  if(billing==="MYR"&&/(?:student|(?:^|[^a-z])scholar(?:[^a-z]|$))/i.test(cat.name+" "+cat.code))throw new GuestError("Choose USD for student registration. Ringgit checkout is temporarily unavailable for this pass.",409);
  const transfer=b.payment_method==="bank_transfer";if(transfer&&currency!=="INR")throw new GuestError("Bank transfer is available for INR only.");
 if(currency==="INR"&&!transfer&&!/^(?:91)?[6-9]\d{9}$/.test(phone.replace(/\D/g,"")))throw new GuestError("Enter a valid 10-digit Indian mobile number (with optional +91) for online INR payment.");
  const product=conferenceProductPrice(cat,currency);
  const amount=currency==="USD"?product?.amount:Number(cat.amount);
  if(!Number.isFinite(amount)||amount<0||currency==="USD"&&!product?.productId)throw new GuestError("Online pricing is not configured for this category.",409);
  let subId:null|string=null;
  const paper=String(b.submission_reference||"").trim(),coupon=String(b.coupon_code||"").trim().toUpperCase();
  if(paper){
   const {data:s}=await db.from("conference_submissions").select("id,submission_number,decision_status,email_verification_status,custom_answers").eq("conference_edition_id",e.id).eq("submission_number",paper).maybeSingle();
   if(!s||!await getGuestSession(req,s.id)||s.email_verification_status!=="verified"||s.decision_status!=="accepted"||normEmail(s.custom_answers?.author_email)!==email)throw new GuestError("Confirm your accepted guest submission before registering as presenter or using its grant.",403);
   subId=s.id;
  }
  if(cat.participant_type==="presenter"&&!subId)throw new GuestError("An accepted and verified abstract is required for presenter registration.");
  if(coupon&&!subId)throw new GuestError("For a grant or promotional code, use the official registration form or verify your accepted abstract first.");
  const utr=transfer?string(b.utr_number,6,60,"transfer reference"):null,bank=transfer?string(b.bank_name,2,100,"bank name"):null;
  const d={name,email,phone,country,city,institution,billingCurrency:billing,provider:transfer?"bank_transfer":currency==="INR"?"federal_omniware":"dodo",priceTier:"standard",utr,bank};
  const r=await reserve(e,"registration",id,email,hash(JSON.stringify({...d,catId,subId,coupon,amount})),req);
  const session=sign(key(),`registration:${e.id}:${id}:${email}`),sessionHash=hashSecret(session);
  let record=r.record_id,ref=r.reference;
  if(r.status==="reserved"){
   record=randomUUID();ref=createReference("SV",e.series?.acronym||e.short_name);
   const result=await db.rpc("sv_guest_complete_registration",{p_edition:e.id,p_attempt:id,p_lease:r.lease,p_reference:ref,p_record:record,p_category:catId,p_currency:currency,p_amount:amount,p_data:d,p_session_hash:sessionHash,p_waiver_submission:subId,p_waiver_code:coupon||null});
   if(result.error||!result.data){await release(e,"registration",id,r.lease).catch(()=>undefined);throw new GuestError("Registration could not be confirmed. Check eligibility or use the official form.",409);}
   if(result.data.free)await schedule(`guest_waiver_confirmed:${record}`);
   if(result.data.transfer&&!result.data.free)await schedule(`bank_transfer_submitted:${record}`);
  }
  const row=await guestRegistrationRow(e,record);
  const {data:claim}=await db.from("conference_native_guest_requests").select("email_session_hash").eq("edition_id",e.id).eq("flow","registration").eq("record_id",record).gt("email_session_expires_at",new Date().toISOString()).maybeSingle();
  if(!claim||claim.email_session_hash!==sessionHash)throw new GuestError("Registration session could not be verified.",403);
  (await cookies()).set(registrationCookie(ref),session);
  // Registration is durable before returning a separate checkout action; no provider call until cookie verified.
  return json({ok:true,data:{reference:ref,status:row.payment_status,amount:row.amount_due,currency:row.currency,returnPath:`/c/${encodeURIComponent(e.slug)}/guest/registration/${encodeURIComponent(ref)}`}},201);
 },true)
};
async function ownedRegistration(req:Request,e:any,ref:string){
 if(!validReference(ref))throw new GuestError("Registration not found.",404);
 const session=(await cookies()).get(registrationCookie(ref))?.value;
 if(!session||!TOKEN.test(session))throw new GuestError("Registration not found or access expired.",404);
 const {data:r}=await db.from("conference_native_guest_requests").select("record_id,email_session_hash").eq("edition_id",e.id).eq("flow","registration").eq("reference",ref).eq("state","ready").gt("email_session_expires_at",new Date().toISOString()).maybeSingle();
 if(!r||r.email_session_hash!==hashSecret(session))throw new GuestError("Registration not found or access expired.",404);
 return {row:await guestRegistrationRow(e,r.record_id),session};
}
export const guestRegistrationRecord={
 GET:async(req:Request,{params}:any)=>{const {slug,reference}=await params;return handle(req,slug,async e=>{const {row}=await ownedRegistration(req,e,reference);return json({ok:true,data:{reference:row.registration_number,amount:row.amount_due,currency:row.currency,billingCurrency:row.custom_answers?.billing_currency||row.currency,status:row.payment_status,registrationStatus:row.registration_status,transferStatus:row.custom_answers?.transfer_status||null,...await recoveryView(req,row).catch(()=>({recoveryEmailAvailable:false,recoveryOptedIn:false,recoveryAbandoned:false}))}});},true);},
 POST:async(req:Request,{params}:any)=>{const {slug,reference}=await params;return handle(req,slug,async e=>{
  const {row,session}=await ownedRegistration(req,e,reference);
  const b=await(await body(req,4096)).json().catch(()=>null);
  if(b?.action==="recovery_opt_in"||b?.action==="recovery_opt_out"){
   const enabled=b.action==="recovery_opt_in";
   if(!await setRecovery(e,row,session,req,enabled?"opt_in":"opt_out"))
    throw new GuestError("Unable to change reminder preference. Email reminders need a verified accepted abstract.",403);
   return json({ok:true,data:{recoveryOptedIn:enabled}});
  }
  if(b?.action==="analytics_receipt"){
   if(!/^cks_[A-Za-z0-9]{10,100}$/.test(String(b.sessionId||"")))return json({ok:true,receipt:null});
   return json({ok:true,receipt:await verifyConferencePurchaseReceipt(db,row.id,row.user_id,b.sessionId,scope().env)});
  }
  return json({ok:true,data:await guestCheckout(e,row,session,req)});
 },true);}
};
