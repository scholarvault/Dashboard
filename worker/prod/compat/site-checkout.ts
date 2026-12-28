// Website compatibility handler from ScholarVault v2 3d309c4.
import {resolveConferenceDodoConfig} from "../../conference-dodo-config";
import {isOpen} from "../src/features/conferences/native-guest/policy";
import {scope} from "../shim/context";
import { NextRequest, NextResponse } from "../shim/next-server";
import { auth } from "../shim/clerk";
import { appendCors, createReference, getEditionBySlug } from "../src/features/conferences/server";
import { scheduleConferenceEmail } from "../src/features/conferences/emailDelivery";
import { queueWebsiteCheckoutEmail, websiteCheckoutMailEnabled } from "./site-checkout-payment-email";
import { supabaseAdmin } from "../shim/supabase-admin";
import {
  calculateOmniwareHash,
  getOmniwareConfig,
  requestOmniwarePaymentUrl,
} from "../src/lib/billing/federalOmniware";
import DodoPayments from "dodopayments";
import { DODO_PRODUCTS } from "../billing-catalog";
import { CONFERENCE_GOLD_BUNDLE_UNAVAILABLE } from "../src/features/conferences/paymentPricing";

// USD fallback pricing map for SVRIAS 2026 tiers
const USD_PRICING_MAP: Record<string, number> = {
  student_scholar: 129,
  faculty_researcher: 199,
  co_author: 79,
  industry_professional: 397,
  listener: 99,
};

export async function OPTIONS(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { data: edition } = await getEditionBySlug(slug);
  return appendCors(
    new NextResponse(null, { status: 204 }),
    request.headers.get("origin"),
    edition?.allowed_embed_origins || ["*"],
  );
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const origin = request.headers.get("origin");
  const { slug } = await params;
  const { data: edition, error: editionError } = await getEditionBySlug(slug);

  if (editionError || !edition) {
    return appendCors(
      NextResponse.json({ error: "Conference edition not found" }, { status: 404 }),
      origin,
      ["*"],
    );
  }

  const coupon = request.nextUrl.searchParams.get("coupon")?.trim().toUpperCase();
  if (!coupon) {
    return appendCors(
      NextResponse.json({ valid: false, error: "Coupon code required" }, { status: 400 }),
      origin,
      edition.allowed_embed_origins || ["*"],
    );
  }

  // 0. Fixed-amount Special Grant Voucher
  if (coupon === "GRANT-AIYSH-1500") {
    return appendCors(
      NextResponse.json({
        valid: true,
        code: coupon,
        type: "fixed_price",
        fixed_amount: 1500,
        discount_percent: 0,
        label: "Special Research Grant Concession (Pay ₹1,500)",
        author_name: "Aiyshwariya",
      }),
      origin,
      edition.allowed_embed_origins || ["*"],
    );
  }

  // 1. Static discount codes
  if (coupon === "SVRIAS10" || coupon === "WELCOME10") {
    return appendCors(
      NextResponse.json({ valid: true, code: coupon, discount_percent: 10, label: "10% Summit Discount Applied" }),
      origin,
      edition.allowed_embed_origins || ["*"],
    );
  }
  if (coupon === "EARLYBIRD") {
    return appendCors(
      NextResponse.json({ valid: true, code: coupon, discount_percent: 15, label: "15% Early Bird Discount Applied" }),
      origin,
      edition.allowed_embed_origins || ["*"],
    );
  }
  if (coupon === "GOLDMEMBER" || coupon === "GOLD") {
    const couponCurrency = String(request.nextUrl.searchParams.get("currency") || "").toUpperCase();
    if (couponCurrency && couponCurrency !== "INR")
      return appendCors(NextResponse.json({ valid: false, error: "This code applies to INR registration only." }, { status: 400 }), origin, edition.allowed_embed_origins || ["*"]);
    return appendCors(
      NextResponse.json({ valid: true, code: coupon, currency: "INR", discount_percent: 5, label: "ScholarVault Gold Member Price Activated (INR only)" }),
      origin,
      edition.allowed_embed_origins || ["*"],
    );
  }

  // 2. Dynamic Database Grant Waiver codes (WAIVE100-XXXXXX / WAIVE50-XXXXXX)
  if (coupon.startsWith("WAIVE100-") || coupon.startsWith("WAIVE50-") || coupon.startsWith("GRANT-")) {
    const { data: submission } = await supabaseAdmin
      .from("conference_submissions")
      .select("id, submission_number, title, custom_answers, authors:conference_submission_authors(name,email,institution,is_corresponding)")
      .eq("conference_edition_id", edition.id)
      .filter("custom_answers->waiver->>concession_code", "eq", coupon)
      .maybeSingle();

    if (!submission) {
      return appendCors(
        NextResponse.json({ valid: false, error: `Invalid grant voucher code: ${coupon}` }, { status: 404 }),
        origin,
        edition.allowed_embed_origins || ["*"],
      );
    }

    const waiver = (submission.custom_answers as any)?.waiver;
    if (waiver?.is_redeemed) {
      const redeemedDate = waiver.redeemed_at ? new Date(waiver.redeemed_at).toLocaleDateString() : "earlier";
      return appendCors(
        NextResponse.json({
          valid: false,
          error: `This grant code (${coupon}) was already redeemed on ${redeemedDate}.`,
        }, { status: 409 }),
        origin,
        edition.allowed_embed_origins || ["*"],
      );
    }

    const correspondingAuthor = Array.isArray(submission.authors)
      ? submission.authors.find((a: any) => a.is_corresponding) || submission.authors[0]
      : null;

    const is100 = waiver?.status === "full_waiver" || Number(waiver?.concession_percent || 0) === 100 || coupon.startsWith("WAIVE100-");
    const percent = is100 ? 100 : 50;

    return appendCors(
      NextResponse.json({
        valid: true,
        code: coupon,
        discount_percent: percent,
        type: is100 ? "full_waiver" : "concession_50",
        label: is100 ? "100% Student Research Grant Waiver (₹0 Due)" : "50% Student Travel Grant Concession",
        paper_title: submission.title,
        paper_number: submission.submission_number,
        author_name: correspondingAuthor?.name || "Author",
        institution: correspondingAuthor?.institution || (submission.custom_answers as any)?.author_institution || "",
      }),
      origin,
      edition.allowed_embed_origins || ["*"],
    );
  }

  return appendCors(
    NextResponse.json({ valid: false, error: "Invalid or expired promo code" }, { status: 404 }),
    origin,
    edition.allowed_embed_origins || ["*"],
  );
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const origin = request.headers.get("origin");
  const { slug } = await params;
  const { data: edition, error: editionError } = await getEditionBySlug(slug);

  if (editionError || !edition) {
    return appendCors(
      NextResponse.json({ error: "Conference edition not found" }, { status: 404 }),
      origin,
      ["*"],
    );
  }

  if (origin && origin!==request.nextUrl.origin && !/^https:\/\/([a-z0-9-]+\.)*scholarvault\.in$/i.test(origin) && !edition.allowed_embed_origins?.includes(origin) && !edition.website_url?.startsWith(origin+"/") && edition.website_url!==origin) return NextResponse.json({error:"Website not authorized"},{status:403});
  const body = await request.json<Record<string, any>>().catch(() => null);
  if (!body || typeof body !== "object") {
    return appendCors(
      NextResponse.json({ error: "Invalid registration payload" }, { status: 400 }),
      origin,
      edition.allowed_embed_origins || ["*"],
    );
  }

  const name = String(body.name || "").trim();
  const email = String(body.email || "").toLowerCase().trim();
  const phone = String(body.phone || "").trim();
  const country = String(body.country || "India").trim();
  const city = String(body.city || "Bengaluru").trim();
  const zipCode = String(body.zip_code || body.postal_code || "560001").trim();
  const institution = String(body.institution || "").trim();
  const abstractId = String(body.paper_id || body.abstract_id || "").trim();
  const categoryIdentifier = String(body.category_id || body.category_code || body.category || "").trim();
  let paymentMethod = String(body.payment_method || "federal_omniware").trim(); // "federal_omniware" | "dodo" | "bank_transfer"
  // This endpoint is also available to a guest without verified Gold membership.
  if (body.gold_addon === true) {
    return appendCors(NextResponse.json({ error: CONFERENCE_GOLD_BUNDLE_UNAVAILABLE }, { status: 409 }), origin, edition.allowed_embed_origins || ["*"]);
  }
  const couponCode = String(body.coupon_code || "").trim().toUpperCase();
  const utrNumber = String(body.utr_number || "").trim();
  const bankName = String(body.bank_name || "").trim();

  if (!name || !email || !phone) {
    return appendCors(
      NextResponse.json({ error: "Name, email, and phone number are required" }, { status: 400 }),
      origin,
      edition.allowed_embed_origins || ["*"],
    );
  }

  const requestedCurrency = String(body.currency || "").trim().toUpperCase();
  let currency = paymentMethod === "dodo" ? "USD" : "INR";
  // MYR is billed through Dodo's adaptive currency on the USD product, so the
  // ledger currency stays USD and only the checkout billing currency changes.
  let dodoBillingCurrency: "MYR" | null = null;
  if (requestedCurrency === "MYR") {
    currency = "USD";
    paymentMethod = "dodo";
    dodoBillingCurrency = "MYR";
  } else if (requestedCurrency === "USD" && paymentMethod === "dodo") {
    currency = "USD";
  } else if (requestedCurrency === "INR" && paymentMethod !== "dodo") {
    currency = "INR";
  }
  // Legacy INR coupon rules remain separate; reject a stale international Gold
  // coupon before persisting a registration instead of suggesting a USD discount.
  if (currency !== "INR" && (couponCode === "GOLDMEMBER" || couponCode === "GOLD"))
    return appendCors(NextResponse.json({ error: "This code applies to INR registration only." }, { status: 400 }), origin, edition.allowed_embed_origins || ["*"]);
  if(!isOpen(edition,"registration") || !categoryIdentifier || !["dodo","federal_omniware","bank_transfer"].includes(paymentMethod)) return appendCors(NextResponse.json({error:"Check the registration window, category and payment method."},{status:400}),origin,edition.allowed_embed_origins);
  const normalizedCategory = categoryIdentifier.toLowerCase().replace(/_(inr|usd)$/, "");

  // Find matching registration category
  const { data: categories } = await supabaseAdmin
    .from("conference_registration_categories")
    .select("*")
    .eq("conference_edition_id", edition.id)
    .eq("is_active", true);

  const activeCategories = categories || [];

  // 1. Direct ID match
  let matchedCategory = activeCategories.find((c) => c.id === categoryIdentifier && (c.currency===currency || currency==="USD"));

  // 2. Exact code + currency match (e.g. 'industry_professional_inr' with 'INR')
  if (!matchedCategory) {
    matchedCategory = activeCategories.find((c) => {
      const cCode = String(c.code || "").toLowerCase();
      const cCurrency = String(c.currency || "").toUpperCase();
      return (
        (cCode === `${normalizedCategory}_${currency.toLowerCase()}` || cCode === normalizedCategory) &&
        cCurrency === currency
      );
    });
  }

  // 3. Normalized code match with matching currency
  if (!matchedCategory) {
    matchedCategory = activeCategories.find((c) => {
      const cCodeNorm = String(c.code || "").toLowerCase().replace(/_(inr|usd)$/, "");
      const cCurrency = String(c.currency || "").toUpperCase();
      return cCodeNorm === normalizedCategory && cCurrency === currency;
    });
  }

  // 4. Normalized name match with matching currency
  if (!matchedCategory) {
    matchedCategory = activeCategories.find((c) => {
      const cNameNorm = String(c.name || "").toLowerCase();
      const cCurrency = String(c.currency || "").toUpperCase();
      return cNameNorm.includes(normalizedCategory.replace(/_/g, " ")) && cCurrency === currency;
    });
  }

  // 5. Fallback if currency-specific tier not found
  if (!matchedCategory) {
    matchedCategory = activeCategories.find((c) => {
      const cCodeNorm = String(c.code || "").toLowerCase().replace(/_(inr|usd)$/, "");
      return currency==="USD" && cCodeNorm === normalizedCategory;
    });
  }

  if (!matchedCategory) {
    return appendCors(
      NextResponse.json({ error: "Registration pass category not found" }, { status: 404 }),
      origin,
      edition.allowed_embed_origins || ["*"],
    );
  }

  // Calculate Authoritative Pricing
  if (dodoBillingCurrency === "MYR" && /(?:student|(?:^|[^a-z])scholar(?:[^a-z]|$))/i.test(matchedCategory.name+" "+matchedCategory.code)) return appendCors(NextResponse.json({error:"Choose USD for student registration. Ringgit checkout is temporarily unavailable for this pass."},{status:409}),origin,edition.allowed_embed_origins || ["*"]);
  const baseAmount = currency === "USD"
    ? (matchedCategory.currency === "USD" && matchedCategory.amount ? Number(matchedCategory.amount) : (USD_PRICING_MAP[matchedCategory.code] || USD_PRICING_MAP[normalizedCategory] || 199))
    : Number(matchedCategory.amount || 4999);

  let finalAmount = baseAmount;
  let matchedWaiverSubmission: any = null;
  let waiverType: "full_waiver" | "concession_50" | null = null;

  // Apply discounts
  if (couponCode === "GRANT-AIYSH-1500") {
    finalAmount = 1500;
  } else if (couponCode.startsWith("WAIVE100-") || couponCode.startsWith("WAIVE50-") || couponCode.startsWith("GRANT-")) {
    const { data: sub } = await supabaseAdmin
      .from("conference_submissions")
      .select("id, submission_number, title, custom_answers, authors:conference_submission_authors(email,is_corresponding)")
      .eq("conference_edition_id", edition.id)
      .filter("custom_answers->waiver->>concession_code", "eq", couponCode)
      .maybeSingle();

    if (!sub || !sub.authors?.some((a:{email:string;is_corresponding:boolean})=>a.is_corresponding && a.email?.trim().toLowerCase()===email)) {
      return appendCors(
        NextResponse.json({ error: `Invalid grant voucher code: ${couponCode}` }, { status: 400 }),
        origin,
        edition.allowed_embed_origins || ["*"],
      );
    }

    const waiverObj = (sub.custom_answers as any)?.waiver;
    if (waiverObj?.is_redeemed) {
      const redeemedDate = waiverObj.redeemed_at ? new Date(waiverObj.redeemed_at).toLocaleDateString() : "earlier";
      return appendCors(
        NextResponse.json({
          error: `Grant code ${couponCode} was already redeemed on ${redeemedDate}.`,
        }, { status: 409 }),
        origin,
        edition.allowed_embed_origins || ["*"],
      );
    }

    matchedWaiverSubmission = sub;
    const isFull = waiverObj?.status === "full_waiver" || Number(waiverObj?.concession_percent || 0) === 100 || couponCode.startsWith("WAIVE100-");
    if (isFull) {
      finalAmount = 0;
      waiverType = "full_waiver";
    } else {
      finalAmount = Math.round(baseAmount * 0.5);
      waiverType = "concession_50";
    }
  } else if (couponCode === "SVRIAS10" || couponCode === "WELCOME10") {
    finalAmount = Math.round(finalAmount * 0.9);
  } else if (couponCode === "EARLYBIRD") {
    finalAmount = Math.round(finalAmount * 0.85);
  } else if ((couponCode === "GOLDMEMBER" || couponCode === "GOLD") && currency === "INR") {
    finalAmount = Number(matchedCategory.gold_amount || finalAmount * 0.95);
  }

  const registrationNumber = createReference("SV", edition.short_name || "SVRIAS26");
  const now = new Date().toISOString();

  let authUserId: string | null = null;
  try {
    const authState = await auth();
    authUserId = authState?.userId || null;
  } catch {
    // Guest checkout does not require an active Clerk session
  }
  const effectiveUserId = authUserId || `guest_${registrationNumber}`;

  const isFree = finalAmount <= 0;

  // Create Guest Registration in database
  const { data: registration, error: regError } = await supabaseAdmin
    .from("conference_registrations")
    .insert({
      conference_edition_id: edition.id,
      registration_number: registrationNumber,
      category_id: matchedCategory.id,
      user_id: effectiveUserId,
      participant_type: matchedCategory.participant_type || "attendee",
      participation_mode: (matchedCategory.participation_mode === "physical" || body.participation_mode === "physical") ? "physical" : "virtual",
      attendee_snapshot: {
        name,
        email,
        phone,
        country,
        city,
        zip_code: zipCode,
        institution,
        abstract_id: abstractId,
      },
      amount_due: finalAmount,
      currency,
      payment_status: isFree ? "waived" : "awaiting_payment",
      registration_status: isFree ? "confirmed" : "pending",
      custom_answers: {
        utr_number: utrNumber || null,
        bank_name: bankName || null,
        transfer_status: paymentMethod === "bank_transfer" ? "awaiting_verification" : null,
        coupon_code: couponCode || null,
        gold_addon: false,
        source: "futuristic_website",
        waiver_applied: waiverType ? { type: waiverType, submission_id: matchedWaiverSubmission?.id, code: couponCode } : null,
      },
      created_at: now,
      updated_at: now,
    })
    .select()
    .single();

  if (regError || !registration) {
    return appendCors(
      NextResponse.json({ error: regError?.message || "Failed to create registration record" }, { status: 500 }),
      origin,
      edition.allowed_embed_origins || ["*"],
    );
  }

  // Branch 0: 100% Full Fee Waiver Claim (₹0 - Instant Confirmation, bypass all payment gateways)
  if (isFree) {
    if (matchedWaiverSubmission) {
      const existingAnswers = matchedWaiverSubmission.custom_answers || {};
      const updatedWaiver = {
        ...existingAnswers.waiver,
        is_redeemed: true,
        redeemed_at: now,
        redeemed_by_email: email,
        redeemed_by_name: name,
        redeemed_registration_id: registration.id,
        redeemed_registration_number: registrationNumber,
      };
      await supabaseAdmin
        .from("conference_submissions")
        .update({
          custom_answers: { ...existingAnswers, waiver: updatedWaiver },
          updated_at: now,
        })
        .eq("id", matchedWaiverSubmission.id);

      await supabaseAdmin.from("conference_audit_log").insert({
        organization_id: edition.organization_id,
        conference_edition_id: edition.id,
        actor_user_id: effectiveUserId,
        action: "submission.waiver_redeemed",
        entity_type: "submission",
        entity_id: matchedWaiverSubmission.id,
        new_data: {
          concession_code: couponCode,
          redeemed_by: { name, email },
          registration_number: registrationNumber,
          amount_paid: 0,
        },
      });
    }

    // Insert into confirmed conference participants
    await supabaseAdmin
      .from("conference_participants")
      .insert({
        conference_edition_id: edition.id,
        registration_id: registration.id,
        user_id: effectiveUserId,
        participation_status: "registered",
      });

    // Queue registration confirmed email
    await supabaseAdmin
      .from("conference_email_outbox")
      .insert({
        conference_edition_id: edition.id,
        event_key: "registration_confirmed",
        idempotency_key: `guest_waiver_confirmed:${registration.id}`,
        recipient_email: email,
        template_key: "registration_confirmed",
        template_data: {
          conferenceName: edition.name,
          registrationNumber: registration.registration_number,
          amount: 0,
          currency,
          recipientName: name,
        },
      });
    await scheduleConferenceEmail(`guest_waiver_confirmed:${registration.id}`).catch(() => null);

    return appendCors(
      NextResponse.json({
        success: true,
        free: true,
        provider: "waiver",
        status: "confirmed",
        registration_number: registration.registration_number,
        amount: 0,
      }),
      origin,
      edition.allowed_embed_origins || ["*"],
    );
  }

  const cleanShortName = (edition.short_name || "SVRIAS26").replace(/[^A-Za-z0-9]/g, "");
  const cleanRegSeq = registrationNumber.replace(/[^A-Za-z0-9]/g, "").slice(-8);
  const attemptSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
  const orderId = `SV-${cleanShortName}-${cleanRegSeq}-${attemptSuffix}`.substring(0, 30);

  // The provider must never start without a persisted payment attempt. Preserve
  // the existing order ID for callback correlation; keep the hosted session ID separately.
  const paymentProvider = paymentMethod === "bank_transfer" ? "bank_transfer" : (paymentMethod === "dodo" ? "dodo" : "federal_omniware");
  const paymentMetadata = {
    order_id: orderId,
    attendee_email: email,
    attendee_name: name,
    category_name: matchedCategory.name,
    category_code: matchedCategory.code,
    utr_number: utrNumber || null,
    transfer_status: paymentMethod === "bank_transfer" ? "awaiting_verification" : null,
  };
  const { data: payment, error: paymentError } = await supabaseAdmin
    .from("conference_payments")
    .insert({
      registration_id: registration.id,
      provider: paymentProvider,
      provider_checkout_id: orderId,
      amount: finalAmount,
      currency,
      status: "pending",
      metadata: paymentMetadata,
      created_at: now,
      updated_at: now,
    }).select("id").single();
  if (paymentError || !payment) {
    return appendCors(NextResponse.json({ error: "Payment could not be started. Contact support with your registration reference.", registration_number: registration.registration_number }, { status: 503 }), origin, edition.allowed_embed_origins || ["*"]);
  }

  // Normal transactional delivery is separately gated by production origin. Do
  // not send preview/test provider sessions or start recovery reminders here.
  const enqueueHostedEmail = async (hosted: Parameters<typeof queueWebsiteCheckoutEmail>[1]["hosted"]) => {
    const env = scope().env;
    if (!websiteCheckoutMailEnabled(request.nextUrl.origin, env)) return;
    const queued = await queueWebsiteCheckoutEmail(supabaseAdmin, {
      registration, edition, recipient: { name, email }, paymentId: payment.id, orderId, paymentMetadata, hosted,
    }, scheduleConferenceEmail);
    if (!queued) console.warn("Website hosted checkout pending-payment email was not queued.");
  };

  // Branch 1: Direct Bank Transfer
  if (paymentMethod === "bank_transfer") {
    // Enqueue initial submission notification
    await supabaseAdmin
      .from("conference_email_outbox")
      .insert({
        conference_edition_id: edition.id,
        event_key: "payment_verification_pending",
        idempotency_key: `bank_transfer_submitted:${registration.id}`,
        recipient_email: email,
        template_key: "payment_required",
        template_data: {
          conferenceName: edition.name,
          shortName: edition.short_name || undefined,
          conferenceTag: edition.short_name || undefined,
          registrationNumber: registration.registration_number,
          utrNumber: utrNumber || "Under Review",
          amount: `₹${finalAmount.toLocaleString("en-IN")}`,
        },
      });
    await scheduleConferenceEmail(`bank_transfer_submitted:${registration.id}`).catch(() => null);

    return appendCors(
      NextResponse.json({
        success: true,
        provider: "bank_transfer",
        status: "awaiting_verification",
        registration_number: registration.registration_number,
        order_id: orderId,
        amount: finalAmount,
      }),
      origin,
      edition.allowed_embed_origins || ["*"],
    );
  }

  // Branch 2: Federal Bank / Omniware (INR)
  if (paymentMethod === "federal_omniware") {
    const config = getOmniwareConfig();
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "https://app.scholarvault.in");
    const returnUrl = `${appUrl}/api/payments/federal/return`;

    const isTrustedOrigin =
      origin &&
      (/^https?:\/\/([a-zA-Z0-9-]+\.)*scholarvault\.in(:\d+)?$/.test(origin) ||
        (process.env.NODE_ENV !== "production" && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)));
    const safeOrigin = isTrustedOrigin ? origin : (process.env.CONFERENCE_PUBLIC_URL || "https://researchintegrity2026.scholarvault.in");

    const omniwareParams = {
      order_id: orderId,
      amount: finalAmount,
      currency: "INR",
      description: `${edition.name || "Conference"} Pass: ${matchedCategory.name}`,
      name,
      email,
      phone,
      city,
      country: "IND",
      zip_code: zipCode,
      return_url: returnUrl,
      return_url_failure: returnUrl,
      return_url_cancel: returnUrl,
      udf1: safeOrigin.substring(0, 255),
      payment_options: "upi,nb,cc,dp",
      payment_page_display_text: `${edition.name || "Conference"} - Delegate Pass`,
      expiry_in_minutes: 30,
      enable_auto_refund: "y" as const,
    };

    const omniwareResult = await requestOmniwarePaymentUrl(omniwareParams);

    if (omniwareResult.success && omniwareResult.url) {
      if (config.environment === "LIVE") await enqueueHostedEmail({
        provider: "federal_omniware", url: omniwareResult.url, sessionId: omniwareResult.uuid,
        billingCurrency: "INR", expiresAt: new Date(Date.parse(now) + 30 * 60_000).toISOString(),
      });
      return appendCors(
        NextResponse.json({
          success: true,
          provider: "federal_omniware",
          order_id: orderId,
          registration_number: registration.registration_number,
          amount: finalAmount,
          currency: "INR",
          vpa: "scholarvault@ybl",
          merchant_name: "SCHOLARVAULT",
          payment_url: omniwareResult.url,
        }),
        origin,
        edition.allowed_embed_origins || ["*"],
      );
    }

    // Direct Form POST fallback
    const formFields: Record<string, string> = {
      api_key: config.apiKey,
      order_id: orderId,
      mode: config.environment,
      amount: Number(finalAmount).toFixed(2),
      currency: "INR",
      description: `${edition.name || "Conference"} Pass: ${matchedCategory.name}`,
      name,
      email,
      phone: phone.replace(/[^0-9]/g, "").substring(0, 30) || "9999999999",
      city,
      country: "IND",
      zip_code: zipCode,
      return_url: returnUrl,
      udf1: safeOrigin.substring(0, 255),
    };
    formFields.hash = calculateOmniwareHash(formFields, config.salt);

    return appendCors(
      NextResponse.json({
        success: true,
        provider: "federal_omniware_form",
        form_action: config.paymentRequestUrl,
        form_fields: formFields,
        order_id: orderId,
        registration_number: registration.registration_number,
      }),
      origin,
      edition.allowed_embed_origins || ["*"],
    );
  }

  // Branch 3: Dodo Payments (International / USD)
  const config=resolveConferenceDodoConfig(scope().env);
  const bearerToken=config?.key;
  if (!bearerToken) {
    return appendCors(
      NextResponse.json(
        {
          error:
            "International checkout is being activated on the payment processor (DODO_PAYMENTS_API_KEY missing in environment). Please use Direct Bank Transfer (NEFT/RTGS/IMPS) or contact summit support.",
        },
        { status: 503 },
      ),
      origin,
      edition.allowed_embed_origins || ["*"],
    );
  }

  try {
    const dodo = new DodoPayments({bearerToken,environment:config.environment});

    const catKey = (matchedCategory.code || "")
      .toLowerCase()
      .replace(/_(inr|usd)$/, "");
    const stdUsd = DODO_PRODUCTS.conferenceRegistration.standard.USD as Record<
      string,
      { productId: string; amount: number }
    >;
    const productId =
      matchedCategory.payment_config?.dodo_product_id ||
      matchedCategory.payment_config?.dodo_products?.USD?.product_id ||
      stdUsd[catKey]?.productId;

    if (!productId) {
      return appendCors(
        NextResponse.json(
          { error: `No active Dodo product mapping found for category ${matchedCategory.name}` },
          { status: 400 },
        ),
        origin,
        edition.allowed_embed_origins || ["*"],
      );
    }

    const appUrl =
      process.env.NEXT_PUBLIC_APP_URL ||
      (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "https://app.scholarvault.in");
    const returnUrl = `${origin && (edition.allowed_embed_origins?.includes(origin) || /^https:\/\/([a-z0-9-]+\.)*scholarvault\.in$/i.test(origin)) ? origin : appUrl}/futuristic/register.html?status=success&provider=dodo&reg=${registration.registration_number}&order_id=${orderId}`;

    const session = await dodo.checkoutSessions.create(
      {
        product_cart: [{ product_id: productId, quantity: 1 }],
        customer: { email, name },
        return_url: returnUrl,
        billing_currency: dodoBillingCurrency ?? "USD",
        metadata: {
          type: "scholarvault_conference",
          order_id: orderId,
          registration_id: registration.id,
          registrationId: registration.id,
          registration_number: registration.registration_number,
          conference_edition_id: edition.id,
          conferenceEditionId: edition.id,
          product_id: productId,
          expectedProductId: productId,
          currency: "USD",
          billing_currency: dodoBillingCurrency || "USD",
          amount: String(finalAmount),
        },
      },
      {
        idempotencyKey: `dodo-guest:${registration.id}:${productId}:${new Date().toISOString().slice(0, 13)}`,
      },
    );

    if (!session?.checkout_url) {
      return appendCors(
        NextResponse.json(
          { error: "Dodo Payments did not return a valid checkout session URL." },
          { status: 502 },
        ),
        origin,
        edition.allowed_embed_origins || ["*"],
      );
    }

    if (config.environment === "live_mode") await enqueueHostedEmail({
      provider: "dodo", url: session.checkout_url, sessionId: session.session_id,
      dodoEnvironment: config.environment, billingCurrency: dodoBillingCurrency ?? "USD",
    });
    return appendCors(
      NextResponse.json({
        success: true,
        provider: "dodo",
        checkout_url: session.checkout_url,
        registration_number: registration.registration_number,
        order_id: orderId,
        amount: finalAmount,
        currency: "USD",
        billing_currency: dodoBillingCurrency || "USD",
      }),
      origin,
      edition.allowed_embed_origins || ["*"],
    );
  } catch (err: any) {
    console.error("Dodo session creation error:", err?.message);
    return appendCors(
      NextResponse.json(
        { error: `International checkout could not start. Please retry later.` },
        { status: 502 },
      ),
      origin,
      edition.allowed_embed_origins || ["*"],
    );
  }
}
