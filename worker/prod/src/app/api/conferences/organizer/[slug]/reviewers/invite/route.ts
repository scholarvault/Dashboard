// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
import { randomBytes, createHash } from "crypto";
import { clerkClient } from "../../../../../../../../shim/clerk";
import { NextRequest, NextResponse } from "../../../../../../../../shim/next-server";
import { supabaseAdmin } from "../../../../../../../../shim/supabase-admin";
import { getEditionBySlug, userCanManageConference } from "../../../../../../../features/conferences/server";
import { auth } from "../../../../../../../../shim/clerk";
import { isValidRecipientEmail, normalizeRecipientEmail } from "../../../../../../../features/conferences/recipientClaims";
import { scheduleConferenceEmail } from "../../../../../../../features/conferences/emailDelivery";

async function requireOrganizer(slug: string) {
  const { userId } = await auth();
  if (!userId) return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const { data: edition, error } = await getEditionBySlug(slug);
  if (error) return { response: NextResponse.json({ error: error.message }, { status: 500 }) };
  if (!edition) return { response: NextResponse.json({ error: "Conference edition not found" }, { status: 404 }) };
  if (!(await userCanManageConference(userId, edition.id))) return { response: NextResponse.json({ error: "Organizer permission required" }, { status: 403 }) };
  return { userId, edition };
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireOrganizer(slug);
  if (access.response || !access.edition || !access.userId) return access.response;
  const body = await request.json().catch(() => ({}));
  const email = normalizeRecipientEmail(body.email);
  const submissionId = String(body.submission_id || "").trim() || null;
  const trackId = String(body.track_id || "").trim() || null;
  const dueAt = body.due_at ? new Date(String(body.due_at)).toISOString() : null;
  const message = String(body.message || "").trim().slice(0, 2000) || null;
  if (!isValidRecipientEmail(email)) return NextResponse.json({ error: "Enter a valid reviewer email" }, { status: 400 });

  let submission: any = null;
  if (submissionId) {
    const result = await supabaseAdmin.from("conference_submissions").select("id,title,submission_number,owner_user_id,track_id,authors:conference_submission_authors(email,user_id)").eq("id", submissionId).eq("conference_edition_id", access.edition.id).maybeSingle();
    if (result.error) return NextResponse.json({ error: result.error.message }, { status: 500 });
    if (!result.data) return NextResponse.json({ error: "Submission not found in this edition" }, { status: 404 });
    submission = result.data;
    if ((submission.authors || []).some((author: any) => normalizeRecipientEmail(author.email) === email)) return NextResponse.json({ error: "An author or co-author cannot review this submission" }, { status: 409 });
  }

  const clerk = await clerkClient();
  const users = await clerk.users.getUserList({ emailAddress: [email], limit: 2 });
  const matchingUsers = users.data.filter((user) => user.emailAddresses.some((address) => normalizeRecipientEmail(address.emailAddress) === email && address.verification?.status === "verified"));
  if (matchingUsers.length > 1) return NextResponse.json({ error: "Multiple identities use this email. Resolve the identity before assigning a review." }, { status: 409 });
  const reviewerUserId = matchingUsers[0]?.id || null;
  if (reviewerUserId && (reviewerUserId === submission?.owner_user_id || (submission?.authors || []).some((author: any) => author.user_id === reviewerUserId))) return NextResponse.json({ error: "An author or co-author cannot review this submission" }, { status: 409 });

  // Check if reviewer is already an active member of this conference's committee
  let isExistingActiveReviewer = false;
  if (reviewerUserId) {
    const { data: existingMember } = await supabaseAdmin
      .from("conference_members")
      .select("id, status")
      .eq("conference_edition_id", access.edition.id)
      .eq("user_id", reviewerUserId)
      .eq("role", "reviewer")
      .eq("status", "active")
      .maybeSingle();
    if (existingMember) isExistingActiveReviewer = true;
  }

  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  const expiresAt = new Date(Date.now() + 7 * 86400000).toISOString();
  const invitationUrl = reviewerUserId ? "/reviewer" : `/reviewer/invitations/${rawToken}`;
  const status = reviewerUserId ? "accepted" : "invited";
  const { data: invitation, error } = await supabaseAdmin.from("conference_reviewer_invitations").insert({
    conference_edition_id: access.edition.id, email, user_id: reviewerUserId, track_id: trackId || submission?.track_id || null,
    submission_id: submissionId, status, token_hash: reviewerUserId ? null : tokenHash, invited_by: access.userId,
    expires_at: reviewerUserId ? null : expiresAt, responded_at: reviewerUserId ? new Date().toISOString() : null,
    accepted_by_user_id: reviewerUserId, due_at: dueAt, invitation_message: message,
  }).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: error.code === "23505" ? 409 : 500 });

  let assignment: any = null;
  if (reviewerUserId && submission) {
    await supabaseAdmin.from("conference_members").upsert({ conference_edition_id: access.edition.id, user_id: reviewerUserId, role: "reviewer", status: "active" }, { onConflict: "conference_edition_id,user_id,role" });
    const assignmentResult = await supabaseAdmin.from("conference_review_assignments").upsert({ submission_id: submission.id, reviewer_user_id: reviewerUserId, assigned_by: access.userId, status: "assigned", conflict_status: "none", due_at: dueAt }, { onConflict: "submission_id,reviewer_user_id" }).select("*").single();
    if (assignmentResult.error) return NextResponse.json({ error: assignmentResult.error.message }, { status: 500 });
    assignment = assignmentResult.data;
    await supabaseAdmin.from("conference_submissions").update({ review_status: "assigned", updated_at: new Date().toISOString() }).eq("id", submission.id);
    await supabaseAdmin.from("conference_notifications").insert({ user_id: reviewerUserId, conference_edition_id: access.edition.id, notification_type: "review_assigned", title: "New peer-review assignment", body: `${submission.submission_number}: ${submission.title}`, action_url: `/dashboard/reviewer/${assignment.id}` });
  }

  const templateKey = isExistingActiveReviewer ? "review_assigned" : "reviewer_invitation";
  const idempotencyKey = `${templateKey}:${invitation.id}:${Date.now()}`;
  const actionDeepLink = assignment ? `/dashboard/reviewer/${assignment.id}` : invitationUrl;

  await Promise.all([
    supabaseAdmin.from("conference_email_outbox").upsert({
      conference_edition_id: access.edition.id,
      event_key: templateKey,
      idempotency_key: idempotencyKey,
      recipient_email: email,
      recipient_user_id: reviewerUserId,
      template_key: templateKey,
      template_data: {
        conferenceName: access.edition.name,
        conferenceTag: access.edition.short_name || access.edition.name,
        paperTitle: submission?.title,
        submissionNumber: submission?.submission_number,
        recipientName: matchingUsers[0]?.firstName || "Reviewer",
        invitationUrl: actionDeepLink,
        actionUrl: actionDeepLink,
        dueAt,
        message,
      },
    }, { onConflict: "idempotency_key" }),
    supabaseAdmin.from("conference_audit_log").insert({
      organization_id: access.edition.organization_id,
      conference_edition_id: access.edition.id,
      actor_user_id: access.userId,
      action: isExistingActiveReviewer ? "reviewer.assigned_directly" : reviewerUserId ? "reviewer.invited_and_assigned" : "reviewer.invited",
      entity_type: "reviewer_invitation",
      entity_id: invitation.id,
      new_data: { email, submission_id: submissionId, track_id: trackId, due_at: dueAt, linked_user: Boolean(reviewerUserId), is_existing_reviewer: isExistingActiveReviewer, assignment_id: assignment?.id || null },
    }),
  ]);

  await scheduleConferenceEmail(idempotencyKey).catch(() => null);

  return NextResponse.json({
    invitation,
    assignment,
    linkedUser: Boolean(reviewerUserId),
    isExistingReviewer: isExistingActiveReviewer,
    message: isExistingActiveReviewer
      ? "Reviewer is active. Directly assigned to paper and notified."
      : reviewerUserId
      ? "Reviewer assigned and notified."
      : "Secure reviewer invitation queued.",
  }, { status: 201 });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireOrganizer(slug);
  if (access.response || !access.edition || !access.userId) return access.response;

  const url = new URL(request.url);
  const invitationId = url.searchParams.get("invitationId") || url.searchParams.get("id");
  const assignmentId = url.searchParams.get("assignmentId");

  if (!invitationId && !assignmentId) {
    return NextResponse.json({ error: "invitationId or assignmentId is required" }, { status: 400 });
  }

  // 1. Revoke / delete invitation
  if (invitationId) {
    const { data: inv, error: invFetchErr } = await supabaseAdmin
      .from("conference_reviewer_invitations")
      .select("id, email, submission_id, status")
      .eq("id", invitationId)
      .eq("conference_edition_id", access.edition.id)
      .maybeSingle();

    if (invFetchErr || !inv) {
      return NextResponse.json({ error: "Invitation not found in this edition" }, { status: 404 });
    }

    const { error: delErr } = await supabaseAdmin
      .from("conference_reviewer_invitations")
      .delete()
      .eq("id", invitationId);

    if (delErr) {
      return NextResponse.json({ error: delErr.message }, { status: 500 });
    }

    // Cancel pending outbox emails for this invitation
    await supabaseAdmin
      .from("conference_email_outbox")
      .delete()
      .eq("conference_edition_id", access.edition.id)
      .eq("recipient_email", inv.email)
      .eq("status", "pending");

    // Recalculate review_status for the submission
    if (inv.submission_id) {
      const { data: remainingAsg } = await supabaseAdmin
        .from("conference_review_assignments")
        .select("id")
        .eq("submission_id", inv.submission_id);

      if (!remainingAsg || remainingAsg.length === 0) {
        await supabaseAdmin
          .from("conference_submissions")
          .update({ review_status: "unassigned", updated_at: new Date().toISOString() })
          .eq("id", inv.submission_id);
      }
    }

    await supabaseAdmin.from("conference_audit_log").insert({
      organization_id: access.edition.organization_id,
      conference_edition_id: access.edition.id,
      actor_user_id: access.userId,
      action: "reviewer_invitation.revoked",
      entity_type: "reviewer_invitation",
      entity_id: invitationId,
      new_data: { email: inv.email, submission_id: inv.submission_id },
    });

    return NextResponse.json({ success: true, action: "invitation_revoked", id: invitationId });
  }

  // 2. Remove / unassign active reviewer assignment
  if (assignmentId) {
    const { data: asg, error: asgFetchErr } = await supabaseAdmin
      .from("conference_review_assignments")
      .select("id, submission_id, reviewer_user_id, status")
      .eq("id", assignmentId)
      .maybeSingle();

    if (asgFetchErr || !asg) {
      return NextResponse.json({ error: "Assignment not found" }, { status: 404 });
    }

    const { error: delErr } = await supabaseAdmin
      .from("conference_review_assignments")
      .delete()
      .eq("id", assignmentId);

    if (delErr) {
      return NextResponse.json({ error: delErr.message }, { status: 500 });
    }

    // Recalculate review_status for the submission
    if (asg.submission_id) {
      const { data: remainingAsg } = await supabaseAdmin
        .from("conference_review_assignments")
        .select("id")
        .eq("submission_id", asg.submission_id);

      if (!remainingAsg || remainingAsg.length === 0) {
        await supabaseAdmin
          .from("conference_submissions")
          .update({ review_status: "unassigned", updated_at: new Date().toISOString() })
          .eq("id", asg.submission_id);
      }
    }

    await supabaseAdmin.from("conference_audit_log").insert({
      organization_id: access.edition.organization_id,
      conference_edition_id: access.edition.id,
      actor_user_id: access.userId,
      action: "reviewer_assignment.removed",
      entity_type: "reviewer_assignment",
      entity_id: assignmentId,
      new_data: { submission_id: asg.submission_id, reviewer_user_id: asg.reviewer_user_id },
    });

    return NextResponse.json({ success: true, action: "assignment_removed", id: assignmentId });
  }

  return NextResponse.json({ error: "Invalid request" }, { status: 400 });
}
