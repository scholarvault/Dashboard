// Ported from the production app (ScholarVault Web App v2). Keep in step with it.
// @ts-nocheck
import { NextRequest, NextResponse } from "../../../../../shim/next-server";
import { supabaseAdmin } from "../../../../../shim/supabase-admin";
import { auth } from "../../../../../shim/clerk";
import { REFERRAL_REWARD_CREDITS } from "../../../../lib/referrals";

export async function POST(req: NextRequest) {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    let body: { code?: unknown };
    try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid request body" }, { status: 400 }); }
    if (typeof body.code !== "string" || !body.code.trim()) return NextResponse.json({ error: "No code provided" }, { status: 400 });

    const normalizedCode = body.code.trim().toUpperCase();
    if (normalizedCode.length > 32 || !/^SV-[A-Z0-9]{4,16}$/.test(normalizedCode)) {
        return NextResponse.json({ error: "Enter a valid ScholarVault referral code" }, { status: 400 });
    }

    const { data: currentProfile } = await supabaseAdmin
        .from('user_profiles')
        .select('clerk_id, referred_by, referral_code, created_at')
        .eq('clerk_id', userId)
        .maybeSingle();

    if (!currentProfile) return NextResponse.json({ error: "Profile not found" }, { status: 404 });

    if (currentProfile.referred_by) {
        return NextResponse.json({ error: "You have already used a referral code" }, { status: 400 });
    }
    // Port fix (16 Dec 2026): an invite is for someone joining, so a code works only within 14 days of creating the
    // account. An old account can't pick up invite credits later.
    const created = Date.parse(currentProfile.created_at ?? "");
    if (Number.isFinite(created) && Date.now() - created > 14 * 86_400_000) {
        return NextResponse.json({ error: "Invite codes can be used within 14 days of creating your account.", code: "window_closed" }, { status: 403 });
    }

    const { data: referrer } = await supabaseAdmin
        .from('user_profiles')
        .select('clerk_id, referral_code')
        .eq('referral_code', normalizedCode)
        .maybeSingle();

    if (!referrer) return NextResponse.json({ error: "Invalid referral code" }, { status: 400 });

    if (referrer.clerk_id === userId) {
        return NextResponse.json({ error: "You cannot use your own referral code" }, { status: 400 });
    }

    const { data: linkedProfile, error: linkError } = await supabaseAdmin
        .from('user_profiles')
        .update({ referred_by: referrer.clerk_id, updated_at: new Date().toISOString() })
        .eq('clerk_id', userId)
        .is('referred_by', null)
        .select('clerk_id')
        .maybeSingle();

    if (linkError) return NextResponse.json({ error: "Referral could not be applied. Please retry." }, { status: 500 });
    if (!linkedProfile) return NextResponse.json({ error: "You have already used a referral code" }, { status: 409 });

    const { error: referralError } = await supabaseAdmin
        .from('referrals')
        .upsert({ referrer_id: referrer.clerk_id, referee_id: userId, status: 'pending' }, { onConflict: 'referee_id' });

    if (referralError) {
        await supabaseAdmin.from('user_profiles').update({ referred_by: null }).eq('clerk_id', userId).eq('referred_by', referrer.clerk_id);
        return NextResponse.json({ error: "Referral could not be saved. Please retry." }, { status: 500 });
    }

    return NextResponse.json({ success: true, status: "pending", message: `Referral linked. Both researchers receive ${REFERRAL_REWARD_CREDITS} SVC after email verification and a conference abstract submission.` });
}
