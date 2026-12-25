import type { Context, Hono } from "hono";
import type { SupabaseClient } from "@supabase/supabase-js";

// Same permission helper used by platform Money and WhatsApp.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type C = Context<any>;
type Helpers = { isPlatformAdmin: (c: C) => Promise<boolean> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const finalStates = new Set(["declined", "withdrawn"]);
export function validApplicationTransition(from: string, to: string) {
  if (finalStates.has(from)) return false;
  if (from === "approved") return to === "withdrawn";
  return ["pending", "under_review"].includes(from) && ["under_review", "approved", "declined", "withdrawn"].includes(to);
}
type ApplicationKey = { id: string; user_id: string; requested_role: string };
export function latestApplications<T extends ApplicationKey>(ordered: T[]): T[] {
  const seen = new Set<string>();
  return ordered.filter(row => {
    const key = `${row.user_id}:${row.requested_role}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Port of the admin access-requests route. Approvals change only the application,
// never historical conference memberships or independent grants.
export function mountWorkspaceApplications(app: Hono<any>, helpers: Helpers) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const auth = async (c: C) => {
    const actor = c.get("userId") as string | undefined;
    return actor && await helpers.isPlatformAdmin(c).catch(() => false) ? actor : null;
  };
  app.get("/admin/access-requests", async (c: C) => {
    if (!(await auth(c))) return c.json({error:"Administrator access required."}, 403);
    const db = c.get("db") as SupabaseClient;
    c.header("Cache-Control", "private, no-store");
    const resumeId = c.req.query("resume");
    if (resumeId) {
      if (!UUID.test(resumeId)) return c.json({error:"Invalid application."}, 400);
      const {data,error} = await db.from("portal_access_requests").select("resume_path").eq("id",resumeId).maybeSingle();
      if (error) return c.json({error:"Could not load the application."},503);
      if (!data?.resume_path) return c.json({error:"Resume unavailable."},404);
      const signed = await db.storage.from("portal-access-resumes").createSignedUrl(data.resume_path,60,{download:"reviewer-resume.pdf"});
      if (signed.error || !signed.data?.signedUrl) return c.json({error:"Download unavailable."},503);
      return c.json({url:signed.data.signedUrl});
    }
    const cols = "id,user_id,requested_role,status,full_name,email,affiliation,designation,country,details,resume_path,created_at,reviewed_at,reviewed_by,internal_notes";
    const {data,error} = await db.from("portal_access_requests").select(cols).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(200);
    if (error) return c.json({error:"Could not load applications."},503);
    return c.json({applications:latestApplications(data ?? []).map(({resume_path,...row})=>({...row,has_resume:Boolean(resume_path)}))});
  });

  app.patch("/admin/access-requests", async (c: C) => {
    const actor = await auth(c);
    if (!actor) return c.json({error:"Administrator access required."},403);
    if (c.req.header("origin") !== new URL(c.req.url).origin) return c.json({error:"Invalid request origin."},403);
    const body = await c.req.json().catch(() => null) as {id?:unknown;status?:unknown;notes?:unknown;expectedStatus?:unknown}|null;
    if (!body || typeof body.id !== "string" || !UUID.test(body.id) || typeof body.status !== "string" || typeof body.notes !== "string" || body.notes.length > 3000 || !["under_review","approved","declined","withdrawn"].includes(body.status)) return c.json({error:"Invalid review update."},400);
    const db = c.get("db") as SupabaseClient;
    const target = await db.from("portal_access_requests").select("id,user_id,requested_role,status").eq("id",body.id).maybeSingle();
    if (target.error) return c.json({error:"Could not verify the application."},503);
    if (!target.data) return c.json({error:"Application not found."},404);
    const latest = await db.from("portal_access_requests").select("id,status").eq("user_id",target.data.user_id).eq("requested_role",target.data.requested_role).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(1).maybeSingle();
    if (latest.error) return c.json({error:"Could not verify the latest application."},503);
    if (latest.data?.id !== body.id || (body.expectedStatus !== undefined && body.expectedStatus !== target.data.status)) return c.json({error:"This application changed. Refresh before reviewing it."},409);
    if (!validApplicationTransition(target.data.status,body.status)) return c.json({error:"This review update is no longer valid."},409);
    const result = await db.from("portal_access_requests").update({status:body.status,internal_notes:body.notes,reviewed_by:actor,reviewed_at:new Date().toISOString()}).eq("id",body.id).eq("status",target.data.status).select("id").maybeSingle();
    if (result.error) return c.json({error:"Could not update this application."},503);
    if (!result.data) return c.json({error:"This application changed. Refresh and try again."},409);
    return c.json({saved:true});
  });
}
