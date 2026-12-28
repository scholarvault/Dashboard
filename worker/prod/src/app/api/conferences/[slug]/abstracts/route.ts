import {normalizeContact,contactFields} from "../../../../../../../../src/lib/abstractContact";
// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
/* eslint-disable @typescript-eslint/no-explicit-any -- Multipart form values and Supabase write results are validated at this API boundary. */

import { NextRequest, NextResponse } from "../../../../../../shim/next-server";
import { auth, currentUser } from "../../../../../../shim/clerk";
import { supabaseAdmin } from "../../../../../../shim/supabase-admin";

import {
  checksum,
  createReference,
  getEditionBySlug,
} from "../../../../../features/conferences/server";
import { recordConferenceFunnelEvent } from "../../../../../features/conferences/funnelTracking";
import { scheduleConferenceEmail } from "../../../../../features/conferences/emailDelivery";
import { qualifyReferralForResearcher } from "../../../../../lib/referrals";

import { AbstractFileError, prepareAbstractFile } from "../../../../../features/conferences/abstract-file";
import { abstractWords } from "../../../../../features/conferences/native-guest/policy";
const ALLOWED_SUBMISSION_TYPES = new Set(["abstract", "proposal", "poster"]);

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { userId } = await auth();
  if (!userId)
    return NextResponse.json({ error: "Sign in is required" }, { status: 401 });
  const user = await currentUser();
  if (!user)
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  const { slug } = await params;
  const { data: edition, error: editionError } = await getEditionBySlug(slug);
  if (editionError)
    return NextResponse.json({ error: editionError.message }, { status: 500 });
  if (!edition)
    return NextResponse.json(
      { error: "Conference not found" },
      { status: 404 },
    );
  if (!["published", "submission_open", "live"].includes(edition.status))
    return NextResponse.json(
      { error: "Abstract submission is not open" },
      { status: 409 },
    );
  if (
    edition.submission_opens_at &&
    new Date(edition.submission_opens_at) > new Date()
  )
    return NextResponse.json(
      { error: "Abstract submission has not opened yet" },
      { status: 409 },
    );
  if (
    edition.submission_closes_at &&
    new Date(edition.submission_closes_at) < new Date()
  )
    return NextResponse.json(
      { error: "The abstract deadline has passed" },
      { status: 409 },
    );

  const form = await request.formData();
  const title = String(form.get("title") || "").trim();
  const abstract = String(form.get("abstract") || "").trim();
  const trackId = String(form.get("track_id") || "").trim();
  const submissionType = String(form.get("submission_type") || "abstract");
  const keywords = Array.from(
    new Map(
      String(form.get("keywords") || "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean)
        .map((value) => [value.toLocaleLowerCase(), value]),
    ).values(),
  );
  const coauthors = parseArray(String(form.get("coauthors") || "[]"));
  const customAnswers = parseObject(String(form.get("custom_answers") || "{}"));
  try{
    const c=normalizeContact(String(customAnswers.contact_method||"WhatsApp"),String(customAnswers.contact_value??customAnswers.phone??""));
    for(const k of ["contact_method","contact_value","phone","author_whatsapp"])delete customAnswers[k];
    Object.assign(customAnswers,contactFields(c));
  }catch(e){return NextResponse.json({error:(e as Error).message},{status:422})}
  const attemptId = String(form.get("attempt_id") || "");
  // Signed-in identity establishes ownership and corresponding email. The name
  // and affiliation confirmed for this paper are its immutable author metadata.
  const rawConfirmedName = form.get("author_name");
  const confirmedName = rawConfirmedName === null ? null : typeof rawConfirmedName === "string" ? rawConfirmedName.trim() : "";
  const confirmedInstitution = typeof customAnswers.institution === "string" ? customAnswers.institution.trim() : null;
  const confirmedCountry = typeof customAnswers.country === "string" ? customAnswers.country.trim() : null;
  if ((confirmedName !== null && (confirmedName.length < 2 || confirmedName.length > 150 || /[\x00-\x1f\x7f]/.test(confirmedName))) ||
      (confirmedInstitution !== null && (confirmedInstitution.length > 250 || /[\x00-\x1f\x7f]/.test(confirmedInstitution))) ||
      (confirmedCountry !== null && (confirmedCountry.length > 100 || /[\x00-\x1f\x7f]/.test(confirmedCountry))))
    return NextResponse.json({ error: "Enter valid author details" }, {status:400});
  if (confirmedName !== null) customAnswers.author_name = confirmedName;
  else delete customAnswers.author_name;
  const primaryEmail = user.primaryEmailAddress?.emailAddress || "";
  const authorEmails = [primaryEmail, ...coauthors.map((author:any) => String(author?.email || "").trim())].map(email=>email.toLowerCase());
  if (new Set(authorEmails).size !== authorEmails.length)
    return NextResponse.json({error:"Each author must have a distinct email"}, {status:400});
  const coauthorPresents = customAnswers.presenting_author === "co-author";
  if (coauthorPresents && !coauthors.some((author:any)=>author?.presenting === true))
    return NextResponse.json({error:"Choose who will present"}, {status:400});


  const file = form.get("paper");
  if (typeof form.get("title") !== "string" || title.length < 5 || title.length > 500 || title.replace(/\s+/gu," ").toLowerCase()===abstract.replace(/\s+/gu," ").toLowerCase())
    return NextResponse.json(
      { error: "Enter a distinct paper title (5-500 characters)" },
      { status: 400 },
    );
  if (typeof form.get("abstract") !== "string" || abstract.length < 50 || abstract.length > 10000)
    return NextResponse.json(
      { error: "Abstract must contain 50 to 10,000 characters" },
      { status: 400 },
    );
  const limits = abstractWords(edition);
  const count = abstract.split(/\s+/u).length;
  if (limits && (count < limits.min || count > limits.max))
    return NextResponse.json(
      { error: `This conference requires ${limits.min}–${limits.max} words. Your abstract has ${count}.` },
      { status: 422 },
    );
  if (!trackId)
    return NextResponse.json(
      { error: "Select a conference track" },
      { status: 400 },
    );
  if (!ALLOWED_SUBMISSION_TYPES.has(submissionType))
    return NextResponse.json(
      { error: "Select a valid contribution type" },
      { status: 400 },
    );
  if (keywords.length < 3 || keywords.length > 8)
    return NextResponse.json(
      { error: "Enter between 3 and 8 comma-separated keywords" },
      { status: 400 },
    );
  if (
    coauthors.length > 20 ||
    coauthors.some(
      (author: any) =>
        !String(author?.name || "").trim() ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
          String(author?.email || "").trim(),
        ),
    )
  )
    return NextResponse.json(
      { error: "Each co-author must have a valid name and email" },
      { status: 400 },
    );
  if (
    customAnswers.student_submission === "yes" &&
    (!String(customAnswers.mentor_name || "").trim() ||
      !String(customAnswers.mentor_email || "").includes("@"))
  )
    return NextResponse.json(
      {
        error:
          "Student submissions require a mentor name and official institutional email",
      },
      { status: 400 },
    );
  if (customAnswers.ethics_confirmed !== true)
    return NextResponse.json(
      { error: "Confirm the authorship and ethics declaration" },
      { status: 400 },
    );

  const { data: track } = await supabaseAdmin
    .from("conference_tracks")
    .select("id")
    .eq("id", trackId)
    .eq("conference_edition_id", edition.id)
    .maybeSingle();
  if (!track)
    return NextResponse.json(
      { error: "The selected track is not available for this conference" },
      { status: 400 },
    );
  let attachment;
  try { attachment = await prepareAbstractFile(file, title, abstract); }
  catch (error) {
    if (error instanceof AbstractFileError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: "Could not prepare the abstract document." }, { status: 500 });
  }
  const { bytes: buffer, name: originalName, mime, extension } = attachment;
  const submissionNumber = createReference(
    "SV",
    edition.series?.acronym || edition.short_name,
  );
  const { data: submission, error: submissionError } = await supabaseAdmin
    .from("conference_submissions")
    .insert({
      conference_edition_id: edition.id,
      track_id: trackId,
      owner_user_id: userId,
      submission_number: submissionNumber,
      submission_type: submissionType,
      title,
      abstract,
      keywords,
      custom_answers: {
        ...customAnswers,
        funnel: /^[0-9a-f-]{36}$/i.test(attemptId)
          ? { attempt_id: attemptId }
          : null,
      },
      submission_status: "submitted",
      screening_status: "pending",
      review_status: "unassigned",
      decision_status: "pending",
      submitted_at: new Date().toISOString(),
    })
    .select("*")
    .single();
  if (submissionError || !submission)
    return NextResponse.json(
      { error: submissionError?.message || "Abstract could not be saved" },
      { status: 500 },
    );
  const fileName =
    originalName.replace(/[^A-Za-z0-9._-]/g, "_").slice(-140) ||
    `abstract.${extension}`;
  const storagePath = `${edition.id}/${userId}/${submission.id}/v1-${fileName}`;
  const { error: uploadError } = await supabaseAdmin.storage
    .from("conference-submissions")
    .upload(storagePath, buffer, {
      contentType: mime,
      upsert: false,
    });
  if (uploadError) {
    await supabaseAdmin
      .from("conference_submissions")
      .delete()
      .eq("id", submission.id);
    return NextResponse.json({ error: uploadError.message }, { status: 500 });
  }
  // Legacy clients that do not send a confirmed institution retain the profile fallback.
  const { data: authorProfile } = await supabaseAdmin.from("user_profiles").select("institution").eq("clerk_id", userId).maybeSingle();
  const primaryAuthor = {
    submission_id: submission.id,
    user_id: userId,
    name: confirmedName ?? (user.fullName || primaryEmail),
    email: primaryEmail,
    institution: confirmedInstitution ?? authorProfile?.institution ?? null,
    country: confirmedCountry || null,
    author_order: 1,
    is_corresponding: true,
    is_presenting: !coauthorPresents,
  };
  const authorRows = [
    primaryAuthor,
    ...coauthors
      .slice(0, 20)
      .map((author: any, index: number) => ({
        submission_id: submission.id,
        user_id: null,
        name: String(author.name || "").trim(),
        email: String(author.email || "")
          .trim()
          .toLowerCase(),
        institution: String(author.institution || "").trim() || null,
        author_order: index + 2,
        is_corresponding: false,
        is_presenting: author.presenting === true,
      }))
      .filter((author: any) => author.name && author.email),
  ];
  const writes = await Promise.all([
    supabaseAdmin.from("conference_submission_authors").insert(authorRows),
    supabaseAdmin.from("conference_submission_versions").insert({
      submission_id: submission.id,
      version_number: 1,
      version_type: "original",
      storage_bucket: "conference-submissions",
      storage_path: storagePath,
      original_filename: originalName,
      mime_type: mime,
      file_size: buffer.length,
      checksum: checksum(buffer),
      uploaded_by: userId,
    }),
    supabaseAdmin
      .from("conference_submission_events")
      .insert({
        submission_id: submission.id,
        event_type: "abstract_received",
        new_state: {
          submission_status: "submitted",
          screening_status: "pending",
        },
        actor_user_id: userId,
        visible_to_author: true,
      }),
    supabaseAdmin
      .from("conference_notifications")
      .insert({
        user_id: userId,
        conference_edition_id: edition.id,
        notification_type: "submission_received",
        title: "Abstract received",
        body: `${submissionNumber} has been received for ${edition.name}.`,
        action_url: `/dashboard/conferences/${edition.slug}`,
      }),
    primaryEmail
      ? supabaseAdmin
          .from("conference_email_outbox")
          .insert({
            conference_edition_id: edition.id,
            event_key: "submission_received",
            idempotency_key: `abstract_received:${submission.id}`,
            recipient_email: primaryEmail,
            recipient_user_id: userId,
            template_key: "submission_received",
            template_data: {
              conferenceName: edition.name,
              submissionNumber,
              paperTitle: title,
              submissionKind: "abstract",
            },
          })
      : Promise.resolve({ error: null }),
    supabaseAdmin
      .from("conference_audit_log")
      .insert({
        organization_id: edition.organization_id,
        conference_edition_id: edition.id,
        actor_user_id: userId,
        action: "abstract.created",
        entity_type: "submission",
        entity_id: submission.id,
        new_data: { submission_number: submissionNumber, title },
      }),
    /^[0-9a-f-]{36}$/i.test(attemptId)
      ? recordConferenceFunnelEvent({
          conferenceEditionId: edition.id,
          attemptId,
          flowType: "abstract",
          eventType: "abstract_submitted",
          userId,
          fullName: primaryAuthor.name,
          email: primaryEmail,
          submissionId: submission.id,
        }).then((trackingError) => ({
          error: trackingError?.code === "42P01" ? null : trackingError,
        }))
      : Promise.resolve({ error: null }),
  ]);
  const failed = writes.find((result: any) => result?.error)?.error;
  if (failed) {
    await Promise.all([
      supabaseAdmin.storage
        .from("conference-submissions")
        .remove([storagePath]),
      supabaseAdmin
        .from("conference_submissions")
        .delete()
        .eq("id", submission.id),
    ]);
    return NextResponse.json(
      { error: failed.message },
      { status: 500 },
    );
  }
  if (primaryEmail) scheduleConferenceEmail(`abstract_received:${submission.id}`);
  // The immutable submitted version is now exposed by the authenticated Vault list and file routes. No duplicate storage copy.
  try {
    await qualifyReferralForResearcher(
      userId,
      user.primaryEmailAddress?.verification?.status === "verified",
    );
  } catch (cause) {
    // Referral rewards are retried by the authenticated referral-program read;
    // a credit-ledger hiccup must not turn a saved abstract into a failed one.
    console.error("Referral reward qualification will retry:", cause);
  }
  return NextResponse.json({ submission }, { status: 201 });
}

function parseArray(value: string) {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
function parseObject(value: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}
