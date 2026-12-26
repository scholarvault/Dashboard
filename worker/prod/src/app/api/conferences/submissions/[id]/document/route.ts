// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
/* eslint-disable @typescript-eslint/no-explicit-any -- Submission relation payloads are validated at this API boundary. */

import { NextRequest, NextResponse } from "../../../../../../../shim/next-server";
import { auth } from "../../../../../../../shim/clerk";
import { supabaseAdmin } from "../../../../../../../shim/supabase-admin";
import {scope} from "../../../../../../../shim/context";
import {myPaper,productionPaperEmails} from "../../../../../../../../paper-access";
import { getGuestSession } from "../../../../../../features/conferences/guestAccess";

/**
 * Author-only download of the manuscript PDF attached to a submission.
 *
 * Access is granted to:
 *  - the signed-in owner (`owner_user_id`), or
 *  - a verified signed-in guest owner, or an explicitly linked coauthor with a verified address, or
 *  - a guest author holding a live magic-link session cookie.
 *
 * Everyone else gets 404, not 403, so submission IDs cannot be probed.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const { data: submission, error: submissionError } = await supabaseAdmin
    .from("conference_submissions")
    .select("id,owner_user_id,authors:conference_submission_authors(email,user_id)")
    .eq("id", id)
    .maybeSingle();

  if (submissionError) {
    return NextResponse.json({ error: "Could not load this submission.", code: "load_failed" }, { status: 500 });
  }
  if (!submission) {
    return NextResponse.json({ error: "Submission not found", code: "not_found" }, { status: 404 });
  }

  let allowed = Boolean(await getGuestSession(request, submission.id));

  if (!allowed) {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized", code: "unauthorized" }, { status: 401 });
    }

    const {env,request:raw}=scope();
    // The same policy used for listing applies to direct private downloads.
    const access=await myPaper(supabaseAdmin,userId,env,new URL(raw.url).origin,"id",{id:submission.id});
    if(access.error)return NextResponse.json({error:"Could not load this submission."},{status:502});
    allowed=!!access.data;
    // Preserve an explicitly linked coauthor's existing download right on a
    // signed-in submission. Never grant a guest paper belonging to another
    // owner merely because someone entered an email in an author row.
    if(!allowed&&submission.owner_user_id){
      const emails=await productionPaperEmails(userId,env,new URL(raw.url).origin);
      allowed=(submission.authors||[]).some((a:any)=>a.user_id===userId&&emails.includes(String(a.email||"").trim().toLowerCase()));
    }
  }

  if (!allowed) {
    return NextResponse.json({ error: "Submission not found", code: "forbidden" }, { status: 404 });
  }

  const { data: version, error: versionError } = await supabaseAdmin
    .from("conference_submission_versions")
    .select("id,version_number,original_filename,storage_bucket,storage_path")
    .eq("submission_id", submission.id)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (versionError) {
    return NextResponse.json({ error: "Could not load your file.", code: "load_failed" }, { status: 500 });
  }
  if (!version || !version.storage_bucket || !version.storage_path) {
    return NextResponse.json({ error: "No file is attached to this submission.", code: "no_file" }, { status: 404 });
  }

  const filename = version.original_filename || `abstract_${submission.id.slice(0, 8)}.pdf`;
  const { data: signed, error: signedError } = await supabaseAdmin.storage
    .from(version.storage_bucket)
    .createSignedUrl(version.storage_path, 3600, { download: filename });

  if (signedError || !signed?.signedUrl) {
    return NextResponse.json({ error: "Could not prepare your download.", code: "sign_failed" }, { status: 500 });
  }

  return NextResponse.json(
    { url: signed.signedUrl, filename },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
