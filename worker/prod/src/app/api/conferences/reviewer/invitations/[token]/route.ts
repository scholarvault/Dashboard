// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
import { createHash } from "crypto";
import { auth, currentUser } from "../../../../../../../shim/clerk";
import { NextResponse } from "../../../../../../../shim/next-server";
import { supabaseAdmin } from "../../../../../../../shim/supabase-admin";
import { getVerifiedPrimaryEmail, isRecipientClaimToken } from "../../../../../../features/conferences/recipientClaims";

export async function POST(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ outcome: "unauthorized", error: "Sign in to respond" }, { status: 401 });
  const user = await currentUser();
  const email = getVerifiedPrimaryEmail(user);
  if (!email) return NextResponse.json({ outcome: "unverified_email", error: "Verify your primary email first" }, { status: 409 });
  const { token } = await params;
  if (!isRecipientClaimToken(token)) return NextResponse.json({ outcome: "invalid", error: "Invitation link is invalid" }, { status: 404 });
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const { data: invitation, error } = await supabaseAdmin.from("conference_reviewer_invitations").select("*, edition:conference_editions(name,slug,organization_id), submission:conference_submissions(id,title,submission_number,owner_user_id,authors:conference_submission_authors(email,user_id))").eq("token_hash", tokenHash).maybeSingle();
  if (error) return NextResponse.json({ outcome: "invalid", error: error.message }, { status: 500 });
  if (!invitation) return NextResponse.json({ outcome: "invalid", error: "Invitation not found" }, { status: 404 });
  if (invitation.status !== "invited") return NextResponse.json({ outcome: invitation.status, error: `Invitation is ${invitation.status}` }, { status: 409 });
  if (invitation.expires_at && new Date(invitation.expires_at).getTime() <= Date.now()) {
    await supabaseAdmin.from("conference_reviewer_invitations").update({ status: "expired" }).eq("id", invitation.id).eq("status", "invited");
    return NextResponse.json({ outcome: "expired", error: "Invitation expired" }, { status: 410 });
  }
  if (email !== String(invitation.email).toLowerCase()) return NextResponse.json({ outcome: "wrong_email", error: `Sign in with ${invitation.email}` }, { status: 403 });
  const submission = Array.isArray(invitation.submission) ? invitation.submission[0] : invitation.submission;
  if (submission && (submission.owner_user_id === userId || (submission.authors || []).some((author: any) => author.user_id === userId || String(author.email).toLowerCase() === email))) return NextResponse.json({ outcome: "conflict", error: "Authors and co-authors cannot accept this review" }, { status: 409 });

  let assignment: any = null;
  if (submission) {
    const assignmentResult = await supabaseAdmin.from("conference_review_assignments").upsert({ submission_id: submission.id, reviewer_user_id: userId, assigned_by: invitation.invited_by, status: "assigned", conflict_status: "none", due_at: invitation.due_at }, { onConflict: "submission_id,reviewer_user_id" }).select("*").single();
    if (assignmentResult.error) return NextResponse.json({ outcome: "error", error: assignmentResult.error.message }, { status: 500 });
    assignment = assignmentResult.data;
    await supabaseAdmin.from("conference_submissions").update({ review_status: "assigned", updated_at: new Date().toISOString() }).eq("id", submission.id);
  }
  const now = new Date().toISOString();
  await Promise.all([
    supabaseAdmin.from("conference_reviewer_invitations").update({ status: "accepted", user_id: userId, accepted_by_user_id: userId, responded_at: now, token_hash: null }).eq("id", invitation.id).eq("status", "invited"),
    supabaseAdmin.from("conference_members").upsert({ conference_edition_id: invitation.conference_edition_id, user_id: userId, role: "reviewer", status: "active" }, { onConflict: "conference_edition_id,user_id,role" }),
    assignment ? supabaseAdmin.from("conference_notifications").insert({ user_id: userId, conference_edition_id: invitation.conference_edition_id, notification_type: "review_assigned", title: "Peer-review assignment ready", body: `${submission.submission_number}: ${submission.title}`, action_url: `/dashboard/reviewer/${assignment.id}` }) : Promise.resolve({ error: null }),
    supabaseAdmin.from("conference_audit_log").insert({ organization_id: (Array.isArray(invitation.edition) ? invitation.edition[0] : invitation.edition)?.organization_id || null, conference_edition_id: invitation.conference_edition_id, actor_user_id: userId, action: "reviewer.invitation_accepted", entity_type: "reviewer_invitation", entity_id: invitation.id, new_data: { assignment_id: assignment?.id || null, user_id: userId } }),
  ]);
  return NextResponse.json({ outcome: "accepted", assignmentId: assignment?.id || null, next: assignment ? `/dashboard/reviewer/${assignment.id}` : "/reviewer" });
}
