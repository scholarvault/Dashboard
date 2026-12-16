// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
import { NextRequest, NextResponse } from "../../../../../../../shim/next-server";
import { auth } from "../../../../../../../shim/clerk";
import { supabaseAdmin } from "../../../../../../../shim/supabase-admin";
import { getEditionBySlug, userCanManageConference } from "../../../../../../features/conferences/server";
import { sarvamChatCompletion, IS_SARVAM_ENABLED } from "../../../../../../lib/sarvam";

export const dynamic = "force-dynamic";

async function requireOrganizer(slug: string) {
  const { userId } = await auth();
  if (!userId) return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const { data: edition, error } = await getEditionBySlug(slug);
  if (error) return { response: NextResponse.json({ error: error.message }, { status: 500 }) };
  if (!edition) return { response: NextResponse.json({ error: "Conference not found" }, { status: 404 }) };
  if (!(await userCanManageConference(userId, edition.id))) {
    return { response: NextResponse.json({ error: "Organizer permission required" }, { status: 403 }) };
  }
  return { userId, edition };
}

function stripEmojis(text: string): string {
  return text.replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, "").trim();
}

// No hardcoded fallback — if AI fails, we return an error so the organizer can retry.

export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireOrganizer(slug);
  if (access.response || !access.userId || !access.edition) return access.response;

  try {
    const body = await request.json();
    const submissionId = String(body.submission_id || "").trim();
    const rawIntent = String(body.intent || "revision").toLowerCase();
    const intent = ["accept", "revision", "reject"].includes(rawIntent) ? rawIntent : "revision";

    let paperTitle = String(body.paper_title || "").trim();
    let paperAbstract = String(body.paper_abstract || "").trim();
    let trackName = String(body.track_name || "").trim();

    if (submissionId) {
      const { data: sub } = await supabaseAdmin
        .from("conference_submissions")
        .select("title, abstract, track:conference_tracks(name)")
        .eq("id", submissionId)
        .eq("conference_edition_id", access.edition.id)
        .maybeSingle();

      if (sub) {
        if (!paperTitle && sub.title) paperTitle = sub.title;
        if (!paperAbstract && sub.abstract) paperAbstract = sub.abstract;
        if (!trackName && (sub.track as any)?.name) trackName = (sub.track as any).name;
      }
    }

    const conferenceName = access.edition.name || "Conference Technical Committee";

    const systemPrompt = `You are the Program Chair for ${conferenceName}.
Write formal, authoritative, and constructive chair decision feedback for a submitted paper.
CRITICAL RULES:
1. NEVER include ANY emojis or symbols. Use only professional academic English.
2. Keep the output between 70 and 150 words.
3. Be direct, respectful, and scholarly. Address the authors directly ("The committee has reviewed...", "Please ensure...").`;

    let userInstruction = "";
    if (intent === "accept") {
      userInstruction = `Generate an ACCEPTANCE feedback comment for:
Title: "${paperTitle || "Submitted Paper"}"
Track: ${trackName || "General Track"}
Abstract:
${paperAbstract || "Abstract not provided. Evaluate on thematic title and general domain scope."}

Highlight the paper's specific methodological strengths and provide recommendations for the camera-ready version.`;
    } else if (intent === "reject") {
      userInstruction = `Generate a constructive, polite REJECTION comment for:
Title: "${paperTitle || "Submitted Paper"}"
Track: ${trackName || "General Track"}
Abstract:
${paperAbstract || "Abstract not provided. Evaluate on thematic title and general domain scope."}

Explain why empirical evidence or novelty is preliminary for this edition, detail the gaps respectfully referencing the paper's claims, and encourage future work.`;
    } else {
      userInstruction = `Generate a structured REVISION REQUEST comment for:
Title: "${paperTitle || "Submitted Paper"}"
Track: ${trackName || "General Track"}
Abstract:
${paperAbstract || "Abstract not provided. Evaluate on thematic title and general domain scope."}

Provide 3 numbered, actionable critique points specific to this paper's methodology and claims (baselines, metrics, reproducibility) and state that a point-by-point author rebuttal is required.`;
    }

    let generatedComment = "";
    const hasSarvam = Boolean(process.env.SARVAM_API_KEY || IS_SARVAM_ENABLED);

    if (hasSarvam) {
      try {
        const response = await sarvamChatCompletion(
          [
            { role: "system", content: systemPrompt },
            { role: "user", content: userInstruction },
          ],
          // Same fix as ai-review: deepseekv4.1-flash on /v2. sarvam-105b is a reasoning
          // model and truncates its reply on a 4000-token budget. Keep 3000 here: the
          // model spends ~1100 tokens reasoning before it writes the comment.
          { model: "deepseekv4.1-flash", temperature: 0.3, max_tokens: 3000, reasoning_effort: "low" }
        );
        if (response?.content) {
          let cleaned = stripEmojis(response.content).trim();
          if (
            (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
            (cleaned.startsWith("'") && cleaned.endsWith("'"))
          ) {
            cleaned = cleaned.slice(1, -1).trim();
          }
          generatedComment = cleaned;
        }
      } catch (err) {
        console.warn("[Suggest-Comment] Sarvam AI call failed:", err);
      }
    }

    if (!generatedComment) {
      return NextResponse.json(
        {
          success: false,
          error: "AI comment suggestion is temporarily unavailable. Please try again.",
          retryable: true,
        },
        { status: 503 }
      );
    }

    return NextResponse.json({
      success: true,
      comment: generatedComment,
      intent,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to generate comment suggestion" },
      { status: 500 }
    );
  }
}
