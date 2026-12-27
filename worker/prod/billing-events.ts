// Adapted from scholarvault-v2 3d309c4. Called only after raw-body signature verification.
/* eslint-disable @typescript-eslint/no-explicit-any -- Dodo signs dynamic webhook unions before field-level reconciliation. */

import { NextResponse } from "./shim/next-server";
import {createClerkClient} from "@clerk/backend";
import {scope} from "./shim/context";
import { supabaseAdmin } from "./shim/supabase-admin";
import { sendGoldConfirmationEmail, sendGuestGoldEmail } from "./billing-mail";
const clerkClient=()=>createClerkClient({secretKey:String(scope().env.CLERK_SECRET_KEY)});
import { recordConferenceFunnelEvent } from "./src/features/conferences/funnelTracking";
import { scheduleConferenceEmail } from "./src/features/conferences/emailDelivery";
import {
  goldMonthlyCreditAmount,
  resolveDodoBillingProduct,
} from "./billing-catalog";
import {
  beginBillingProviderEvent,
  finishBillingProviderEvent,
  issueGoldPeriodCredits,
  issuePurchasedCredits,
  payloadHash,
  upsertDodoSubscription,
} from "./billing-lifecycle";

type WebhookRecord = Record<string, any>;

const CONFERENCE_PAYMENT_EVENTS = new Set([
  "payment.processing",
  "payment.succeeded",
  "payment.failed",
  "payment.cancelled",
  "refund.succeeded",
  "refund.failed",
]);

function webhookProductId(data: WebhookRecord) {
  return String(data.product_cart?.[0]?.product_id || data.product_id || "");
}

function paymentSubtotalMinor(data: WebhookRecord) {
  const total = Number(data.total_amount);
  const tax = Number(data.tax || 0);
  return Number.isFinite(total) && Number.isFinite(tax)
    ? total - tax
    : Number.NaN;
}

async function handleCanonicalConferencePayment(
  payload: WebhookRecord,
  webhookId: string,
) {
  const eventType = String(payload.type || "");
  if (!CONFERENCE_PAYMENT_EVENTS.has(eventType)) return null;

  const data = payload.data || {};
  const metadata = data.metadata || {};
  let registrationId = String(metadata.registrationId || "");
  let existingPayment: WebhookRecord | null = null;

  // Refund events do not always repeat checkout metadata, so resolve them by
  // the already reconciled provider payment identifier.
  if (!registrationId && eventType.startsWith("refund.")) {
    const providerPaymentId = String(data.payment_id || "");
    if (!providerPaymentId) return null;
    const { data: payment } = await supabaseAdmin
      .from("conference_payments")
      .select("*")
      .eq("provider", "dodo")
      .eq("provider_payment_id", providerPaymentId)
      .maybeSingle();
    existingPayment = payment;
    registrationId = String(payment?.registration_id || "");
  }

  if (!registrationId) return null;
  if (metadata.type && metadata.type !== "scholarvault_conference") {
    return NextResponse.json(
      { error: "Invalid conference payment metadata" },
      { status: 400 },
    );
  }

  const providerEventId = String(
    payload.id ||
      webhookId ||
      `${eventType}:${data.payment_id || data.checkout_session_id || registrationId}`,
  );
  const { error: eventInsertError } = await supabaseAdmin
    .from("conference_payment_webhook_events")
    .insert({
      provider: "dodo",
      provider_event_id: providerEventId,
      event_type: eventType,
      payload,
      processing_status: "received",
    });

  if (eventInsertError?.code === "23505")
    return NextResponse.json({ received: true, duplicate: true });
  if (eventInsertError)
    return NextResponse.json(
      { error: "Conference payment event storage failed" },
      { status: 500 },
    );

  const failEvent = async (message: string, status = 409) => {
    await supabaseAdmin
      .from("conference_payment_webhook_events")
      .update({ processing_status: "failed", error_message: message })
      .eq("provider", "dodo")
      .eq("provider_event_id", providerEventId);
    return NextResponse.json({ error: message }, { status });
  };

  const { data: registration, error: registrationError } = await supabaseAdmin
    .from("conference_registrations")
    .select(
      "*, category:conference_registration_categories(*), edition:conference_editions(name,organization_id)",
    )
    .eq("id", registrationId)
    .maybeSingle();
  if (registrationError || !registration)
    return failEvent(
      registrationError?.message || "Conference registration not found",
      404,
    );

  if (
    metadata.conferenceEditionId &&
    metadata.conferenceEditionId !== registration.conference_edition_id
  )
    return failEvent("Conference edition metadata does not match registration");
  if (
    metadata.conferenceUserId &&
    metadata.conferenceUserId !== registration.user_id
  )
    return failEvent("Conference user metadata does not match registration");

  const paymentId = String(
    data.payment_id || existingPayment?.provider_payment_id || "",
  );
  const checkoutId = String(
    data.checkout_session_id || existingPayment?.provider_checkout_id || "",
  );
  const now = new Date().toISOString();

  if (eventType === "payment.succeeded") {
    const expectedProductId = String(
      metadata.expectedProductId ||
        registration.category?.payment_config?.dodo_product_id ||
        "",
    );
    const actualProductId = webhookProductId(data);
    const expectedCurrency = String(
      registration.currency || registration.category?.currency || "",
    ).toUpperCase();
    const actualCurrency = String(data.currency || "").toUpperCase();
    const expectedSubtotalMinor = Math.round(
      Number(registration.amount_due) * 100,
    );
    const actualSubtotalMinor = paymentSubtotalMinor(data);
    // Adaptive pricing bills the customer in their local currency (e.g. MYR)
    // while settling to the merchant in the product currency (USD).
    const settlementCurrency = String(data.settlement_currency || "").toUpperCase();
    const settlementSubtotalMinor =
      Number(data.settlement_amount) - Number(data.settlement_tax || 0);
    const isAdaptiveSettlement =
      actualCurrency !== expectedCurrency &&
      settlementCurrency === expectedCurrency &&
      Number.isFinite(settlementSubtotalMinor) &&
      Math.round(settlementSubtotalMinor) === expectedSubtotalMinor;

    if (!expectedProductId || actualProductId !== expectedProductId)
      return failEvent("Dodo product does not match the registration category");
    if (
      !expectedCurrency ||
      (actualCurrency !== expectedCurrency && !isAdaptiveSettlement)
    )
      return failEvent("Dodo currency does not match the registration");
    if (
      !Number.isFinite(actualSubtotalMinor) ||
      (actualSubtotalMinor !== expectedSubtotalMinor && !isAdaptiveSettlement)
    )
      return failEvent("Dodo amount does not match the registration price");
    if (!paymentId) return failEvent("Dodo payment identifier is missing", 400);

    const { error: paymentError } = await supabaseAdmin
      .from("conference_payments")
      .upsert(
        {
          registration_id: registration.id,
          provider: "dodo",
          provider_payment_id: paymentId,
          provider_checkout_id: checkoutId || null,
          amount: Number(registration.amount_due),
          currency: expectedCurrency,
          status: "paid",
          metadata: {
            ...metadata,
            product_id: actualProductId,
            provider_total_minor: Number(data.total_amount),
            provider_tax_minor: Number(data.tax || 0),
            invoice_id: data.invoice_id || null,
            invoice_url: data.invoice_url || null,
            receipt_url: data.receipt_url || null,
          },
          paid_at: now,
          updated_at: now,
        },
        { onConflict: "provider,provider_payment_id" },
      );
    if (paymentError) return failEvent(paymentError.message, 500);

    const { error: updateError } = await supabaseAdmin
      .from("conference_registrations")
      .update({
        payment_status: "paid",
        registration_status: "confirmed",
        confirmed_at: now,
        updated_at: now,
      })
      .eq("id", registration.id);
    if (updateError) return failEvent(updateError.message, 500);

    const followups = await Promise.all([
      supabaseAdmin
        .from("conference_participants")
        .upsert(
          {
            conference_edition_id: registration.conference_edition_id,
            registration_id: registration.id,
            user_id: registration.user_id,
            participation_status: "registered",
            updated_at: now,
          },
          { onConflict: "registration_id" },
        ),
      supabaseAdmin
        .from("conference_notifications")
        .insert({
          user_id: registration.user_id,
          conference_edition_id: registration.conference_edition_id,
          notification_type: "payment_confirmed",
          title: "Conference payment confirmed",
          body: `${registration.registration_number} is confirmed for ${registration.edition?.name || "your conference"}.`,
          action_url: "/dashboard/registrations",
        }),
      supabaseAdmin
        .from("conference_email_outbox")
        .upsert(
          {
            conference_edition_id: registration.conference_edition_id,
            event_key: "payment_confirmed",
            idempotency_key: `payment_confirmed:${registration.id}`,
            recipient_email:
              registration.attendee_snapshot?.email ||
              data.customer?.email ||
              "",
            recipient_user_id: registration.user_id,
            template_key: "payment_confirmed",
            template_data: {
              conferenceName: registration.edition?.name,
              registrationNumber: registration.registration_number,
            },
          },
          { onConflict: "idempotency_key" },
        ),
      supabaseAdmin
        .from("conference_audit_log")
        .insert({
          organization_id: registration.edition?.organization_id,
          conference_edition_id: registration.conference_edition_id,
          actor_user_id: "system:dodo",
          action: "registration.payment_confirmed",
          entity_type: "registration",
          entity_id: registration.id,
          previous_data: { payment_status: registration.payment_status },
          new_data: {
            payment_status: "paid",
            registration_status: "confirmed",
            provider_payment_id: paymentId,
          },
        }),
    ]);
    const followupError = followups.find((result) => result.error)?.error;
    if (followupError) return failEvent(followupError.message, 500);
    await scheduleConferenceEmail(`payment_confirmed:${registration.id}`).catch(() => null);

    if (registration.submission_id && registration.custom_answers?.pricing?.waiver) {
      const waiverApplied = registration.custom_answers.pricing.waiver;
      const { data: subData } = await supabaseAdmin
        .from("conference_submissions")
        .select("id,custom_answers")
        .eq("id", registration.submission_id)
        .maybeSingle();
      if (subData) {
        const updatedWaiver = {
          ...(subData.custom_answers?.waiver || {}),
          is_redeemed: true,
          redeemed_at: now,
          redeemed_registration_id: registration.id,
          redeemed_registration_number: registration.registration_number,
          redeemed_by_email: registration.attendee_snapshot?.email || data.customer?.email || "",
        };
        await Promise.all([
          supabaseAdmin
            .from("conference_submissions")
            .update({
              custom_answers: {
                ...(subData.custom_answers || {}),
                waiver: updatedWaiver,
              },
              updated_at: now,
            })
            .eq("id", subData.id),
          supabaseAdmin.from("conference_submission_events").insert({
            submission_id: subData.id,
            event_type: "waiver_code_redeemed",
            new_state: {
              code: waiverApplied.code,
              discount_percent: waiverApplied.discount_percent,
              registration_id: registration.id,
              registration_number: registration.registration_number,
              redeemed_at: now,
              redeemed_by_email: registration.attendee_snapshot?.email || data.customer?.email || "",
            },
            actor_user_id: registration.user_id,
            visible_to_author: true,
          }),
        ]);
      }
    }
    const attemptId = String(
      registration.custom_answers?.funnel?.attempt_id || "",
    );
    if (/^[0-9a-f-]{36}$/i.test(attemptId)) {
      const trackingError = await recordConferenceFunnelEvent({
        conferenceEditionId: registration.conference_edition_id,
        attemptId,
        flowType: "registration",
        eventType: "payment_confirmed",
        userId: registration.user_id,
        fullName: registration.attendee_snapshot?.name,
        email: registration.attendee_snapshot?.email || data.customer?.email,
        categoryId: registration.category_id,
        registrationId: registration.id,
        metadata: { provider: "dodo", provider_payment_id: paymentId },
      });
      if (trackingError && trackingError.code !== "42P01")
        return failEvent(trackingError.message, 500);
    }

    if (String(metadata.goldBundle) === "true") {
      const { error: upgradeError } = await supabaseAdmin
        .from("user_profiles")
        .update({ plan_tier: "gold", updated_at: now })
        .eq("clerk_id", registration.user_id);
      if (upgradeError) return failEvent(upgradeError.message, 500);
      try {
        const client = await clerkClient();
        await client.users.updateUserMetadata(registration.user_id, {
          publicMetadata: { plan_tier: "gold" },
        });
      } catch (error) {
        console.error("Conference Gold bundle Clerk update failed:", error);
      }
      const recipient =
        registration.attendee_snapshot?.email || data.customer?.email || "";
      if (recipient) {
        try {
          await sendGoldConfirmationEmail(
            recipient,
            registration.attendee_snapshot?.name ||
              data.customer?.name ||
              "Researcher",
            "gold_conference_bundle",
            Number(registration.amount_due),
          );
        } catch (error) {
          console.error("Conference Gold bundle email failed:", error);
        }
      }
    }
  } else if (
    eventType === "payment.failed" ||
    eventType === "payment.cancelled"
  ) {
    const paymentStatus =
      eventType === "payment.cancelled" ? "cancelled" : "failed";
    if (paymentId)
      await supabaseAdmin
        .from("conference_payments")
        .update({
          status: paymentStatus,
          updated_at: now,
          metadata: {
            ...metadata,
            provider_error: data.error_message || data.error_code || null,
          },
        })
        .eq("provider", "dodo")
        .eq("provider_payment_id", paymentId);
    else if (checkoutId)
      await supabaseAdmin
        .from("conference_payments")
        .update({
          status: paymentStatus,
          updated_at: now,
          metadata: {
            ...metadata,
            provider_error: data.error_message || data.error_code || null,
          },
        })
        .eq("provider", "dodo")
        .eq("provider_checkout_id", checkoutId);
    const { error } = await supabaseAdmin
      .from("conference_registrations")
      .update({ payment_status: paymentStatus, updated_at: now })
      .eq("id", registration.id)
      .neq("payment_status", "paid");
    if (error) return failEvent(error.message, 500);
    const attemptId = String(
      registration.custom_answers?.funnel?.attempt_id || "",
    );
    if (/^[0-9a-f-]{36}$/i.test(attemptId)) {
      const trackingError = await recordConferenceFunnelEvent({
        conferenceEditionId: registration.conference_edition_id,
        attemptId,
        flowType: "registration",
        eventType: "payment_failed",
        userId: registration.user_id,
        fullName: registration.attendee_snapshot?.name,
        email: registration.attendee_snapshot?.email || data.customer?.email,
        categoryId: registration.category_id,
        registrationId: registration.id,
        metadata: { provider: "dodo", provider_status: paymentStatus },
      });
      if (trackingError && trackingError.code !== "42P01")
        return failEvent(trackingError.message, 500);
    }
  } else if (eventType === "refund.succeeded") {
    const partial = Boolean(data.is_partial);
    const paymentStatus = partial ? "partially_refunded" : "refunded";
    const registrationStatus = partial ? "confirmed" : "cancelled";
    if (paymentId)
      await supabaseAdmin
        .from("conference_payments")
        .update({ status: paymentStatus, updated_at: now })
        .eq("provider", "dodo")
        .eq("provider_payment_id", paymentId);
    const { error } = await supabaseAdmin
      .from("conference_registrations")
      .update({
        payment_status: partial ? "refund_pending" : "refunded",
        registration_status: registrationStatus,
        updated_at: now,
      })
      .eq("id", registration.id);
    if (error) return failEvent(error.message, 500);
  }

  await supabaseAdmin
    .from("conference_payment_webhook_events")
    .update({ processing_status: "processed", processed_at: now })
    .eq("provider", "dodo")
    .eq("provider_event_id", providerEventId);
  return NextResponse.json({
    received: true,
    conferenceRegistrationId: registration.id,
  });
}

// ── Shared ScholarVault conference registration product IDs ───────────────────
// Any Dodo payment for these product IDs is a conference delegate payment, NOT a Gold purchase.
const CONFERENCE_PRODUCT_IDS = new Set([
  // Standard INR
  "pdt_0Nd5kUGj8inKqSbyRdiVK", // Student / Scholar
  "pdt_0Nd5kYgKTGfwBr2VCG9Y9", // Faculty / Researcher
  "pdt_0Nd5khVR6xzYWKMn2CiPn", // Listener
  "pdt_0Nd5kme4fOVnzmFhWGdfD", // Co-Author
  "pdt_0NdOa8jMzPhic3qfAjnHK", // Industry Professional
  // Standard USD
  "pdt_0Nd5mroA8YckMQG8DFVpq", // Student / Scholar
  "pdt_0Nd5mvbsjDzSK9eeKrn95", // Faculty / Researcher
  "pdt_0Nd5oPQ5Pg5BpH35V79ry", // Listener
  "pdt_0Nd5oUQJh9bYUQYMFtlaL", // Co-Author
  "pdt_0NdOaDcqj1rebfVwnjkEE", // Industry Professional
  // Conference + Gold bundles
  "pdt_0NktzipPieGGhenWMfEbG",
  "pdt_0NkuFzG5ACHH12JcBPd43",
  "pdt_0NkuFovuFq7zT0LLFyIUO",
  "pdt_0NkuFtTu7DlmSSxA52anH",
  "pdt_0NkuH1drtSHd0oqCRjIsa",
  "pdt_0Nku0BduIVjuNwudshlhg",
]);

function generateMemberCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "SCHOLAR-";
  for (let i = 0; i < 8; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

const SUBSCRIPTION_EVENTS = new Set([
  "subscription.active",
  "subscription.updated",
  "subscription.on_hold",
  "subscription.renewed",
  "subscription.plan_changed",
  "subscription.cancelled",
  "subscription.failed",
  "subscription.expired",
]);

function validIso(value: unknown) {
  if (typeof value !== "string" || !value || !Number.isFinite(Date.parse(value)))
    return null;
  return new Date(value).toISOString();
}

function providerEventTime(payload: WebhookRecord, timestampHeader: string) {
  const payloadTime =
    validIso(payload.created_at) ||
    validIso(payload.timestamp) ||
    validIso(payload.data?.updated_at);
  if (payloadTime) return payloadTime;
  const timestamp = Number(timestampHeader);
  return Number.isFinite(timestamp) && timestamp > 0
    ? new Date(timestamp * 1000).toISOString()
    : new Date().toISOString();
}

function subscriptionStatus(eventType: string, data: WebhookRecord) {
  if (eventType === "subscription.on_hold") return "on_hold" as const;
  if (eventType === "subscription.cancelled") return "cancelled" as const;
  if (eventType === "subscription.expired") return "expired" as const;
  if (eventType === "subscription.failed") return "failed" as const;
  const status = String(data.status || "active");
  return (["active", "on_hold", "cancelled", "expired", "failed"] as const).find(
    (candidate) => candidate === status,
  ) || "active";
}

function creditExpiry(periodStart: string) {
  const expiry = new Date(periodStart);
  if (!Number.isFinite(expiry.getTime())) {
    throw new Error("Gold credit period start is invalid");
  }
  expiry.setUTCMonth(expiry.getUTCMonth() + 2);
  return expiry.toISOString();
}

async function projectGoldAccess(userId: string, active: boolean) {
  const planTier = active ? "gold" : "free";
  const { error } = await supabaseAdmin
    .from("user_profiles")
    .update({ plan_tier: planTier, updated_at: new Date().toISOString() })
    .eq("clerk_id", userId);
  if (error) throw new Error(`Gold profile projection failed: ${error.message}`);
  try {
    const client = await clerkClient();
    await client.users.updateUserMetadata(userId, {
      publicMetadata: { plan_tier: planTier },
    });
  } catch (error) {
    console.error("Gold Clerk projection failed:", error);
  }
}

async function recordBillingPayment(data: WebhookRecord, userId: string, plan: string) {
  const paymentId = String(data.payment_id || data.id || "");
  if (!paymentId) throw new Error("Dodo payment identifier is missing");
  const { data: existing, error: lookupError } = await supabaseAdmin
    .from("payments")
    .select("id")
    .eq("dodo_payment_id", paymentId)
    .maybeSingle();
  if (lookupError) throw new Error(`Payment lookup failed: ${lookupError.message}`);
  if (!existing) {
    const { error } = await supabaseAdmin.from("payments").insert({
      user_id: userId,
      dodo_payment_id: paymentId,
      dodo_checkout_session_id: data.checkout_session_id || null,
      plan,
      amount_total: data.total_amount || 0,
      amount_subtotal: (data.total_amount || 0) - (data.tax || 0),
      tax: data.tax || 0,
      currency: data.currency || "INR",
      status: data.status || "succeeded",
      payment_method: data.payment_method || null,
      customer_email: data.customer?.email || null,
      customer_name: data.customer?.name || null,
      invoice_id: data.invoice_id || null,
      invoice_url: data.invoice_url || null,
    });
    if (error) throw new Error(`Payment record failed: ${error.message}`);
  }
  await supabaseAdmin
    .from("payment_attempts")
    .update({ status: "completed" })
    .eq("user_id", userId)
    .eq("status", "initiated");
  return paymentId;
}

async function handleBillingLifecycleEvent(
  payload: WebhookRecord,
  rawBody: string,
  webhookId: string,
  timestampHeader: string,
) {
  const eventType = String(payload.type || "");
  const data = payload.data || {};
  const metadata = data.metadata || {};
  const actualProductId = webhookProductId(data);
  const product = resolveDodoBillingProduct(actualProductId);
  const isSubscriptionEvent = SUBSCRIPTION_EVENTS.has(eventType);
  const isPackPayment =
    eventType === "payment.succeeded" &&
    metadata.type === "scholarvault_credit_pack";
  const isGoldPayment =
    eventType === "payment.succeeded" &&
    metadata.type === "scholarvault_gold";
  if (!isSubscriptionEvent && !isPackPayment && !isGoldPayment) return null;

  const userId = String(metadata.userId || "");
  // Ignore products not owned by this billing catalogue. Guest Gold purchases
  // intentionally fall through to the preserved legacy claim flow below.
  if (!product) return null;
  if (!userId) {
    if (isPackPayment)
      return NextResponse.json(
        { error: "Credit purchase is missing the authenticated customer identity" },
        { status: 400 },
      );
    return null;
  }
  if (metadata.expectedProductId && metadata.expectedProductId !== actualProductId)
    return NextResponse.json({ error: "Dodo product mismatch" }, { status: 409 });
  if ((isSubscriptionEvent || isGoldPayment) && product.kind !== "gold")
    return NextResponse.json({ error: "Invalid Gold product" }, { status: 409 });
  if (isPackPayment && product.kind !== "credit_pack")
    return NextResponse.json({ error: "Invalid credit-pack product" }, { status: 409 });

  const objectId = String(
    data.subscription_id || data.payment_id || data.id || actualProductId,
  );
  const providerEventId = String(webhookId || payload.id || `${eventType}:${objectId}`);
  const eventState = await beginBillingProviderEvent({
    eventId: providerEventId,
    eventType,
    objectId,
    payload,
    payloadHash: payloadHash(rawBody),
    providerCreatedAt: providerEventTime(payload, timestampHeader),
  });
  if (eventState === "duplicate")
    return NextResponse.json({ received: true, duplicate: true });
  if (eventState === "unavailable") {
    // Existing Gold checkout must keep working before the migration is applied,
    // while credit packs must never be sold without an authoritative ledger.
    if (isPackPayment)
      return NextResponse.json(
        { error: "Credit ledger is not available; retry this webhook." },
        { status: 503 },
      );
    return null;
  }

  try {
    if (isSubscriptionEvent && product.kind === "gold") {
      const subscriptionId = String(data.subscription_id || "");
      if (!subscriptionId) throw new Error("Dodo subscription identifier is missing");
      const status = subscriptionStatus(eventType, data);
      const periodStart =
        validIso(data.current_period_start) ||
        validIso(data.previous_billing_date) ||
        providerEventTime(payload, timestampHeader);
      const periodEnd =
        validIso(data.current_period_end) || validIso(data.next_billing_date);
      const graceEndsAt =
        status === "on_hold"
          ? new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString()
          : null;
      const sync = await upsertDodoSubscription({
        userId,
        subscriptionId,
        customerId: String(data.customer?.customer_id || data.customer_id || "") || null,
        productId: actualProductId,
        plan: product.plan,
        status,
        currentPeriodStart: periodStart,
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: Boolean(data.cancel_at_next_billing_date),
        cancelledAt:
          status === "cancelled" ? providerEventTime(payload, timestampHeader) : null,
        graceEndsAt,
        providerUpdatedAt: providerEventTime(payload, timestampHeader),
        metadata: { eventType, providerStatus: data.status || status },
      });
      if (!sync.available) throw new Error("Billing subscription storage is unavailable");
      // The RPC preserves the newest provider status. A delayed event must not
      // project an obsolete entitlement or issue obsolete renewal credits.
      if (sync.data?.updated === false && sync.data?.reason === "stale_provider_event") {
        await finishBillingProviderEvent(providerEventId, "ignored");
        return NextResponse.json({ received: true, ignored: true });
      }
      let hasGold = status === "active" || status === "on_hold";
      if (!hasGold) {
        // Historical and replacement monthly IDs may coexist temporarily.
        // Cancelling one of them must not disable another tracked Gold plan.
        const { data: active, error: activeError } = await supabaseAdmin
          .from("billing_subscriptions")
          .select("id")
          .eq("user_id", userId)
          .in("plan_key", ["gold_monthly", "gold_yearly", "legacy_manual_gold"])
          .in("status", ["active", "on_hold"])
          .limit(1);
        if (activeError) throw new Error(`Gold subscription lookup failed: ${activeError.message}`);
        hasGold = Boolean(active?.length);
      }
      await projectGoldAccess(userId, hasGold);
      if (eventType === "subscription.active" || eventType === "subscription.renewed") {
        const grant = await issueGoldPeriodCredits({
          userId,
          amount: goldMonthlyCreditAmount(),
          subscriptionId,
          periodStart,
          expiresAt: creditExpiry(periodStart),
          metadata: { eventType, plan: product.plan },
        });
        if (!grant.available) throw new Error("Gold credit grant storage is unavailable");
      }
    } else if (isPackPayment && product.kind === "credit_pack") {
      if (String(metadata.packId || "") !== product.packId)
        throw new Error("Credit pack metadata does not match the paid product");
      const paymentId = await recordBillingPayment(
        data,
        userId,
        `credits_${product.packId}`,
      );
      const grant = await issuePurchasedCredits({
        userId,
        credits: product.credits,
        paymentId,
        metadata: { packId: product.packId, productId: product.productId },
      });
      if (!grant.available) throw new Error("Credit ledger is unavailable");
    } else if (isGoldPayment && product.kind === "gold") {
      await recordBillingPayment(data, userId, product.plan);
      await projectGoldAccess(userId, true);
      const customerEmail = data.customer?.email || "";
      if (customerEmail) {
        await sendGoldConfirmationEmail(
          customerEmail,
          data.customer?.name || "Researcher",
          product.plan,
          Math.round(Number(data.total_amount || 0) / 100),
        );
      }
    }
    await finishBillingProviderEvent(providerEventId, "processed");
    return NextResponse.json({ received: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Billing reconciliation failed";
    await finishBillingProviderEvent(providerEventId, "failed", message);
    console.error("Dodo billing reconciliation failed:", message);
    return NextResponse.json({ error: message }, { status: 503 });
  }
}

export async function processDodo(req: Request, rawBody:string, payload:WebhookRecord) {
  try {
    const webhookId=req.headers.get("webhook-id")!;
    const webhookTimestamp=req.headers.get("webhook-timestamp")!;
    const eventType = payload.type;

    void 0;

    const canonicalConferenceResponse = await handleCanonicalConferencePayment(
      payload,
      webhookId,
    );
    if (canonicalConferenceResponse) return canonicalConferenceResponse;
    if (payload.data?.metadata?.registrationId) {
      // A canonical conference payment must never fall through to the Gold or
      // legacy email-based registration branches for an unsupported event.
      return NextResponse.json({ received: true, ignored: true, eventType });
    }

    const billingResponse = await handleBillingLifecycleEvent(
      payload,
      rawBody,
      webhookId,
      webhookTimestamp,
    );
    if (billingResponse) return billingResponse;

    if (
      eventType === "payment.succeeded" ||
      eventType === "subscription.active"
    ) {
      const data = payload.data;
      const userId = data.metadata?.userId;
      const plan = data.metadata?.plan || "gold_monthly";
      const productId = data.product_id || "";
      const conferenceRegistrationId = data.metadata?.registrationId;

      // ── BRANCH 1: Logged-in ScholarVault App User Gold Upgrade ─────────
      if (conferenceRegistrationId) {
        const providerEventId = payload.id || webhookId;
        const { error: eventInsertError } = await supabaseAdmin
          .from("conference_payment_webhook_events")
          .insert({
            provider: "dodo",
            provider_event_id: providerEventId,
            event_type: eventType,
            payload,
            processing_status: "received",
          });

        if (eventInsertError?.code === "23505") {
          return NextResponse.json({ received: true, duplicate: true });
        }
        if (eventInsertError) {
          console.error(
            "Conference webhook event could not be recorded:",
            eventInsertError,
          );
          return NextResponse.json(
            { error: "Conference payment event storage failed" },
            { status: 500 },
          );
        }

        const { data: registration, error: registrationError } =
          await supabaseAdmin
            .from("conference_registrations")
            .select("*, edition:conference_editions(name,organization_id)")
            .eq("id", conferenceRegistrationId)
            .maybeSingle();

        if (registrationError || !registration) {
          await supabaseAdmin
            .from("conference_payment_webhook_events")
            .update({
              processing_status: "failed",
              error_message:
                registrationError?.message || "Registration not found",
            })
            .eq("provider_event_id", providerEventId);
          return NextResponse.json(
            { error: "Conference registration not found" },
            { status: 404 },
          );
        }

        const paidAt = new Date().toISOString();
        const paymentId = data.payment_id || data.id || providerEventId;
        const { error: paymentError } = await supabaseAdmin
          .from("conference_payments")
          .upsert(
            {
              registration_id: registration.id,
              provider: "dodo",
              provider_payment_id: paymentId,
              provider_checkout_id: data.checkout_session_id || null,
              amount: registration.amount_due,
              currency: registration.currency,
              status: "paid",
              metadata: data.metadata || {},
              paid_at: paidAt,
              updated_at: paidAt,
            },
            { onConflict: "provider,provider_payment_id" },
          );

        const { error: updateError } = await supabaseAdmin
          .from("conference_registrations")
          .update({
            payment_status: "paid",
            registration_status: "confirmed",
            confirmed_at: paidAt,
            updated_at: paidAt,
          })
          .eq("id", registration.id);
        if (paymentError || updateError) {
          const failure = paymentError || updateError;
          await supabaseAdmin
            .from("conference_payment_webhook_events")
            .update({
              processing_status: "failed",
              error_message: failure?.message,
            })
            .eq("provider_event_id", providerEventId);
          return NextResponse.json(
            { error: "Conference payment reconciliation failed" },
            { status: 500 },
          );
        }

        await Promise.all([
          supabaseAdmin
            .from("conference_participants")
            .upsert(
              {
                conference_edition_id: registration.conference_edition_id,
                registration_id: registration.id,
                user_id: registration.user_id,
                participation_status: "registered",
                updated_at: paidAt,
              },
              { onConflict: "registration_id" },
            ),
          supabaseAdmin
            .from("conference_notifications")
            .insert({
              user_id: registration.user_id,
              conference_edition_id: registration.conference_edition_id,
              notification_type: "payment_confirmed",
              title: "Conference payment confirmed",
              body: `${registration.registration_number} is confirmed for ${registration.edition?.name || "your conference"}.`,
              action_url: "/dashboard/registrations",
            }),
          supabaseAdmin
            .from("conference_email_outbox")
            .upsert(
              {
                conference_edition_id: registration.conference_edition_id,
                event_key: "payment_confirmed",
                idempotency_key: `payment_confirmed:${registration.id}`,
                recipient_email:
                  registration.attendee_snapshot?.email ||
                  data.customer?.email ||
                  "",
                recipient_user_id: registration.user_id,
                template_key: "payment_confirmed",
                template_data: {
                  conferenceName: registration.edition?.name,
                  registrationNumber: registration.registration_number,
                },
              },
              { onConflict: "idempotency_key" },
            ),
          supabaseAdmin
            .from("conference_audit_log")
            .insert({
              organization_id: registration.edition?.organization_id,
              conference_edition_id: registration.conference_edition_id,
              actor_user_id: "system:dodo",
              action: "registration.payment_confirmed",
              entity_type: "registration",
              entity_id: registration.id,
              previous_data: { payment_status: registration.payment_status },
              new_data: {
                payment_status: "paid",
                registration_status: "confirmed",
                provider_payment_id: paymentId,
              },
            }),
          supabaseAdmin
            .from("conference_payment_webhook_events")
            .update({ processing_status: "processed", processed_at: paidAt })
            .eq("provider_event_id", providerEventId),
        ]);

        await scheduleConferenceEmail(`payment_confirmed:${registration.id}`).catch(() => null);

        void 0;
      } else if (
        userId &&
        (!data.metadata?.type || data.metadata.type === "scholarvault_gold")
      ) {
        void 0;

        const providerPaymentId = String(data.payment_id || "");
        if (providerPaymentId) {
          const { data: recordedPayment } = await supabaseAdmin
            .from("payments")
            .select("id")
            .eq("dodo_payment_id", providerPaymentId)
            .maybeSingle();
          if (recordedPayment) {
            await supabaseAdmin
              .from("payment_attempts")
              .update({ status: "completed" })
              .eq("user_id", userId)
              .eq("status", "initiated");
            return NextResponse.json({ received: true, duplicate: true });
          }
        }

        // 1. Upgrade user in Supabase
        const { error: upgradeError } = await supabaseAdmin
          .from("user_profiles")
          .update({ plan_tier: "gold", updated_at: new Date().toISOString() })
          .eq("clerk_id", userId);

        if (upgradeError) {
          console.error("Database upgrade failed:", upgradeError);
          return NextResponse.json({ error: "DB Error" }, { status: 500 });
        }

        // 2. Record payment in payments table
        const { error: paymentError } = await supabaseAdmin
          .from("payments")
          .insert({
            user_id: userId,
            dodo_payment_id:
              providerPaymentId || data.checkout_session_id || null,
            dodo_checkout_session_id: data.checkout_session_id,
            plan: plan,
            amount_total: data.total_amount || 0,
            amount_subtotal: (data.total_amount || 0) - (data.tax || 0),
            tax: data.tax || 0,
            currency: data.currency || "INR",
            status: data.status || "succeeded",
            payment_method: data.payment_method || null,
            customer_email: data.customer?.email || null,
            customer_name: data.customer?.name || null,
            invoice_id: data.invoice_id || null,
            invoice_url: data.invoice_url || null,
          });

        if (paymentError) {
          console.error("Payment record insert failed:", paymentError);
        }

        // 3. Mark any payment_attempts as completed
        await supabaseAdmin
          .from("payment_attempts")
          .update({ status: "completed" })
          .eq("user_id", userId)
          .eq("status", "initiated");

        // 4. Update Clerk metadata so UI reflects gold immediately
        try {
          const client = await clerkClient();
          await client.users.updateUserMetadata(userId, {
            publicMetadata: { plan_tier: "gold" },
          });
          void 0;
        } catch (clerkErr) {
          console.error("Clerk metadata update failed:", clerkErr);
        }

        // 5. Send Gold welcome email
        try {
          const customerEmail = data.customer?.email || "";
          const customerName = data.customer?.name || "Researcher";
          const amount = Math.round((data.total_amount || 0) / 100);

          if (customerEmail) {
            await sendGoldConfirmationEmail(
              customerEmail,
              customerName,
              plan,
              amount,
            );
            void 0;
          }
        } catch (emailErr) {
          console.error("Gold welcome email delivery failed:", emailErr);
        }

        void 0;

        // ── BRANCH 2: Conference Registration Payment ──────────────────────
        // Product ID matches a known conference tier OR metadata.type === 'conference'.
        // Mark registration confirmed and send the Registration Confirmed email.
      } else if (
        CONFERENCE_PRODUCT_IDS.has(productId) ||
        data.metadata?.type === "conference"
      ) {
        void 0;

        const customerEmail = data.customer?.email || "";
        const customerName = data.customer?.name || "Researcher";

        if (!customerEmail) {
          console.error(
            "Conference payment error: missing customer email in payload.",
          );
        } else {
          // 1. Mark conf_registrations as confirmed in Supabase
          const { data: updatedRegs, error: confError } = await supabaseAdmin
            .from("conf_registrations")
            .update({
              status: "confirmed",
              dodo_payment_id: data.payment_id || null,
            })
            .eq("email", customerEmail)
            .eq("status", "pending")
            .select();

          if (confError) {
            console.error(
              "Conference registration DB update failed:",
              confError,
            );
          } else {
            void 0;
          }

          // Extract registered tier details from DB if available
          const regRow =
            updatedRegs && updatedRegs.length > 0 ? updatedRegs[0] : null;
          const tierName = regRow?.category?.replace("_gold", "") || "student";
          const institution = regRow?.institution || "";
          const country = regRow?.country || "";

          // 2. Send Registration Confirmed email via conference API
          try {
            const emailRes = await fetch(
              "https://aihealth.scholarvault.in/api/send-email",
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  type: "registration",
                  data: {
                    name: customerName,
                    email: customerEmail,
                    tier: tierName,
                    institution: institution,
                    country: country,
                  },
                }),
              },
            );

            if (!emailRes.ok) {
              console.error(
                "Conference email API error:",
                await emailRes.text(),
              );
            } else {
              void 0;
            }
          } catch (emailErr) {
            console.error(
              "Conference registration email delivery failed:",
              emailErr,
            );
          }
        }

        // ── BRANCH 3: Guest Gold Purchase (Landing Page / Conference Modal) ─
        // No userId AND not a conference product — genuine guest Gold purchase.
      } else {
        void 0;

        const customerEmail = data.customer?.email || "";
        const customerName = data.customer?.name || "Researcher";
        const source = data.metadata?.source || "direct";
        const amount = Math.round((data.total_amount || 0) / 100);

        if (!customerEmail) {
          console.error(
            "Guest Gold: no customer email from Dodo — cannot create record.",
          );
        } else {
          const memberCode = generateMemberCode();
          const { error: guestError } = await supabaseAdmin
            .from("guest_gold_purchases")
            .insert({
              email: customerEmail,
              member_code: memberCode,
              dodo_payment_id: data.payment_id || null,
              source: source,
              status: "active",
            });

          if (guestError) {
            console.error("Guest Gold DB insert failed:", guestError);
          } else {
            void 0;
          }

          try {
            await sendGuestGoldEmail(
              customerEmail,
              customerName,
              memberCode,
              amount,
              source,
            );
            void 0;
          } catch (emailErr) {
            console.error("Guest Gold email delivery failed:", emailErr);
          }
        }
      }
    }

    return NextResponse.json({ received: true });
  } catch (error: any) {
    console.error("Webhook Handler Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
