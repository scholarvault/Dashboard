import type {SupabaseClient} from "@supabase/supabase-js";

export async function archive(db:SupabaseClient,kind:string,key:string,source?:string){
  if(!/^[a-zA-Z0-9_-]{1,120}$/.test(key)) return null;
  if(kind==="embed"){
    const {data}=await db.from("conference_editions").select("allowed_embed_origins,status").eq("slug",key).maybeSingle().throwOnError();
    return {allowed:!!data&&data.status!=="draft"&&(!source||(Array.isArray(data.allowed_embed_origins)&&data.allowed_embed_origins.includes(source)))};
  }
  if(kind==="certificate"){
    const {data}=await db.from("internship_certificates").select("certificate_id,intern_name,role,start_date,end_date,issue_date").eq("certificate_id",key).maybeSingle().throwOnError();
    return data&&{title:data.intern_name,status:"Internship certificate on record",fields:{"Certificate":data.certificate_id,"Role":data.role,"From":data.start_date,"To":data.end_date,"Issued":data.issue_date}};
  }
  if(kind==="conference"){
    const {data}=await db.from("conference_completion_records").select("verification_code,status,snapshot,issued_at,revoked_at").eq("verification_code",key.toUpperCase()).maybeSingle().throwOnError();
    if(!data)return null;
    const s=data.snapshot||{};
    const issued=data.status==="issued"&&!data.revoked_at;
    return {title:s.name,status:issued?"Conference completion record":"This record is no longer valid",fields:{"Record":data.verification_code,"Issued":data.issued_at?.slice(0,10),"From":s.startsAt?.slice(0,10),"To":s.endsAt?.slice(0,10),"Format":s.mode},note:s.disclaimer};
  }
  if(!["conference-trust","replays"].includes(kind))return null;
  const {data:e}=await db.from("conference_editions").select("id,name,status").eq("slug",key).maybeSingle().throwOnError();
  if(!e||e.status==="draft")return null;
  if(kind==="conference-trust"){
    const {data}=await db.from("conference_scvs_profiles").select("automated_score,expert_status,public_summary,assessed_at").eq("conference_edition_id",e.id).eq("assessment_status","assessed").maybeSingle().throwOnError();
    return data&&{title:e.name,status:data.expert_status==="verified"?"SCVS Verified":"SCVS Assessed",fields:{"Automated assessment":data.automated_score==null?"Unavailable":Math.round(Number(data.automated_score))+" / 100","Assessed":data.assessed_at?.slice(0,10)},note:data.public_summary};
  }
  const {data}=await db.from("conference_live_recordings").select("id,title,storage_path").eq("conference_edition_id",e.id).eq("published",true).order("created_at",{ascending:false}).limit(50).throwOnError();
  const recordings=await Promise.all(data.map(async r=>{
    const signed=await db.storage.from("stage-recordings").createSignedUrl(r.storage_path,21600);
    return {id:r.id,title:r.title,url:signed.data?.signedUrl??null};
  }));
  return {name:e.name,recordings};
}
