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

/**
 * The model is asked for three numbered points and returns them as a single
 * paragraph: "1. ... 2. ... 3. ...". Dropped into the chair-decision textarea
 * and the decision email, that reads as one wall of text, so each point is put
 * on its own line here rather than in every place that displays it.
 */
function formatNumberedPoints(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "";
  // Already a list: keep the line breaks the model produced.
  if (/\n\s*\d{1,2}\.\s/.test(trimmed)) return trimmed;
  // Split only on a number followed by a dot and a space, so decimals such as
  // 3.0 and version strings are never broken apart.
  const parts = trimmed.split(/\s+(?=\d{1,2}\.\s)/);
  if (parts.length < 2) return trimmed;
  return parts.map((part) => part.trim()).join("\n\n");
}

type AgentReport = {
  name: string;
  score: number;
  feedback: string;
};

type AiCommitteeReview = {
  consensus: {
    verdict: string;
    score: number;
    summary: string;
    chair_comment: string;
  };
  agents: AgentReport[];
  submission_id?: string;
  created_at: string;
};

export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireOrganizer(slug);
  if (access.response || !access.userId || !access.edition) return access.response;

  try {
    const body = await request.json();
    const submissionId = String(body.submission_id || "").trim();

    let paperTitle = String(body.title || "").trim();
    let paperAbstract = String(body.abstract || "").trim();
    let trackName = String(body.track || "").trim();

    if (submissionId) {
      const { data: sub } = await supabaseAdmin
        .from("conference_submissions")
        .select("id, submission_number, title, abstract, track:conference_tracks(name)")
        .eq("id", submissionId)
        .eq("conference_edition_id", access.edition.id)
        .maybeSingle();

      if (!sub) return NextResponse.json({success:false,error:"Submission not found."},{status:404});
      const latest=await supabaseAdmin.from("conference_submission_versions").select("version_type,uploaded_by_guest_id").eq("submission_id",submissionId).order("version_number",{ascending:false}).limit(1).maybeSingle();
      if(latest.error)return NextResponse.json({success:false,error:"Could not check the current manuscript version."},{status:503});
      if(latest.data?.version_type==="revision"&&latest.data.uploaded_by_guest_id)
        return NextResponse.json({success:false,error:"The current revision is a PDF. Open the revised manuscript or assign a reviewer; AI review of the original abstract is not valid for this version."},{status:409});
      if (sub) {
        if (!paperTitle && sub.title) paperTitle = sub.title;
        if (!paperAbstract && sub.abstract) paperAbstract = sub.abstract;
        if (!trackName && (sub.track as any)?.name) trackName = (sub.track as any).name;
      }
    }

    const conferenceName = access.edition.name || "Academic Conference";

    const systemPrompt = `You are an automated academic peer review committee for ${conferenceName}, consisting of three expert evaluation agents:
1. Methodology Auditor: Evaluates algorithm formulation, mathematical soundness, experimental reproducibility, and hardware/software design relevant to the paper's specific domain.
2. Literature & Novelty Specialist: Evaluates state-of-the-art citation breadth, novelty over existing baselines, and scholarly contribution within the paper's field.
3. Empirical Evidence Checker: Scrutinizes experimental data, statistical confidence, baseline benchmarks, error metrics, and testbed validity as described in the paper.

CRITICAL RULES:
1. Output MUST be pure JSON with NO markdown code blocks (\`\`\`json) and NO comments.
2. ZERO EMOJIS anywhere. Use only professional academic English.
3. Every agent MUST reference specific claims, methods, or terms from the paper's title and abstract. Generic boilerplate feedback is strictly forbidden.
4. Score each agent independently on a 1-5 scale based on the paper's actual merits (3: Developing / Revision Needed, 4: Good / Accept, 5: Excellent / Strong Accept). The minimum score is 3. Never score below 3.
5. The consensus verdict must be either "Accept" or "Minor Revision". "Reject" and "Major Revision" are NOT permitted: this is a student and early-career summit and the committee's purpose is to strengthen the work, not to turn it away.
6. Tone is mandatory: every sentence must be constructive and encouraging. Open each agent's feedback with what the work does well, then state the improvement. Never use the words reject, poor, weak, fail, failure, or inadequate.
7. The chair_comment must contain exactly 3 numbered, paper-specific, actionable revision points that reference the paper's actual methodology, claims, or domain. Put each point on its own line, separated by a blank line, as "1. ...", "2. ...", "3. ...". Never run them together into one paragraph.
8. Return exactly this JSON structure:
{
  "consensus": {
    "verdict": "<Accept | Minor Revision>",
    "score": "<float 3.0 to 5.0>",
    "summary": "<Short synthesis of findings under 40 words, referencing the paper's specific contribution>",
    "chair_comment": "<3 numbered actionable points specific to this paper's methodology and claims>"
  },
  "agents": [
    {
      "name": "Methodology Auditor",
      "score": "<integer 1 to 5>",
      "feedback": "<30-60 word critique referencing specific methods or claims from the abstract>"
    },
    {
      "name": "Literature & Novelty Specialist",
      "score": "<integer 1 to 5>",
      "feedback": "<30-60 word critique referencing the paper's novelty claims and domain positioning>"
    },
    {
      "name": "Empirical Evidence Checker",
      "score": "<integer 1 to 5>",
      "feedback": "<30-60 word critique referencing specific experimental claims or data from the abstract>"
    }
  ]
}`;

    const userPrompt = `Evaluate this paper for ${conferenceName}:
Paper Title: "${paperTitle || "Submitted Research Paper"}"
Thematic Track: ${trackName || "General Track"}
Abstract:
${paperAbstract || "Abstract not provided. Evaluate on thematic title and general domain scope."}

IMPORTANT: Your review MUST be specific to this paper. Reference the paper's actual title, methods, and claims. Do not produce generic feedback.
`;

function extractJsonObject(text: string): any {
  if (!text || typeof text !== "string") return null;

  try {
    return JSON.parse(text.trim());
  } catch {}

  const codeBlockMatch = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (codeBlockMatch && codeBlockMatch[1]) {
    try {
      return JSON.parse(codeBlockMatch[1].trim());
    } catch {}
  }

  const firstBrace = text.indexOf("{");
  const lastBrace = text.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const candidate = text.slice(firstBrace, lastBrace + 1).trim();
    try {
      return JSON.parse(candidate);
    } catch {}
  }

  return null;
}

    let parsedReview: AiCommitteeReview | null = null;
    const hasSarvam = Boolean(process.env.SARVAM_API_KEY || IS_SARVAM_ENABLED);

    if (hasSarvam) {
      try {
        const response = await sarvamChatCompletion(
          [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
          // deepseekv4.1-flash runs on Sarvam's /v2 endpoint (see src/lib/sarvam.ts).
          // sarvam-105b is a reasoning model: on a 4000-token budget it spends ~3800
          // tokens thinking and the JSON is truncated mid-string, which surfaced as
          // "The language model did not return a valid review." Do not pin 105B here.
          { model: "deepseekv4.1-flash", temperature: 0.3, max_tokens: 4000, reasoning_effort: "low" }
        );

        const rawContent = response?.content || "";
        if (rawContent) {
          const data = extractJsonObject(rawContent);
          if (data?.consensus && Array.isArray(data?.agents) && data.agents.length >= 3) {
            const rawConsensusScore = typeof data.consensus.score === "number" ? data.consensus.score : 0;
            const scaledConsensusScore = rawConsensusScore > 5
              ? Number((rawConsensusScore / 2).toFixed(1))
              : Number(rawConsensusScore.toFixed(1));
            // Floor at 3.0: SVRIAS does not publish a demoralising score for a student paper.
            const normalizedConsensusScore = Math.min(5, Math.max(3, scaledConsensusScore || 3));

            parsedReview = {
              consensus: {
                verdict: stripEmojis(String(data.consensus.verdict || "Pending Review")),
                score: normalizedConsensusScore,
                summary: stripEmojis(String(data.consensus.summary || "")),
                chair_comment: formatNumberedPoints(
                  stripEmojis(String(data.consensus.chair_comment || "")),
                ),
              },
              agents: data.agents.map((ag: any) => {
                const s = typeof ag.score === "number" ? ag.score : 0;
                const scaledAgentScore = s > 5 ? Math.round(s / 2) : Math.round(s);
                return {
                  name: stripEmojis(String(ag.name || "Reviewer")),
                  score: Math.min(5, Math.max(3, scaledAgentScore || 3)),
                  feedback: stripEmojis(String(ag.feedback || "")),
                };
              }),
              submission_id: submissionId || undefined,
              created_at: new Date().toISOString(),
            };
          }
        }
      } catch (err) {
        console.warn("[AI-Review] Sarvam AI call or parsing failed:", err);
      }
    }

    if (!parsedReview) {
      // Do NOT serve a fake/hardcoded review — signal failure so the UI can retry
      return NextResponse.json(
        {
          success: false,
          error: "AI review is temporarily unavailable. The language model did not return a valid review. Please try again in a few moments.",
          retryable: true,
        },
        { status: 503 }
      );
    }

    if (submissionId) {
      await supabaseAdmin.from("conference_audit_log").insert({
        organization_id: access.edition.organization_id,
        conference_edition_id: access.edition.id,
        actor_user_id: access.userId,
        action: "submission.ai_reviewed",
        entity_type: "submission",
        entity_id: submissionId,
        // Port fix (13 Dec 2026): keep the whole report (agents' notes, chair comment) so it survives a reload.
        new_data: {
          verdict: parsedReview.consensus.verdict,
          score: parsedReview.consensus.score,
          review: parsedReview,
        },
      });
    }

    return NextResponse.json({
      success: true,
      review: parsedReview,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to generate AI committee review" },
      { status: 500 }
    );
  }
}
