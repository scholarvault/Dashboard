// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
// Fix (12 Dec 2026): conference_notifications has no `metadata` column; inserts carrying it failed silently.
import { NextRequest, NextResponse } from "../../../../../../../shim/next-server";
import { scheduleConferenceEmail } from "../../../../../../features/conferences/emailDelivery";
import { auth, clerkClient } from "../../../../../../../shim/clerk";
import { supabaseAdmin } from "../../../../../../../shim/supabase-admin";

async function getAssignment(id: string, userId: string) {
  return supabaseAdmin
    .from("conference_review_assignments")
    .select(
      "*, submission:conference_submissions(*, track:conference_tracks(name), authors:conference_submission_authors(name,institution), versions:conference_submission_versions(id,version_number,version_type,original_filename,storage_bucket,storage_path,created_at)), review:conference_reviews(*)"
    )
    .eq("id", id)
    .eq("reviewer_user_id", userId)
    .maybeSingle();
}

type SubmittedAssignment = {
  id: string;
  submission: {
    conference_edition_id: string;
    submission_number: string;
    title: string;
  };
};
type OrganizerMember = { user_id: string | null; role: string };

async function notifyOrganizerOfSubmittedReview(
  assignment: SubmittedAssignment,
  reviewId: string
) {
  const editionId = assignment.submission.conference_edition_id;
  const [{ data: members }, { data: edition }] = await Promise.all([
    supabaseAdmin
      .from("conference_members")
      .select("user_id,role")
      .eq("conference_edition_id", editionId)
      .eq("status", "active")
      .in("role", ["chair", "organizer"]),
    supabaseAdmin
      .from("conference_editions")
      .select("name,slug")
      .eq("id", editionId)
      .maybeSingle(),
  ]);
  const uniqueIds = Array.from(
    new Set(
      (members || [])
        .map((member: OrganizerMember) => member.user_id)
        .filter(Boolean)
    )
  ) as string[];
  if (!uniqueIds.length) return;
  const clerk = await clerkClient();
  await Promise.all(
    uniqueIds.map(async (organizerUserId) => {
      const organizer = await clerk.users.getUser(organizerUserId).catch(() => null);
      const email =
        organizer?.primaryEmailAddress?.emailAddress ||
        organizer?.emailAddresses.find(
          (address) => address.verification?.status === "verified"
        )?.emailAddress;
      const tasks: PromiseLike<unknown>[] = [
        supabaseAdmin.from("conference_notifications").insert({
          user_id: organizerUserId,
          conference_edition_id: editionId,
          notification_type: "review_submitted",
          title: "Confidential review submitted",
          body: `${assignment.submission.submission_number}: ${assignment.submission.title}`,
          action_url: "/organizer/submissions",
        }),
      ];
      if (email)
        tasks.push(
          supabaseAdmin.from("conference_email_outbox").upsert(
            {
              conference_edition_id: editionId,
              event_key: "review_submitted",
              idempotency_key: `review_submitted:${reviewId}:${organizerUserId}`,
              recipient_email: email,
              recipient_user_id: organizerUserId,
              template_key: "review_submitted",
              template_data: {
                conferenceName: edition?.name || "ScholarVault Conference",
                paperTitle: assignment.submission.title,
                submissionNumber: assignment.submission.submission_number,
                actionUrl: "/organizer/submissions",
              },
            },
            { onConflict: "idempotency_key" }
          )
        );
      await Promise.all(tasks);
      if (email)
        scheduleConferenceEmail(`review_submitted:${reviewId}:${organizerUserId}`);
    })
  );
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { userId } = await auth();
  if (!userId)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const { data, error } = await getAssignment(id, userId);
  if (error)
    return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data)
    return NextResponse.json(
      { error: "Review assignment not found" },
      { status: 404 }
    );

  let documentUrl: string | null = null;
  const latestVersion = (data.submission?.versions || []).slice(-1)[0];
  if (latestVersion?.storage_bucket && latestVersion?.storage_path) {
    const { data: signedData } = await supabaseAdmin.storage
      .from(latestVersion.storage_bucket)
      .createSignedUrl(latestVersion.storage_path, 3600);
    documentUrl = signedData?.signedUrl || null;
  }

  // Double-blind (port fix, 12 Dec 2026): a reviewer never receives who wrote the paper or the author's private
  // answers. Only the paper itself goes out.
  const { authors: _authors, owner_user_id: _owner, custom_answers: _answers, guest_author_id: _guest, ...paper } = (data.submission || {}) as Record<string, unknown>;
  return NextResponse.json({
    assignment: { ...data, submission: paper, document_url: null },
  });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { userId } = await auth();
  if (!userId)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const { data: assignment, error } = await getAssignment(id, userId);
  if (error)
    return NextResponse.json({ error: error.message }, { status: 500 });
  if (!assignment)
    return NextResponse.json(
      { error: "Review assignment not found" },
      { status: 404 }
    );
  if (["declined", "cancelled"].includes(assignment.status))
    return NextResponse.json(
      { error: "This assignment is not active" },
      { status: 409 }
    );
  const body = await request.json();
  if (body.action === "conflict") {
    const conflict = Boolean(body.has_conflict);
    await supabaseAdmin
      .from("conference_review_assignments")
      .update({
        conflict_status: conflict ? "declared" : "none",
        status: conflict ? "declined" : "accepted",
      })
      .eq("id", assignment.id);
    return NextResponse.json({ success: true });
  }
  const recommendation = String(body.recommendation || "");
  if (
    !["accept", "minor_revision", "major_revision", "reject"].includes(
      recommendation
    )
  )
    return NextResponse.json(
      { error: "Select a recommendation" },
      { status: 400 }
    );
  const submit = Boolean(body.submit);
  // A review is sent only after the paper was opened through the tracked route (port rule, 12 Dec 2026).
  if (submit && !assignment.manuscript_downloaded_at)
    return NextResponse.json({ error: "Open the paper before you submit your review." }, { status: 409 });
  const now = new Date().toISOString();
  const { data: review, error: reviewError } = await supabaseAdmin
    .from("conference_reviews")
    .upsert(
      {
        assignment_id: assignment.id,
        scores:
          body.scores && typeof body.scores === "object" ? body.scores : {},
        recommendation,
        comments_to_author:
          String(body.comments_to_author || "")
            .trim()
            .slice(0, 20000) || null,
        confidential_comments:
          String(body.confidential_comments || "")
            .trim()
            .slice(0, 20000) || null,
        status: submit ? "submitted" : "draft",
        submitted_at: submit ? now : null,
        updated_at: now,
      },
      { onConflict: "assignment_id" }
    )
    .select("*")
    .single();
  if (reviewError)
    return NextResponse.json({ error: reviewError.message }, { status: 500 });
  await supabaseAdmin
    .from("conference_review_assignments")
    .update({
      status: submit ? "completed" : "in_progress",
      completed_at: submit ? now : null,
    })
    .eq("id", assignment.id);
  if (submit) {
    const { count } = await supabaseAdmin
      .from("conference_review_assignments")
      .select("*", { count: "exact", head: true })
      .eq("submission_id", assignment.submission.id)
      .not("status", "in", '("completed","cancelled")');
    await supabaseAdmin
      .from("conference_submissions")
      .update({
        review_status: count === 0 ? "completed" : "in_progress",
        updated_at: now,
      })
      .eq("id", assignment.submission.id);
    await Promise.all([
      supabaseAdmin.from("conference_submission_events").insert({
        submission_id: assignment.submission.id,
        event_type: "review_submitted",
        new_state: { assignment_id: assignment.id, recommendation },
        actor_user_id: userId,
        visible_to_author: false,
      }),
      supabaseAdmin.from("conference_audit_log").insert({
        conference_edition_id: assignment.submission.conference_edition_id,
        actor_user_id: userId,
        action: "review.submitted",
        entity_type: "review",
        entity_id: review.id,
        new_data: { assignment_id: assignment.id, recommendation },
      }),
    ]);
    await notifyOrganizerOfSubmittedReview(assignment, review.id);
  }
  return NextResponse.json({ review });
}
