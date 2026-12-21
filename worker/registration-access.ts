import {createClerkClient} from "@clerk/backend";
import type {SupabaseClient} from "@supabase/supabase-js";

type Account = {id:string;emailAddresses:{emailAddress:string;verification?:{status:string}|null}[]};
type Env = {CLERK_SECRET_KEY?:string;NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?:string};
type Edition = {id:string;slug:string;name:string;short_name:string|null;delivery_mode:string;starts_at:string|null;ends_at:string|null;status:string;lifecycle_status:string};
type Registration = {id:string;user_id:string;registration_number:string;conference_edition_id:string;email?:string;payment_status:string;registration_status:string;participation_mode:string;amount_due:number;currency:string;created_at:string;edition:Edition|null};
const cols="id,user_id,registration_number,conference_edition_id,email:attendee_snapshot->>email,payment_status,registration_status,participation_mode,amount_due,currency,created_at,edition:conference_editions(id,slug,name,short_name,year,starts_at,ends_at,submission_closes_at,registration_closes_at,delivery_mode,city,country,website_url,status,lifecycle_status,series:conference_series(name,acronym))";
const norm=(v:unknown)=>typeof v==="string"?v.trim().toLowerCase():"";
export function verified(user:string,account:Account){
  if(account.id!==user)return [];
  return [...new Set(account.emailAddresses.filter(e=>e.verification?.status==="verified").map(e=>norm(e.emailAddress)).filter(Boolean))];
}

export function owns(row:Pick<Registration,"user_id"|"registration_number">&{email?:string},id:string,emails:string[]){
  return !!id && (row.user_id===id || (!!row.registration_number && row.user_id==="guest_"+row.registration_number && emails.includes(norm(row.email))));
}

// Read through the original registration. Its payment, refunds and cancellations stay authoritative.
export async function registrations(db:SupabaseClient,id:string,env:Env,account?:Account){
  const emails=account?verified(id,account):env.CLERK_SECRET_KEY&&id.startsWith("user_")?
    verified(id,await createClerkClient({secretKey:env.CLERK_SECRET_KEY,publishableKey:env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY}).users.getUser(id)):[];
  const rows=new Map<string,Registration>();
  for(const email of [null,...emails]){
    for(let offset=0;;offset+=200){
      let q=db.from("conference_registrations").select(cols);
      q=email===null?q.eq("user_id",id):q.like("user_id","guest\\_%").ilike("attendee_snapshot->>email",email.replace(/[\\%_]/g,"\\$&"));
      const page=await q.order("id").range(offset,offset+199);
      if(page.error)throw Error("Unable to check existing registrations.");
      const data=page.data as unknown as (Registration & {email?:string})[];
      for(const row of data)if(owns(row,id,emails))rows.set(row.id,row);
      if(data.length<200)break;
    }
  }
  return {data:[...rows.values()].sort((a,b)=>b.created_at.localeCompare(a.created_at)),error:null};
}
export const paid=(r:Registration)=>r.registration_status==="confirmed"&&["paid","completed","waived"].includes(r.payment_status);
export const roomKey=(s:string)=>s.toLowerCase().replace(/[^a-z0-9-]+/g,"-").replace(/(^-|-$)/g,"").slice(0,48);
const day=(s:string)=>new Date(s).toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"});
export function stageDate(e:Edition,now=new Date()){
  if(!e.starts_at||!e.slug||[e.status,e.lifecycle_status].some(v=>/^(cancelled|canceled|completed|archived|draft|ended)$/i.test(v))||
    !/^(online|virtual|hybrid)$/i.test(e.delivery_mode))return null;
  const today=day(now.toISOString()),start=day(e.starts_at),end=day(e.ends_at||e.starts_at);
  if(!Number.isFinite(Date.parse(e.starts_at))||!Number.isFinite(Date.parse(e.ends_at||e.starts_at))||end<today)return null;
  return start<=today?"today":"later";
}
export const eligible=(r:Registration)=>paid(r)&&r.participation_mode==="virtual";
export const closedRoom=(status:string)=>/^(cancelled|canceled|ended|completed|closed)$/i.test(status);

// Compare using exactly the same normalization as the token issuer. Never trust a client edition ID.
export async function canEnter(db:SupabaseClient,id:string,env:Env,raw:string,account?:Account){
  const key=roomKey(raw);
  if(!key)return false;
  const ids=new Set<string>();
  const matched=new Set<string>();
  for(const table of ["conference_editions","conference_live_sessions"]){
    for(let offset=0;;offset+=500){
      const result=await db.from(table).select(table==="conference_editions"?"id,slug":"id,conference_edition_id,livekit_room_name,status").order("id").range(offset,offset+499);
      if(result.error)throw Error("Cannot check room.");
      const rows=result.data as unknown as {id:string;slug?:string;livekit_room_name?:string;conference_edition_id?:string;status?:string}[];
      for(const row of rows){
        if(roomKey(row.slug||row.livekit_room_name||"")!==key)continue;
        if(row.status&&closedRoom(row.status))return false;
        ids.add(row.conference_edition_id||row.id);
        if(row.conference_edition_id)matched.add(row.id);
      }
      if(rows.length<500)break;
    }
  }
  if(ids.size>1||matched.size>1)return false;
  if(!ids.size){
    const personal=await db.from("stage_meetings").select("id").eq("room_key",key).in("status",["scheduled","live"]).limit(1);
    return !personal.error&&!!personal.data?.length;
  }
  const [edition]=ids;
  const event=await db.from("conference_editions").select("id,slug,starts_at,ends_at,delivery_mode,status,lifecycle_status").eq("id",edition).maybeSingle();
  if(event.error||!event.data||stageDate(event.data as Edition)!=="today")return false;
  if(!matched.size){
    const rooms=await db.from("conference_live_sessions").select("is_main_room,livekit_room_name,status").eq("conference_edition_id",edition).order("id");
    if(rooms.error)return false;
    const main=rooms.data.find(r=>r.is_main_room)??rooms.data[0];
    if(main&&(main.livekit_room_name||closedRoom(main.status)))return false;
  }
  const member=await db.from("conference_members").select("role").eq("user_id",id).eq("conference_edition_id",edition).eq("status","active").in("role",["speaker","session_chair","chair","organizer"]).limit(1);
  if(member.data?.length)return true;
  return (await registrations(db,id,env,account)).data.some(r=>r.conference_edition_id===edition&&eligible(r));
}
