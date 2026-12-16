// Ported from the production app (ScholarVault Web App v2). Keep in step with it.
// @ts-nocheck
import { NextRequest, NextResponse } from "../../../../../../shim/next-server";
import { auth } from "../../../../../../shim/clerk";
import { supabaseAdmin } from "../../../../../../shim/supabase-admin";
import {
  databaseNeedsConferenceMigration,
  getEditionBySlug,
  appendCors,
  userCanManageConferenceRecipients,
} from "../../../../../features/conferences/server";
import {
  isValidRecipientEmail,
  normalizeRecipientEmail,
} from "../../../../../features/conferences/recipientClaims";
import { scheduleConferenceEmail } from "../../../../../features/conferences/emailDelivery";

const APPLICATIONS = {
  speaker: { roleCode: "speaker", label: "Speaker" },
  committee: { roleCode: "committee_member", label: "Committee member" },
  reviewer: { roleCode: "reviewer", label: "Reviewer" },
} as const;

type ApplicationType = keyof typeof APPLICATIONS;

function text(value: unknown, max: number) {
  return String(value || "")
    .trim()
    .slice(0, max);
}
function validUrl(value: string) {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol);
  } catch {
    return false;
  }
}
function applicationOf(metadata: unknown) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata))
    return null;
  const application = (metadata as Record<string, unknown>).application;
  return application &&
    typeof application === "object" &&
    !Array.isArray(application)
    ? (application as Record<string, unknown>)
    : null;
}

async function getOrganizerAccess(slug: string) {
  const { userId } = await auth();
  if (!userId)
    return {
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  const { data: edition, error } = await getEditionBySlug(slug);
  if (error)
    return {
      response: NextResponse.json({ error: error.message }, { status: 500 }),
    };
  if (!edition)
    return {
      response: NextResponse.json(
        { error: "Conference not found" },
        { status: 404 },
      ),
    };
  if (!(await userCanManageConferenceRecipients(userId, edition.id)))
    return {
      response: NextResponse.json(
        { error: "Recipient management permission required" },
        { status: 403 },
      ),
    };
  return { userId, edition };
}

function migrationResponse(
  error: { code?: string; message?: string } | null | undefined,
) {
  if (databaseNeedsConferenceMigration(error))
    return NextResponse.json(
      {
        error:
          "Applications are not available until the conference people system is activated.",
        setupRequired: true,
      },
      { status: 503 },
    );
  return null;
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const origin = request.headers.get("origin");
  const { data: edition, error: editionError } = await getEditionBySlug(slug);
  if (editionError)
    return appendCors(NextResponse.json({ error: editionError.message }, { status: 500 }), origin, []);
  if (!edition)
    return appendCors(NextResponse.json(
      { error: "Conference not found" },
      { status: 404 },
    ), origin, []);

  const allowedOrigins = edition.allowed_embed_origins || [];
  const corsJson = (data: any, init?: ResponseInit) =>
    appendCors(NextResponse.json(data, init), origin, allowedOrigins);

  if (
    !["published", "submission_open", "registration_open", "live"].includes(
      edition.status,
    )
  )
    return corsJson(
      { error: "Conference role applications are not open" },
      { status: 409 },
    );
  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!body || typeof body !== "object")
    return corsJson({ error: "Invalid application" }, { status: 400 });
  if (text(body.website, 200))
    return corsJson({ received: true }, { status: 202 });

  const applicationType = text(body.application_type, 30) as ApplicationType;
  const config = APPLICATIONS[applicationType];
  const displayName = text(body.full_name, 200);
  const email = normalizeRecipientEmail(body.institutional_email);
  const phone = text(body.phone, 50);
  const institution = text(body.institution, 300);
  const country = text(body.country, 120);
  const bio = text(body.bio, 2500);
  const expertise = text(body.expertise, 1000);
  const profileUrl = text(body.profile_url, 500);
  const contribution = text(body.proposed_contribution, 1500);
  const conflictDeclaration = text(body.conflict_declaration, 1500);
  if (
    !config ||
    !displayName ||
    displayName.length < 2 ||
    !isValidRecipientEmail(email) ||
    !institution ||
    !country ||
    bio.length < 40 ||
    expertise.length < 10
  ) {
    return corsJson(
      {
        error:
          "Please complete all required fields with a valid institutional email.",
      },
      { status: 400 },
    );
  }
  if (profileUrl && !validUrl(profileUrl)) {
    return corsJson(
      { error: "Please provide a valid URL for your profile or website." },
      { status: 400 },
    );
  }
  if (!body.profile_consent)
    return corsJson(
      { error: "Profile consent is required." },
      { status: 400 },
    );
  if (applicationType === "speaker" && contribution.length < 20)
    return corsJson(
      { error: "Please describe your proposed contribution." },
      { status: 400 },
    );
  if (
    applicationType === "reviewer" &&
    (conflictDeclaration.length < 10 || !body.confidentiality_acknowledgement)
  )
    return corsJson(
      {
        error:
          "Reviewer conflict and confidentiality declarations are required.",
      },
      { status: 400 },
    );

  const { data: existing, error: existingError } = await supabaseAdmin
    .from("conference_people")
    .select("id,metadata")
    .eq("conference_edition_id", edition.id)
    .eq("email_normalized", email)
    .maybeSingle();
  if (existingError)
    return (
      (migrationResponse(existingError) ? appendCors(migrationResponse(existingError)!, origin, allowedOrigins) : null) ||
      corsJson({ error: existingError.message }, { status: 500 })
    );

  let personId = existing?.id;

  if (existing) {
    const { data: existingRole, error: roleCheckError } = await supabaseAdmin
      .from("conference_person_roles")
      .select("id")
      .eq("conference_edition_id", edition.id)
      .eq("person_id", existing.id)
      .eq("role_code", config.roleCode)
      .maybeSingle();

    if (roleCheckError)
      return (
        (migrationResponse(roleCheckError) ? appendCors(migrationResponse(roleCheckError)!, origin, allowedOrigins) : null) ||
        corsJson({ error: roleCheckError.message }, { status: 500 })
      );

    if (existingRole) return corsJson({ received: true, duplicate: true });
  }

  const now = new Date().toISOString();
  const metadata = {
    application: {
      source: "public_application",
      status: "submitted",
      type: applicationType,
      submitted_at: now,
      phone: phone || null,
      bio,
      expertise,
      profile_url: profileUrl && validUrl(profileUrl) ? profileUrl : null,
      proposed_contribution: contribution || null,
      conflict_declaration: conflictDeclaration || null,
      profile_consent: true,
      confidentiality_acknowledgement: Boolean(
        body.confidentiality_acknowledgement,
      ),
    },
  };

  let isNewPerson = false;
  if (!personId) {
    const personResult = await supabaseAdmin
      .from("conference_people")
      .insert({
        conference_edition_id: edition.id,
        display_name: displayName,
        email,
        institution,
        country,
        identity_status: "unclaimed",
        metadata,
      })
      .select("id")
      .single();
    if (personResult.error || !personResult.data)
      return (
        (migrationResponse(personResult.error) ? appendCors(migrationResponse(personResult.error)!, origin, allowedOrigins) : null) ||
        corsJson(
          { error: personResult.error?.message || "Could not save application" },
          { status: 500 },
        )
      );
    personId = personResult.data.id;
    isNewPerson = true;
  }

  const roleResult = await supabaseAdmin
    .from("conference_person_roles")
    .insert({
      conference_edition_id: edition.id,
      person_id: personId,
      role_code: config.roleCode,
      role_status: "nominated",
      eligibility_status: "pending",
      eligibility_evidence: { application_received_at: now },
    });
  if (roleResult.error) {
    if (isNewPerson) {
      await supabaseAdmin
        .from("conference_people")
        .delete()
        .eq("id", personId)
        .eq("conference_edition_id", edition.id);
    }
    return (
      (migrationResponse(roleResult.error) ? appendCors(migrationResponse(roleResult.error)!, origin, allowedOrigins) : null) ||
      corsJson(
        { error: "The application role could not be saved." },
        { status: 500 },
      )
    );
  }
  const idempotencyKey = `role_application_received:${personId}:${config.roleCode}`;
  const [, emailQueue] = await Promise.all([
    supabaseAdmin
      .from("conference_audit_log")
      .insert({
        organization_id: edition.organization_id,
        conference_edition_id: edition.id,
        action: "public_application.created",
        entity_type: "conference_person",
        entity_id: personId,
        new_data: {
          application_type: applicationType,
          role_code: config.roleCode,
        },
      }),
    supabaseAdmin
      .from("conference_email_outbox")
      .insert({
        conference_edition_id: edition.id,
        event_key: "role_application_received",
        idempotency_key: idempotencyKey,
        recipient_email: email,
        template_key: "role_application_received",
        template_data: {
          conferenceName: edition.name,
          shortName: edition.short_name || edition.name,
          conferenceTag: edition.short_name || edition.name,
          recipientName: displayName,
          applicationRole: config.label,
          actionUrl: `/conferences/${edition.slug}`,
        },
      }),
  ]);
  await scheduleConferenceEmail(idempotencyKey);
  return corsJson(
    { received: true, emailQueued: !emailQueue.error },
    { status: 201 },
  );
}

export async function OPTIONS(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { data: edition } = await getEditionBySlug(slug);
  return appendCors(new NextResponse(null, { status: 204 }), request.headers.get("origin"), edition?.allowed_embed_origins || []);
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const access = await getOrganizerAccess(slug);
  if (access.response || !access.edition) return access.response;
  const { data, error } = await supabaseAdmin
    .from("conference_people")
    .select(
      "id,display_name,email,institution,country,metadata,created_at,roles:conference_person_roles(id,role_code,role_status,eligibility_status,organizer_notes)",
    )
    .eq("conference_edition_id", access.edition.id)
    .order("created_at", { ascending: false });
  if (error)
    return (
      migrationResponse(error) ||
      NextResponse.json({ error: error.message }, { status: 500 })
    );
  const applications = (data || []).filter(
    (person) => applicationOf(person.metadata)?.source === "public_application",
  );
  return NextResponse.json({ edition: access.edition, applications });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const access = await getOrganizerAccess(slug);
  if (access.response || !access.edition || !access.userId)
    return access.response;
  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  const personId = text(body?.person_id, 100);
  const action = text(body?.action, 30);
  if (!personId || !["approve", "decline", "request_details", "note"].includes(action))
    return NextResponse.json(
      { error: "Invalid application action" },
      { status: 400 },
    );
  const { data: person, error: personError } = await supabaseAdmin
    .from("conference_people")
    .select("id,display_name,email,metadata")
    .eq("id", personId)
    .eq("conference_edition_id", access.edition.id)
    .maybeSingle();
  if (personError)
    return (
      migrationResponse(personError) ||
      NextResponse.json({ error: personError.message }, { status: 500 })
    );
  const application = applicationOf(person?.metadata);
  if (!person || !application || application.source !== "public_application")
    return NextResponse.json(
      { error: "Application not found" },
      { status: 404 },
    );
  const config =
    APPLICATIONS[String(application.type || "") as ApplicationType];
  if (!config)
    return NextResponse.json(
      { error: "Application role is invalid" },
      { status: 400 },
    );
  const now = new Date().toISOString();
  const organizerNote = text(body?.organizer_notes, 2000);

  // One person can apply for more than one role (speaker and committee, say).
  // The application is a single person-level decision, so every role still
  // waiting on a decision moves with it instead of only the last one written.
  const { data: roleRows } = await supabaseAdmin
    .from("conference_person_roles")
    .select("role_code, role_status")
    .eq("conference_edition_id", access.edition.id)
    .eq("person_id", personId);
  const pendingRoleCodes = ((roleRows || []) as { role_code: string; role_status: string }[])
    .filter((row) => row.role_status === "nominated")
    .map((row) => row.role_code);
  const targetRoleCodes = pendingRoleCodes.length
    ? pendingRoleCodes
    : [config.roleCode];

  // A private note is not a decision and sends nothing to the applicant.
  if (action === "note") {
    const noteResult = await supabaseAdmin
      .from("conference_person_roles")
      .update({ organizer_notes: organizerNote || null, updated_at: now })
      .eq("conference_edition_id", access.edition.id)
      .eq("person_id", personId)
      .in("role_code", targetRoleCodes);
    if (noteResult.error)
      return (
        migrationResponse(noteResult.error) ||
        NextResponse.json({ error: noteResult.error.message }, { status: 500 })
      );
    return NextResponse.json({
      ok: true,
      status: String(application.status || "submitted"),
    });
  }

  const decision =
    action === "approve"
      ? "approved"
      : action === "decline"
        ? "declined"
        : "details_requested";
  const metadata = {
    ...(person.metadata as Record<string, unknown>),
    application: {
      ...application,
      status: decision,
      reviewed_at: now,
      reviewed_by: access.userId,
    },
  };
  // "Request details" is not a decision: the role stays nominated and pending,
  // so the application returns to the queue once the applicant replies.
  const roleUpdate = {
    organizer_notes: organizerNote || null,
    updated_at: now,
    ...(action === "request_details"
      ? {}
      : {
          role_status: action === "approve" ? "accepted" : "declined",
          confirmed_by: action === "approve" ? access.userId : null,
          confirmed_at: action === "approve" ? now : null,
        }),
  };
  const roleResult = await supabaseAdmin
    .from("conference_person_roles")
    .update(roleUpdate)
    .eq("conference_edition_id", access.edition.id)
    .eq("person_id", personId)
    .in("role_code", targetRoleCodes);
  if (roleResult.error)
    return (
      migrationResponse(roleResult.error) ||
      NextResponse.json({ error: roleResult.error.message }, { status: 500 })
    );
  const personUpdate = await supabaseAdmin
    .from("conference_people")
    .update({ metadata, updated_at: now })
    .eq("id", personId)
    .eq("conference_edition_id", access.edition.id);
  if (personUpdate.error)
    return NextResponse.json(
      { error: personUpdate.error.message },
      { status: 500 },
    );
  const templateKey =
    action === "request_details"
      ? "role_application_more_info"
      : `role_application_${decision}`;
  const idempotencyKey = `${templateKey}:${personId}:${now}`;
  const [, emailQueue] = await Promise.all([
    supabaseAdmin
      .from("conference_audit_log")
      .insert({
        organization_id: access.edition.organization_id,
        conference_edition_id: access.edition.id,
        actor_user_id: access.userId,
        action: `public_application.${decision}`,
        entity_type: "conference_person",
        entity_id: personId,
        new_data: {
          role_code: config.roleCode,
          organizer_note: organizerNote || null,
        },
      }),
    supabaseAdmin
      .from("conference_email_outbox")
      .insert({
        conference_edition_id: access.edition.id,
        event_key: templateKey,
        idempotency_key: idempotencyKey,
        recipient_email: person.email,
        template_key: templateKey,
        template_data: {
          conferenceName: access.edition.name,
          shortName: access.edition.short_name || access.edition.name,
          conferenceTag: access.edition.short_name || access.edition.name,
          recipientName: person.display_name,
          applicationRole: config.label,
          organizerNote: organizerNote || null,
          actionUrl: access.edition.website_url || "https://researchintegrity2026.scholarvault.in",
        },
      }),
  ]);
  await scheduleConferenceEmail(idempotencyKey);
  return NextResponse.json({
    ok: true,
    status: decision,
    emailQueued: !emailQueue.error,
  });
}
