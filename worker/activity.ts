/**
 * Research activity (17 Dec 2026): one count per day of the things a researcher did in the last 26 weeks. Conference
 * checks, papers (last change), drafts, registrations and saves (conferences and items). Before this, Home's widget read
 * only the last 50 checks and the profile card read nothing; both now use this, and so does the public profile.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

const SOURCES: [table: string, owner: string, at: string][] = [
  ["verification_history", "user_id", "checked_at"],
  ["conference_submissions", "owner_user_id", "updated_at"],
  ["conference_submission_drafts", "user_id", "updated_at"],
  ["scholar_abstract_drafts", "user_id", "updated_at"],
  ["conference_registrations", "user_id", "created_at"],
  ["saved_conference_editions", "user_id", "created_at"],
  ["saved_items", "user_id", "saved_at"],
];

export async function activityOf(db: SupabaseClient, userId: string, weeks = 26): Promise<{ days: Record<string, number>; total: number }> {
  const since = new Date(Date.now() - weeks * 7 * 86_400_000).toISOString();
  const rows = await Promise.all(SOURCES.map(([t, owner, at]) => db.from(t).select(at).eq(owner, userId).gte(at, since).limit(5000)));
  const days: Record<string, number> = {};
  let total = 0;
  rows.forEach((r, i) => {
    const at = SOURCES[i][2];
    for (const row of (r.data ?? []) as unknown as Record<string, string | null>[]) {
      const k = row[at]?.slice(0, 10);
      if (!k) continue;
      days[k] = (days[k] ?? 0) + 1;
      total++;
    }
  });
  return { days, total };
}
