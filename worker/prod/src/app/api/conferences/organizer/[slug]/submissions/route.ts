// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
// Fix (12 Dec 2026): conference_notifications has no `metadata` column; inserts carrying it failed silently.
/* eslint-disable @typescript-eslint/no-explicit-any -- Supabase relation payloads are validated at the API boundary. */

import { NextRequest, NextResponse } from "../../../../../../../shim/next-server";
import { auth } from "../../../../../../../shim/clerk";
import { supabaseAdmin } from "../../../../../../../shim/supabase-admin";
import { getEditionBySlug, userCanManageConference } from "../../../../../../features/conferences/server";

import { scheduleConferenceEmail } from "../../../../../../features/conferences/emailDelivery";

const SCREENING_STATES = ["pending", "passed", "revision_required", "failed"];
const DECISIONS = ["accepted", "minor_revision", "major_revision", "rejected"];

async function requireOrganizer(slug: string) {
  const { userId } = await auth();
  if (!userId) return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const { data: edition, error } = await getEditionBySlug(slug);
  if (error) return { response: NextResponse.json({ error: error.message }, { status: 500 }) };
  if (!edition) return { response: NextResponse.json({ error: "Conference not found" }, { status: 404 }) };
  if (!(await userCanManageConference(userId, edition.id))) return { response: NextResponse.json({ error: "Organizer permission required" }, { status: 403 }) };
  return { userId, edition };
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireOrganizer(slug);
  if (access.response) return access.response;
  const { data, error } = await supabaseAdmin
    .from("conference_submissions")
    .select("*, track:conference_tracks(id,name,code), authors:conference_submission_authors(*), versions:conference_submission_versions(id,version_number,version_type,original_filename,created_at,uploaded_by_guest_id), assignments:conference_review_assignments(id,reviewer_user_id,status,conflict_status,due_at,assigned_at,completed_at,manuscript_downloaded_at,review:conference_reviews(id,status,recommendation,scores,comments_to_author,confidential_comments,submitted_at)), invitations:conference_reviewer_invitations(id,email,status,created_at,due_at), events:conference_submission_events(id,event_type,created_at,reason,new_state)")
    .eq("conference_edition_id", access.edition.id)
    .order("submitted_at", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const allSubmissions = data || [];
  const allReviewerIds = Array.from(new Set(allSubmissions.flatMap((s: any) => (s.assignments || []).map((a: any) => a.reviewer_user_id)).filter(Boolean)));
  let reviewerProfiles: any[] = [];
  if (allReviewerIds.length > 0) {
    const { data: profs } = await supabaseAdmin.from("user_profiles").select("clerk_id,full_name:name,email").in("clerk_id", allReviewerIds);
    reviewerProfiles = profs || [];
  }
  const profMap = new Map(reviewerProfiles.map((p) => [p.clerk_id, p]));
  for (const s of allSubmissions) {
    for (const a of s.assignments || []) {
      const prof = profMap.get(a.reviewer_user_id);
      if (prof) {
        a.reviewer_name = prof.full_name;
        a.reviewer_email = prof.email;
      }
    }
  }

  return NextResponse.json({ edition: access.edition, submissions: allSubmissions });
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireOrganizer(slug);
  if (access.response || !access.userId || !access.edition) return access.response;
  const body = await request.json();
  if (body.action === "link_duplicate" || body.action === "unlink_duplicate") {
    if (body.action === "link_duplicate" && body.confirmed !== true) return NextResponse.json({error:"Confirm the authors and presentation roles."},{status:400});
    const ids=[String(body.canonical_id||""),String(body.duplicate_id||"")];
    if(ids.some(id=>! /^[0-9a-f-]{36}$/i.test(id))) return NextResponse.json({error:"Choose two papers."},{status:400});
    const emails=Array.isArray(body.confirmed_emails)?body.confirmed_emails.map(e=>String(e).trim().toLowerCase()):[];
    const {data,error}=await supabaseAdmin.rpc("sv_link_duplicate_paper",{p_edition:access.edition.id,p_canonical:ids[0],p_duplicate:ids[1],p_actor:access.userId,p_unlink:body.action==="unlink_duplicate",p_use_duplicate_title:body.use_duplicate_title===true,p_confirmed_emails:emails});
    if(error)return NextResponse.json({error:"Duplicate linking is unavailable. No changes were confirmed."},{status:503});
    if(!["linked","existing","unlinked"].includes(data?.status))return NextResponse.json({error:({identity_unverified:"Check both corresponding emails and guest ownership before linking.",registration_exists:"A registration already exists. Resolve it separately before linking.",different_paper:"The abstracts or tracks do not match exactly.",letter_or_decision_exists:"A later acceptance letter or decision exists; the link cannot be reversed automatically.",review_exists:"The duplicate has review history and cannot be linked automatically.",protected:"This paper has an established state and cannot be linked automatically."})[data?.status]||"This pair is not eligible for automatic linking."},{status:409});
    return NextResponse.json(data);
  }
  const submissionId = String(body.submission_id || "");
  const { data: submission } = await supabaseAdmin.from("conference_submissions").select("*, authors:conference_submission_authors(id,name,email,is_corresponding,author_order)").eq("id", submissionId).eq("conference_edition_id", access.edition.id).maybeSingle();
  if (!submission) return NextResponse.json({ error: "Submission not found" }, { status: 404 });
  if (submission.custom_answers?.duplicate_link) return NextResponse.json({error:"This paper is linked as a duplicate; use the canonical record or unlink it."},{status:409});
  const now = new Date().toISOString();

  if (body.action === "screening") {
    const status = String(body.status || "");
    if (!SCREENING_STATES.includes(status)) return NextResponse.json({ error: "Invalid screening state" }, { status: 400 });
    const { error } = await supabaseAdmin.from("conference_submissions").update({ screening_status: status, updated_at: now }).eq("id", submission.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await recordTransition(access, submission, "screening.updated", { screening_status: submission.screening_status }, { screening_status: status }, body.reason, status === "revision_required" ? "screening_revision_required" : "screening_updated");
    return NextResponse.json({ success: true, screening_status: status });
  }

  if (body.action === "decision") {
    const decision = String(body.decision || "");
    if (!DECISIONS.includes(decision)) return NextResponse.json({ error: "Invalid decision" }, { status: 400 });
    const comments = typeof body.comments === "string" ? body.comments.trim().slice(0, 10000) : null;
    const { error } = await supabaseAdmin.from("conference_submissions").update({ decision_status: decision, updated_at: now }).eq("id", submission.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await supabaseAdmin.from("conference_decisions").insert({ submission_id: submission.id, decision, public_comments: comments, internal_comments: typeof body.internal_comments === "string" ? body.internal_comments.trim().slice(0, 10000) : null, decided_by: access.userId });
    await recordTransition(access, submission, "decision.recorded", { decision_status: submission.decision_status }, { decision_status: decision }, comments, `submission_${decision}`);
    return NextResponse.json({ success: true, decision_status: decision });
  }

  if (body.action === "assign_reviewer") {
    const reviewerUserId = String(body.reviewer_user_id || "").trim();
    if (!reviewerUserId || reviewerUserId === submission.owner_user_id) return NextResponse.json({ error: "Choose a valid reviewer account ID" }, { status: 400 });
    await supabaseAdmin.from("conference_members").upsert({ conference_edition_id: access.edition.id, user_id: reviewerUserId, role: "reviewer", status: "active" }, { onConflict: "conference_edition_id,user_id,role" });
    const { data: assignment, error } = await supabaseAdmin.from("conference_review_assignments").upsert({ submission_id: submission.id, reviewer_user_id: reviewerUserId, assigned_by: access.userId, status: "assigned", conflict_status: "none", due_at: body.due_at || null }, { onConflict: "submission_id,reviewer_user_id" }).select("*").single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await Promise.all([
      supabaseAdmin.from("conference_submissions").update({ review_status: "assigned", updated_at: now }).eq("id", submission.id),
      supabaseAdmin.from("conference_notifications").insert({ user_id: reviewerUserId, conference_edition_id: access.edition.id, notification_type: "review_assigned", title: "New peer-review assignment", body: `${submission.submission_number}: ${submission.title}`, action_url: `/dashboard/reviewer/${assignment.id}` }),
      supabaseAdmin.from("conference_submission_events").insert({ submission_id: submission.id, event_type: "reviewer_assigned", new_state: { reviewer_user_id: reviewerUserId, assignment_id: assignment.id }, actor_user_id: access.userId, visible_to_author: false }),
      supabaseAdmin.from("conference_audit_log").insert({ organization_id: access.edition.organization_id, conference_edition_id: access.edition.id, actor_user_id: access.userId, action: "reviewer.assigned", entity_type: "review_assignment", entity_id: assignment.id, new_data: { submission_id: submission.id, reviewer_user_id: reviewerUserId } }),
    ]);
    return NextResponse.json({ assignment });
  }

  if (body.action === "resend_confirmation_email" || (body.action === "resend_email" && submission.decision_status !== "accepted")) {
    const author = resolveCorrespondingAuthor(submission.authors);
    if (!author?.email) {
      return NextResponse.json({ error: "No author email found for this submission" }, { status: 400 });
    }
    const claimUrl = `/conference/${access.edition.slug}/submission/${submission.submission_number}`;
    const idempotencyKey = `submission_received:${submission.id}:${Date.now()}`;
    const { error: outboxError } = await supabaseAdmin.from("conference_email_outbox").insert({
      conference_edition_id: access.edition.id,
      event_key: "submission_received",
      idempotency_key: idempotencyKey,
      recipient_email: author.email,
      recipient_user_id: submission.owner_user_id,
      template_key: "submission_received",
      template_data: {
        conferenceName: access.edition.name,
        conferenceTag: access.edition.short_name || access.edition.name,
        submissionNumber: submission.submission_number,
        paperTitle: submission.title,
        recipientName: author.name || "Author",
        actionUrl: claimUrl,
        claimUrl,
      },
    });
    if (outboxError) return NextResponse.json({ error: outboxError.message }, { status: 500 });
    await scheduleConferenceEmail(idempotencyKey).catch(() => null);

    await supabaseAdmin.from("conference_audit_log").insert({
      organization_id: access.edition.organization_id,
      conference_edition_id: access.edition.id,
      actor_user_id: access.userId,
      action: "submission.confirmation_resent",
      entity_type: "submission",
      entity_id: submission.id,
      new_data: { recipient_email: author.email, claim_url: claimUrl },
    });

    return NextResponse.json({ success: true, email: author.email, action: "confirmation_resent" });
  }

  if (body.action === "resend_acceptance_email" || (body.action === "resend_email" && submission.decision_status === "accepted")) {
    if (submission.decision_status !== "accepted") {
      return NextResponse.json({ error: "Submission must be accepted before sending an acceptance email" }, { status: 400 });
    }
    const { data: decision } = await supabaseAdmin
      .from("conference_decisions")
      .select("public_comments, internal_comments")
      .eq("submission_id", submission.id)
      .order("decided_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const author = resolveCorrespondingAuthor(submission.authors);
    if (!author?.email) {
      return NextResponse.json({ error: "No author email found for this submission" }, { status: 400 });
    }

    const comments = decision?.public_comments || null;
    const trackerUrl = `/conference/${access.edition.slug}/submission/${submission.submission_number}`;
    const idempotencyKey = `submission_accepted:${submission.id}:${Date.now()}`;
    const { error: outboxError } = await supabaseAdmin.from("conference_email_outbox").insert({
      conference_edition_id: access.edition.id,
      event_key: "submission_accepted",
      idempotency_key: idempotencyKey,
      recipient_email: author.email,
      recipient_user_id: submission.owner_user_id,
      template_key: "submission_accepted",
      template_data: {
        conferenceName: access.edition.name,
        conferenceTag: access.edition.short_name || access.edition.name,
        submissionNumber: submission.submission_number,
        paperTitle: submission.title,
        recipientName: author.name || "Author",
        status: "accepted",
        comments,
        actionUrl: trackerUrl,
      },
    });
    if (outboxError) return NextResponse.json({ error: outboxError.message }, { status: 500 });
    await scheduleConferenceEmail(idempotencyKey).catch(() => null);

    await supabaseAdmin.from("conference_audit_log").insert({
      organization_id: access.edition.organization_id,
      conference_edition_id: access.edition.id,
      actor_user_id: access.userId,
      action: "submission.acceptance_resent",
      entity_type: "submission",
      entity_id: submission.id,
      new_data: { recipient_email: author.email, comments },
    });

    return NextResponse.json({ success: true, email: author.email, action: "acceptance_resent" });
  }

  if (body.action === "resend_revision_email" || (body.action === "resend_email" && (submission.decision_status === "major_revision" || submission.decision_status === "minor_revision"))) {
    const author = resolveCorrespondingAuthor(submission.authors);
    if (!author?.email) {
      return NextResponse.json({ error: "No author email found for this submission" }, { status: 400 });
    }
    const { data: decision } = await supabaseAdmin
      .from("conference_decisions")
      .select("public_comments, decision")
      .eq("submission_id", submission.id)
      .order("decided_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    const comments = decision?.public_comments || null;
    const trackerUrl = `/conference/${access.edition.slug}/submission/${submission.submission_number}`;
    const idempotencyKey = `revision_requested:${submission.id}:${Date.now()}`;
    const { error: outboxError } = await supabaseAdmin.from("conference_email_outbox").insert({
      conference_edition_id: access.edition.id,
      event_key: "revision_requested",
      idempotency_key: idempotencyKey,
      recipient_email: author.email,
      recipient_user_id: submission.owner_user_id,
      template_key: "revision_requested",
      template_data: {
        conferenceName: access.edition.name,
        conferenceTag: access.edition.short_name || access.edition.name,
        submissionNumber: submission.submission_number,
        paperTitle: submission.title,
        recipientName: author.name || "Author",
        status: submission.decision_status || "revision_required",
        comments,
        actionUrl: trackerUrl,
      },
    });
    if (outboxError) return NextResponse.json({ error: outboxError.message }, { status: 500 });
    await scheduleConferenceEmail(idempotencyKey).catch(() => null);

    await supabaseAdmin.from("conference_audit_log").insert({
      organization_id: access.edition.organization_id,
      conference_edition_id: access.edition.id,
      actor_user_id: access.userId,
      action: "submission.revision_resent",
      entity_type: "submission",
      entity_id: submission.id,
      new_data: { recipient_email: author.email, comments },
    });

    return NextResponse.json({ success: true, email: author.email, action: "revision_resent" });
  }

  if (body.action === "resend_waiver_email" || body.action === "resend_waiver") {
    const author = resolveCorrespondingAuthor(submission.authors) || {
      email: submission.custom_answers?.author_email,
      name: submission.custom_answers?.author_name || "Author",
      institution: submission.custom_answers?.author_institution || submission.custom_answers?.institution || "",
    };
    if (!author?.email) {
      return NextResponse.json({ error: "No author email found for this submission" }, { status: 400 });
    }

    const waiver = submission.custom_answers?.waiver;
    if (!waiver || !waiver.concession_code || (waiver.status !== "full_waiver" && waiver.status !== "concession_50")) {
      return NextResponse.json({ error: "No approved travel grant or waiver found for this submission" }, { status: 400 });
    }

    const authorInstitution =
      author?.institution ||
      submission.custom_answers?.author_institution ||
      submission.custom_answers?.institution ||
      "";
    const trackerUrl = `/conference/${access.edition.slug}/submission/${submission.submission_number}`;
    const idempotencyKey = `travel_grant_approved:${submission.id}:${Date.now()}`;
    const { error: outboxError } = await supabaseAdmin.from("conference_email_outbox").insert({
      conference_edition_id: access.edition.id,
      event_key: "travel_grant_approved",
      idempotency_key: idempotencyKey,
      recipient_email: author.email,
      recipient_user_id: submission.owner_user_id,
      template_key: "travel_grant_approved",
      template_data: {
        conferenceName: access.edition.name,
        conferenceTag: access.edition.short_name || access.edition.name,
        submissionNumber: submission.submission_number,
        paperTitle: submission.title,
        recipientName: author.name || "Author",
        authorInstitution,
        waiverDecision: waiver.status,
        concessionCode: waiver.concession_code,
        concessionPercent: waiver.concession_percent,
        actionUrl: trackerUrl,
      },
    });
    if (outboxError) return NextResponse.json({ error: outboxError.message }, { status: 500 });
    await scheduleConferenceEmail(idempotencyKey).catch(() => null);

    await Promise.all([
      supabaseAdmin.from("conference_submission_events").insert({
        submission_id: submission.id,
        event_type: "waiver_updated",
        new_state: { ...waiver, resent_at: new Date().toISOString() },
        actor_user_id: access.userId,
        visible_to_author: true,
      }),
      supabaseAdmin.from("conference_audit_log").insert({
        organization_id: access.edition.organization_id,
        conference_edition_id: access.edition.id,
        actor_user_id: access.userId,
        action: "submission.waiver_email_resent",
        entity_type: "submission",
        entity_id: submission.id,
        new_data: { recipient_email: author.email, concession_code: waiver.concession_code },
      }),
    ]);

    return NextResponse.json({ success: true, email: author.email, action: "waiver_resent" });
  }

  if (body.action === "waiver") {
    const waiverDecision = String(body.waiver_decision || "");
    const currentAnswers = submission.custom_answers || {};
    const codeSuffix = (submission.submission_number || submission.id).slice(-6).toUpperCase();
    const discountCode =
      waiverDecision === "full_waiver"
        ? `WAIVE100-${codeSuffix}`
        : waiverDecision === "concession_50"
        ? `WAIVE50-${codeSuffix}`
        : null;
    const concessionPercent =
      waiverDecision === "full_waiver" ? 100 : waiverDecision === "concession_50" ? 50 : 0;
    const updatedWaiver = {
      status: waiverDecision,
      concession_code: discountCode,
      concession_percent: concessionPercent,
      decided_at: now,
      decided_by: access.userId,
      is_redeemed: false,
      redeemed_at: null,
      redeemed_by_email: null,
      redeemed_registration_id: null,
    };
    const updatedAnswers = {
      ...currentAnswers,
      waiver: updatedWaiver,
    };
    const { error: updateError } = await supabaseAdmin
      .from("conference_submissions")
      .update({ custom_answers: updatedAnswers, updated_at: now })
      .eq("id", submission.id);
    if (updateError) return NextResponse.json({ error: updateError.message }, { status: 500 });

    const author = resolveCorrespondingAuthor(submission.authors);
    const authorInstitution =
      author?.institution ||
      submission.custom_answers?.author_institution ||
      submission.custom_answers?.institution ||
      "";
    const trackerUrl = `/conference/${access.edition.slug}/submission/${submission.submission_number}`;

    let emailScheduled = false;
    if (author?.email && (waiverDecision === "full_waiver" || waiverDecision === "concession_50")) {
      const idempotencyKey = `travel_grant_approved:${submission.id}:${Date.now()}`;
      const { error: outboxError } = await supabaseAdmin.from("conference_email_outbox").insert({
        conference_edition_id: access.edition.id,
        event_key: "travel_grant_approved",
        idempotency_key: idempotencyKey,
        recipient_email: author.email,
        recipient_user_id: submission.owner_user_id,
        template_key: "travel_grant_approved",
        template_data: {
          conferenceName: access.edition.name,
          conferenceTag: access.edition.short_name || access.edition.name,
          submissionNumber: submission.submission_number,
          paperTitle: submission.title,
          recipientName: author.name || "Author",
          authorInstitution,
          waiverDecision,
          concessionCode: discountCode,
          concessionPercent,
          actionUrl: trackerUrl,
        },
      });
      if (!outboxError) {
        await scheduleConferenceEmail(idempotencyKey).catch(() => null);
        emailScheduled = true;
      }
    }

    await Promise.all([
      supabaseAdmin.from("conference_submission_events").insert({
        submission_id: submission.id,
        event_type: "waiver_updated",
        new_state: updatedWaiver,
        actor_user_id: access.userId,
        visible_to_author: true,
      }),
      supabaseAdmin.from("conference_audit_log").insert({
        organization_id: access.edition.organization_id,
        conference_edition_id: access.edition.id,
        actor_user_id: access.userId,
        action: "submission.waiver_updated",
        entity_type: "submission",
        entity_id: submission.id,
        new_data: { ...updatedWaiver, recipient_email: author?.email, email_scheduled: emailScheduled },
      }),
    ]);

    return NextResponse.json({ success: true, waiver: updatedWaiver, email_sent: emailScheduled, email: author?.email });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}

function resolveCorrespondingAuthor(authors?: any[]): any {
  if (!Array.isArray(authors) || authors.length === 0) return null;
  const corresponding = authors.find((a: any) => a.is_corresponding && Boolean(a.email));
  if (corresponding) return corresponding;
  const sorted = [...authors]
    .filter((a: any) => Boolean(a.email))
    .sort((a: any, b: any) => (Number(a.author_order) || 999) - (Number(b.author_order) || 999));
  return sorted[0] || null;
}

async function recordTransition(access: any, submission: any, action: string, previousState: any, newState: any, reason: string | null, notificationType: string) {
  const author = resolveCorrespondingAuthor(submission.authors);
  const now = new Date().toISOString();

  // Preserve explicit ownership. A matching profile email alone is not proof
  // of ownership, especially before guest verification. Verified guest authors
  // can see their records via the existing verified-email access policy.
  const authorUserId = submission.owner_user_id;

  // 2. Map canonical email template key
  const stateVal = String(Object.values(newState)[0] || "").toLowerCase();
  let emailTemplateKey = notificationType;
  if (stateVal.includes("revision") || notificationType.includes("revision")) {
    emailTemplateKey = "revision_requested";
  } else if (stateVal === "accepted" || notificationType === "submission_accepted") {
    emailTemplateKey = "submission_accepted";
  } else if (stateVal === "rejected" || notificationType === "submission_rejected") {
    emailTemplateKey = "submission_rejected";
  } else if (notificationType.startsWith("screening")) {
    emailTemplateKey = "submission_screening";
  }

  // 3. User-facing notification title
  let notifTitle = "Submission status updated";
  if (emailTemplateKey === "revision_requested") notifTitle = "Revision Requested by Editorial Committee";
  else if (emailTemplateKey === "submission_accepted") notifTitle = "Official Abstract Acceptance Notification";
  else if (emailTemplateKey === "submission_rejected") notifTitle = "Editorial Decision Notification";
  else if (emailTemplateKey === "submission_screening") notifTitle = "Editorial Screening Update";

  const actionUrl = `/conference/${access.edition.slug}/submission/${submission.submission_number}`;
  const idempotencyKey = `${emailTemplateKey}:${submission.id}:${Date.now()}`;

  const tasks: PromiseLike<any>[] = [
    supabaseAdmin.from("conference_submission_events").insert({
      submission_id: submission.id,
      event_type: action,
      previous_state: previousState,
      new_state: newState,
      reason: reason || null,
      actor_user_id: access.userId,
      visible_to_author: true,
    }),
    supabaseAdmin.from("conference_audit_log").insert({
      organization_id: access.edition.organization_id,
      conference_edition_id: access.edition.id,
      actor_user_id: access.userId,
      action,
      entity_type: "submission",
      entity_id: submission.id,
      previous_data: previousState,
      new_data: newState,
      reason: reason || null,
    }),
  ];

  if (authorUserId) {
    tasks.push(
      supabaseAdmin.from("conference_notifications").insert({
        user_id: authorUserId,
        conference_edition_id: access.edition.id,
        notification_type: emailTemplateKey,
        title: notifTitle,
        body: `${submission.submission_number}: ${submission.title}${reason ? ` · ${reason.slice(0, 150)}` : ""}`,
        action_url: actionUrl,
      })
    );
  }

  if (author?.email) {
    tasks.push(
      supabaseAdmin.from("conference_email_outbox").insert({
        conference_edition_id: access.edition.id,
        event_key: emailTemplateKey,
        idempotency_key: idempotencyKey,
        recipient_email: author.email,
        recipient_user_id: authorUserId || null,
        template_key: emailTemplateKey,
        template_data: {
          conferenceName: access.edition.name,
          conferenceTag: access.edition.short_name || access.edition.name,
          submissionNumber: submission.submission_number,
          paperTitle: submission.title,
          recipientName: author.name || "Author",
          status: stateVal,
          comments: reason,
          actionUrl,
        },
      })
    );
  }

  await Promise.all(tasks);

  if (author?.email) {
    await scheduleConferenceEmail(idempotencyKey).catch(() => null);
  }
}
