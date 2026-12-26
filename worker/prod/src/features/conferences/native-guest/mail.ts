import type { SupabaseClient } from "@supabase/supabase-js";
import { runInRequest } from "../../../../shim/context";
import { dispatchConferenceEmailOutbox } from "../emailDelivery";

/** Native-only retry: no preview mail and no second catch-all conference cron. */
export async function retryNativeGuestMail(db:SupabaseClient,env:Record<string,unknown>){
 if(env.GUEST_NATIVE_ENABLED!=="true"||env.GUEST_NATIVE_EMAIL_ENABLED!=="true"||env.CONFERENCE_EMAIL_DRY_RUN==="true"||typeof env.GUEST_NATIVE_PUBLIC_ORIGIN!=="string"||!env.RESEND_API_KEY)return;
 const {data,error}=await db.rpc("sv_guest_due_email_keys");
 if(error||!Array.isArray(data))return;
 // Existing dispatch helper uses production's compatibility environment names.
 for(const [k,v] of Object.entries(env))if(typeof v==="string")process.env[k]=v;
 const req=new Request(env.GUEST_NATIVE_PUBLIC_ORIGIN);
 await runInRequest({userId:null,env,db,request:req,cookies:new Map(),background:[]},async()=>{
  for(const key of data)if(typeof key==="string"&&/^(guest_submission_confirmation|guest_waiver_confirmed|bank_transfer_submitted):[a-f0-9-]+$/i.test(key)){
   await dispatchConferenceEmailOutbox({idempotencyKey:key,limit:1,nativeGuest:true}).catch(()=>undefined);
  }
 });
}
