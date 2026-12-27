// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
/* eslint-disable @typescript-eslint/no-explicit-any -- Supabase relation payloads are validated at the API boundary. */

import { NextRequest, NextResponse } from "../../../../../../shim/next-server";
import { scheduleConferenceEmail } from "../../../../../features/conferences/emailDelivery";
import { auth, currentUser } from "../../../../../../shim/clerk";
import { scope } from "../../../../../../shim/context";
import { myPaper } from "../../../../../../../paper-access";
import { supabaseAdmin } from "../../../../../../shim/supabase-admin";
import {
  createReference,
  getEditionBySlug,
} from "../../../../../features/conferences/server";
import {
  conferenceMemberPrice,
  CONFERENCE_GOLD_BUNDLE_UNAVAILABLE,
  conferenceProductPrice,
} from "../../../../../features/conferences/paymentPricing";
import { recordConferenceFunnelEvent } from "../../../../../features/conferences/funnelTracking";
import { normalizeIndianPaymentPhone } from "../../../../../../../../src/lib/conference-payment-phone";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { userId } = await auth();
  if (!userId)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { slug } = await params;
  const { data: edition } = await getEditionBySlug(slug);
  if (!edition)
    return NextResponse.json(
      { error: "Conference not found" },
      { status: 404 },
    );
  const { data, error } = await supabaseAdmin
    .from("conference_registrations")
    .select("*, category:conference_registration_categories(*)")
    .eq("conference_edition_id", edition.id)
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error)
    return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ registrations: data || [] });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { userId } = await auth();
  if (!userId)
    return NextResponse.json({ error: "Sign in is required" }, { status: 401 });
  const user = await currentUser();
  const { slug } = await params;
  const { data: edition, error: editionError } = await getEditionBySlug(slug);
  if (editionError)
    return NextResponse.json({ error: editionError.message }, { status: 500 });
  if (!edition)
    return NextResponse.json(
      { error: "Conference not found" },
      { status: 404 },
    );
  if (
    !["published", "submission_open", "registration_open", "live"].includes(
      edition.status,
    )
  )
    return NextResponse.json(
      { error: "Conference registration is not open" },
      { status: 409 },
    );
  if (
    edition.registration_opens_at &&
    new Date(edition.registration_opens_at) > new Date()
  )
    return NextResponse.json(
      { error: "Conference registration has not opened yet" },
      { status: 409 },
    );
  if (
    edition.registration_closes_at &&
    new Date(edition.registration_closes_at) < new Date()
  )
    return NextResponse.json(
      { error: "Conference registration has closed" },
      { status: 409 },
    );

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object")
    return NextResponse.json(
      { error: "Invalid registration request" },
      { status: 400 },
    );
  const categoryId = String(body.category_id || "");
  const participationMode =
    body.participation_mode === "virtual" ? "virtual" : "physical";
  const submissionId = body.submission_id ? String(body.submission_id) : null;
  const attemptId = String(body.attempt_id || "");
  const goldAddon = body.gold_addon === true;

  const { data: category, error: categoryError } = await supabaseAdmin
    .from("conference_registration_categories")
    .select("*")
    .eq("id", categoryId)
    .eq("conference_edition_id", edition.id)
    .eq("is_active", true)
    .maybeSingle();
  if (categoryError)
    return NextResponse.json({ error: categoryError.message }, { status: 500 });
  if (!category)
    return NextResponse.json(
      { error: "Registration category is unavailable" },
      { status: 400 },
    );
  if (body.custom_answers?.billing_currency === "MYR" && /(?:student|(?:^|[^a-z])scholar(?:[^a-z]|$))/i.test(category.name+" "+category.code)) return NextResponse.json({error:"Choose USD for student registration. Ringgit checkout is temporarily unavailable for this pass."},{status:409});
  if (category.opens_at && new Date(category.opens_at) > new Date())
    return NextResponse.json(
      { error: "This registration category has not opened yet" },
      { status: 409 },
    );
  if (category.closes_at && new Date(category.closes_at) < new Date())
    return NextResponse.json(
      { error: "This registration category has closed" },
      { status: 409 },
    );
  if (
    category.participation_mode !== "hybrid" &&
    category.participation_mode !== participationMode
  )
    return NextResponse.json(
      { error: "Invalid participation mode" },
      { status: 400 },
    );

  let submission: any = null;
  if (submissionId) {
    const { env, request: scopedRequest } = scope();
    const { data, error: submissionError } = await myPaper(
      supabaseAdmin, userId, env, new URL(scopedRequest.url).origin,
      "id,title,decision_status,owner_user_id,custom_answers",
      { id: submissionId, editionId: edition.id },
    );
    if (submissionError)
      return NextResponse.json({ error: "Could not verify submission access" }, { status: 503 });
    submission = data;
    if (!submission)
      return NextResponse.json(
        { error: "Submission not found" },
        { status: 404 },
      );
    if (
      category.participant_type === "presenter" &&
      submission.decision_status !== "accepted"
    )
      return NextResponse.json(
        { error: "Presenter registration opens after acceptance" },
        { status: 409 },
      );
  }
  if (category.participant_type === "presenter" && !submission)
    return NextResponse.json(
      { error: "Select an accepted submission for presenter registration" },
      { status: 400 },
    );

  const { data: profile } = await supabaseAdmin
    .from("user_profiles")
    .select("plan_tier")
    .eq("clerk_id", userId)
    .maybeSingle();
  const goldMember =
    profile?.plan_tier === "gold" ||
    String(user?.publicMetadata?.plan_tier || "").toLowerCase() === "gold";
  const goldPrice = conferenceMemberPrice(category, category.currency || edition.currency, goldMember);
  const standardProduct = conferenceProductPrice(
    category,
    category.currency || edition.currency,
  );

  const existingQuery = supabaseAdmin
    .from("conference_registrations")
    .select("*")
    .eq("conference_edition_id", edition.id)
    .eq("user_id", userId)
    .eq("category_id", category.id)
    .neq("registration_status", "cancelled");
  const { data: existing, error: existingError } = submissionId
    ? await existingQuery.eq("submission_id", submissionId).maybeSingle()
    : await existingQuery.is("submission_id", null).maybeSingle();
  if (existingError) return NextResponse.json({ error: "Could not check existing registration" }, { status: 503 });
  if (existing)
    return NextResponse.json({
      registration: existing,
      existing: true,
      requiresPayment: ["awaiting_payment", "failed", "cancelled"].includes(
        existing.payment_status,
      ),
    });

  // A verified guest paper may have a legacy registration under a different
  // identity. Never duplicate it or expose another registration's private details.
  if (submission && submission.owner_user_id === null) {
    // The same verified guest paper may already have an owned registration
    // under a different category. Let its owner resume it at the stored fee.
    const { data: ownedLinked, error: ownedLinkedError } = await supabaseAdmin
      .from("conference_registrations")
      .select("id,registration_number,category_id,amount_due,currency,payment_status,registration_status,category:conference_registration_categories(name)")
      .eq("conference_edition_id", edition.id).eq("submission_id", submissionId)
      .eq("user_id", userId).neq("registration_status", "cancelled")
      .order("created_at", { ascending: false }).limit(2);
    if (ownedLinkedError) return NextResponse.json({ error: "Could not check existing registration" }, { status: 503 });
    if (ownedLinked?.length === 1) return NextResponse.json({
      error: "You already have a registration for this paper.", code: "OWNED_REGISTRATION_EXISTS",
      registration: ownedLinked[0],
    }, { status: 409 });
    if (ownedLinked && ownedLinked.length > 1) return NextResponse.json({
      error: "You have more than one existing registration for this paper. Open My conferences to choose.",
      code: "MULTIPLE_OWNED_REGISTRATIONS",
    }, { status: 409 });
    const { data: linked, error: linkedError } = await supabaseAdmin
      .from("conference_registrations").select("id")
      .eq("conference_edition_id", edition.id).eq("submission_id", submissionId)
      .neq("registration_status", "cancelled").limit(1);
    if (linkedError) return NextResponse.json({ error: "Could not check existing registration" }, { status: 503 });
    if (linked?.length) return NextResponse.json({ error: "A registration already exists for this submission. Open your existing registration or contact support." }, { status: 409 });
  }

  // An owned held registration was returned above at its saved price. For a
  // new registration, stale or hand-edited clients cannot opt into a bundle.
  if (goldAddon && !goldMember)
    return NextResponse.json({ error: CONFERENCE_GOLD_BUNDLE_UNAVAILABLE }, { status: 409 });

  const standardAmount = Number(category.amount || 0);
  let amount = goldPrice?.amount ?? standardProduct?.amount ?? standardAmount;

  // Travel Grant & Student Fee Waiver Evaluation
  const waiverData = (submission as any)?.custom_answers?.waiver;
  let waiverApplied: { type: string; discount_percent: number; code?: string | null } | null = null;
  if (waiverData?.status === "full_waiver") {
    amount = 0;
    waiverApplied = {
      type: "full_waiver",
      discount_percent: 100,
      code: waiverData.concession_code,
    };
  } else if (waiverData?.status === "concession_50") {
    amount = Math.round(amount * 0.5);
    waiverApplied = {
      type: "concession_50",
      discount_percent: 50,
      code: waiverData.concession_code,
    };
  }

  const free = amount <= 0;
  if (!free && !(goldPrice || standardProduct))
    return NextResponse.json(
      {
        error:
          "Online payment is not configured for this registration category yet",
      },
      { status: 409 },
    );
  const registrationNumber = createReference(
    "REG",
    edition.series?.acronym || edition.short_name,
  );
  // Authenticated INR registrations use the same real contact requirement as
  // guest checkout. Store the valid phone with the registration, not a dummy.
  let payerPhone=normalizeIndianPaymentPhone(body.custom_answers?.phone);
  if(!free && String(category.currency||edition.currency).toUpperCase()==="INR"&&!payerPhone){
    const {data:profile}=await supabaseAdmin.from("user_profiles").select("phone").eq("clerk_id",userId).maybeSingle();
    payerPhone=normalizeIndianPaymentPhone(profile?.phone);
    if(!payerPhone)return NextResponse.json({error:"Enter a valid Indian mobile number for Federal Bank payment.",code:"PHONE_REQUIRED"},{status:422});
  }
  const attendeeSnapshot = {
    name: body.custom_answers?.testRegistration === true && slug === "svacs-2027" && user?.primaryEmailAddress?.emailAddress?.toLowerCase() === "thescholarvault@gmail.com" && /^listener/i.test(category.name) && category.currency === "INR" ? "ScholarVault QA - TEST DO NOT PROCESS" : user?.fullName || "Researcher",
    email: user?.primaryEmailAddress?.emailAddress || "",
    submission_title: submission?.title || null,
    ...(payerPhone?{phone:payerPhone}:{}),
  };
  const { data: registration, error } = await supabaseAdmin
    .from("conference_registrations")
    .insert({
      conference_edition_id: edition.id,
      category_id: category.id,
      submission_id: submissionId,
      user_id: userId,
      registration_number: registrationNumber,
      participant_type: category.participant_type,
      participation_mode: participationMode,
      attendee_snapshot: attendeeSnapshot,
      custom_answers: {
        ...(body.custom_answers && typeof body.custom_answers === "object"
          ? body.custom_answers
          : {}),
        billing_currency: (category.currency || edition.currency) === "USD" && body.custom_answers?.billing_currency === "MYR" ? "MYR" : (category.currency || edition.currency),
        pricing: {
          tier: goldPrice ? "gold" : "standard",
          standard_amount: standardAmount,
          amount,
          currency: category.currency || edition.currency,
          waiver: waiverApplied,
        },
        funnel: /^[0-9a-f-]{36}$/i.test(attemptId)
          ? { attempt_id: attemptId }
          : null,
      },
      payment_status: free ? "waived" : "awaiting_payment",
      registration_status: free ? "confirmed" : "pending",
      amount_due: amount,
      currency: category.currency || edition.currency,
      confirmed_at: free ? new Date().toISOString() : null,
    })
    .select("*")
    .single();
  if (error || !registration)
    return NextResponse.json(
      { error: error?.message || "Registration could not be created" },
      { status: 500 },
    );

  const registrationUrl = "/c/" + encodeURIComponent(slug) + "/register?registration=" + encodeURIComponent(registration.id);
  const writes: any[] = [
    supabaseAdmin.from("conference_notifications").insert({
      user_id: userId,
      conference_edition_id: edition.id,
      notification_type: free ? "registration_confirmed" : "payment_required",
      title: free ? "Registration confirmed" : "Complete conference payment",
      body: `${registrationNumber} for ${edition.name}`,
      action_url: registrationUrl,
    }),
    supabaseAdmin.from("conference_audit_log").insert({
      organization_id: edition.organization_id,
      conference_edition_id: edition.id,
      actor_user_id: userId,
      action: "registration.created",
      entity_type: "registration",
      entity_id: registration.id,
      new_data: {
        registration_number: registrationNumber,
        category: category.code,
        amount,
        pricing_tier: goldPrice ? "gold" : "standard",
        waiver: waiverApplied,
      },
    }),
  ];
  if (/^[0-9a-f-]{36}$/i.test(attemptId))
    writes.push(
      recordConferenceFunnelEvent({
        conferenceEditionId: edition.id,
        attemptId,
        flowType: "registration",
        eventType: "registration_created",
        userId,
        fullName: attendeeSnapshot.name,
        email: attendeeSnapshot.email,
        categoryId: category.id,
        registrationId: registration.id,
      }).then((trackingError) => ({
        error: trackingError?.code === "42P01" ? null : trackingError,
      })),
    );
  if (free)
    writes.push(
      supabaseAdmin.from("conference_participants").insert({
        conference_edition_id: edition.id,
        registration_id: registration.id,
        user_id: userId,
        participation_status: "registered",
      }),
    );
  if (submission && waiverApplied && free) {
    const updatedWaiver = {
      ...(submission.custom_answers?.waiver || {}),
      is_redeemed: true,
      redeemed_at: new Date().toISOString(),
      redeemed_registration_id: registration.id,
      redeemed_registration_number: registrationNumber,
      redeemed_by_email: attendeeSnapshot.email,
    };
    writes.push(
      supabaseAdmin
        .from("conference_submissions")
        .update({
          custom_answers: {
            ...(submission.custom_answers || {}),
            waiver: updatedWaiver,
          },
          updated_at: new Date().toISOString(),
        })
        .eq("id", submission.id),
      supabaseAdmin.from("conference_submission_events").insert({
        submission_id: submission.id,
        event_type: "waiver_code_redeemed",
        new_state: {
          code: waiverApplied.code,
          discount_percent: 100,
          registration_id: registration.id,
          registration_number: registrationNumber,
          redeemed_at: new Date().toISOString(),
          redeemed_by_email: attendeeSnapshot.email,
        },
        actor_user_id: userId,
        visible_to_author: true,
      }),
    );
  }
  const email = user?.primaryEmailAddress?.emailAddress;
  if (email)
    writes.push(
      supabaseAdmin.from("conference_email_outbox").insert({
        conference_edition_id: edition.id,
        event_key: free ? "registration_confirmed" : "payment_required",
        idempotency_key: `registration_created:${registration.id}`,
        recipient_email: email,
        recipient_user_id: userId,
        template_key: free ? "registration_confirmed" : "payment_required",
        template_data: {
          conferenceName: edition.name,
          shortName: edition.short_name || undefined,
          conferenceTag: edition.short_name || undefined,
          registrationNumber,
          actionUrl: registrationUrl,
          amount,
          currency: category.currency,
        },
      }),
    );
  await Promise.all(writes);
  if (email) scheduleConferenceEmail(`registration_created:${registration.id}`);
  return NextResponse.json(
    { registration, requiresPayment: !free },
    { status: 201 },
  );
}
