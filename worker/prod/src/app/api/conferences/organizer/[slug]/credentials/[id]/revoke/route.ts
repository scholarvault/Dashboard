// Ported from the production app (ScholarVault Web App v2). Keep in step with it.
// @ts-nocheck
import { NextRequest, NextResponse } from "../../../../../../../../../shim/next-server";
import { supabaseAdmin } from "../../../../../../../../../shim/supabase-admin";
import { getManagedCredential, recipientEmailForCredential, recordCredentialAudit, requireCredentialLifecycleAccess } from "../../../../../../../../features/conferences/credentialLifecycle";
import { scheduleConferenceEmail } from "../../../../../../../../features/conferences/emailDelivery";

export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const access = await requireCredentialLifecycleAccess(slug);
  if (access.response || !access.edition || !access.userId) return access.response;
  const body = await request.json().catch(() => ({}));
  const reason = String(body.reason || "").trim().slice(0, 1000);
  if (reason.length < 5) return NextResponse.json({ error: "A clear revocation reason is required" }, { status: 400 });
  const { data: credential, error } = await getManagedCredential(access.edition.id, id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!credential) return NextResponse.json({ error: "Credential not found" }, { status: 404 });
  if (credential.status !== "issued") return NextResponse.json({ error: "Only an issued credential can be revoked" }, { status: 409 });

  const now = new Date().toISOString();
  const { data: revoked, error: updateError } = await supabaseAdmin.from("conference_credentials")
    .update({ status: "revoked", revoked_by: access.userId, revoked_at: now, revocation_reason: reason, updated_at: now })
    .eq("id", credential.id).eq("status", "issued").select("*").maybeSingle();
  if (updateError) return NextResponse.json({ error: updateError.message }, { status: 500 });
  if (!revoked) return NextResponse.json({ error: "Credential status changed before revocation completed" }, { status: 409 });

  const email = await recipientEmailForCredential(credential);
  const tasks: Array<PromiseLike<any>> = [
    supabaseAdmin.from("conference_credential_events").insert({ credential_id: credential.id, conference_edition_id: access.edition.id, event_type: "revoked", actor_user_id: access.userId, metadata: { reason } }),
    recordCredentialAudit({ edition: access.edition, actorUserId: access.userId, credentialId: credential.id, action: "credential.revoked", previousData: { status: "issued" }, newData: { status: "revoked", revoked_at: now }, reason }),
  ];
  if (credential.user_id) tasks.push(supabaseAdmin.from("conference_notifications").insert({ user_id: credential.user_id, conference_edition_id: access.edition.id, notification_type: "credential_revoked", title: "Credential revoked", body: `${credential.title} for ${access.edition.name} was revoked.`, action_url: `/credentials/${credential.credential_number}` }));
  if (email) tasks.push(supabaseAdmin.from("conference_email_outbox").upsert({ conference_edition_id: access.edition.id, event_key: "credential_revoked", idempotency_key: `credential_revoked:${credential.id}`, recipient_email: email, recipient_user_id: credential.user_id, template_key: "credential_revoked", template_data: { conferenceName: access.edition.name, credentialNumber: credential.credential_number, credentialType: credential.credential_type, recipientName: credential.recipient_name, reason, verificationUrl: `/credentials/${credential.credential_number}` } }, { onConflict: "idempotency_key" }));
  await Promise.all(tasks);
  if (email) await scheduleConferenceEmail(`credential_revoked:${credential.id}`).catch(() => null);
  return NextResponse.json({ credential: revoked });
}
