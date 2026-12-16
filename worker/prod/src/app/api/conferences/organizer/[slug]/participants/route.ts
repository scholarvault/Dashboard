// Ported from the production app (ScholarVault Web App v2). Keep in step with it.
// @ts-nocheck
import { NextRequest, NextResponse } from "../../../../../../../shim/next-server";
import { auth } from "../../../../../../../shim/clerk";
import { supabaseAdmin } from "../../../../../../../shim/supabase-admin";
import { createReference, getEditionBySlug, userCanManageConference } from "../../../../../../features/conferences/server";
// Port fix (13 Dec 2026): the instant send is kept alive past the response on Workers (scheduleConferenceEmail uses
// keepAlive); a bare dispatch was cut off, leaving the wire receipt and certificate emails "pending".
import { scheduleConferenceEmail } from "../../../../../../features/conferences/emailDelivery";

async function requireManager(slug: string) {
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
  const access = await requireManager(slug);
  if (access.response) return access.response;

  const { data, error } = await supabaseAdmin
    .from("conference_registrations")
    .select(
      "*, category:conference_registration_categories(name,code,participant_type), submission:conference_submissions(id,title,submission_number), participant:conference_participants(*, credentials:conference_credentials(*)), payments:conference_payments(id,provider,status,amount,currency,metadata,created_at)"
    )
    .eq("conference_edition_id", access.edition.id)
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ edition: access.edition, registrations: data || [] });
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireManager(slug);
  if (access.response || !access.userId || !access.edition) return access.response;
  const body = await request.json();
  const { data: registration } = await supabaseAdmin
    .from("conference_registrations")
    .select("*, participant:conference_participants(*)")
    .eq("id", body.registration_id)
    .eq("conference_edition_id", access.edition.id)
    .maybeSingle();

  if (!registration) return NextResponse.json({ error: "Registration not found" }, { status: 404 });
  const now = new Date().toISOString();

  // Action 1: Approve Bank Wire / Confirm Payment
  if (body.action === "confirm_bank_wire" || body.action === "approve_payment") {
    const { data: updatedReg, error: regUpError } = await supabaseAdmin
      .from("conference_registrations")
      .update({
        payment_status: "paid",
        registration_status: "confirmed",
        confirmed_at: now,
        custom_answers: {
          ...registration.custom_answers,
          transfer_status: "approved",
          verified_by: access.userId,
          verified_at: now,
          verification_notes: body.notes || "Bank wire verified by organizer",
        },
        updated_at: now,
      })
      .eq("id", registration.id)
      .select()
      .single();

    if (regUpError) return NextResponse.json({ error: regUpError.message }, { status: 500 });

    // Update payment record to paid
    await supabaseAdmin
      .from("conference_payments")
      .update({
        status: "paid",
        updated_at: now,
        metadata: {
          transfer_status: "approved",
          verified_at: now,
          verified_by: access.userId,
        },
      })
      .eq("registration_id", registration.id);

    // Participant record. Port fix (13 Dec 2026): create it only when missing. Production's upsert set an existing
    // participant back to "registered", so approving a wire after check-in wiped attended/presented.
    await supabaseAdmin
      .from("conference_participants")
      .upsert(
        {
          conference_edition_id: access.edition.id,
          registration_id: registration.id,
          user_id: registration.user_id,
          participation_status: "registered",
          confirmed_by: access.userId,
          updated_at: now,
        },
        { onConflict: "registration_id", ignoreDuplicates: true }
      );

    // Dispatch official registration confirmation email & tax invoice
    const recipientEmail = registration.attendee_snapshot?.email;
    const wireIdempotencyKey = `wire_approved:${registration.id}`;
    if (recipientEmail) {
      await supabaseAdmin.from("conference_email_outbox").insert({
        conference_edition_id: access.edition.id,
        event_key: "payment_confirmed",
        idempotency_key: wireIdempotencyKey,
        recipient_email: recipientEmail,
        recipient_user_id: registration.user_id,
        template_key: "registration_confirmed",
        template_data: {
          conferenceName: access.edition.name,
          registrationNumber: registration.registration_number,
          delegateName: registration.attendee_snapshot?.name || "Delegate",
          amountPaid: `${registration.currency === "INR" ? "₹" : "$"}${Number(registration.amount_due).toLocaleString()}`,
          utrNumber: registration.custom_answers?.utr_number || "Bank Wire Verified",
        },
      });

      // Deliver confirmation email immediately via Resend in the background
      scheduleConferenceEmail(wireIdempotencyKey).catch((err) => {
        console.error("Instant email dispatch error:", err);
      });
    }

    // Audit log
    await supabaseAdmin.from("conference_audit_log").insert({
      organization_id: access.edition.organization_id,
      conference_edition_id: access.edition.id,
      actor_user_id: access.userId,
      action: "payment.bank_wire_approved",
      entity_type: "registration",
      entity_id: registration.id,
      new_data: {
        registration_number: registration.registration_number,
        utr_number: registration.custom_answers?.utr_number,
        amount: registration.amount_due,
      },
    });

    return NextResponse.json({ success: true, registration: updatedReg });
  }

  // Action 2: Reject Bank Wire
  if (body.action === "reject_bank_wire") {
    await supabaseAdmin
      .from("conference_registrations")
      .update({
        payment_status: "failed",
        custom_answers: {
          ...registration.custom_answers,
          transfer_status: "rejected",
          rejection_notes: body.notes || "UTR could not be reconciled with bank records",
        },
        updated_at: now,
      })
      .eq("id", registration.id);

    return NextResponse.json({ success: true, status: "rejected" });
  }

  // Verification that registration is confirmed/paid for subsequent credential & attendance actions
  if (!["paid", "waived"].includes(registration.payment_status) || registration.registration_status !== "confirmed") {
    return NextResponse.json({ error: "Only confirmed paid or waived registrations are eligible" }, { status: 409 });
  }

  if (body.action === "participation") {
    const status = String(body.status || "");
    if (!["registered", "checked_in", "attended", "presented", "no_show"].includes(status)) return NextResponse.json({ error: "Invalid participation state" }, { status: 400 });
    const timestamps: Record<string, string> = {};
    if (status === "checked_in") timestamps.checked_in_at = now;
    if (status === "attended") timestamps.attended_at = now;
    if (status === "presented") { timestamps.attended_at = now; timestamps.presented_at = now; }
    const { data: participant, error } = await supabaseAdmin.from("conference_participants").upsert({ conference_edition_id: access.edition.id, registration_id: registration.id, user_id: registration.user_id, participation_status: status, confirmed_by: access.userId, updated_at: now, ...timestamps }, { onConflict: "registration_id" }).select("*").single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await supabaseAdmin.from("conference_audit_log").insert({ organization_id: access.edition.organization_id, conference_edition_id: access.edition.id, actor_user_id: access.userId, action: "participation.updated", entity_type: "participant", entity_id: participant.id, previous_data: { participation_status: registration.participant?.participation_status || null }, new_data: { participation_status: status } });
    return NextResponse.json({ participant });
  }

  if (body.action === "issue_credential") {
    const participant = registration.participant;
    if (!participant) return NextResponse.json({ error: "Confirm attendance before issuing a credential" }, { status: 409 });
    const credentialType = String(body.credential_type || "participation");
    if (!["presentation","participation","attendance","speaker","reviewer","committee"].includes(credentialType)) return NextResponse.json({ error: "Invalid credential type" }, { status: 400 });
    if (credentialType === "presentation" && participant.participation_status !== "presented") return NextResponse.json({ error: "Presentation must be confirmed first" }, { status: 409 });
    if (["participation","attendance"].includes(credentialType) && !["attended","presented"].includes(participant.participation_status)) return NextResponse.json({ error: "Attendance must be confirmed first" }, { status: 409 });
    const credentialNumber = createReference("SVC", access.edition.series?.acronym || access.edition.short_name);
    const recipientName = registration.attendee_snapshot?.name || "Participant";
    const { data: credential, error } = await supabaseAdmin.from("conference_credentials").insert({ conference_edition_id: access.edition.id, participant_id: participant.id, user_id: registration.user_id, credential_number: credentialNumber, credential_type: credentialType, title: body.title || `${credentialType.replaceAll("_", " ")} certificate`, recipient_name: recipientName, metadata: { registration_number: registration.registration_number, conference_name: access.edition.name, participation_mode: registration.participation_mode }, status: "issued", issued_by: access.userId, issued_at: now }).select("*").single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const email = registration.attendee_snapshot?.email;
    const credIdempotencyKey = `credential_issued:${credential.id}`;
    await Promise.all([
      supabaseAdmin.from("conference_notifications").insert({ user_id: registration.user_id, conference_edition_id: access.edition.id, notification_type: "credential_issued", title: "ScholarVault credential issued", body: `${credential.title} for ${access.edition.name}`, action_url: `/credentials/${credential.credential_number}` }),
      email ? supabaseAdmin.from("conference_email_outbox").insert({ conference_edition_id: access.edition.id, event_key: "credential_issued", idempotency_key: credIdempotencyKey, recipient_email: email, recipient_user_id: registration.user_id, template_key: "credential_issued", template_data: { conferenceName: access.edition.name, credentialNumber, credentialType, recipientName } }) : Promise.resolve({ error: null }),
      supabaseAdmin.from("conference_audit_log").insert({ organization_id: access.edition.organization_id, conference_edition_id: access.edition.id, actor_user_id: access.userId, action: "credential.issued", entity_type: "credential", entity_id: credential.id, new_data: { credential_number: credentialNumber, credential_type: credentialType } }),
    ]);
    if (email) {
      scheduleConferenceEmail(credIdempotencyKey).catch((err) => {
        console.error("Instant credential email dispatch error:", err);
      });
    }
    return NextResponse.json({ credential });
  }

  if (body.action === "revoke_credential") {
    const { data: credential } = await supabaseAdmin.from("conference_credentials").select("*").eq("id", body.credential_id).eq("conference_edition_id", access.edition.id).maybeSingle();
    if (!credential) return NextResponse.json({ error: "Credential not found" }, { status: 404 });
    const reason = String(body.reason || "").trim();
    if (!reason) return NextResponse.json({ error: "A revocation reason is required" }, { status: 400 });
    await supabaseAdmin.from("conference_credentials").update({ status: "revoked", revoked_by: access.userId, revoked_at: now, revocation_reason: reason }).eq("id", credential.id);
    await supabaseAdmin.from("conference_audit_log").insert({ organization_id: access.edition.organization_id, conference_edition_id: access.edition.id, actor_user_id: access.userId, action: "credential.revoked", entity_type: "credential", entity_id: credential.id, previous_data: { status: credential.status }, new_data: { status: "revoked" }, reason });
    return NextResponse.json({ success: true });
  }
  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
