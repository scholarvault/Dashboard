import type { Hono, Context } from "hono";
import type { SupabaseClient } from "@supabase/supabase-js";

export function mountCatalogue(app: Hono<any>) {
  // Unlike Coming up, explore pages the full active index. No evidence requirement.
  app.get("/real/researcher/catalogue", async (c:Context<any>) => {
    const params = c.req.query();
    const offset = Number(params.offset || 0);
    if (!Number.isSafeInteger(offset) || offset<0 || offset>1000000) return c.json({error:"Invalid page"},400);
    const now = new Date();
    const today = now.toISOString().slice(0,10);
    const clean = (s="") => s.slice(0,100).replace(/[^\p{L}\p{N} -]/gu," ").trim();
    let q=(c.get("db") as SupabaseClient).from("conference_index")
      .select("id,title,discipline,category,starts_on,ends_on,submission_deadline,city,country_name,delivery_mode,official_url,evidence_status",{count:"exact"})
      .eq("is_active",true).not("title","is",null).gte("starts_on",today);
    const terms=clean(params.q).split(/\s+/).filter(Boolean).slice(0,8);
    for(const term of terms) q=q.or(["title","discipline","category","subtopic","city","state_province","country_name","organizer_name"].map(k=>k+".ilike.*"+term+"*").join(","));
    if(clean(params.country)) q=q.ilike("country_name","%"+clean(params.country)+"%");
    if(clean(params.field)) q=q.eq("discipline",clean(params.field));
    if(params.mode==="online") q=q.or("delivery_mode.ilike.*virtual*,delivery_mode.ilike.*online*");
    if(params.mode==="hybrid") q=q.ilike("delivery_mode","%hybrid%");
    if(params.mode==="in-person") q=q.or("delivery_mode.ilike.*person*,delivery_mode.ilike.*physical*,delivery_mode.ilike.*offline*");
    if(/^20\d{2}-(0[1-9]|1[0-2])$/.test(params.month??"")){
      const start=new Date(params.month+"-01T00:00:00Z");
      q=q.gte("starts_on",params.month+"-01");
      start.setUTCMonth(start.getUTCMonth()+1);
      q=q.lt("starts_on",start.toISOString().slice(0,10));
    }
    if(params.calls==="open" || params.calls==="soon"){
      q=q.gte("submission_deadline",today);
      if(params.calls==="soon") q=q.lte("submission_deadline",new Date(now.getTime()+14*86400000).toISOString().slice(0,10));
      q=q.order("submission_deadline");
    }
    const result=await q.order("starts_on").order("id").range(offset,offset+11);
    if(result.error) return c.json({error:"The conference catalogue is unavailable. Try again."},502);
    const items=(result.data??[]).map(x=>({
      id:String(x.id),title:x.title,discipline:x.discipline||x.category,startsOn:x.starts_on,endsOn:x.ends_on,
      deadline:x.submission_deadline,country:x.country_name,place:[x.city,x.country_name].filter(Boolean).join(", "),
      online:/virtual|online/i.test(x.delivery_mode??""),mode:x.delivery_mode,url:x.official_url,evidence:x.evidence_status
    }));
    return c.json({items,total:result.count??items.length});
  });
}
