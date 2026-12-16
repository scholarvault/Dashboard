// Ported from the production app (ScholarVault Web App v2). Keep in step with it.
// @ts-nocheck
import { NextRequest, NextResponse } from "../../../../../../../shim/next-server";
import { auth } from "../../../../../../../shim/clerk";
import { supabaseAdmin } from "../../../../../../../shim/supabase-admin";
import {
  getEditionBySlug,
  userCanManageConferenceRecipients,
} from "../../../../../../features/conferences/server";
import {
  isRecipientEligibilityStatus,
  isRecipientRoleStatus,
  isValidRecipientEmail,
  normalizeRecipientEmail,
} from "../../../../../../features/conferences/recipientClaims";

async function requireRecipientManager(slug: string) {
  const { userId } = await auth();
  if (!userId) return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const { data: edition, error } = await getEditionBySlug(slug);
  if (error) return { response: NextResponse.json({ error: error.message }, { status: 500 }) };
  if (!edition) return { response: NextResponse.json({ error: "Conference not found" }, { status: 404 }) };
  if (!(await userCanManageConferenceRecipients(userId, edition.id))) {
    return { response: NextResponse.json({ error: "Recipient management permission required" }, { status: 403 }) };
  }
  return { userId, edition };
}

function cleanOptionalText(value: unknown, maxLength: number) {
  const text = String(value || "").trim();
  return text ? text.slice(0, maxLength) : null;
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireRecipientManager(slug);
  if (access.response) return access.response;

  const { data, error } = await supabaseAdmin
    .from("conference_people")
    .select(`
      id, conference_edition_id, display_name, email, user_id, institution, country,
      identity_status, metadata, claimed_at, created_at, updated_at,
      roles:conference_person_roles(
        id, role_code, role_status, eligibility_status, eligibility_evidence,
        organizer_notes, confirmed_by, confirmed_at, completed_at,
        role:conference_roles(display_name, credential_type)
      ),
      claims:conference_recipient_claims(id, claim_status, expires_at, sent_at, claimed_at, revoked_at),
      credentials:conference_credentials(id, credential_number, credential_type, role_code, status, issued_at)
    `)
    .eq("conference_edition_id", access.edition.id)
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ edition: access.edition, recipients: data || [] });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireRecipientManager(slug);
  if (access.response || !access.userId || !access.edition) return access.response;

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid request body" }, { status: 400 });

  const displayName = cleanOptionalText(body.display_name, 200);
  const email = normalizeRecipientEmail(body.email);
  const roleCode = String(body.role_code || "").trim().toLowerCase();
  const roleStatus = body.role_status ?? "invited";
  const eligibilityStatus = body.eligibility_status ?? "pending";

  if (!displayName) return NextResponse.json({ error: "Recipient name is required" }, { status: 400 });
  if (!isValidRecipientEmail(email)) return NextResponse.json({ error: "A valid recipient email is required" }, { status: 400 });
  if (!isRecipientRoleStatus(roleStatus)) return NextResponse.json({ error: "Invalid role status" }, { status: 400 });
  if (!isRecipientEligibilityStatus(eligibilityStatus)) return NextResponse.json({ error: "Invalid eligibility status" }, { status: 400 });
  if (eligibilityStatus === "overridden" && !cleanOptionalText(body.organizer_notes, 2000)) {
    return NextResponse.json({ error: "Organizer notes are required for an eligibility override" }, { status: 400 });
  }

  const { data: role, error: roleError } = await supabaseAdmin
    .from("conference_roles")
    .select("code,display_name,credential_type")
    .eq("code", roleCode)
    .eq("is_active", true)
    .maybeSingle();
  if (roleError) return NextResponse.json({ error: roleError.message }, { status: 500 });
  if (!role) return NextResponse.json({ error: "Unknown or inactive conference role" }, { status: 400 });

  const { data: existingPerson, error: lookupError } = await supabaseAdmin
    .from("conference_people")
    .select("*")
    .eq("conference_edition_id", access.edition.id)
    .eq("email_normalized", email)
    .maybeSingle();
  if (lookupError) return NextResponse.json({ error: lookupError.message }, { status: 500 });

  const existingMetadata = existingPerson?.metadata && typeof existingPerson.metadata === "object" && !Array.isArray(existingPerson.metadata) ? existingPerson.metadata : {};
  const publicProfile = {
    ...(existingMetadata.public_profile && typeof existingMetadata.public_profile === "object" && !Array.isArray(existingMetadata.public_profile) ? existingMetadata.public_profile : {}),
    designation: cleanOptionalText(body.designation, 240),
    bio: cleanOptionalText(body.bio, 2500),
    photo_url: cleanOptionalText(body.photo_url, 1000),
    session_topic: cleanOptionalText(body.session_topic, 1500),
    public_display: body.public_display === true || body.public_display === "on",
    sort_order: Math.max(0, Number(body.public_order || 0) || 0),
  };
  const personValues = {
    display_name: displayName,
    email,
    institution: cleanOptionalText(body.institution, 300),
    country: cleanOptionalText(body.country, 120),
    metadata: { ...existingMetadata, ...(body.metadata && typeof body.metadata === "object" && !Array.isArray(body.metadata) ? body.metadata : {}), public_profile: publicProfile },
    updated_at: new Date().toISOString(),
  };

  const personResult = existingPerson
    ? await supabaseAdmin.from("conference_people").update(personValues).eq("id", existingPerson.id).eq("conference_edition_id", access.edition.id).select("*").single()
    : await supabaseAdmin.from("conference_people").insert({ conference_edition_id: access.edition.id, ...personValues }).select("*").single();
  if (personResult.error || !personResult.data) {
    return NextResponse.json({ error: personResult.error?.message || "Could not save recipient" }, { status: 500 });
  }
  const person = personResult.data;

  const now = new Date().toISOString();
  const roleValues = {
    conference_edition_id: access.edition.id,
    person_id: person.id,
    role_code: roleCode,
    role_status: roleStatus,
    eligibility_status: eligibilityStatus,
    eligibility_evidence: body.eligibility_evidence && typeof body.eligibility_evidence === "object" && !Array.isArray(body.eligibility_evidence) ? body.eligibility_evidence : {},
    organizer_notes: cleanOptionalText(body.organizer_notes, 2000),
    confirmed_by: ["accepted", "completed"].includes(roleStatus) ? access.userId : null,
    confirmed_at: ["accepted", "completed"].includes(roleStatus) ? now : null,
    completed_at: roleStatus === "completed" ? now : null,
    updated_at: now,
  };
  const { data: personRole, error: personRoleError } = await supabaseAdmin
    .from("conference_person_roles")
    .upsert(roleValues, { onConflict: "person_id,role_code" })
    .select("*")
    .single();
  if (personRoleError) return NextResponse.json({ error: personRoleError.message }, { status: 500 });

  const sourceSystem = cleanOptionalText(body.source_system, 100);
  const sourceTable = cleanOptionalText(body.source_table, 100);
  const sourceRecordId = cleanOptionalText(body.source_record_id, 250);
  if (sourceSystem && sourceTable && sourceRecordId) {
    const { error: sourceError } = await supabaseAdmin.from("conference_person_source_links").upsert({
      conference_edition_id: access.edition.id,
      person_id: person.id,
      source_system: sourceSystem,
      source_table: sourceTable,
      source_record_id: sourceRecordId,
      source_snapshot: body.source_snapshot && typeof body.source_snapshot === "object" && !Array.isArray(body.source_snapshot) ? body.source_snapshot : {},
      imported_at: now,
    }, { onConflict: "conference_edition_id,source_system,source_table,source_record_id" });
    if (sourceError) return NextResponse.json({ error: sourceError.message }, { status: 500 });
  }

  await supabaseAdmin.from("conference_audit_log").insert({
    organization_id: access.edition.organization_id,
    conference_edition_id: access.edition.id,
    actor_user_id: access.userId,
    action: existingPerson ? "recipient.updated" : "recipient.created",
    entity_type: "conference_person",
    entity_id: person.id,
    new_data: { role_code: roleCode, role_status: roleStatus, eligibility_status: eligibilityStatus },
  });

  return NextResponse.json({ person, role: personRole, roleDefinition: role }, { status: existingPerson ? 200 : 201 });
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireRecipientManager(slug);
  if (access.response || !access.userId || !access.edition) return access.response;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid request body" }, { status: 400 });

  const personId = String(body.person_id || "");
  const roleCode = String(body.role_code || "").trim().toLowerCase();
  const { data: existingRole } = await supabaseAdmin
    .from("conference_person_roles")
    .select("*")
    .eq("conference_edition_id", access.edition.id)
    .eq("person_id", personId)
    .eq("role_code", roleCode)
    .maybeSingle();
  if (!existingRole) return NextResponse.json({ error: "Recipient role not found" }, { status: 404 });

  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (body.role_status !== undefined) {
    if (!isRecipientRoleStatus(body.role_status)) return NextResponse.json({ error: "Invalid role status" }, { status: 400 });
    updates.role_status = body.role_status;
    if (["accepted", "completed"].includes(body.role_status)) {
      updates.confirmed_by = access.userId;
      updates.confirmed_at = new Date().toISOString();
    }
    if (body.role_status === "completed") updates.completed_at = new Date().toISOString();
  }
  if (body.eligibility_status !== undefined) {
    if (!isRecipientEligibilityStatus(body.eligibility_status)) return NextResponse.json({ error: "Invalid eligibility status" }, { status: 400 });
    if (body.eligibility_status === "overridden" && !cleanOptionalText(body.organizer_notes, 2000)) {
      return NextResponse.json({ error: "Organizer notes are required for an eligibility override" }, { status: 400 });
    }
    updates.eligibility_status = body.eligibility_status;
  }
  if (body.eligibility_evidence !== undefined) {
    if (!body.eligibility_evidence || typeof body.eligibility_evidence !== "object" || Array.isArray(body.eligibility_evidence)) {
      return NextResponse.json({ error: "Eligibility evidence must be an object" }, { status: 400 });
    }
    updates.eligibility_evidence = body.eligibility_evidence;
  }
  if (body.organizer_notes !== undefined) updates.organizer_notes = cleanOptionalText(body.organizer_notes, 2000);

  const { data: personRole, error } = await supabaseAdmin
    .from("conference_person_roles")
    .update(updates)
    .eq("id", existingRole.id)
    .eq("conference_edition_id", access.edition.id)
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await supabaseAdmin.from("conference_audit_log").insert({
    organization_id: access.edition.organization_id,
    conference_edition_id: access.edition.id,
    actor_user_id: access.userId,
    action: "recipient_role.updated",
    entity_type: "conference_person_role",
    entity_id: existingRole.id,
    previous_data: existingRole,
    new_data: updates,
  });
  return NextResponse.json({ role: personRole });
}
