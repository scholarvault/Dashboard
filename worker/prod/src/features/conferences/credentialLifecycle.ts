// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
import { auth } from "../../../shim/clerk";
import { NextResponse } from "../../../shim/next-server";
import { supabaseAdmin } from "../../../shim/supabase-admin";
import { getEditionBySlug, userCanManageConferenceRecipients } from "./server";

export const CREDENTIAL_BUCKET = "conference-credentials";
export const MAX_CREDENTIAL_PDF_SIZE = 10 * 1024 * 1024;

export async function requireCredentialLifecycleAccess(slug: string) {
  const { userId } = await auth();
  if (!userId) return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const { data: edition, error } = await getEditionBySlug(slug);
  if (error) return { response: NextResponse.json({ error: error.message }, { status: 500 }) };
  if (!edition) return { response: NextResponse.json({ error: "Conference edition not found" }, { status: 404 }) };
  if (!(await userCanManageConferenceRecipients(userId, edition.id))) {
    return { response: NextResponse.json({ error: "Credential manager permission required" }, { status: 403 }) };
  }
  return { userId, edition };
}

export async function getManagedCredential(editionId: string, credentialId: string) {
  return supabaseAdmin
    .from("conference_credentials")
    .select("*")
    .eq("id", credentialId)
    .eq("conference_edition_id", editionId)
    .maybeSingle();
}

export async function recipientEmailForCredential(credential: Record<string, any>) {
  if (credential.person_id) {
    const { data } = await supabaseAdmin.from("conference_people").select("email").eq("id", credential.person_id).maybeSingle();
    return String(data?.email || "").trim().toLowerCase();
  }
  if (credential.participant_id) {
    const { data } = await supabaseAdmin
      .from("conference_participants")
      .select("registration:conference_registrations(attendee_snapshot)")
      .eq("id", credential.participant_id)
      .maybeSingle();
    const registration = Array.isArray(data?.registration) ? data?.registration[0] : data?.registration;
    return String((registration as any)?.attendee_snapshot?.email || "").trim().toLowerCase();
  }
  return "";
}

export async function recordCredentialAudit(input: {
  edition: Record<string, any>;
  actorUserId: string;
  credentialId: string;
  action: string;
  previousData?: Record<string, unknown>;
  newData?: Record<string, unknown>;
  reason?: string | null;
}) {
  return supabaseAdmin.from("conference_audit_log").insert({
    organization_id: input.edition.organization_id,
    conference_edition_id: input.edition.id,
    actor_user_id: input.actorUserId,
    action: input.action,
    entity_type: "credential",
    entity_id: input.credentialId,
    previous_data: input.previousData || null,
    new_data: input.newData || null,
    reason: input.reason || null,
  });
}
