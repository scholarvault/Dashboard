// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
import { Resend } from "../../../shim/resend";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "../../../shim/supabase-admin";
import { keepAlive, runInRequest, scope } from "../../../shim/context";
import { renderConferenceEmail, retryDelayMinutes, type ConferenceEmailRow } from "./emailOutbox";
import { prepareOfficialAcceptanceAttachment, withEditionMailIdentity } from "./acceptanceLetterMail";
import { hostedPaymentEmailEligibility } from "../../../compat/site-checkout-payment-email";

const MAX_ATTEMPTS = 5;
const WORKER_MAIL_ORIGIN = "https://app.scholarvault.in";
const WORKER_MAIL_MARKER = { __workerDeliveryOrigin: WORKER_MAIL_ORIGIN };
const WORKER_RETRY_HOURS = 24;
function normalDeliveryEnabled(env: Record<string, unknown>, request: Request) {
  return env.CONFERENCE_EMAIL_DELIVERY_ENABLED === "true" && new URL(request.url).origin === WORKER_MAIL_ORIGIN;
}
function emailDryRun(env: Record<string, unknown>) {
  return env.NODE_ENV === "test" || process.env.NODE_ENV === "test" || env.CONFERENCE_EMAIL_DRY_RUN === "true";
}
function retryCutoff() {
  return new Date(Date.now() - WORKER_RETRY_HOURS * 3600_000).toISOString();
}
/**
 * A send that dies after claiming a row leaves it in "processing" forever: the
 * worker only selects pending/failed, so nothing ever picks it up again. Two
 * rows sat in that state from October 2026 until this lease was added. Anything
 * claimed longer ago than this is treated as abandoned and returned to the
 * queue; Resend's per-row idempotency key makes a repeat send harmless.
 */
const STALE_LEASE_MINUTES = 30;
const ALLOWED_TEMPLATES = [
  "credential_issued",
  "credential_reissued",
  "credential_revoked",
  "recipient_claim_created",
  "credential_correction_received",
  "credential_correction_requested",
  "guest_submission_confirmation",
  "guest_access_token",
  "submission_received",
  "submission_screening",
  "revision_requested",
  "revision_received",
  "submission_accepted",
  "submission_rejected",
  "reviewer_invitation",
  "review_assigned",
  "review_submitted",
  "registration_confirmed",
  "payment_required",
  "payment_confirmed",
  "payment_failed",
  "role_application_received",
  "role_application_approved",
  "role_application_declined",
  "inbound_lead_received",
  "travel_grant_approved",
] as const;

type DispatchOptions = {
  idempotencyKey?: string;
  limit?: number;
  templateKey?: (typeof ALLOWED_TEMPLATES)[number];
  recipientEmail?: string;
  nativeGuest?: boolean;
  workerRetry?: boolean;
};

type DispatchResult = {
  dryRun: boolean;
  deliveryEnabled: boolean;
  processed: number;
  sent: number;
  failed: number;
  skipped: number;
  eligible: number;
  results: Array<{ id: string; status: "sent" | "failed" | "skipped"; error?: string }>;
};

export async function dispatchConferenceEmailOutbox(options: DispatchOptions = {}): Promise<DispatchResult> {
  const { env, request } = scope();
  if (options.nativeGuest && options.workerRetry) throw new Error("Conflicting email scopes");
  let nativeAllowed = false;
  if (options.nativeGuest) {
    const match = /^(guest_submission_confirmation|guest_waiver_confirmed|bank_transfer_submitted):([a-f0-9-]{36})$/i.exec(options.idempotencyKey || "");
    if (!match || env.GUEST_NATIVE_ENABLED !== "true" || env.GUEST_NATIVE_EMAIL_ENABLED !== "true")
      throw new Error("Native guest email is not enabled or key is invalid");
    const { data, error } = await supabaseAdmin.from("conference_native_guest_requests").select("flow").eq("record_id",match[2]).eq("state","ready").maybeSingle();
    if (error || !data || data.flow !== (match[1] === "guest_submission_confirmation" ? "abstract" : "registration")) throw new Error("Native guest email record is unavailable");
    nativeAllowed = true;
  }
  const deliveryEnabled = options.nativeGuest ? nativeAllowed : normalDeliveryEnabled(env, request);
  const dryRun = !deliveryEnabled || emailDryRun(env);
  if (!dryRun && (typeof env.RESEND_API_KEY !== "string" || !env.RESEND_API_KEY)) {
    throw new Error("RESEND_API_KEY is not configured");
  }

  const requested = Number(options.limit || 20);
  const limit = Number.isFinite(requested) ? Math.min(50, Math.max(1, Math.floor(requested))) : 20;
  const now = new Date().toISOString();
  const cutoff = options.workerRetry ? retryCutoff() : null;

  // Reclaim abandoned claims before selecting, so a crashed worker cannot strand
  // a message permanently. Skipped in dry-run: a read-only pass must not write.
  if (!dryRun) {
    const staleBefore = new Date(Date.now() - STALE_LEASE_MINUTES * 60_000).toISOString();
    let reclaim = supabaseAdmin
      .from("conference_email_outbox")
      .update({ status: "pending", next_attempt_at: null, last_error: "Reclaimed after a stalled delivery attempt" })
      .eq("status", "processing");
    reclaim = reclaim.or(`next_attempt_at.lte.${now},and(next_attempt_at.is.null,created_at.lt.${staleBefore})`);
    if (options.idempotencyKey) reclaim = reclaim.eq("idempotency_key", options.idempotencyKey);
    if (cutoff) reclaim = reclaim.contains("template_data", WORKER_MAIL_MARKER).gte("created_at", cutoff);
    const { error: reclaimError } = await reclaim;
    if (reclaimError) console.warn("Stale conference email claims could not be reclaimed", reclaimError.message);
  }

  let query = supabaseAdmin
    .from("conference_email_outbox")
    .select("id,conference_edition_id,template_key,recipient_email,template_data,status,attempts,next_attempt_at")
    .in("status", ["pending", "failed"])
    .lt("attempts", MAX_ATTEMPTS)
    .or(`next_attempt_at.is.null,next_attempt_at.lte.${now}`)
    .order("created_at", { ascending: true })
    .limit(limit);

  if (options.idempotencyKey) query = query.eq("idempotency_key", options.idempotencyKey);
  else query = query.in("template_key", [...ALLOWED_TEMPLATES]);
  if (options.templateKey) query = query.eq("template_key", options.templateKey);
  if (options.recipientEmail) query = query.eq("recipient_email", options.recipientEmail);

  if (cutoff) query = query.contains("template_data", WORKER_MAIL_MARKER).gte("created_at", cutoff);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const rows = data || [];

  if (dryRun) {
    return {
      dryRun: true,
      deliveryEnabled,
      processed: 0,
      sent: 0,
      failed: 0,
      skipped: 0,
      eligible: rows.length,
      results: rows.map((row) => ({ id: row.id, status: "skipped" as const })),
    };
  }

  const results: DispatchResult["results"] = [];
  for (const row of rows) {
    const attempt = Number(row.attempts || 0) + 1;
    const { data: claimed, error: claimError } = await supabaseAdmin
      .from("conference_email_outbox")
      .update({ status: "processing", attempts: attempt, last_error: null, next_attempt_at: new Date(Date.now() + STALE_LEASE_MINUTES*60_000).toISOString() })
      .eq("id", row.id)
      .eq("status", row.status)
      .eq("attempts", Number(row.attempts || 0))
      .select("id")
      .maybeSingle();

    if (claimError || !claimed) {
      results.push({ id: row.id, status: "skipped", error: claimError?.message });
      continue;
    }

    try {
      if (row.template_key === "payment_required" && row.template_data?.guestHostedCheckout === true
        && await hostedPaymentEmailEligibility(supabaseAdmin, row) === "cancel") {
        await supabaseAdmin.from("conference_email_outbox").update({ status: "cancelled", next_attempt_at: null,
          last_error: "Hosted registration payment email no longer applicable" }).eq("id", row.id).eq("status", "processing");
        results.push({ id: row.id, status: "skipped" });
        continue;
      }
      const edition = row.conference_edition_id ? await supabaseAdmin.from("conference_editions")
        .select("*,series:conference_series(id,name,acronym,slug)").eq("id",row.conference_edition_id).maybeSingle() : null;
      if (row.conference_edition_id && (edition?.error || !edition?.data)) throw new Error("Conference edition unavailable for delivery");
      const canonicalRow = withEditionMailIdentity(row, edition?.data ?? null);
      const attachments = await prepareOfficialAcceptanceAttachment(supabaseAdmin, edition?.data ?? null, canonicalRow);
      const message = renderConferenceEmail(canonicalRow as ConferenceEmailRow, edition?.data?.settings, attachments.length > 0);
      const response = await new Resend(String(env.RESEND_API_KEY)).emails.send({
        from: typeof env.CONFERENCE_EMAIL_FROM === "string" && env.CONFERENCE_EMAIL_FROM ? env.CONFERENCE_EMAIL_FROM : "ScholarVault <notifications@scholarvault.in>",
        replyTo: typeof env.CONFERENCE_EMAIL_REPLY_TO === "string" && env.CONFERENCE_EMAIL_REPLY_TO ? env.CONFERENCE_EMAIL_REPLY_TO : "support@scholarvault.in",
        to: [row.recipient_email],
        subject: message.subject,
        html: message.html,
        text: message.text,
        ...(attachments.length ? { attachments } : {}),
      }, { idempotencyKey: `conference-outbox/${row.id}`, verifiedAcceptanceAttachment: attachments.length === 1 });
      if (response.error) throw new Error(response.error.message);

      const providerId = response.data?.id || null;
      await Promise.all([
        supabaseAdmin
          .from("conference_email_outbox")
          .update({
            status: "sent",
            provider_message_id: providerId,
            sent_at: new Date().toISOString(),
            next_attempt_at: null,
            last_error: null,
          })
          .eq("id", row.id)
          .eq("status", "processing"),
        supabaseAdmin.from("conference_email_provider_events").insert({
          outbox_id: row.id,
          provider: "resend",
          provider_message_id: providerId,
          event_type: "provider_accepted",
          occurred_at: new Date().toISOString(),
          payload: { attempt },
        }),
      ]);
      results.push({ id: row.id, status: "sent" });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Email provider request failed";
      const nextAttemptAt = attempt >= MAX_ATTEMPTS ? null : new Date(Date.now() + retryDelayMinutes(attempt) * 60_000).toISOString();
      await Promise.all([
        supabaseAdmin
          .from("conference_email_outbox")
          .update({
            status: "failed",
            last_error: message.slice(0, 1000),
            next_attempt_at: nextAttemptAt,
          })
          .eq("id", row.id)
          .eq("status", "processing"),
        supabaseAdmin.from("conference_email_provider_events").insert({
          outbox_id: row.id,
          provider: "resend",
          event_type: "send_failed",
          occurred_at: new Date().toISOString(),
          payload: { attempt, error: message.slice(0, 1000) },
        }),
      ]);
      results.push({ id: row.id, status: "failed", error: message });
    }
  }

  return {
    dryRun: false,
    deliveryEnabled: true,
    processed: results.length,
    sent: results.filter((row) => row.status === "sent").length,
    failed: results.filter((row) => row.status === "failed").length,
    skipped: results.filter((row) => row.status === "skipped").length,
    eligible: rows.length,
    results,
  };
}

/** Deliver the committed outbox event immediately; cron remains the retry safety net. */
/** On Workers the send is kept alive past the response (shim/context.ts keepAlive). Port fix, 12 Dec 2026. */
export function scheduleConferenceEmail(idempotencyKey: string): Promise<DispatchResult | null> {
  return keepAlive(scheduleConferenceEmailNow(idempotencyKey));
}

async function scheduleConferenceEmailNow(idempotencyKey: string): Promise<DispatchResult | null> {
  const { env, request } = scope();
  if (!normalDeliveryEnabled(env, request) || emailDryRun(env)) return null;
  try {
    const selected = await supabaseAdmin.from("conference_email_outbox")
      .select("id,template_data,status,attempts").eq("idempotency_key", idempotencyKey).maybeSingle();
    if (selected.error) throw new Error("Could not mark conference email for retry");
    const row = selected.data;
    if (!row || !["pending","failed"].includes(row.status)) return null;
    const marked = await supabaseAdmin.from("conference_email_outbox")
      .update({ template_data: { ...(row.template_data || {}), ...WORKER_MAIL_MARKER } })
      .eq("id", row.id).eq("status", row.status).eq("attempts", Number(row.attempts || 0)).select("id").maybeSingle();
    if (marked.error) throw new Error("Could not mark conference email for retry");
    if (!marked.data) return null;
    const result = await dispatchConferenceEmailOutbox({ idempotencyKey, limit: 1 });
    if (result.dryRun || result.failed) {
      console.warn("Conference email not delivered immediately; retained for cron retry", { idempotencyKey, dryRun: result.dryRun, failed: result.failed });
    }
    return result;
  } catch (error) {
    console.error("Immediate conference email dispatch failed; retained for cron retry", error);
    return null;
  }
}


/** Retry only recent Worker-marked production events; never sweep the legacy queue. */
export async function retryMarkedConferenceMail(db: SupabaseClient, env: Record<string, unknown>) {
  if (env.CONFERENCE_EMAIL_DELIVERY_ENABLED !== "true" || emailDryRun(env)
    || typeof env.RESEND_API_KEY !== "string" || !env.RESEND_API_KEY) return null;
  const request = new Request(WORKER_MAIL_ORIGIN);
  return runInRequest({ userId: null, env, db, request, cookies: new Map(), background: [] },
    () => dispatchConferenceEmailOutbox({ workerRetry: true, limit: 20 }));
}
