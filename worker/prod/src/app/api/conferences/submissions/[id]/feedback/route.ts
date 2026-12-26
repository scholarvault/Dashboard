// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
import { NextRequest, NextResponse } from "../../../../../../../shim/next-server";
import { auth } from "../../../../../../../shim/clerk";
import {scope} from "../../../../../../../shim/context";
import {myPaper} from "../../../../../../../../paper-access";
import { supabaseAdmin } from "../../../../../../../shim/supabase-admin";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;

  // 1. Verify the submission belongs to this user
  const {env,request}=scope();
  const {data:submission,error}=await myPaper(supabaseAdmin,userId,env,new URL(request.url).origin,"id",{id});
  if(error)return NextResponse.json({error:"Could not load this submission."},{status:502});
  if (!submission) return NextResponse.json({ error: "Submission not found" }, { status: 404 });

  // 1.5 Get assignment IDs
  const { data: assignments } = await supabaseAdmin
    .from("conference_review_assignments")
    .select("id")
    .eq("submission_id", id)
    .in("status", ["in_progress", "completed"]);

  const assignmentIds = assignments?.map((a: any) => a.id) || [];

  let reviews: any[] = [];

  // 2. Fetch submitted reviews (only author-visible fields)
  if (assignmentIds.length > 0) {
    const { data: fetchedReviews } = await supabaseAdmin
      .from("conference_reviews")
      .select("comments_to_author, recommendation, scores, submitted_at, assignment_id")
      .eq("status", "submitted")
      .in("assignment_id", assignmentIds);
    
    if (fetchedReviews) {
      reviews = fetchedReviews;
    }
  }

  // 3. Fetch latest decision (only public fields)
  const { data: decisions } = await supabaseAdmin
    .from("conference_decisions")
    .select("decision, public_comments, decided_at")
    .eq("submission_id", id)
    .order("decided_at", { ascending: false })
    .limit(1);

  return NextResponse.json({
    reviews: reviews.map((r: any, i: number) => ({
      reviewerLabel: `Reviewer ${i + 1}`,
      recommendation: r.recommendation,
      commentsToAuthor: r.comments_to_author,
      scores: r.scores,
      submittedAt: r.submitted_at,
    })),
    decision: decisions?.[0] ? {
      decision: decisions[0].decision,
      publicComments: decisions[0].public_comments,
      decidedAt: decisions[0].decided_at,
    } : null,
  }, { headers: { "Cache-Control": "private, no-store" } });
}
