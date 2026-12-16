// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
import { supabaseAdmin } from "../../shim/supabase-admin";

export const REFERRAL_REWARD_CREDITS = 50;

/**
 * Grant both sides of a referral after the new researcher has verified their
 * primary email and completed a persisted conference submission. Ledger keys
 * make retries safe if one of the two grants or the referral update fails.
 */
export async function qualifyReferralForResearcher(
  researcherId: string,
  emailVerified: boolean,
) {
  if (!emailVerified) return { qualified: false as const, reason: "email_unverified" };

  const [{ data: profile, error: profileError }, { count: submissionCount, error: submissionError }] =
    await Promise.all([
      supabaseAdmin
        .from("user_profiles")
        .select("clerk_id, referred_by")
        .eq("clerk_id", researcherId)
        .maybeSingle(),
      supabaseAdmin
        .from("conference_submissions")
        .select("id", { count: "exact", head: true })
        .eq("owner_user_id", researcherId)
        .in("submission_status", ["submitted", "under_review", "revision_required", "accepted", "rejected"]),
    ]);

  if (profileError) throw profileError;
  if (submissionError) throw submissionError;
  if (!profile?.referred_by || !submissionCount) return { qualified: false as const, reason: "action_incomplete" };

  const { data: referral, error: referralError } = await supabaseAdmin
    .from("referrals")
    .select("id, referrer_id, referee_id, status")
    .eq("referee_id", researcherId)
    .eq("referrer_id", profile.referred_by)
    .eq("status", "pending")
    .maybeSingle();

  if (referralError) throw referralError;
  if (!referral) return { qualified: false as const, reason: "no_pending_referral" };

  const metadata = {
    campaign: "researcher_referral",
    referralId: referral.id,
    refereeId: researcherId,
    qualification: "verified_email_and_conference_submission",
  };
  const referrerGrant = await supabaseAdmin.rpc("issue_credit_grant", {
    p_user_id: referral.referrer_id,
    p_source: "promotional",
    p_amount: REFERRAL_REWARD_CREDITS,
    p_idempotency_key: `referral:${researcherId}:inviter`,
    p_metadata: { ...metadata, rewardRecipient: "inviter" },
  });
  if (referrerGrant.error) throw referrerGrant.error;

  const researcherGrant = await supabaseAdmin.rpc("issue_credit_grant", {
    p_user_id: researcherId,
    p_source: "promotional",
    p_amount: REFERRAL_REWARD_CREDITS,
    p_idempotency_key: `referral:${researcherId}:researcher`,
    p_metadata: { ...metadata, rewardRecipient: "researcher" },
  });
  if (researcherGrant.error) throw researcherGrant.error;

  const { error: updateError } = await supabaseAdmin
    .from("referrals")
    // The table allows only "pending" | "converted" (referrals_status_check); "rewarded" failed after the credits were
    // granted, leaving every referral pending (port fix, 12 Dec 2026).
    .update({ status: "converted" })
    .eq("id", referral.id)
    .eq("status", "pending");
  if (updateError) throw updateError;

  return { qualified: true as const, creditsPerPerson: REFERRAL_REWARD_CREDITS };
}
