// Ported from the production app (ScholarVault Web App v2). Keep in step with it.
// @ts-nocheck
import { NextRequest, NextResponse } from "../../../../../../../../../shim/next-server";
import { randomUUID } from "crypto";
import { supabaseAdmin } from "../../../../../../../../../shim/supabase-admin";
import { getManagedCredential, recipientEmailForCredential, recordCredentialAudit, requireCredentialLifecycleAccess } from "../../../../../../../../features/conferences/credentialLifecycle";
import { scheduleConferenceEmail } from "../../../../../../../../features/conferences/emailDelivery";

export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const access = await requireCredentialLifecycleAccess(slug);
  if (access.response || !access.edition || !access.userId) return access.response;
  const { data: credential, error } = await getManagedCredential(access.edition.id, id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!credential) return NextResponse.json({ error: "Credential not found" }, { status: 404 });
  if (!['issued', 'revoked', 'superseded'].includes(credential.status)) return NextResponse.json({ error: "Credential has not been published" }, { status: 409 });
  const recipientEmail = await recipientEmailForCredential(credential);
  if (!recipientEmail) return NextResponse.json({ error: "Recipient email is not available" }, { status: 409 });
  const requestKey = request.headers.get("idempotency-key")?.trim().slice(0, 160) || randomUUID();
  const templateKey = credential.status === "issued" ? "credential_issued" : `credential_${credential.status}`;
  const { data: message, error: queueError } = await supabaseAdmin.from("conference_email_outbox").upsert({
    conference_edition_id: access.edition.id,
    event_key: `${templateKey}_resend`,
    idempotency_key: `credential_resend:${credential.id}:${requestKey}`,
    recipient_email: recipientEmail,
    recipient_user_id: credential.user_id,
    template_key: templateKey,
    template_data: { conferenceName: access.edition.name, credentialNumber: credential.credential_number, credentialType: credential.credential_type, recipientName: credential.recipient_name, verificationUrl: `/credentials/${credential.credential_number}`, dashboardUrl: "/dashboard/certificates", reason: credential.revocation_reason || undefined },
    status: "pending", attempts: 0, next_attempt_at: null, last_error: null,
  }, { onConflict: "idempotency_key" }).select("id,status").single();
  if (queueError) return NextResponse.json({ error: queueError.message }, { status: 500 });
  await Promise.all([
    supabaseAdmin.from("conference_credential_events").insert({ credential_id: credential.id, conference_edition_id: access.edition.id, event_type: "notification_requeued", actor_user_id: access.userId, metadata: { outbox_id: message.id, recipient_email: recipientEmail } }),
    recordCredentialAudit({ edition: access.edition, actorUserId: access.userId, credentialId: credential.id, action: "credential.notification_requeued", newData: { outbox_id: message.id, recipient_email: recipientEmail } }),
  ]);
  await scheduleConferenceEmail(`credential_resend:${credential.id}:${requestKey}`).catch(() => null);
  return NextResponse.json({ queued: true, message });
}
