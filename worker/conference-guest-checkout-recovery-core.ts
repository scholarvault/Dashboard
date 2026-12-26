import { recoveryCohortAllowed,RECOVERY_APP } from "./checkout-recovery-core.ts";
export const GUEST_APP=RECOVERY_APP;
export type GuestRecoveryFlags={
  CONFERENCE_GUEST_RECOVERY_ENABLED?:string;
  CONFERENCE_GUEST_RECOVERY_EMAIL_ENABLED?:string;
  CONFERENCE_GUEST_RECOVERY_PILOT_EMAILS?:string;
  CONFERENCE_GUEST_RECOVERY_GLOBAL_ENABLED?:string;
};
export function guestRecoveryEnabled(env:GuestRecoveryFlags,email:unknown,origin:string) {
  return origin===GUEST_APP&&env.CONFERENCE_GUEST_RECOVERY_ENABLED==="true"&&
    recoveryCohortAllowed(email,env.CONFERENCE_GUEST_RECOVERY_PILOT_EMAILS,env.CONFERENCE_GUEST_RECOVERY_GLOBAL_ENABLED);
}
export type GuestAttempt={id:string;provider_checkout_id:string|null;state:string;environment:string;updated_at:string};
export type GuestProviderSession={id?:unknown;expires_at?:unknown;customer_email?:unknown;payment_id?:unknown;payment_status?:unknown};
/** An expired Dodo session is not a failed payment. Only a matching expired
 * session with explicit absence of both a payment ID and a payment state is eligible.
 * Any payment object (even one marked failed), provider errors or missing fields defer. */
export function guestAbandoned(a:GuestAttempt,session:GuestProviderSession|null,email:string,now=Date.now()){
  if(!session||a.state!=="open"||a.environment!=="live_mode"||
     !a.provider_checkout_id||!/^cks_[A-Za-z0-9]{10,100}$/.test(a.provider_checkout_id)||
     session.id!==a.provider_checkout_id||typeof session.customer_email!=="string"||
     session.customer_email.toLowerCase()!==email.toLowerCase())return false;
  const opened=Date.parse(a.updated_at),expiry=typeof session.expires_at==="string"?Date.parse(session.expires_at):NaN;
  return Number.isFinite(opened)&&now-opened>=3600_000&&Number.isFinite(expiry)&&expiry<=now&&
    session.payment_id===null&&session.payment_status===null;
}
export function guestReminder(slug:string,reference:string) {
  if(!/^[a-z0-9][a-z0-9-]{0,150}$/.test(slug)||!/^[A-Za-z0-9_-]{6,80}$/.test(reference))
    throw new Error("Invalid recovery registration route");
  // The existing secure cookie, not this reference, grants access. Never link a
  // provider session or a bearer token; the email cannot expose someone else's data.
  const url=GUEST_APP+"/c/"+encodeURIComponent(slug)+"/guest/registration/"+encodeURIComponent(reference);
  const subject="Your incomplete ScholarVault conference checkout";
  const body="You requested a single reminder about your conference registration. Your earlier checkout expired without a payment. If you still wish to register, review availability and pricing in the same browser you originally used. If you have already completed registration, ignore this message.";
  const footer="You can turn off reminders from your private registration page. If your browser session has expired, contact hello@scholarvault.in.";
  return {subject,text:body+"\n\nReview registration: "+url+"\n\n"+footer,html:'<!doctype html><html lang="en"><body style="font-family:Arial,sans-serif;color:#242321"><main style="max-width:560px;margin:auto;padding:24px"><p style="font-weight:bold">ScholarVault</p><h1 style="font-size:22px">'+subject+'</h1><p style="line-height:1.6">'+body+'</p><p><a href="'+url+'" style="display:inline-block;padding:12px 16px;background:#29261f;color:white;text-decoration:none;border-radius:8px">Review registration</a></p><p style="font-size:12px;line-height:1.6">'+footer+'</p></main></body></html>'};
}
