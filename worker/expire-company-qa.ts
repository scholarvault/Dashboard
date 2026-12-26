// One-time maintenance helper. Never invoke from a public or authenticated HTTP route;
// only an explicitly enabled Worker scheduled run. No database writes, checkout creation,
// payment cancellation/refund, credentials in logs, or email. Remove after review.
import type { SupabaseClient } from "@supabase/supabase-js";
import { resolveConferenceDodoConfig } from "./conference-dodo-config.ts";
const QA = [
  {registration:"c6173b10-4353-4587-a17f-0def4ffb29aa",attempt:"9d888f89-3c21-4ddc-898a-a7bc20b81ceb"},
] as const;
const QA_EMAIL="thescholarvault@gmail.com";
const EDITION="6261e8d6-4cbf-407e-820c-005fa90dc25c";
type ConfigInput=Parameters<typeof resolveConferenceDodoConfig>[0];
type Env=ConfigInput & {SV_QA_EXPIRE_NATIVE_20261226?:string};
type Session = {id?:unknown;customer_email?:unknown;expires_at?:unknown;payment_id?:unknown;payment_status?:unknown};
const noPayment=(data:Session|null, session:string)=>data && data.id===session &&
    typeof data.customer_email==="string" && data.customer_email.trim().toLowerCase()===QA_EMAIL &&
    data.payment_id===null && data.payment_status===null &&
    typeof data.expires_at==="string" && Number.isFinite(Date.parse(data.expires_at));
export async function expireCompanyQa(db:SupabaseClient,env:Env,request:typeof fetch=fetch) {
  if(env.SV_QA_EXPIRE_NATIVE_20261226!=="true")return [];
  const config=resolveConferenceDodoConfig(env);
  if(config?.environment!=="live_mode")return [{status:"blocked-config"}];
  const out:{registration:string,status:string,expiresAt?:string}[]=[];
  for(const q of QA){
    const result=(status:string,expiresAt?:string)=>out.push({registration:q.registration.slice(0,8),status,...(expiresAt?{expiresAt}:{})});
    try {
      const [r,a,p]=await Promise.all([
        db.from("conference_registrations").select("conference_edition_id,registration_status,payment_status,attendee_snapshot").eq("id",q.registration).maybeSingle(),
        db.from("conference_native_checkout_attempts").select("id,registration_id,state,environment,provider_checkout_id").eq("registration_id",q.registration).in("state",["open","reserved"]),
        db.from("conference_payments").select("id",{count:"exact",head:true}).eq("registration_id",q.registration),
      ]);
      const reg=r.data,attempt=a.data?.[0];
      if(r.error||a.error||p.error||p.count!==0||!reg||reg.conference_edition_id!==EDITION||
        reg.registration_status!=="pending"||reg.payment_status!=="awaiting_payment"||
        String(reg.attendee_snapshot?.email??"").trim().toLowerCase()!==QA_EMAIL||
        a.data?.length!==1||attempt?.id!==q.attempt||attempt.state!=="open"||attempt.environment!=="live_mode"||
        !/^cks_[A-Za-z0-9]{10,100}$/.test(attempt.provider_checkout_id??"")){
        result("blocked-local-state");continue;
      }
      const id=String(attempt.provider_checkout_id);
      const url=config.base+"/checkouts/"+encodeURIComponent(id);
      const read=async():Promise<Session|null>=>{
        const res=await request(url,{headers:{Authorization:"Bearer "+config.key},signal:AbortSignal.timeout(10_000)});
        if(!res.ok)return null;
        const obj=await res.json();return obj&&typeof obj==="object"?obj as Session:null;
      };
      const before=await read();
      if(!noPayment(before,id)){result("blocked-provider-state");continue;}
      if(Date.parse(String(before!.expires_at))<=Date.now()){
        result("already-expired",String(before!.expires_at));continue;
      }
      // The official expire endpoint terminates a session but does not cancel a
      // payment initiated concurrently. Re-read after the POST regardless of its result.
      try {await request(url+"/expire",{method:"POST",headers:{Authorization:"Bearer "+config.key},signal:AbortSignal.timeout(10_000)});}catch{/* ambiguous, verify readback */}
      const after=await read();
      if(noPayment(after,id)&&Date.parse(String(after!.expires_at))<=Date.now()){
        result("verified-expired",String(after!.expires_at));
      }else result("blocked-after-expire");
    }catch{result("blocked-error");}
  }
  return out;
}
