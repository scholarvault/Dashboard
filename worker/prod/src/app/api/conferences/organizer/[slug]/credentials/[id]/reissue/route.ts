// Ported from the production app (ScholarVault Web App v2). Keep in step with it.
// @ts-nocheck
import { NextRequest, NextResponse } from "../../../../../../../../../shim/next-server";
import { supabaseAdmin } from "../../../../../../../../../shim/supabase-admin";
import { checksum, createReference } from "../../../../../../../../features/conferences/server";
import { CREDENTIAL_BUCKET, getManagedCredential, MAX_CREDENTIAL_PDF_SIZE, recipientEmailForCredential, recordCredentialAudit, requireCredentialLifecycleAccess } from "../../../../../../../../features/conferences/credentialLifecycle";
import { scheduleConferenceEmail } from "../../../../../../../../features/conferences/emailDelivery";

export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const access = await requireCredentialLifecycleAccess(slug);
  if (access.response || !access.edition || !access.userId) return access.response;
  const { data: original, error } = await getManagedCredential(access.edition.id, id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!original) return NextResponse.json({ error: "Credential not found" }, { status: 404 });
  if (!['issued', 'revoked'].includes(original.status)) return NextResponse.json({ error: "Only issued or revoked credentials can be corrected" }, { status: 409 });

  const form = await request.formData();
  const reason = String(form.get("reason") || "").trim().slice(0, 1000);
  const title = String(form.get("title") || original.title).trim().slice(0, 180);
  const file = form.get("certificate");
  if (reason.length < 5) return NextResponse.json({ error: "A correction reason is required" }, { status: 400 });
  if (!(file instanceof File) || file.size < 5 || file.size > MAX_CREDENTIAL_PDF_SIZE) return NextResponse.json({ error: "Choose a PDF smaller than 10 MB" }, { status: 400 });
  const buffer = Buffer.from(await file.arrayBuffer());
  if (buffer.subarray(0, 5).toString("ascii") !== "%PDF-") return NextResponse.json({ error: "The selected file is not a valid PDF" }, { status: 400 });

  let credentialNumber = createReference("SVC", access.edition.series?.acronym || access.edition.short_name);
  if (original.person_id && original.role_code) {
    const generated = await supabaseAdmin.rpc("generate_conference_credential_number", { p_conference_edition_id: access.edition.id, p_role_code: original.role_code });
    if (generated.error || !generated.data) return NextResponse.json({ error: generated.error?.message || "Credential number could not be generated" }, { status: 500 });
    credentialNumber = generated.data;
  }
  const storagePath = `${access.edition.id}/${credentialNumber.replace(/[^A-Za-z0-9_-]/g, "")}.pdf`;
  const digest = checksum(buffer);
  const upload = await supabaseAdmin.storage.from(CREDENTIAL_BUCKET).upload(storagePath, buffer, { contentType: "application/pdf", upsert: false });
  if (upload.error) return NextResponse.json({ error: upload.error.message }, { status: 500 });

  const now = new Date().toISOString();
  const metadata = { ...(original.metadata || {}), checksum: digest, original_filename: file.name, correction_reason: reason, supersedes: original.credential_number };

  // The unique index allows one active credential per person and role, so the
  // original must leave "issued" before the replacement can be inserted.
  const retireOriginal = await supabaseAdmin.from("conference_credentials").update({ status: "superseded", superseded_by_id: null, revoked_by: access.userId, revoked_at: now, revocation_reason: reason, updated_at: now }).eq("id", original.id).in("status", ["issued", "revoked"]);
  if (retireOriginal.error) {
    await supabaseAdmin.storage.from(CREDENTIAL_BUCKET).remove([storagePath]);
    return NextResponse.json({ error: retireOriginal.error.message }, { status: 500 });
  }
  const restoreOriginal = () => supabaseAdmin.from("conference_credentials").update({ status: original.status, superseded_by_id: null, revoked_by: null, revoked_at: null, revocation_reason: null, updated_at: now }).eq("id", original.id);

  const { data: replacement, error: insertError } = await supabaseAdmin.from("conference_credentials").insert({
    conference_edition_id: access.edition.id, participant_id: original.participant_id, person_id: original.person_id, user_id: original.user_id,
    credential_number: credentialNumber, credential_type: original.credential_type, role_code: original.role_code, title,
    recipient_name: original.recipient_name, metadata, status: "issued", storage_bucket: CREDENTIAL_BUCKET, storage_path: storagePath,
    issued_by: access.userId, issued_at: now, updated_at: now,
  }).select("*").single();
  if (insertError || !replacement) {
    await Promise.all([restoreOriginal(), supabaseAdmin.storage.from(CREDENTIAL_BUCKET).remove([storagePath])]);
    return NextResponse.json({ error: insertError?.message || "Replacement credential could not be created" }, { status: 500 });
  }
  const fileInsert = await supabaseAdmin.from("conference_credential_files").insert({ conference_edition_id: access.edition.id, credential_id: replacement.id, version_number: 1, storage_bucket: CREDENTIAL_BUCKET, storage_path: storagePath, original_filename: file.name, mime_type: "application/pdf", file_size: file.size, checksum_sha256: digest, file_status: "active", uploaded_by: access.userId, activated_at: now });
  if (fileInsert.error) {
    await Promise.all([supabaseAdmin.from("conference_credentials").delete().eq("id", replacement.id), restoreOriginal(), supabaseAdmin.storage.from(CREDENTIAL_BUCKET).remove([storagePath])]);
    return NextResponse.json({ error: fileInsert.error.message }, { status: 500 });
  }
  const updateOriginal = await supabaseAdmin.from("conference_credentials").update({ superseded_by_id: replacement.id, updated_at: now }).eq("id", original.id);
  if (updateOriginal.error) return NextResponse.json({ error: updateOriginal.error.message, replacement_created: replacement.id }, { status: 500 });
  await supabaseAdmin.from("conference_credential_files").update({ file_status: "superseded" }).eq("credential_id", original.id).eq("file_status", "active");
  await supabaseAdmin.from("conference_credential_correction_requests").update({ status: "resolved", resolution_note: reason, replacement_credential_id: replacement.id, resolved_by: access.userId, resolved_at: now, updated_at: now }).eq("credential_id", original.id).in("status", ["open", "in_review"]);

  const recipientEmail = await recipientEmailForCredential(original);
  const tasks: Array<PromiseLike<any>> = [
    supabaseAdmin.from("conference_credential_events").insert([
      { credential_id: original.id, conference_edition_id: access.edition.id, event_type: "superseded", actor_user_id: access.userId, metadata: { replacement_credential_id: replacement.id, reason } },
      { credential_id: replacement.id, conference_edition_id: access.edition.id, event_type: "reissued", actor_user_id: access.userId, metadata: { superseded_credential_id: original.id, reason } },
    ]),
    recordCredentialAudit({ edition: access.edition, actorUserId: access.userId, credentialId: original.id, action: "credential.superseded", previousData: { status: original.status }, newData: { status: "superseded", superseded_by_id: replacement.id }, reason }),
    recordCredentialAudit({ edition: access.edition, actorUserId: access.userId, credentialId: replacement.id, action: "credential.reissued", newData: { credential_number: credentialNumber, supersedes: original.id, checksum: digest }, reason }),
  ];
  if (original.user_id) tasks.push(supabaseAdmin.from("conference_notifications").insert({ user_id: original.user_id, conference_edition_id: access.edition.id, notification_type: "credential_reissued", title: "Corrected credential issued", body: `${title} for ${access.edition.name} replaces ${original.credential_number}.`, action_url: `/credentials/${credentialNumber}` }));
  if (recipientEmail) tasks.push(supabaseAdmin.from("conference_email_outbox").upsert({ conference_edition_id: access.edition.id, event_key: "credential_reissued", idempotency_key: `credential_reissued:${replacement.id}`, recipient_email: recipientEmail, recipient_user_id: original.user_id, template_key: "credential_reissued", template_data: { conferenceName: access.edition.name, credentialNumber, previousCredentialNumber: original.credential_number, credentialType: original.credential_type, recipientName: original.recipient_name, reason, verificationUrl: `/credentials/${credentialNumber}`, dashboardUrl: "/dashboard/certificates" } }, { onConflict: "idempotency_key" }));
  await Promise.all(tasks);
  if (recipientEmail) await scheduleConferenceEmail(`credential_reissued:${replacement.id}`).catch(() => null);
  return NextResponse.json({ credential: replacement, superseded: original.id }, { status: 201 });
}

