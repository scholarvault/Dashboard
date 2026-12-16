// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
import { supabaseAdmin } from "../../../shim/supabase-admin";

export type ConferenceFunnelEvent = {
  conferenceEditionId: string;
  attemptId: string;
  flowType: "registration" | "abstract";
  eventType:
    | "registration_started"
    | "registration_submit_attempt"
    | "registration_created"
    | "payment_checkout_opened"
    | "payment_confirmed"
    | "payment_failed"
    | "abstract_started"
    | "abstract_submit_attempt"
    | "abstract_submitted";
  userId?: string | null;
  fullName?: string | null;
  email?: string | null;
  categoryId?: string | null;
  registrationId?: string | null;
  submissionId?: string | null;
  metadata?: Record<string, unknown>;
};

export async function recordConferenceFunnelEvent(
  event: ConferenceFunnelEvent,
) {
  const result = await supabaseAdmin.from("conference_funnel_events").upsert(
    {
      conference_edition_id: event.conferenceEditionId,
      attempt_id: event.attemptId,
      flow_type: event.flowType,
      event_type: event.eventType,
      user_id: event.userId || null,
      full_name: event.fullName || null,
      email: event.email?.trim().toLowerCase() || null,
      category_id: event.categoryId || null,
      registration_id: event.registrationId || null,
      submission_id: event.submissionId || null,
      metadata: event.metadata || {},
    },
    { onConflict: "conference_edition_id,attempt_id,event_type" },
  );
  return result.error;
}
