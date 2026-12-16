// Ported from the production app (ScholarVault Web App v2). Keep in step with it.
// @ts-nocheck
import { NextRequest, NextResponse } from "../../../../../../../shim/next-server";
import { auth, currentUser } from "../../../../../../../shim/clerk";
import DodoPayments from "dodopayments";
import { supabaseAdmin } from "../../../../../../../shim/supabase-admin";
import {
  conferenceGoldPrice,
  conferenceProductPrice,
} from "../../../../../../features/conferences/paymentPricing";
import { recordConferenceFunnelEvent } from "../../../../../../features/conferences/funnelTracking";
import {
  getOmniwareConfig,
  requestOmniwarePaymentUrl,
} from "../../../../../../lib/billing/federalOmniware";

function createDodoClient() {
  const bearerToken = process.env.DODO_PAYMENTS_API_KEY?.trim();
  if (!bearerToken) return null;

  return new DodoPayments({
    bearerToken,
    // Conference payments deliberately default to Dodo test mode. Production must
    // opt in explicitly after the product/category reconciliation checklist passes.
    environment:
      process.env.DODO_PAYMENTS_ENVIRONMENT === "live_mode"
        ? "live_mode"
        : "test_mode",
  });
}

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { userId } = await auth();
  if (!userId)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const user = await currentUser();
  const { id } = await params;
  const { data: registration, error } = await supabaseAdmin
    .from("conference_registrations")
    .select(
      "*, category:conference_registration_categories(*), edition:conference_editions(slug,name)",
    )
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  if (error)
    return NextResponse.json({ error: error.message }, { status: 500 });
  if (!registration)
    return NextResponse.json(
      { error: "Registration not found" },
      { status: 404 },
    );
  if (
    registration.payment_status === "paid" ||
    registration.payment_status === "waived"
  )
    return NextResponse.json(
      { error: "Registration is already paid" },
      { status: 409 },
    );
  if (registration.registration_status === "cancelled")
    return NextResponse.json(
      { error: "Cancelled registrations cannot be paid" },
      { status: 409 },
    );
  if (!registration.category?.is_active)
    return NextResponse.json(
      { error: "This registration category is no longer active" },
      { status: 409 },
    );

  const priceTier = String(
    registration.custom_answers?.pricing?.tier || "standard",
  );
  const expectedAmount = Number(registration.amount_due);
  const expectedCurrency = String(
    registration.currency || registration.category?.currency || "",
  )
    .trim()
    .toUpperCase();

  if (
    !Number.isFinite(expectedAmount) ||
    expectedAmount <= 0 ||
    !/^[A-Z]{3}$/.test(expectedCurrency)
  ) {
    return NextResponse.json(
      { error: "Registration pricing is invalid" },
      { status: 409 },
    );
  }

  const customerEmail =
    user?.primaryEmailAddress?.emailAddress ||
    registration.attendee_snapshot?.email ||
    "";
  if (!customerEmail)
    return NextResponse.json(
      { error: "A verified email address is required before payment" },
      { status: 409 },
    );

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "https://app.scholarvault.in");

  // ==========================================
  // BRANCH 1: Domestic INR -> Federal Bank Omniware
  // ==========================================
  if (expectedCurrency === "INR") {
    if (expectedAmount < 10) {
      return NextResponse.json(
        { error: "Federal Bank gateway requires a minimum transaction amount of ₹10.00" },
        { status: 400 },
      );
    }

    const config = getOmniwareConfig();
    const orderId = `SVCONF_${registration.id.substring(0, 8)}_${Date.now().toString().slice(-6)}`;
    const returnUrl = `${appUrl}/api/payments/federal/return`;

    const omniwareResult = await requestOmniwarePaymentUrl({
      order_id: orderId,
      amount: expectedAmount,
      currency: "INR",
      description: `${registration.edition?.name || "Conference"} Pass: ${registration.category?.name || "Delegate"}`,
      name: user?.fullName || registration.attendee_snapshot?.name || "Delegate",
      email: customerEmail,
      phone: registration.attendee_snapshot?.phone || "9999999999",
      city: registration.attendee_snapshot?.city || "Bengaluru",
      country: "IND",
      zip_code: registration.attendee_snapshot?.zip_code || "560001",
      return_url: returnUrl,
      return_url_failure: returnUrl,
      return_url_cancel: returnUrl,
      udf1: `${appUrl}/dashboard/registrations?registration=${registration.id}`,
      payment_options: "upi,nb,cc,dp",
      payment_page_display_text: `${registration.edition?.name || "ScholarVault Conference"} - Delegate Pass`,
      expiry_in_minutes: 30,
      enable_auto_refund: "y",
    });

    if (!omniwareResult.success || !omniwareResult.url) {
      return NextResponse.json(
        { error: omniwareResult.error || "Federal Bank gateway could not be initialized" },
        { status: 502 },
      );
    }

    const now = new Date().toISOString();
    const { error: paymentError } = await supabaseAdmin
      .from("conference_payments")
      .insert({
        registration_id: registration.id,
        provider: "federal_omniware",
        provider_checkout_id: orderId,
        amount: expectedAmount,
        currency: "INR",
        status: "pending",
        metadata: {
          category_id: registration.category_id,
          omniware_uuid: omniwareResult.uuid,
          environment: config.environment,
        },
        updated_at: now,
      });

    if (paymentError?.code !== "23505") {
      if (paymentError)
        return NextResponse.json(
          { error: "Payment attempt could not be recorded" },
          { status: 500 },
        );
      await supabaseAdmin
        .from("conference_registrations")
        .update({ payment_status: "awaiting_payment", updated_at: now })
        .eq("id", registration.id)
        .eq("user_id", userId);
    }

    const attemptId = String(
      registration.custom_answers?.funnel?.attempt_id || "",
    );
    if (/^[0-9a-f-]{36}$/i.test(attemptId))
      await recordConferenceFunnelEvent({
        conferenceEditionId: registration.conference_edition_id,
        attemptId,
        flowType: "registration",
        eventType: "payment_checkout_opened",
        userId,
        fullName: user?.fullName || registration.attendee_snapshot?.name,
        email: customerEmail,
        categoryId: registration.category_id,
        registrationId: registration.id,
        metadata: { provider: "federal_omniware" },
      });

    return NextResponse.json({ url: omniwareResult.url });
  }

  // ==========================================
  // BRANCH 2: International / USD -> Dodo Payments
  // ==========================================
  const dodo = createDodoClient();
  if (!dodo)
    return NextResponse.json(
      { error: "International card payment processor is not configured" },
      { status: 503 },
    );

  const configuredPrice =
    priceTier === "gold" || priceTier === "gold_bundle"
      ? conferenceGoldPrice(registration.category, expectedCurrency)
      : conferenceProductPrice(registration.category, expectedCurrency);

  if (priceTier === "gold") {
    const { data: profile } = await supabaseAdmin
      .from("user_profiles")
      .select("plan_tier")
      .eq("clerk_id", userId)
      .maybeSingle();
    const goldMember =
      profile?.plan_tier === "gold" ||
      String(user?.publicMetadata?.plan_tier || "").toLowerCase() === "gold";
    if (!goldMember || !configuredPrice)
      return NextResponse.json(
        {
          error:
            "ScholarVault Gold eligibility or pricing is no longer available for this registration",
        },
        { status: 409 },
      );
  }
  if (!configuredPrice?.productId)
    return NextResponse.json(
      { error: "Online payment is not configured for this category" },
      { status: 409 },
    );
  if (
    configuredPrice.currency !== expectedCurrency ||
    configuredPrice.amount !== expectedAmount
  )
    return NextResponse.json(
      {
        error:
          "Registration pricing changed. Please restart registration to see the current price.",
      },
      { status: 409 },
    );
  const productId = configuredPrice.productId;

  const session = await dodo.checkoutSessions.create(
    {
      product_cart: [{ product_id: productId, quantity: 1 }],
      customer: {
        email: customerEmail,
        name:
          user?.fullName ||
          registration.attendee_snapshot?.name ||
          "Participant",
      },
      return_url: `${appUrl}/dashboard/registrations?payment=return&registration=${registration.id}`,
      metadata: {
        type: "scholarvault_conference",
        registrationId: registration.id,
        conferenceEditionId: registration.conference_edition_id,
        conferenceUserId: userId,
        expectedProductId: productId,
        expectedAmount: expectedAmount.toFixed(2),
        expectedCurrency,
        goldBundle: priceTier === "gold_bundle" ? "true" : "false",
      },
    },
    {
      // Retrying the same unchanged registration returns the same provider result
      // instead of creating multiple payable checkout sessions.
      idempotencyKey: `sv-conf:${registration.id}:${registration.updated_at || registration.created_at || "initial"}`,
    },
  );
  if (!session.checkout_url)
    return NextResponse.json(
      { error: "Payment provider did not return a checkout URL" },
      { status: 502 },
    );

  const now = new Date().toISOString();
  const { error: paymentError } = await supabaseAdmin
    .from("conference_payments")
    .insert({
      registration_id: registration.id,
      provider: "dodo",
      provider_checkout_id: session.session_id,
      amount: expectedAmount,
      currency: expectedCurrency,
      status: "pending",
      metadata: {
        category_id: registration.category_id,
        product_id: productId,
        environment:
          process.env.DODO_PAYMENTS_ENVIRONMENT === "live_mode"
            ? "live_mode"
            : "test_mode",
      },
      updated_at: now,
    });
  if (paymentError?.code !== "23505") {
    if (paymentError)
      return NextResponse.json(
        { error: "Payment attempt could not be recorded" },
        { status: 500 },
      );
    await supabaseAdmin
      .from("conference_registrations")
      .update({ payment_status: "awaiting_payment", updated_at: now })
      .eq("id", registration.id)
      .eq("user_id", userId);
  }
  const attemptId = String(
    registration.custom_answers?.funnel?.attempt_id || "",
  );
  if (/^[0-9a-f-]{36}$/i.test(attemptId))
    await recordConferenceFunnelEvent({
      conferenceEditionId: registration.conference_edition_id,
      attemptId,
      flowType: "registration",
      eventType: "payment_checkout_opened",
      userId,
      fullName: user?.fullName || registration.attendee_snapshot?.name,
      email: customerEmail,
      categoryId: registration.category_id,
      registrationId: registration.id,
      metadata: { provider: "dodo" },
    });
  return NextResponse.json({ url: session.checkout_url });
}
