// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
import { NextRequest, NextResponse } from "../../../../../../../shim/next-server";
import { auth } from "../../../../../../../shim/clerk";
import { supabaseAdmin } from "../../../../../../../shim/supabase-admin";
import { getEditionBySlug, userCanManageConference } from "../../../../../../features/conferences/server";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: edition, error: edError } = await getEditionBySlug(slug);
  if (edError || !edition) return NextResponse.json({ error: "Conference not found" }, { status: 404 });
  if (!(await userCanManageConference(userId, edition.id))) {
    return NextResponse.json({ error: "Organizer permission required" }, { status: 403 });
  }

  // 1. Fetch active reviewer members
  const { data: members, error: memError } = await supabaseAdmin
    .from("conference_members")
    .select("user_id, role, status, created_at")
    .eq("conference_edition_id", edition.id)
    .eq("role", "reviewer")
    .eq("status", "active");

  if (memError) return NextResponse.json({ error: memError.message }, { status: 500 });
  const userIds = (members || []).map((m) => m.user_id).filter(Boolean);

  // 2. Fetch profiles
  let profiles: any[] = [];
  if (userIds.length > 0) {
    const { data: profData } = await supabaseAdmin
      .from("user_profiles")
      .select("clerk_id, name, email, institution")
      .in("clerk_id", userIds);
    profiles = profData || [];
  }
  const profileMap = new Map(profiles.map((p) => [p.clerk_id, p]));

  // 3. Fetch active assignment counts for each reviewer in this edition
  const { data: assignments } = await supabaseAdmin
    .from("conference_review_assignments")
    .select("reviewer_user_id, submission:conference_submissions(conference_edition_id)")
    .in("reviewer_user_id", userIds);

  const workloadMap = new Map<string, number>();
  for (const asg of assignments || []) {
    const sub = Array.isArray(asg.submission) ? asg.submission[0] : asg.submission;
    if (sub?.conference_edition_id === edition.id) {
      workloadMap.set(asg.reviewer_user_id, (workloadMap.get(asg.reviewer_user_id) || 0) + 1);
    }
  }

  // 4. Also fetch accepted reviewer invitations to catch any reviewers whose accounts are active
  const { data: invitations } = await supabaseAdmin
    .from("conference_reviewer_invitations")
    .select("id, email, user_id, status")
    .eq("conference_edition_id", edition.id)
    .eq("status", "accepted");

  const reviewers = (members || [])
    .map((m) => {
      const prof = profileMap.get(m.user_id);
      const matchedInv = (invitations || []).find((inv) => inv.user_id === m.user_id);
      const email = prof?.email || matchedInv?.email || "";
      const name = prof?.name || (email ? email.split("@")[0] : "Active Reviewer");
      return {
        userId: m.user_id,
        name,
        email,
        institution: prof?.institution || null,
        activeAssignments: workloadMap.get(m.user_id) || 0,
        status: "active",
      };
    })
    .filter((r) => Boolean(r.email));

  return NextResponse.json({ reviewers });
}
