// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
import { NextRequest, NextResponse } from "../../../../../../../../shim/next-server";
import { auth } from "../../../../../../../../shim/clerk";
import { supabaseAdmin } from "../../../../../../../../shim/supabase-admin";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const { data: assignment, error: assignmentError } = await supabaseAdmin
    .from("conference_review_assignments")
    .select("id, submission_id, reviewer_user_id, status, submission:conference_submissions(id, conference_edition_id, title, submission_number)")
    .eq("id", id)
    .eq("reviewer_user_id", userId)
    .maybeSingle();

  if (assignmentError) {
    return NextResponse.json({ error: assignmentError.message }, { status: 500 });
  }
  if (!assignment) {
    return NextResponse.json({ error: "Review assignment not found" }, { status: 404 });
  }

  const { data: version, error: versionError } = await supabaseAdmin
    .from("conference_submission_versions")
    .select("id, version_number, original_filename, storage_bucket, storage_path")
    .eq("submission_id", assignment.submission_id)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (versionError) {
    return NextResponse.json({ error: versionError.message }, { status: 500 });
  }
  if (!version || !version.storage_bucket || !version.storage_path) {
    return NextResponse.json({ error: "Manuscript file not found" }, { status: 404 });
  }

  const filename = version.original_filename || "manuscript.pdf";
  const { data: signedData, error: signedError } = await supabaseAdmin.storage
    .from(version.storage_bucket)
    .createSignedUrl(version.storage_path, 300, { download: filename });

  if (signedError || !signedData?.signedUrl) {
    return NextResponse.json(
      { error: signedError?.message || "Could not generate download URL" },
      { status: 500 }
    );
  }

  const now = new Date().toISOString();
  // Update assignment downloaded timestamp
  await supabaseAdmin
    .from("conference_review_assignments")
    .update({ manuscript_downloaded_at: now })
    .eq("id", assignment.id);

  // Record audit events for organizer visibility (hidden from authors)
  const submissionRecord = assignment.submission as unknown as { id: string; conference_edition_id: string } | null;
  const submissionId = submissionRecord?.id || assignment.submission_id;
  const editionId = submissionRecord?.conference_edition_id;

  const logPromises: PromiseLike<unknown>[] = [
    supabaseAdmin.from("conference_submission_events").insert({
      submission_id: submissionId,
      event_type: "reviewer_document_downloaded",
      actor_user_id: userId,
      visible_to_author: false,
      new_state: {
        assignment_id: assignment.id,
        version_id: version.id,
        filename,
        downloaded_at: now,
      },
    }),
  ];

  if (editionId) {
    logPromises.push(
      supabaseAdmin.from("conference_audit_log").insert({
        conference_edition_id: editionId,
        actor_user_id: userId,
        action: "reviewer.document_downloaded",
        entity_type: "submission",
        entity_id: submissionId,
        new_data: {
          assignment_id: assignment.id,
          filename,
        },
      })
    );
  }

  await Promise.all(logPromises);

  return NextResponse.json({
    url: signedData.signedUrl,
    filename,
  });
}
