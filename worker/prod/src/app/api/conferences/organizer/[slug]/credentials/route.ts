// Ported from the production app (ScholarVault Web App v2). Keep in step with it.
// @ts-nocheck
/* eslint-disable @typescript-eslint/no-explicit-any -- Organizer projections are normalized at this protected API boundary. */

import { NextRequest, NextResponse } from "../../../../../../../shim/next-server";
import { auth, clerkClient } from "../../../../../../../shim/clerk";
import { supabaseAdmin } from "../../../../../../../shim/supabase-admin";
import { checksum, createReference, databaseNeedsConferenceMigration, getEditionBySlug, isPlatformAdminUser } from "../../../../../../features/conferences/server";
import { scheduleConferenceEmail } from "../../../../../../features/conferences/emailDelivery";

const BUCKET = "conference-credentials";
const MAX_PDF_SIZE = 10 * 1024 * 1024;
const REGISTRATION_CREDENTIAL_TYPES = ["presentation", "participation", "attendance", "speaker", "reviewer", "committee"] as const;
const PUBLISHER_ROLES = ["chair", "organizer", "certificate_manager"];

async function requireCredentialManager(slug: string) {
  const { userId } = await auth();
  if (!userId) return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const { data: edition, error } = await getEditionBySlug(slug);
  if (error && databaseNeedsConferenceMigration(error)) return { response: NextResponse.json({ setupRequired: true, error: "Conference tables are not configured." }, { status: 503 }) };
  if (error) return { response: NextResponse.json({ error: error.message }, { status: 500 }) };
  if (!edition) return { response: NextResponse.json({ error: "Conference edition not found" }, { status: 404 }) };
  const platformAdmin = await isPlatformAdminUser(userId);
  if (!platformAdmin) {
    const { data: membership, error: membershipError } = await supabaseAdmin
      .from("conference_members")
      .select("role,status")
      .eq("conference_edition_id", edition.id)
      .eq("user_id", userId)
      .eq("status", "active")
      .in("role", PUBLISHER_ROLES)
      .limit(1);
    if (membershipError) return { response: NextResponse.json({ error: membershipError.message }, { status: 500 }) };
    if (!membership?.length) return { response: NextResponse.json({ error: "Credential manager permission required" }, { status: 403 }) };
  }
  return { userId, edition };
}

function normalizedParticipant(value: any) {
  const participant = Array.isArray(value) ? value[0] || null : value;
  if (!participant) return null;
  return {
    ...participant,
    credentials: Array.isArray(participant.credentials) ? participant.credentials : participant.credentials ? [participant.credentials] : [],
  };
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireCredentialManager(slug);
  if (access.response || !access.edition) return access.response;

  const [{ data: registrations, error }, bucket, rolesResult, reviewResult] = await Promise.all([
    supabaseAdmin
      .from("conference_registrations")
      .select("id,registration_number,user_id,participant_type,participation_mode,payment_status,registration_status,attendee_snapshot,participant:conference_participants(id,participation_status,credentials:conference_credentials(id,credential_number,credential_type,title,recipient_name,status,storage_bucket,storage_path,issued_at,revoked_at,revocation_reason))")
      .eq("conference_edition_id", access.edition.id)
      .order("created_at", { ascending: false }),
    supabaseAdmin.storage.getBucket(BUCKET),
    // The "Add certificate" dialog offers every role the edition defines, so the
    // organizer is not limited to roles the roster already recorded.
    supabaseAdmin.from("conference_roles").select("code,display_name,credential_type").order("display_name"),
    // A reviewer certificate for someone with no review behind it is a claim the
    // organizer should see before making it, so the counts travel with the list.
    supabaseAdmin
      .from("conference_review_assignments")
      .select("reviewer_user_id,submission:conference_submissions!inner(conference_edition_id)")
      .eq("submission.conference_edition_id", access.edition.id),
  ]);

  const reviewCounts: Record<string, number> = {};
  for (const row of (reviewResult.data || []) as any[]) {
    const reviewer = row.reviewer_user_id;
    if (reviewer) reviewCounts[reviewer] = (reviewCounts[reviewer] || 0) + 1;
  }

  if (error && databaseNeedsConferenceMigration(error)) return NextResponse.json({ setupRequired: true, error: "Conference credential tables are not configured." }, { status: 503 });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const registrationRecipients = (registrations || []).map((row: any) => ({
    ...row,
    recipient_kind: "registration",
    participant: normalizedParticipant(row.participant),
  }));

  let peopleSchemaReady = true;
  let personRecipients: any[] = [];
  const { data: people, error: peopleError } = await supabaseAdmin
    .from("conference_people")
    .select("id,display_name,email,user_id,institution,country,identity_status")
    .eq("conference_edition_id", access.edition.id)
    .neq("identity_status", "disabled")
    .order("display_name");

  if (peopleError) {
    peopleSchemaReady = false;
  } else if (people?.length) {
    const personIds = people.map((person: any) => person.id);
    const [{ data: roles, error: rolesError }, { data: credentials, error: credentialsError }] = await Promise.all([
      supabaseAdmin
        .from("conference_person_roles")
        .select("id,person_id,role_code,role_status,eligibility_status,eligibility_evidence,role:conference_roles(code,display_name,credential_type)")
        .eq("conference_edition_id", access.edition.id)
        .not("role_status", "in", "(declined,cancelled)")
        .in("person_id", personIds),
      supabaseAdmin
        .from("conference_credentials")
        .select("id,person_id,role_code,credential_number,credential_type,title,recipient_name,status,storage_bucket,storage_path,issued_at,revoked_at,revocation_reason")
        .eq("conference_edition_id", access.edition.id)
        .in("person_id", personIds),
    ]);
    if (rolesError || credentialsError) {
      peopleSchemaReady = false;
    } else {
      const byId = new Map(people.map((person: any) => [person.id, person]));
      personRecipients = (roles || []).map((roleRow: any) => {
        const person: any = byId.get(roleRow.person_id);
        const roleDefinition = Array.isArray(roleRow.role) ? roleRow.role[0] : roleRow.role;
        return {
          id: `${roleRow.person_id}:${roleRow.role_code}`,
          recipient_kind: "person",
          person_id: roleRow.person_id,
          role_code: roleRow.role_code,
          role_status: roleRow.role_status,
          eligibility_status: roleRow.eligibility_status,
          eligibility_evidence: roleRow.eligibility_evidence,
          credential_type: roleDefinition?.credential_type || roleRow.role_code,
          role_display_name: roleDefinition?.display_name || roleRow.role_code,
          registration_number: "Invited role",
          user_id: person?.user_id || null,
          participant_type: roleRow.role_code,
          participation_mode: "conference role",
          payment_status: "not_applicable",
          registration_status: "not_applicable",
          attendee_snapshot: { name: person?.display_name, email: person?.email },
          identity_status: person?.identity_status,
          participant: {
            id: roleRow.person_id,
            participation_status: roleRow.role_status === "completed" ? "completed" : roleRow.role_status,
            credentials: (credentials || []).filter((credential: any) => credential.person_id === roleRow.person_id && credential.role_code === roleRow.role_code),
          },
        };
      });
    }
  }

  const bucketReady = !bucket.error && Boolean(bucket.data);

  // Clerk is the only place a profile photo exists. Resolved per request and
  // never stored: the image URLs are signed and expire. A photo is decoration,
  // so a Clerk outage must never fail the workspace.
  const recipients = [...registrationRecipients, ...personRecipients];
  const userIds = Array.from(
    new Set(recipients.map((row: any) => row.user_id).filter((id: unknown): id is string => typeof id === "string" && id.length > 0)),
  );
  const avatars = new Map<string, string>();
  if (userIds.length) {
    try {
      const client = await clerkClient();
      const { data: users } = await client.users.getUserList({ userId: userIds, limit: 100 });
      for (const user of users) {
        if (user.hasImage && user.imageUrl) avatars.set(user.id, user.imageUrl);
      }
    } catch {
      // Fall through: every recipient renders initials instead.
    }
  }

  return NextResponse.json({
    edition: access.edition,
    recipients: recipients.map((row: any) => ({
      ...row,
      avatar_url: row.user_id ? avatars.get(row.user_id) || null : null,
    })),
    roles: rolesResult.data || [],
    reviewCounts,
    storageReady: bucketReady,
    peopleSchemaReady,
    setupRequired: !bucketReady,
    setupMessage: bucketReady ? null : "The private conference-credentials bucket is unavailable. Configure storage before publishing PDFs.",
  });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireCredentialManager(slug);
  if (access.response || !access.edition || !access.userId) return access.response;

  const form = await request.formData();
  const targetType = String(form.get("target_type") || "registration");
  const registrationId = String(form.get("registration_id") || "");
  const personId = String(form.get("person_id") || "");
  const requestedRoleCode = String(form.get("role_code") || "");
  const requestedCredentialType = String(form.get("credential_type") || "participation");
  const title = String(form.get("title") || "").trim().slice(0, 180);
  const roleLabel = String(form.get("role_label") || "").trim().slice(0, 100);
  const paperTitle = String(form.get("paper_title") || "").trim().slice(0, 300);
  const submissionNumber = String(form.get("submission_number") || "").trim().slice(0, 80);
  // An organizer who forgot a certificate can add a second one for the same
  // role, and can issue for a role the roster never recorded. Both are explicit
  // choices from the "Add certificate" dialog, never the default path.
  const additional = String(form.get("additional") || "") === "true";
  const createRole = String(form.get("create_role") || "") === "true";
  const file = form.get("certificate");

  if (!['registration', 'person'].includes(targetType)) return NextResponse.json({ error: "Unknown recipient type" }, { status: 400 });
  if (targetType === "registration" && !registrationId) return NextResponse.json({ error: "Choose a registered recipient" }, { status: 400 });
  if (targetType === "person" && (!personId || !requestedRoleCode)) return NextResponse.json({ error: "Choose an invited recipient role" }, { status: 400 });
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose the final certificate PDF" }, { status: 400 });
  if (file.size < 5 || file.size > MAX_PDF_SIZE) return NextResponse.json({ error: "Certificate PDF must be smaller than 10 MB" }, { status: 400 });
  const buffer = Buffer.from(await file.arrayBuffer());
  if (buffer.subarray(0, 5).toString("ascii") !== "%PDF-") return NextResponse.json({ error: "The selected file is not a valid PDF" }, { status: 400 });

  let participantId: string | null = null;
  let recipientPersonId: string | null = null;
  let recipientUserId: string | null = null;
  let recipientEmail = "";
  let recipientName = "Conference participant";
  let roleCode: string | null = null;
  let credentialType = requestedCredentialType;
  let metadata: Record<string, unknown> = {};
  let roleCreated = false;

  if (targetType === "registration") {
    if (!REGISTRATION_CREDENTIAL_TYPES.includes(credentialType as typeof REGISTRATION_CREDENTIAL_TYPES[number])) return NextResponse.json({ error: "Choose a supported registration credential category" }, { status: 400 });
    const { data: registration, error: registrationError } = await supabaseAdmin
      .from("conference_registrations")
      .select("*, participant:conference_participants(*)")
      .eq("id", registrationId)
      .eq("conference_edition_id", access.edition.id)
      .maybeSingle();
    if (registrationError) return NextResponse.json({ error: registrationError.message }, { status: 500 });
    if (!registration) return NextResponse.json({ error: "Recipient is not assigned to this conference edition" }, { status: 404 });
    const participant = normalizedParticipant(registration.participant);
    if (!participant) return NextResponse.json({ error: "Confirm attendance before publishing this certificate" }, { status: 409 });
    if (registration.registration_status !== "confirmed" || !["paid", "waived"].includes(registration.payment_status)) return NextResponse.json({ error: "Only confirmed paid or waived registrations are eligible" }, { status: 409 });
    const participation = participant.participation_status;
    if (credentialType === "presentation" && participation !== "presented") return NextResponse.json({ error: "Confirm the presentation before publishing a presentation certificate" }, { status: 409 });
    if (["participation", "attendance"].includes(credentialType) && !["attended", "presented"].includes(participation)) return NextResponse.json({ error: "Confirm attendance before publishing this certificate" }, { status: 409 });
    participantId = participant.id;
    recipientPersonId = participant.person_id || null;
    recipientUserId = registration.user_id;
    recipientEmail = registration.attendee_snapshot?.email || "";
    recipientName = registration.attendee_snapshot?.name || recipientName;
    metadata = { registration_number: registration.registration_number, conference_name: access.edition.name, participation_mode: registration.participation_mode, recipient_role: roleLabel || registration.participant_type };
  } else {
    const { data: personRow, error: personError } = await supabaseAdmin
      .from("conference_people")
      .select("id,display_name,email,user_id")
      .eq("id", personId)
      .eq("conference_edition_id", access.edition.id)
      .maybeSingle();
    if (personError && databaseNeedsConferenceMigration(personError)) return NextResponse.json({ setupRequired: true, error: "Apply the prepared conference identity migration before publishing invited-role credentials." }, { status: 503 });
    if (personError) return NextResponse.json({ error: personError.message }, { status: 500 });
    if (!personRow) return NextResponse.json({ error: "Recipient is not part of this conference edition" }, { status: 404 });

    const { data: roleDefinition, error: roleDefinitionError } = await supabaseAdmin
      .from("conference_roles")
      .select("code,display_name,credential_type")
      .eq("code", requestedRoleCode)
      .maybeSingle();
    if (roleDefinitionError) return NextResponse.json({ error: roleDefinitionError.message }, { status: 500 });
    if (!roleDefinition?.credential_type) return NextResponse.json({ error: "Unknown conference role" }, { status: 409 });

    const { data: roleEvidence, error: roleError } = await supabaseAdmin
      .from("conference_person_roles")
      .select("id,role_status,eligibility_status,eligibility_evidence")
      .eq("conference_edition_id", access.edition.id)
      .eq("person_id", personId)
      .eq("role_code", requestedRoleCode)
      .maybeSingle();
    if (roleError && databaseNeedsConferenceMigration(roleError)) return NextResponse.json({ setupRequired: true, error: "Apply the prepared conference identity migration before publishing invited-role credentials." }, { status: 503 });
    if (roleError) return NextResponse.json({ error: roleError.message }, { status: 500 });

    let evidence = roleEvidence;
    if (!evidence) {
      if (!createRole) return NextResponse.json({ error: "Recipient role is not assigned to this conference edition" }, { status: 404 });
      // The organizer is the authority on eligibility, so issuing for a role the
      // roster never recorded writes the role down and names who decided it,
      // instead of leaving a certificate with no role behind it.
      const { data: created, error: createError } = await supabaseAdmin
        .from("conference_person_roles")
        .insert({
          conference_edition_id: access.edition.id,
          person_id: personId,
          role_code: requestedRoleCode,
          role_status: "completed",
          eligibility_status: "eligible",
          eligibility_evidence: { source: "issued_directly_by_organizer", actor_user_id: access.userId, recorded_at: new Date().toISOString() },
        })
        .select("id,role_status,eligibility_status,eligibility_evidence")
        .single();
      if (createError) return NextResponse.json({ error: createError.message }, { status: 500 });
      evidence = created;
      roleCreated = true;
    } else if (evidence.role_status !== "completed" || !["eligible", "overridden"].includes(evidence.eligibility_status)) {
      return NextResponse.json({ error: "Mark this role completed and eligible before publishing its credential" }, { status: 409 });
    }

    recipientPersonId = personRow.id;
    recipientUserId = personRow.user_id || null;
    recipientEmail = personRow.email || "";
    recipientName = personRow.display_name || recipientName;
    roleCode = requestedRoleCode;
    credentialType = roleDefinition.credential_type;
    metadata = { conference_name: access.edition.name, recipient_role: roleLabel || roleDefinition.display_name, role_code: roleCode, eligibility_evidence: evidence.eligibility_evidence, ...(paperTitle ? { paper_title: paperTitle } : {}), ...(submissionNumber ? { submission_number: submissionNumber } : {}) };
  }

  // A co-author holds one authorship certificate per paper, so the one-per-role
  // rule must not apply to them. Every other role stays unique per person unless
  // the organizer explicitly asked for an additional certificate.
  const perPaperRole = roleCode === "co_author";
  if (!perPaperRole && !additional) {
    let duplicateQuery = supabaseAdmin
      .from("conference_credentials")
      .select("id,credential_number,status")
      .eq("conference_edition_id", access.edition.id)
      .neq("status", "revoked");
    duplicateQuery = targetType === "person"
      ? duplicateQuery.eq("person_id", recipientPersonId as string).eq("role_code", roleCode as string)
      : duplicateQuery.eq("participant_id", participantId as string).eq("credential_type", credentialType);
    const { data: duplicate } = await duplicateQuery.maybeSingle();
    if (duplicate) return NextResponse.json({ error: `An active ${credentialType} credential already exists`, credential: duplicate }, { status: 409 });
  }

  let credentialNumber = createReference("SVC", access.edition.series?.acronym || access.edition.short_name);
  if (targetType === "person") {
    const { data: generated, error: numberError } = await supabaseAdmin.rpc("generate_conference_credential_number", { p_conference_edition_id: access.edition.id, p_role_code: roleCode });
    if (numberError || !generated) return NextResponse.json({ error: numberError?.message || "Credential number could not be generated" }, { status: 500 });
    credentialNumber = generated;
  }
  const safeNumber = credentialNumber.replace(/[^A-Za-z0-9_-]/g, "");
  const storagePath = `${access.edition.id}/${safeNumber}.pdf`;
  const digest = checksum(buffer);
  const upload = await supabaseAdmin.storage.from(BUCKET).upload(storagePath, buffer, { contentType: "application/pdf", upsert: false });
  if (upload.error) return NextResponse.json({ error: upload.error.message.includes("Bucket not found") ? "Credential storage is not configured" : upload.error.message, setupRequired: upload.error.message.includes("Bucket not found") }, { status: 500 });

  const now = new Date().toISOString();
  const displayTitle = title || `${credentialType.replaceAll("_", " ")} certificate`;
  const insertPayload: Record<string, unknown> = {
    conference_edition_id: access.edition.id,
    participant_id: participantId,
    user_id: recipientUserId,
    credential_number: credentialNumber,
    credential_type: credentialType,
    title: displayTitle,
    recipient_name: recipientName,
    metadata: { ...metadata, checksum: digest, original_filename: file.name },
    status: "issued",
    storage_bucket: BUCKET,
    storage_path: storagePath,
    issued_by: access.userId,
    issued_at: now,
  };
  if (targetType === "person") Object.assign(insertPayload, { person_id: recipientPersonId, role_code: roleCode });
  const { data: credential, error: credentialError } = await supabaseAdmin.from("conference_credentials").insert(insertPayload).select("*").single();
  if (credentialError || !credential) {
    await supabaseAdmin.storage.from(BUCKET).remove([storagePath]);
    return NextResponse.json({ error: credentialError?.message || "Credential could not be published" }, { status: 500 });
  }

  let fileRecordWarning: string | null = null;
  const { error: fileRecordError } = await supabaseAdmin.from("conference_credential_files").insert({
    conference_edition_id: access.edition.id,
    credential_id: credential.id,
    version_number: 1,
    storage_bucket: BUCKET,
    storage_path: storagePath,
    original_filename: file.name,
    mime_type: "application/pdf",
    file_size: file.size,
    checksum_sha256: digest,
    file_status: "active",
    uploaded_by: access.userId,
    activated_at: now,
  });
  if (fileRecordError && targetType === "person") {
    await Promise.all([supabaseAdmin.from("conference_credentials").delete().eq("id", credential.id), supabaseAdmin.storage.from(BUCKET).remove([storagePath])]);
    return NextResponse.json({ error: `Credential file record could not be created: ${fileRecordError.message}` }, { status: 500 });
  }
  if (fileRecordError) fileRecordWarning = "The credential was published using the legacy file reference; version history requires the prepared identity migration.";

  const related: Array<PromiseLike<any>> = [];
  if (recipientUserId) related.push(supabaseAdmin.from("conference_notifications").insert({ user_id: recipientUserId, conference_edition_id: access.edition.id, notification_type: "credential_issued", title: "ScholarVault credential issued", body: `${displayTitle} for ${access.edition.name}`, action_url: `/credentials/${credentialNumber}` }));
  if (recipientEmail) related.push(supabaseAdmin.from("conference_email_outbox").upsert({ conference_edition_id: access.edition.id, event_key: "credential_issued", idempotency_key: `credential_issued:${credential.id}`, recipient_email: recipientEmail, recipient_user_id: recipientUserId, template_key: "credential_issued", template_data: { conferenceName: access.edition.name, credentialNumber, credentialType, recipientName, verificationUrl: `/credentials/${credentialNumber}`, dashboardUrl: "/dashboard/certificates" } }, { onConflict: "idempotency_key" }));
  related.push(supabaseAdmin.from("conference_audit_log").insert({ organization_id: access.edition.organization_id, conference_edition_id: access.edition.id, actor_user_id: access.userId, action: "credential.published", entity_type: "credential", entity_id: credential.id, new_data: { credential_number: credentialNumber, credential_type: credentialType, recipient_kind: targetType, person_id: recipientPersonId, role_code: roleCode, storage_path: storagePath, checksum: digest, ...(additional ? { additional_certificate: true } : {}), ...(roleCreated ? { role_created_by_issuer: true } : {}) } }));
  const results = await Promise.all(related);
  const relatedError = results.find((result: any) => result?.error)?.error;
  // The outbox row is only a queue entry; without this call the certificate
  // email waits for the once-daily cron instead of arriving in seconds.
  if (recipientEmail && !relatedError) await scheduleConferenceEmail(`credential_issued:${credential.id}`).catch(() => null);
  const warning = relatedError ? "Credential was published, but one or more notification records could not be queued." : fileRecordWarning;
  return NextResponse.json({ credential, notificationQueued: !relatedError, warning }, { status: 201 });
}
