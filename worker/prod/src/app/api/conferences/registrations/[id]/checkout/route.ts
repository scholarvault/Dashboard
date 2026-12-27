// Ported from the production app (ScholarVault Web App v2). Keep in step with it.
// @ts-nocheck
import { NextRequest, NextResponse } from "../../../../../../../shim/next-server";
import { auth, currentUser } from "../../../../../../../shim/clerk";
import DodoPayments from "dodopayments";
import { openNativeConferenceCheckout, nativeGuestOrigin, nativeSignedRegistrationPath } from "../../../../../../../../conference-native-checkout";
import { resolveConferenceDodoConfig } from "../../../../../../../../conference-dodo-config";
import { scope } from "../../../../../../../shim/context";
import { normalizeIndianPaymentPhone } from "../../../../../../../../../src/lib/conference-payment-phone";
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
  const body = await _request.json().catch(() => ({}));
  if (body?.phone !== undefined && !normalizeIndianPaymentPhone(body.phone))
    return NextResponse.json({error:"Enter a valid Indian mobile number for Federal Bank payment.",code:"PHONE_REQUIRED"},{status:422});
  return beginConferenceCheckout(registration, user, userId, {paymentPhone:body?.phone});
}

/** Shared by the signed-in route and the token/cookie-verified native guest route.
 * Callers must first prove ownership of the registration server-side. */
export async function beginConferenceCheckout(
  registration,
  user,
  userId: string,
  options: { returnPath?: string; paymentPhone?: string } = {},
) {
  if (!registration || registration.user_id !== userId)
    return NextResponse.json({ error: "Registration not found" }, { status: 404 });
  if (options.returnPath && !/^\/c\/[^/?#]+\/guest\/registration\/[^/?#]+$/.test(options.returnPath))
    return NextResponse.json({ error: "Invalid registration return path" }, { status: 400 });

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

  const guestOrigin=options.returnPath?nativeGuestOrigin(scope().env.GUEST_NATIVE_PUBLIC_ORIGIN):null;
  if(options.returnPath&&!guestOrigin)return NextResponse.json({error:"Native guest payment return is not configured"},503);
  const nativeOrigin=nativeGuestOrigin(new URL(scope().request.url).origin);
  const signedPath=!options.returnPath&&nativeOrigin?nativeSignedRegistrationPath(registration.edition?.slug,registration.id):null;
  const signedOrigin=signedPath?nativeOrigin:null;
  const returnTo = options.returnPath
    ? `${guestOrigin}${options.returnPath}`
    : signedPath ? `${signedOrigin}${signedPath}`
    : `${appUrl}/dashboard/registrations?registration=${registration.id}`;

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

    // Never substitute a fabricated number. An owner can retry the existing
    // held seat with their real phone; legacy registrations may lack a snapshot.
    let payerPhone = normalizeIndianPaymentPhone(options.paymentPhone)
      ?? normalizeIndianPaymentPhone(registration.attendee_snapshot?.phone)
      ?? normalizeIndianPaymentPhone(registration.custom_answers?.phone);
    if (!payerPhone && !options.returnPath) {
      const {data:profile}=await supabaseAdmin.from("user_profiles").select("phone").eq("clerk_id",userId).maybeSingle();
      payerPhone=normalizeIndianPaymentPhone(profile?.phone);
    }
    if (!payerPhone) return NextResponse.json({error:"Enter your valid Indian mobile number to continue with Federal Bank. Your seat is held; no payment has been made.",code:"PHONE_REQUIRED"},{status:422});
    if (!options.returnPath && registration.attendee_snapshot?.phone!==payerPhone) {
      const saved=await supabaseAdmin.from("conference_registrations")
        .update({attendee_snapshot:{...registration.attendee_snapshot,phone:payerPhone}})
        .eq("id",registration.id).eq("user_id",userId).eq("payment_status",registration.payment_status)
        .select("id").maybeSingle();
      if(saved.error||!saved.data)return NextResponse.json({error:"Registration changed. Refresh and check your payment status."},{status:409});
    }
    // Production signed-in INR uses the retained, verified origin once. Never
    // fall back or replay automatically after an ambiguous gateway response.
    if (!options.returnPath && signedOrigin === "https://app.scholarvault.in" && signedPath &&
      scope().env.FEDERAL_SIGNED_CHECKOUT_LEGACY_ORIGIN === "true" &&
      !(registration.attendee_snapshot?.name === "ScholarVault QA - TEST DO NOT PROCESS" && user?.primaryEmailAddress?.emailAddress?.toLowerCase() === "thescholarvault@gmail.com")) {
      const authorization = scope().request.headers.get("Authorization");
      if (!authorization?.startsWith("Bearer "))
        return NextResponse.json({ error: "Please sign in again before payment." }, { status: 401 });
      try {
        const response = await fetch(new Request(signedOrigin + "/api/conferences/registrations/" +
          encodeURIComponent(registration.id) + "/checkout", {
          method: "POST", redirect: "manual",
          headers: { Authorization: authorization, "Content-Type": "application/json",
            Origin: signedOrigin, "X-SV-Signed-Federal-Relay": "1" },
          body: JSON.stringify({ phone: payerPhone }),
        }));
        const type = response.headers.get("content-type") || "";
        if (response.redirected || (response.status >= 300 && response.status < 400) ||
          !/^application\/json(?:\s*;|\s*$)/i.test(type)) {
          console.warn(JSON.stringify({ at: "conference.federal_relay", status: response.status, format: type.includes("html") ? "html" : "other" }));
          return NextResponse.json({ error: "Federal Bank checkout is temporarily unavailable. Your seat is still held." }, { status: 503 });
        }
        const result = await response.json().catch(() => null);
        if (response.ok && typeof result?.url === "string") {
          try {
            const url = new URL(result.url);
            if (url.protocol === "https:" && !url.username && !url.password) return NextResponse.json({ url: result.url });
          } catch { /* fail closed, never replay */ }
        }
        console.warn(JSON.stringify({ at: "conference.federal_relay", status: response.status, format: "json" }));
        return NextResponse.json({ error: response.status === 401 ? "Please sign in again before payment." :
          response.status === 422 ? "Enter a valid Indian mobile number." :
          "Federal Bank checkout is temporarily unavailable. Your seat is still held." },
          { status: [401,404,409,422].includes(response.status) ? response.status : 503 });
      } catch {
        return NextResponse.json({ error: "Federal Bank checkout is temporarily unavailable. Your seat is still held." }, { status: 503 });
      }
    }
    const config = getOmniwareConfig();
    const orderId = `SVCONF_${registration.id.substring(0, 8)}_${Date.now().toString().slice(-6)}`;
    const returnUrl = `${guestOrigin??signedOrigin??appUrl}/api/payments/federal/return`;

    const omniwareResult = await requestOmniwarePaymentUrl({
      order_id: orderId,
      amount: expectedAmount,
      currency: "INR",
      description: `${registration.edition?.name || "Conference"} Pass: ${registration.category?.name || "Delegate"}`,
      name: user?.fullName || registration.attendee_snapshot?.name || "Delegate",
      email: customerEmail,
      phone: payerPhone.slice(-10),
      city: registration.attendee_snapshot?.city || "Bengaluru",
      country: "IND",
      zip_code: registration.attendee_snapshot?.zip_code || "560001",
      return_url: returnUrl,
      return_url_failure: returnUrl,
      return_url_cancel: returnUrl,
      udf1: returnTo,
      payment_options: "upi,nb,cc,dp",
      payment_page_display_text: `${registration.edition?.name || "ScholarVault Conference"} - Delegate Pass`,
      expiry_in_minutes: 30,
      enable_auto_refund: "y",
    });

    if (!omniwareResult.success || !omniwareResult.url) {
      return NextResponse.json(
        { error: "Federal Bank could not open checkout. Your seat is still held. Please try again later.", code: "FEDERAL_CHECKOUT_UNAVAILABLE" },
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
          ...(options.returnPath ? { guest_return_path: options.returnPath } : {}),
          ...(signedPath ? { native_return_path: signedPath, native_return_origin: signedOrigin } : {}),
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
  const config=resolveConferenceDodoConfig(scope().env);
  if (!config)
    return NextResponse.json(
      { error: "International card payment processor is not configured" },
      { status: 503 },
    );

  const dodo=new DodoPayments({bearerToken:config.key,environment:config.environment});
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

  const environment=config.environment;
  if (registration.custom_answers?.billing_currency === "MYR" && /(?:student|(?:^|[^a-z])scholar(?:[^a-z]|$))/i.test(registration.category.name+" "+registration.category.code)) return NextResponse.json({error:"Choose USD for student registration. Ringgit checkout is temporarily unavailable for this pass."},{status:409});
  const billingCurrency=registration.custom_answers?.billing_currency==="MYR"?"MYR":"USD";
  // Return signed-in Dodo delegates to their existing owned registration.
  const dodoReturnTo=options.returnPath?returnTo:signedPath?`${returnTo}&payment=return`:`${appUrl}/dashboard/registrations?payment=return&registration=${registration.id}`;
  // Never insert a pending Dodo row in conference_payments: the legacy
  // canonical webhook inserts its paid row by payment ID, and the independent
  // partial unique checkout-ID index would otherwise reject that upsert.
  const result=await openNativeConferenceCheckout({
    async reserve(replace){
      const {data,error}=await supabaseAdmin.rpc("reserve_native_conference_checkout",{
        p_registration:registration.id,p_owner:userId,p_product:productId,p_amount:expectedAmount,
        p_billing_currency:billingCurrency,p_environment:environment,p_replace:replace,
      });
      if(error)return null;
      return data;
    },
    retrieve:id=>dodo.checkoutSessions.retrieve(id),
    create:key=>dodo.checkoutSessions.create(
    {
      session_expires_in_minutes: 30,
      product_cart: [{ product_id: productId, quantity: 1 }],
      // Only USD and MYR fulfillment are currently supported. Keep the existing USD ledger.
      billing_currency: billingCurrency,
      customer: {
        email: customerEmail,
        name:
          user?.fullName ||
          registration.attendee_snapshot?.name ||
          "Participant",
      },
      return_url: dodoReturnTo,
      metadata: {
        type: "scholarvault_conference",
        registrationId: registration.id,
        conferenceEditionId: registration.conference_edition_id,
        conferenceUserId: userId,
        expectedProductId: productId,
        expectedAmount: expectedAmount.toFixed(2),
        expectedCurrency,
        goldBundle: priceTier === "gold_bundle" ? "true" : "false",
        nativeDashboardCheckout: "v1",
        checkoutEnvironment: environment,
      },

    },{idempotencyKey:key}),
    async finish(attemptId,sessionId,url){
      const {data,error}=await supabaseAdmin.rpc("finish_native_conference_checkout",{p_attempt:attemptId,p_owner:userId,p_session:sessionId,p_url:url});
      return error?null:data;
    }
  });
  if(result.status!=="ready")
    return NextResponse.json({error:result.status==="wait"?"Your existing checkout may still be processing. Check your registration status before retrying.":"Checkout tracking is unavailable. Please try again shortly."},{status:result.status==="wait"?409:503});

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
  return NextResponse.json({ url: result.url, sessionId: result.sessionId });
}
