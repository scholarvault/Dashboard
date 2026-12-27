// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
import { auth, currentUser } from "../../../../../../shim/clerk";
import { NextResponse } from "../../../../../../shim/next-server";
import { getEditionBySlug } from "../../../../../features/conferences/server";
import {
  conferenceMemberPrice,
  conferenceProductPrice,
} from "../../../../../features/conferences/paymentPricing";
import { supabaseAdmin } from "../../../../../../shim/supabase-admin";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { userId } = await auth();
  if (!userId)
    return NextResponse.json({ error: "Sign in is required" }, { status: 401 });
  const [{ slug }, user] = await Promise.all([params, currentUser()]);
  const { data: edition, error } = await getEditionBySlug(slug);
  if (error)
    return NextResponse.json({ error: error.message }, { status: 500 });
  if (!edition)
    return NextResponse.json(
      { error: "Conference not found" },
      { status: 404 },
    );
  const now = new Date();
  const registrationOpen =
    ["published", "submission_open", "registration_open", "live"].includes(
      edition.status,
    ) &&
    (!edition.registration_opens_at ||
      new Date(edition.registration_opens_at) <= now) &&
    (!edition.registration_closes_at ||
      new Date(edition.registration_closes_at) >= now);
  const [{ data: profile }, { data: categories, error: categoriesError }] =
    await Promise.all([
      supabaseAdmin
        .from("user_profiles")
        .select("plan_tier")
        .eq("clerk_id", userId)
        .maybeSingle(),
      supabaseAdmin
        .from("conference_registration_categories")
        .select(
          "id,name,code,participant_type,participation_mode,amount,currency,opens_at,closes_at,payment_config",
        )
        .eq("conference_edition_id", edition.id)
        .eq("is_active", true),
    ]);
  if (categoriesError)
    return NextResponse.json(
      { error: categoriesError.message },
      { status: 500 },
    );
  const goldMember =
    profile?.plan_tier === "gold" ||
    String(user?.publicMetadata?.plan_tier || "").toLowerCase() === "gold";
  const safeCategories = (categories || []).map((category) => {
    const currency = category.currency || edition.currency;
    const gold = conferenceMemberPrice(category, currency, goldMember);
    const standardAmount = Number(category.amount || 0);
    const goldAmount = gold?.amount ?? null;
    const standardProduct = conferenceProductPrice(category, currency);
    const opensAt = category.opens_at ? new Date(category.opens_at) : null;
    const closesAt = category.closes_at ? new Date(category.closes_at) : null;
    const categoryOpen =
      registrationOpen &&
      (!opensAt || opensAt <= now) &&
      (!closesAt || closesAt >= now);
    const publicCategory = { ...category };
    delete publicCategory.payment_config;
    const amountDue =
      goldMember && goldAmount !== null
        ? goldAmount
        : (standardProduct?.amount ?? standardAmount);
    return {
      ...publicCategory,
      registration_open: categoryOpen,
      payment_ready:
        amountDue <= 0 || Boolean(goldMember && gold ? gold : standardProduct),
      gold_available: Boolean(gold),
      gold_amount: goldAmount,
      gold_savings:
        goldAmount !== null
          ? Math.max(
              0,
              Number(standardProduct?.amount || category.amount || 0) -
                goldAmount,
            )
          : null,
    };
  });
  return NextResponse.json({
    goldMember,
    registrationOpen,
    categories: safeCategories,
  }, { headers: { "Cache-Control": "private, no-store" } });
}
