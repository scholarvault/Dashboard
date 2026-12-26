import type { SupabaseClient } from "@supabase/supabase-js";
import { verifiedRecoveryAdmins,type CheckoutRecoveryEnv } from "./checkout-recovery";
import { guestAbandoned,guestRecoveryEnabled,guestReminder,type GuestAttempt,type GuestProviderSession } from "./conference-guest-checkout-recovery-core";
import { resolveConferenceDodoConfig } from "./conference-dodo-config";
import { Resend } from "./prod/shim/resend";
const TABLE="conference_guest_checkout_recovery";
const delay=15*60_000;
const iso=(ms:number)=>new Date(ms).toISOString();
type Env=CheckoutRecoveryEnv&{DODO_PAYMENTS_API_KEY?:string;DODO_PAYMENTS_ENVIRONMENT?:string};
type Recovery={registration_id:string;origin:string;email:string;notified_at:string|null;email_state:string;attempt_id:string|null;consented_at:string|null;revoked_at:string|null};
async function getProvider(config:NonNullable<ReturnType<typeof resolveConferenceDodoConfig>>,a:GuestAttempt):Promise<GuestProviderSession|null>{
  if(!a.provider_checkout_id||!/^cks_[A-Za-z0-9]{10,100}$/.test(a.provider_checkout_id)||a.environment!==config.environment)return null;
  try{
    const res=await fetch(config.base+"/checkouts/"+encodeURIComponent(a.provider_checkout_id),{headers:{Authorization:"Bearer "+config.key},signal:AbortSignal.timeout(10_000)});
    if(!res.ok)return null;
    const data=await res.json();
    return data&&typeof data==="object"?data as GuestProviderSession:null;
  }catch{return null;}
}
async function getAttempt(db:SupabaseClient,id:string){
  // No checkout URLs selected. A replacement or uncertain reservation suppresses the old session.
  const {data,error}=await db.from("conference_native_checkout_attempts")
    .select("id,provider_checkout_id,state,environment,updated_at").eq("registration_id",id)
    .eq("environment","live_mode").in("state",["open","reserved"]).maybeSingle();
  return !error&&data?data as GuestAttempt:null;
}
export async function runGuestConferenceRecovery(db:SupabaseClient,env:Env){
  const counts={observed:0,notified:0,emails:0,errors:0};
  const config=resolveConferenceDodoConfig(env);
  if(env.CONFERENCE_GUEST_RECOVERY_ENABLED!=="true"||config?.environment!=="live_mode")return counts;
  const r=await db.from(TABLE).select("registration_id,origin,email,notified_at,email_state,attempt_id,consented_at,revoked_at")
    .eq("finished",false).lte("next_check_at",iso(Date.now())).gte("created_at",iso(Date.now()-7*86400_000))
    .order("next_check_at").limit(10);
  if(r.error)throw new Error("Conference recovery is unavailable");
  let admins:string[]|null=null;
  for(const row of (r.data??[]) as Recovery[]){
    try{
      // Back off first; a retired pilot or uncertain provider must not monopolize the queue.
      await db.from(TABLE).update({next_check_at:iso(Date.now()+delay)}).eq("registration_id",row.registration_id);
      if(!guestRecoveryEnabled(env,row.email,row.origin))continue;
      const a=await getAttempt(db,row.registration_id);
      if(!a||!guestAbandoned(a,await getProvider(config,a),row.email))continue;
      counts.observed++;
      if(!row.notified_at){
        admins??=await verifiedRecoveryAdmins(env);
        if(!admins.length){counts.errors++;continue;}
        const n=await db.rpc("sv_guest_recovery_notify",{p_registration:row.registration_id,p_attempt:a.id,p_session:a.provider_checkout_id,p_admins:admins,
          p_email_allowed:env.CONFERENCE_GUEST_RECOVERY_EMAIL_ENABLED==="true"&&!!env.RESEND_API_KEY});
        if(n.error)throw new Error("Conference recovery notice failed");
        if(n.data===true)counts.notified++;
      }
      if(env.CONFERENCE_GUEST_RECOVERY_EMAIL_ENABLED!=="true"||!env.RESEND_API_KEY)continue;
      // Fresh provider GET before the atomic SQL claim. It rechecks consent,
      // exact attempt, no payment, registration lifecycle and active guest session.
      if(!guestAbandoned(a,await getProvider(config,a),row.email))continue;
      const claim=await db.rpc("sv_guest_recovery_claim_email",{p_registration:row.registration_id,p_attempt:a.id,p_session:a.provider_checkout_id});
      if(claim.error||!claim.data)continue;
      const target=claim.data as {email:string;slug:string;reference:string};
      if(target.email!==row.email)throw new Error("Conference recovery email changed");
      let sent=false;
      try{
        const mail=await new Resend(env.RESEND_API_KEY).emails.send({
          from:env.DODO_CHECKOUT_RECOVERY_FROM??"ScholarVault <hello@scholarvault.in>",to:[target.email],...guestReminder(target.slug,target.reference),reply_to:"hello@scholarvault.in",
        },{idempotencyKey:"conference-guest-recovery:"+row.registration_id});
        sent=!mail.error&&!!mail.data?.id;
      }catch{/* No repeated sends after an ambiguous provider result. */}
      await db.from(TABLE).update({email_state:sent?"sent":"failed",finished:true}).eq("registration_id",row.registration_id).eq("email_state","sending");
      if(sent)counts.emails++;
    }catch{counts.errors++;}
  }
  return counts;
}
