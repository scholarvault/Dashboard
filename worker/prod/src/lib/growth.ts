// Ported from the production app (ScholarVault Web App v2). Keep in step with it.
// @ts-nocheck
import { supabaseAdmin } from './supabaseAdmin';
import { randomInt } from 'node:crypto';

/**
 * Generates a unique referral code with enough entropy for a public invite link.
 */
export async function generateReferralCode(): Promise<string> {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // No confusing chars like O, 0, I, 1
    let code = '';
    let isUnique = false;

    while (!isUnique) {
        let randomPart = '';
        for (let i = 0; i < 8; i++) {
            randomPart += chars.charAt(randomInt(chars.length));
        }
        code = `SV-${randomPart}`;

        const { data } = await supabaseAdmin
            .from('user_profiles')
            .select('referral_code')
            .eq('referral_code', code)
            .maybeSingle();

        if (!data) isUnique = true;
    }

    return code;
}

/**
 * Updates a user's streak based on their last activity.
 */
export async function updateUserStreak(clerkId: string): Promise<{ currentStreak: number, isNewStreak: boolean }> {
    const today = new Date().toISOString().split('T')[0];

    const { data: profile } = await supabaseAdmin
        .from('user_profiles')
        .select('current_streak, last_activity_date, max_streak, xp')
        .eq('clerk_id', clerkId)
        .single();

    if (!profile) return { currentStreak: 0, isNewStreak: false };

    const lastDate = profile.last_activity_date;
    let newStreak = profile.current_streak;

    if (lastDate === today) {
        return { currentStreak: profile.current_streak, isNewStreak: false };
    }

    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = yesterday.toISOString().split('T')[0];

    if (lastDate === yesterdayStr) {
        newStreak += 1;
    } else {
        newStreak = 1;
    }

    const newMaxStreak = Math.max(newStreak, profile.max_streak || 0);
    const xpGain = newStreak > (profile.current_streak || 0) ? 10 : 5;

    await supabaseAdmin
        .from('user_profiles')
        .update({
            current_streak: newStreak,
            max_streak: newMaxStreak,
            last_activity_date: today,
            xp: Number(profile.xp || 0) + xpGain,
            updated_at: new Date().toISOString()
        })
        .eq('clerk_id', clerkId);

    return { currentStreak: newStreak, isNewStreak: true };
}
export async function getReferralCount(clerkId: string): Promise<number> {
    try {
        const { count, error } = await supabaseAdmin
            .from('referrals')
            .select('*', { count: 'exact', head: true })
            .eq('referrer_id', clerkId)
            .eq('status', 'rewarded');

        if (error) throw error;
        return count || 0;
    } catch (error) {
        console.error("Error fetching referral count:", error);
        return 0;
    }
}
