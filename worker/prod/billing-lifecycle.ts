// Adapted from scholarvault-v2 3d309c4. Called only after raw-body signature verification.
import { createHash } from "node:crypto";
import { supabaseAdmin } from "./shim/supabase-admin";

export type ProviderEventState = "recorded" | "duplicate" | "unavailable";

export function isBillingSchemaUnavailable(error: { code?: string; message?: string } | null | undefined) {
  return Boolean(
    error &&
      (["42P01", "PGRST202", "PGRST204", "PGRST205"].includes(error.code || "") ||
        /does not exist|schema cache|could not find/i.test(error.message || "")),
  );
}

export function payloadHash(rawBody: string) {
  return createHash("sha256").update(rawBody).digest("hex");
}

export async function beginBillingProviderEvent(input: {
  eventId: string;
  eventType: string;
  objectId?: string | null;
  payload: Record<string, unknown>;
  payloadHash: string;
  providerCreatedAt?: string | null;
}) {
  const { error } = await supabaseAdmin.from("billing_provider_events").insert({
    provider: "dodo",
    provider_event_id: input.eventId,
    event_type: input.eventType,
    provider_object_id: input.objectId || null,
    payload_hash: input.payloadHash,
    payload: input.payload,
    processing_status: "received",
    provider_created_at: input.providerCreatedAt || null,
  });
  if (!error) return "recorded" satisfies ProviderEventState;
  if (error.code === "23505") {
    const { data: existing, error: lookupError } = await supabaseAdmin
      .from("billing_provider_events")
      .select("processing_status")
      .eq("provider", "dodo")
      .eq("provider_event_id", input.eventId)
      .maybeSingle();
    if (lookupError) throw new Error(`Billing event lookup failed: ${lookupError.message}`);
    if (existing?.processing_status === "failed") {
      const { error: retryError } = await supabaseAdmin
        .from("billing_provider_events")
        .update({ processing_status: "received", error_message: null, processed_at: null })
        .eq("provider", "dodo")
        .eq("provider_event_id", input.eventId)
        .eq("processing_status", "failed");
      if (retryError) throw new Error(`Billing event retry failed: ${retryError.message}`);
      return "recorded" satisfies ProviderEventState;
    }
    return "duplicate" satisfies ProviderEventState;
  }
  if (isBillingSchemaUnavailable(error)) return "unavailable" satisfies ProviderEventState;
  throw new Error(`Billing event storage failed: ${error.message}`);
}

export async function finishBillingProviderEvent(
  eventId: string,
  status: "processed" | "ignored" | "failed",
  errorMessage?: string,
) {
  const { error } = await supabaseAdmin
    .from("billing_provider_events")
    .update({
      processing_status: status,
      processed_at: new Date().toISOString(),
      error_message: errorMessage || null,
    })
    .eq("provider", "dodo")
    .eq("provider_event_id", eventId);
  if (error && !isBillingSchemaUnavailable(error))
    console.error("Dodo billing event status update failed:", error.message);
}

export async function upsertDodoSubscription(input: {
  userId: string;
  subscriptionId: string;
  customerId?: string | null;
  productId: string;
  plan: "gold_monthly" | "gold_yearly";
  status: "active" | "on_hold" | "cancelled" | "expired" | "failed";
  currentPeriodStart?: string | null;
  currentPeriodEnd?: string | null;
  cancelAtPeriodEnd: boolean;
  cancelledAt?: string | null;
  graceEndsAt?: string | null;
  providerUpdatedAt?: string | null;
  metadata: Record<string, unknown>;
}) {
  const { data, error } = await supabaseAdmin.rpc("upsert_billing_subscription", {
    p_user_id: input.userId,
    p_provider: "dodo",
    p_provider_subscription_id: input.subscriptionId,
    p_provider_customer_id: input.customerId || null,
    p_provider_product_id: input.productId,
    p_plan_key: input.plan,
    p_status: input.status,
    p_current_period_start: input.currentPeriodStart || null,
    p_current_period_end: input.currentPeriodEnd || null,
    p_cancel_at_period_end: input.cancelAtPeriodEnd,
    p_cancelled_at: input.cancelledAt || null,
    p_grace_ends_at: input.graceEndsAt || null,
    p_provider_updated_at: input.providerUpdatedAt || null,
    p_metadata: input.metadata,
  });
  if (error) {
    if (isBillingSchemaUnavailable(error)) return { available: false, data: null };
    throw new Error(`Subscription reconciliation failed: ${error.message}`);
  }
  return { available: true, data };
}

export async function issuePurchasedCredits(input: {
  userId: string;
  credits: number;
  paymentId: string;
  metadata: Record<string, unknown>;
}) {
  const { data, error } = await supabaseAdmin.rpc("issue_credit_grant", {
    p_user_id: input.userId,
    p_source: "purchased",
    p_amount: input.credits,
    p_idempotency_key: `dodo-credit:${input.paymentId}`,
    p_expires_at: null,
    p_provider_reference: input.paymentId,
    p_metadata: input.metadata,
  });
  if (error) {
    if (isBillingSchemaUnavailable(error)) return { available: false, data: null };
    throw new Error(`Purchased credit grant failed: ${error.message}`);
  }
  return { available: true, data };
}

export async function issueGoldPeriodCredits(input: {
  userId: string;
  amount: number;
  subscriptionId: string;
  periodStart: string;
  expiresAt: string;
  metadata: Record<string, unknown>;
}) {
  if (input.amount <= 0) return { available: true, data: null, skipped: true };
  const periodDate = input.periodStart.slice(0, 10);
  const { data, error } = await supabaseAdmin.rpc("grant_monthly_credits", {
    p_user_id: input.userId,
    p_source: "gold_monthly",
    p_amount: input.amount,
    p_period_start: periodDate,
    p_expires_at: input.expiresAt,
    p_idempotency_key: `dodo-gold:${input.subscriptionId}:${periodDate}`,
    p_metadata: input.metadata,
  });
  if (error) {
    if (isBillingSchemaUnavailable(error)) return { available: false, data: null };
    throw new Error(`Gold credit grant failed: ${error.message}`);
  }
  return { available: true, data, skipped: false };
}
