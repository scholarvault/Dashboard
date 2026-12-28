// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
import { NextRequest, NextResponse } from "../../../../../../../../../shim/next-server";
import { supabaseAdmin } from "../../../../../../../../../shim/supabase-admin";
import { getEditionBySlug, userCanManageConference } from "../../../../../../../../features/conferences/server";
import { auth } from "../../../../../../../../../shim/clerk";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string; id: string }> }
) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { slug, id } = await params;
  const { data: edition, error: editionError } = await getEditionBySlug(slug);
  if (editionError || !edition) {
    return NextResponse.json({ error: "Conference not found" }, { status: 404 });
  }

  const canManage = await userCanManageConference(userId, edition.id);
  if (!canManage) {
    return NextResponse.json({ error: "Organizer permission required" }, { status: 403 });
  }

  const number = new URL(_request.url).searchParams.get("version");
  if(number!==null&&!/^[1-9]\d{0,8}$/.test(number))return NextResponse.json({error:"Invalid version"},{status:400});
  const {data:paper,error:paperError}=await supabaseAdmin.from("conference_submissions").select("id").eq("conference_edition_id",edition.id).eq("id",id).maybeSingle();
  if(paperError||!paper)return NextResponse.json({error:"Paper unavailable"},{status:404});
  const query = supabaseAdmin
    .from("conference_submission_versions")
    .select("id, version_number, original_filename, storage_bucket, storage_path")
    .eq("submission_id", id);
  if(number!==null)query.eq("version_number",Number(number));
  const { data: version, error: versionError } = await query
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (versionError) {
    return NextResponse.json({ error: versionError.message }, { status: 500 });
  }

  if (!version || !version.storage_bucket || !version.storage_path) {
    return NextResponse.json({ error: "Manuscript file not found for this submission" }, { status: 404 });
  }

  const filename = version.original_filename || `abstract_manuscript_${id.slice(0, 8)}.pdf`;
  const { data: signedData, error: signedError } = await supabaseAdmin.storage
    .from(version.storage_bucket)
    .createSignedUrl(version.storage_path, 3600, { download: filename });

  if (signedError || !signedData?.signedUrl) {
    return NextResponse.json(
      { error: signedError?.message || "Could not generate download URL" },
      { status: 500 }
    );
  }

  return NextResponse.json({ url: signedData.signedUrl, filename });
}
