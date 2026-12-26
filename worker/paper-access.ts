import {createClerkClient} from "@clerk/backend";
import type {SupabaseClient} from "@supabase/supabase-js";
import {APP_HOST,APP_CLERK_PUBLIC} from "../src/production-host.ts";
import {verifiedGuestPaper,verifiedPaperEmails} from "./paper-access-core.ts";
type Env={CLERK_SECRET_KEY?:unknown;NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?:unknown};
type Filters={id?:string;reference?:string;editionId?:string};
type Sort="submitted_at"|"updated_at";
const GUEST_ACCESS="paper_access_owner:owner_user_id,paper_access_guest_id:guest_author_id,paper_access_status:email_verification_status,paper_access_email:custom_answers->>author_email,paper_access_guest:conference_guest_authors!conference_submissions_guest_author_id_fkey!inner(id,email_normalized,email_verified_at,claimed_user_id)";
/** The deployed host has already selected its environment-specific Clerk
 * keys. The guest fallback must never trust a preview Clerk identity (dev
 * verification codes may be bypassable) or the profile-email shim. */
export async function productionPaperEmails(userId:string,env:Env,origin:string):Promise<string[]>{
 if(origin!=="https://"+APP_HOST||!userId.startsWith("user_")||env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY!==APP_CLERK_PUBLIC||
  typeof env.CLERK_SECRET_KEY!=="string"||!env.CLERK_SECRET_KEY.startsWith("sk_live_"))return [];
 try{
  const user=await createClerkClient({secretKey:env.CLERK_SECRET_KEY,publishableKey:APP_CLERK_PUBLIC}).users.getUser(userId);
  return verifiedPaperEmails(userId,user);
 }catch{return [];}// Never fall back to user_profiles for authorization.
}
/** Shared private paper query. Guest rows are eligible solely if unowned,
 * verified by the original guest, and the exact current Clerk verified
 * address also matches the stored corresponding guest address. No ownership,
 * author identity, verification, or timestamp writes. */
export async function myPaperRows(db:SupabaseClient,userId:string,env:Env,origin:string,columns:string,filters:Filters={},sort:Sort="submitted_at"){
 return readMyPaperRows(db,userId,await productionPaperEmails(userId,env,origin),columns,filters,sort);
}
/** Internal read query; callers must use myPaperRows so they cannot substitute
 * a request-supplied list of emails. Exported only for isolated query fixtures. */
export async function readMyPaperRows(db:SupabaseClient,userId:string,emails:string[],columns:string,filters:Filters={},sort:Sort="submitted_at"){
 if(!userId)return {data:[],error:null};
 // eslint-disable-next-line @typescript-eslint/no-explicit-any
 const rows=new Map<string,any>();
 for(const guest of emails.length?[false,true]:[false]){
  for(let offset=0;;offset+=200){
   let query=db.from("conference_submissions").select(columns+(guest?","+GUEST_ACCESS:",paper_access_owner:owner_user_id"));
   if(filters.id)query=query.eq("id",filters.id);
   if(filters.reference)query=query.eq("submission_number",filters.reference);
   if(filters.editionId)query=query.eq("conference_edition_id",filters.editionId);
   query=guest?query.is("owner_user_id",null).eq("email_verification_status","verified").in("paper_access_guest.email_normalized",emails).not("paper_access_guest.email_verified_at","is",null):query.eq("owner_user_id",userId);
   const page=await query.order(sort,{ascending:false}).order("id").range(offset,offset+199);
   if(page.error)return {data:[],error:page.error};
   // eslint-disable-next-line @typescript-eslint/no-explicit-any
   for(const row of (page.data??[]) as unknown as any[]){
    if(guest?!verifiedGuestPaper(row,userId,emails):row.paper_access_owner!==userId)continue;
    const {paper_access_owner:_owner,paper_access_guest_id:_guest,paper_access_status:_status,paper_access_email:_email,paper_access_guest:_proof,...value}=row;
    // A guest author may see their manuscript, not an unrelated registration
    // linked to the submission. The registration list has its own ownership policy.
    if(guest&&"registration" in value)delete value.registration;
    rows.set(row.id,value);
   }
   if((page.data?.length??0)<200)break;
  }
 }
 return {data:[...rows.values()].sort((a,b)=>String(b[sort]??"").localeCompare(String(a[sort]??""))||String(a.id).localeCompare(String(b.id))),error:null};
}
export async function myPaper(db:SupabaseClient,userId:string,env:Env,origin:string,columns:string,filters:Filters){
 const r=await myPaperRows(db,userId,env,origin,columns,filters);
 return {data:r.data.length===1?r.data[0]:null,error:r.error};
}
