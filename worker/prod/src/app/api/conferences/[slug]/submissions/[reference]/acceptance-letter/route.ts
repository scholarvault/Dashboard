// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
import { NextRequest, NextResponse } from "../../../../../../../../shim/next-server";
import { auth } from "../../../../../../../../shim/clerk";
import { supabaseAdmin } from "../../../../../../../../shim/supabase-admin";
import { getEditionBySlug, userCanManageConference } from "../../../../../../../features/conferences/server";
import {
  AcceptanceLetterFormat,
} from "../../../../../../../features/conferences/acceptanceLetterEngine";
import { acceptanceLetterSubmissionColumns, officialAcceptancePdf } from "../../../../../../../features/conferences/acceptanceLetterMail";
import { getGuestSession } from "../../../../../../../features/conferences/guestAccess";
import { scope } from "../../../../../../../../shim/context";
import { myPaper, productionPaperEmails } from "../../../../../../../../../paper-access";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string; reference: string }> }
) {
  const { slug, reference } = await params;
  const decodedRef = decodeURIComponent(reference);

  const { data: edition, error: editionErr } = await getEditionBySlug(slug);
  if (editionErr || !edition) {
    return NextResponse.json({ error: "Conference not found" }, { status: 404 });
  }

  // Look up submission by submission_number or UUID id
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(decodedRef);
  const query = supabaseAdmin
    .from("conference_submissions")
    .select(acceptanceLetterSubmissionColumns)
    .eq("conference_edition_id", edition.id);

  const { data: submission, error: subErr } = isUuid
    ? await query.eq("id", decodedRef).maybeSingle()
    : await query.eq("submission_number", decodedRef).maybeSingle();

  if (subErr || !submission) {
    return NextResponse.json({ error: "Submission not found" }, { status: 404 });
  }

  const { userId } = await auth();
  const guest = await getGuestSession(request, submission.id);
  let allowed = Boolean(guest);
  if (!allowed && userId) {
    const { env, request: raw } = scope();
    const origin = new URL(raw.url).origin;
    allowed = submission.owner_user_id === userId || await userCanManageConference(userId, edition.id);
    if (!allowed) {
      const access = await myPaper(supabaseAdmin, userId, env, origin, "id", { id: submission.id, editionId: edition.id });
      if (access.error) return NextResponse.json({error:"Could not verify access to this submission."},{status:502});
      allowed = Boolean(access.data);
      if (!allowed && submission.owner_user_id) {
        const emails = await productionPaperEmails(userId, env, origin);
        allowed = (submission.authors || []).some((a:any) => a.user_id === userId && emails.includes(String(a.email || "").trim().toLowerCase()));
      }
    }
  }
  if (!allowed) return NextResponse.json({error:"Use your verified author access to download the acceptance letter."},{status:404});

  if (submission.decision_status !== "accepted" || submission.withdrawn_at) {
    return NextResponse.json(
      {
        error: "Acceptance letter is only issued for accepted submissions",
        decision_status: submission.decision_status,
      },
      { status: 403 }
    );
  }

  const origin = request.nextUrl.origin || "https://scholarvault.in";
  const format = request.nextUrl.searchParams.get("format") as AcceptanceLetterFormat | null;
  const pdfBuffer = await officialAcceptancePdf(supabaseAdmin, submission, edition, origin, format);

  const isVirtual =
    submission.presentation_modality === "virtual" ||
    submission.registration?.participation_mode === "virtual" ||
    edition.delivery_mode === "virtual";

  const defaultFilename =
    format === "two_page_dossier"
      ? `Presentation_Dossier_${submission.submission_number}.pdf`
      : format === "single_page_compact" && isVirtual
        ? `Acceptance_Certificate_${submission.submission_number}.pdf`
        : format === "single_page_compact"
          ? `Visa_Invitation_Letter_${submission.submission_number}.pdf`
          : `Acceptance_Letter_${submission.submission_number}.pdf`;

  // Record download event in database so any direct download, browser open, or link click updates organizer dashboard
  try {
    const actorUserId = guest ? null : userId;
    const actorGuestId = guest ? submission.guest_author_id || null : null;

    await supabaseAdmin.from("conference_submission_events").insert({
      submission_id: submission.id,
      event_type: "acceptance_letter_downloaded",
      new_state: "downloaded",
      reason: `Official acceptance letter PDF downloaded via direct route (${format || "default"})`,
      actor_user_id: actorUserId,
      actor_guest_id: actorGuestId,
      visible_to_author: true,
    });
  } catch {
    // Non-blocking for download delivery
  }

  return new Response(pdfBuffer, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${defaultFilename}"`,
      "Cache-Control": "private, no-cache, no-store, must-revalidate",
    },
  });
}
