// Ported from the production app (ScholarVault Web App v2). Keep in step with it.
// @ts-nocheck
import { NextResponse } from "../../../../../shim/next-server";
import { auth, currentUser } from "../../../../../shim/clerk";
import { supabaseAdmin } from "../../../../../shim/supabase-admin";
import { generateReferralCode } from "../../../../lib/growth";
import { qualifyReferralForResearcher, REFERRAL_REWARD_CREDITS } from "../../../../lib/referrals";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

export async function GET() {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: "Account not found" }, { status: 404 });

    const profileResult = await supabaseAdmin
      .from("user_profiles")
      .select("clerk_id, referral_code, referred_by, created_at")
      .eq("clerk_id", userId)
      .maybeSingle();
    if (profileResult.error) throw profileResult.error;
    let profile = profileResult.data;
    if (!profile) return NextResponse.json({ error: "Profile not found" }, { status: 404 });

    if (!profile.referral_code) {
      const candidate = await generateReferralCode();
      const update = await supabaseAdmin
        .from("user_profiles")
        .update({ referral_code: candidate })
        .eq("clerk_id", userId)
        .is("referral_code", null);
      if (update.error) throw update.error;
      const refreshed = await supabaseAdmin
        .from("user_profiles")
        .select("clerk_id, referral_code, referred_by, created_at")
        .eq("clerk_id", userId)
        .single();
      if (refreshed.error) throw refreshed.error;
      profile = refreshed.data;
    }

    const verification = user.primaryEmailAddress?.verification?.status === "verified";
    await qualifyReferralForResearcher(userId, verification);

    const { data: referrals, error: referralsError } = await supabaseAdmin
      .from("referrals")
      .select("status")
      .eq("referrer_id", userId);
    if (referralsError) throw referralsError;

    // "converted" is the stored value for a rewarded referral (port fix, 12 Dec 2026).
    const qualifiedCount = referrals?.filter((item) => item.status === "converted" || item.status === "rewarded").length || 0;
    const pendingCount = referrals?.filter((item) => item.status === "pending").length || 0;
    return NextResponse.json({
      code: profile.referral_code,
      qualifiedCount,
      pendingCount,
      creditsEarned: qualifiedCount * REFERRAL_REWARD_CREDITS,
      creditsPerPerson: REFERRAL_REWARD_CREDITS,
      emailVerified: verification,
      referralApplied: Boolean(profile.referred_by),
      // Port fix (16 Dec 2026): a code can be used within 14 days of joining; who invited you, by first name.
      ...(() => {
        const created = Date.parse(profile.created_at ?? "");
        const until = Number.isFinite(created) ? new Date(created + 14 * 86_400_000) : null;
        return { canApply: !profile.referred_by && Boolean(until && until.getTime() > Date.now()), applyUntil: until ? until.toISOString().slice(0, 10) : null };
      })(),
      invitedBy: profile.referred_by
        ? await supabaseAdmin.from("user_profiles").select("name").eq("clerk_id", profile.referred_by).maybeSingle().then((r) => String(r.data?.name ?? "").trim().split(/\s+/)[0] || null)
        : null,
    });
  } catch (cause) {
    console.error("Referral program could not be loaded:", cause);
    return NextResponse.json({ error: "Referral details could not be loaded. Please try again." }, { status: 500 });
  }
}
