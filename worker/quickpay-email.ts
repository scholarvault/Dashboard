import { Resend } from "./prod/shim/resend";
import type { SupabaseClient } from "@supabase/supabase-js";

export async function emailQuickPay(db: SupabaseClient, id: string, key?: string) {
  if (!key) return {ok:false,error:"Email delivery is unavailable."};
  const {data:link,error}=await db.from("quickpay_links")
    .select("id,title,recipient_email,amount,amount_locked,status,expires_at,paid_at")
    .eq("id",id).maybeSingle();
  if(error||!link) return {ok:false,error:"Could not load this payment link."};
  if(link.status!=="active" || link.paid_at || (link.expires_at && !(Date.parse(link.expires_at)>Date.now())))
    return {ok:false,error:"Only active, unpaid links can be emailed."};
  const to=String(link.recipient_email??"").trim();
  if(!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(to)) return {ok:false,error:"Add a valid recipient email."};
  const title=String(link.title).replace(/[\r\n]+/g," ").slice(0,150);
  const amount=Number(link.amount).toLocaleString("en-IN",{style:"currency",currency:"INR"});
  const url="https://pay.scholarvault.in/q/"+encodeURIComponent(link.id);
  const text=["ScholarVault payment request",title,link.amount_locked?"Amount due: "+amount:"Enter the amount on the payment page.",url,"","If you weren't expecting this request, contact hello@scholarvault.in before paying."].join("\n");
  try {
    const result=await new Resend(key).emails.send({from:"ScholarVault <hello@scholarvault.in>",to:[to],subject:"ScholarVault payment link · "+title,text,replyTo:"hello@scholarvault.in"},{idempotencyKey:"quickpay-link/"+link.id});
    if(!result.error && result.data?.id) return {ok:true};
  }catch { /* The same link keeps its provider idempotency key on retries. */ }
  return {ok:false,error:"Email could not be confirmed. Retry from this link."};
}
