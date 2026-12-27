import {createClient} from "@supabase/supabase-js";
import {runInRequest} from "./shim/context";
import {processDodo} from "./billing-events";
import {sendWelcomeEmailOnce} from "./welcome";
import {recordQuickPayDelivery} from "../quickpay-email";

type Provider="clerk"|"resend"|"dodo";
type Secrets={DODO_WEBHOOK_KEY?:string; CLERK_WEBHOOK_SECRET?:string;RESEND_WEBHOOK_SECRET?:string};
export function providerSecret(provider:Provider,env:Secrets){
  return provider==="clerk"?env.CLERK_WEBHOOK_SECRET:provider==="resend"?env.RESEND_WEBHOOK_SECRET:env.DODO_WEBHOOK_KEY;
}
type Event={type:string;created_at?:string;data:{id?:string;first_name?:string;last_name?:string;primary_email_address_id?:string;email_addresses?:{id:string;email_address:string}[];email_id?:string;to?:string[]}};
export async function receive(provider:Provider,request:Request,raw:string,event:Event,env:Record<string,unknown>,ctx:ExecutionContext){
  const db=createClient(String(env.SUPABASE_URL??env.NEXT_PUBLIC_SUPABASE_URL),String(env.SUPABASE_SERVICE_ROLE_KEY),{auth:{persistSession:false,autoRefreshToken:false}});
  const background:Promise<unknown>[]=[];
  try{
    return await runInRequest({db,request,userId:null,cookies:new Map(),env,background},async()=>{
      if(provider==="dodo")return processDodo(request,raw,event);
      const data=event.data;
      if(provider==="clerk"&&event.type==="user.created"){
        if(!data.id)return Response.json({error:"Missing user"},{status:400});
        const email=data.email_addresses?.find(a=>a.id===data.primary_email_address_id)?.email_address??data.email_addresses?.[0]?.email_address;
        await db.from("user_profiles").upsert({clerk_id:data.id,name:[data.first_name,data.last_name].filter(Boolean).join(" "),email},{onConflict:"clerk_id",ignoreDuplicates:true}).throwOnError();
        await db.rpc("sv_ensure_usage_allowance",{p_user_id:data.id}).throwOnError();
        if(email)await sendWelcomeEmailOnce({clerkId:data.id,email,firstName:data.first_name||"Researcher"});
      }
      if(provider==="resend"&&event.type.startsWith("email.")){
        const outbox=data.email_id?await db.from("conference_email_outbox").select("id").eq("provider_message_id",data.email_id).maybeSingle().throwOnError():null;
        await db.from("conference_email_provider_events").upsert({
          outbox_id:outbox?.data?.id??null,provider:"resend",provider_message_id:data.email_id||null,
          provider_event_id:request.headers.get("svix-id"),event_type:event.type,
          recipient_email:data.to?.[0]??null,payload:event,occurred_at:event.created_at||new Date().toISOString(),
        },{onConflict:"provider,provider_event_id",ignoreDuplicates:true}).throwOnError();
        if(data.email_id) await recordQuickPayDelivery(db,data.email_id,event.type,event.created_at||new Date().toISOString());
      }
      return Response.json({received:true});
    });
  }catch{
    console.error("Provider callback needs retry",provider);
    return Response.json({error:"Delivery needs retry"},{status:503});
  }finally{if(background.length)ctx.waitUntil(Promise.allSettled(background))}
}
