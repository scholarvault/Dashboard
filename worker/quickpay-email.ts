import { Resend } from "./prod/shim/resend";
import type { SupabaseClient } from "@supabase/supabase-js";

export async function emailQuickPay(db: SupabaseClient, id: string, key?: string) {
  if (!key) return {ok:false,error:"Email delivery is unavailable."};
  const {data:link,error}=await db.from("quickpay_links")
    .select("id,title,recipient_email,amount,amount_locked,status,expires_at,paid_at,email_delivery")
    .eq("id",id).maybeSingle();
  if(error||!link) return {ok:false,error:"Could not load this payment link."};
  if(link.status!=="active" || link.paid_at || (link.expires_at && !(Date.parse(link.expires_at)>Date.now())))
    return {ok:false,error:"Only active, unpaid links can be emailed."};
  const prior=(link.email_delivery??{}) as Record<string,unknown>;
  if(prior.provider_message_id && ["sent","delivered"].includes(String(prior.status))) return {ok:true};
  if(prior.status==="bounced") return {ok:false,error:"Delivery failed at the recipient address. Contact the recipient before creating a replacement payment request."};
  const to=String(link.recipient_email??"").trim();
  if(!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(to)) return {ok:false,error:"Add a valid recipient email."};
  const title=String(link.title).replace(/[\r\n]+/g," ").slice(0,150);
  const amount=Number(link.amount).toLocaleString("en-IN",{style:"currency",currency:"INR"});
  const url="https://pay.scholarvault.in/q/"+encodeURIComponent(link.id);
  const text=["ScholarVault payment request",title,link.amount_locked?"Amount due: "+amount:"Enter the amount on the payment page.",url,"","If you weren't expecting this request, contact hello@scholarvault.in before paying."].join("\n");
  const started={status:"pending",attempts:Number(prior.attempts??0)+1,first_attempt_at:prior.first_attempt_at??new Date().toISOString(),updated_at:new Date().toISOString()};
  if(Date.now()-Date.parse(String(started.first_attempt_at))>23*3600000) return {ok:false,error:"The email retry window has passed. Check Resend delivery before sending another request."};
  const prepared=await db.from("quickpay_links").update({email_delivery:started}).eq("id",link.id).eq("status","active").is("paid_at",null).select("id").maybeSingle();
  if(prepared.error||!prepared.data)return {ok:false,error:"The link is no longer available for email."};
  try {
    const result=await new Resend(key).emails.send({from:"ScholarVault <hello@scholarvault.in>",to:[to],subject:"ScholarVault payment link · "+title,text,replyTo:"hello@scholarvault.in"},{idempotencyKey:"quickpay-link/"+link.id});
    if(!result.error && result.data?.id) {
      const accepted=await db.from("quickpay_links").update({email_delivery:{...started,status:"sent",provider_message_id:result.data.id,updated_at:new Date().toISOString()}}).eq("id",link.id);
      if(accepted.error)return {ok:false,error:"The email provider accepted the request, but the record needs reconciliation."};
      await reconcileQuickPayDeliveryEvents(db,result.data.id);
      return {ok:true};
    }
  }catch { /* The same link keeps its provider idempotency key on retries. */ }
  await db.from("quickpay_links").update({email_delivery:{...started,status:"failed",updated_at:new Date().toISOString()}}).eq("id",link.id).eq("email_delivery->>status","pending");
  return {ok:false,error:"Email could not be confirmed. Retry from this link."};
}

/** Only a verified Resend callback (or an event already recorded by one) advances delivery state. */
export async function recordQuickPayDelivery(db:SupabaseClient,providerId:string,eventType:string,occurredAt:string){
  if(!providerId || providerId.length>128)return;
  const status=eventType==="email.delivered"?"delivered":["email.bounced","email.complained","email.suppressed","email.failed"].includes(eventType)?"bounced":null;
  if(!status || !Number.isFinite(Date.parse(occurredAt)))return;
  const out=await db.from("quickpay_links").select("id,email_delivery").eq("email_delivery->>provider_message_id",providerId).maybeSingle();
  if(out.error)throw new Error("QuickPay link delivery lookup unavailable");
  if(out.data){const prior=out.data.email_delivery as Record<string,unknown>;
    if(!prior.event_at || Date.parse(String(prior.event_at))<=Date.parse(occurredAt)){
      const next=await db.from("quickpay_links").update({email_delivery:{...prior,status,event_at:occurredAt,updated_at:new Date().toISOString()}}).eq("id",out.data.id).eq("email_delivery->>provider_message_id",providerId);
      if(next.error)throw new Error("QuickPay link delivery update unavailable");
    }
  }
  const docs=await db.from("quickpay_documents").update({delivery_status:status}).eq("provider_message_id",providerId).in("delivery_status",status==="delivered"?["sent","delivered"]:["sent","delivered","bounced"]);
  if(docs.error)throw new Error("QuickPay document delivery update unavailable");
}
export async function reconcileQuickPayDeliveryEvents(db:SupabaseClient,providerId:string){
  const {data}=await db.from("conference_email_provider_events").select("event_type,occurred_at").eq("provider","resend").eq("provider_message_id",providerId).in("event_type",["email.delivered","email.bounced","email.complained","email.suppressed","email.failed"]).order("occurred_at",{ascending:false}).limit(1);
  const event=data?.[0];if(event) await recordQuickPayDelivery(db,providerId,event.event_type,event.occurred_at);
}