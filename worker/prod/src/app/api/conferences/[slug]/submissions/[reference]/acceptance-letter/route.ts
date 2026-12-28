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

  let { data: submission, error: subErr } = isUuid
    ? await query.eq("id", decodedRef).maybeSingle()
    : await query.eq("submission_number", decodedRef).maybeSingle();

  if (subErr || !submission) {
    return NextResponse.json({ error: "Submission not found" }, { status: 404 });
  }

  const { userId } = await auth();
  let guest = await getGuestSession(request, submission.id);
  const originalGuestId=submission.guest_author_id;
  const organizer = Boolean(userId && await userCanManageConference(userId, edition.id));
  const requestedAuthor = request.nextUrl.searchParams.get("author");
  const duplicate = submission.custom_answers?.duplicate_link;
  let addressedAuthor = null;
  let allowed = Boolean(guest);
  if (duplicate) {
    // The duplicate's own private session proves identity, never authorizes reading canonical private records.
    const identity=await supabaseAdmin.from("conference_guest_authors").select("email_normalized,email_verified_at,claimed_user_id").eq("id",submission.guest_author_id).maybeSingle();
    if(!guest&&userId&&!requestedAuthor){const {env,request:raw}=scope();const proof=await myPaper(supabaseAdmin,userId,env,new URL(raw.url).origin,"id",{id:submission.id,editionId:edition.id});if(proof.error)return NextResponse.json({error:"Unable to verify author."},{status:503});allowed=Boolean(proof.data);}
    if((!guest&&!allowed)||requestedAuthor||(submission.owner_user_id&&submission.owner_user_id!==userId)||submission.email_verification_status!=="verified"||identity.error||!identity.data?.email_verified_at||(identity.data.claimed_user_id&&identity.data.claimed_user_id!==userId)||identity.data.email_normalized!==duplicate.coauthor_email) return NextResponse.json({error:"Use your verified author access."},{status:404});
    const canonical=await supabaseAdmin.from("conference_submissions").select(acceptanceLetterSubmissionColumns).eq("id",duplicate.canonical_id).eq("conference_edition_id",edition.id).maybeSingle();
    if(canonical.error||!canonical.data||canonical.data.custom_answers?.duplicate_group?.duplicate_id!==submission.id)return NextResponse.json({error:"Linked paper unavailable."},{status:404});
    addressedAuthor=(canonical.data.authors||[]).find(a=>a.id===duplicate.added_author_id&&String(a.email||"").trim().toLowerCase()===identity.data.email_normalized);
    if(!addressedAuthor)return NextResponse.json({error:"Linked author unavailable."},{status:404});
    submission=canonical.data;
  }else if(requestedAuthor){
    if(!submission.custom_answers?.duplicate_group)return NextResponse.json({error:"Individual letters are available for verified linked papers only."},{status:409});
    if(!organizer)return NextResponse.json({error:"Organizer permission required."},{status:403});
    guest=null;
    addressedAuthor=(submission.authors||[]).find(a=>a.id===requestedAuthor);
    if(!addressedAuthor)return NextResponse.json({error:"Author not found."},{status:404});
  }
  if(organizer)allowed=true;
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
  const format = addressedAuthor&&!addressedAuthor.is_presenting?"single_page_compact":request.nextUrl.searchParams.get("format") as AcceptanceLetterFormat | null;
  const group=submission.custom_answers?.duplicate_group;
  if(group && guest && !duplicate){
    const identity=await supabaseAdmin.from("conference_guest_authors").select("email_verified_at,claimed_user_id").eq("id",originalGuestId).maybeSingle();
    if(identity.error||!identity.data?.email_verified_at||(identity.data.claimed_user_id&&identity.data.claimed_user_id!==userId)||(submission.owner_user_id&&submission.owner_user_id!==userId))return NextResponse.json({error:"Use your verified author account."},{status:404});
  }
  if(group){
    const selected=addressedAuthor||(submission.authors||[]).find(a=>a.is_corresponding);
    const {data:issued,error:issueError}=await supabaseAdmin.rpc("sv_record_duplicate_letter_issue",{p_edition:edition.id,p_canonical:submission.id,p_duplicate:group.duplicate_id,p_author:selected?.id,p_actor_user:guest?null:userId,p_actor_guest:guest?originalGuestId:null});
    if(issueError||issued!==true)return NextResponse.json({error:"The linked paper letter could not be issued. Please try again."},{status:409});
  }
  const pdfBuffer = await officialAcceptancePdf(supabaseAdmin, {...submission,acceptance_letter_recipient_id:addressedAuthor?.id}, edition, origin, format);

  const isVirtual =
    submission.presentation_modality === "virtual" ||
    submission.registration?.participation_mode === "virtual" ||
    edition.delivery_mode === "virtual";

  const defaultFilename =
    addressedAuthor&&!addressedAuthor.is_presenting ? `Coauthor_Acceptance_${submission.submission_number}.pdf` :
    format === "two_page_dossier"
      ? `Presentation_Dossier_${submission.submission_number}.pdf`
      : format === "single_page_compact" && isVirtual
        ? `Acceptance_Certificate_${submission.submission_number}.pdf`
        : format === "single_page_compact"
          ? `Visa_Invitation_Letter_${submission.submission_number}.pdf`
          : `Acceptance_Letter_${submission.submission_number}.pdf`;

  // Record download event in database so any direct download, browser open, or link click updates organizer dashboard
  try {
    if(group)throw new Error("Already recorded transactionally");
    const actorUserId = guest ? null : userId;
    const actorGuestId = guest ? originalGuestId || null : null;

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
