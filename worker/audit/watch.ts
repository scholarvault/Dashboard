/**
 * Watch it (Gold), the weekly re-check (16 Dec 2026). A cron (wrangler.jsonc, Mondays 03:30 UTC = 09:00 IST) runs
 * this: each active watch not checked in six days is audited again, at most 15 a run (the rest wait for next week's
 * run or the one after), and a change of verdict reaches the person's Inbox (conference_notifications, with a push
 * to their devices). The first run only records where the site stands.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { runAudit } from "./engine";
import { setAuditDb } from "./supabase";
import { setScraperKeys } from "./scraper";

const LABEL: Record<string, string> = { safe: "looks genuine", suspicious: "needs care", "high-risk": "has serious warning signs", unknown: "shows too little to judge", "not-applicable": "no longer looks like a conference site" };

export async function runWatches(db: SupabaseClient, env: { FIRECRAWL_API_KEY?: string }): Promise<{ checked: number; changed: number }> {
  const before = new Date(Date.now() - 6 * 86_400_000).toISOString();
  const due = await db.from("audit_watches").select("id,user_id,domain,url,last_verdict").eq("active", true).or(`last_checked_at.is.null,last_checked_at.lt.${before}`).order("last_checked_at", { ascending: true, nullsFirst: true }).limit(15);
  if (due.error || !due.data?.length) return { checked: 0, changed: 0 };
  setAuditDb(db);
  setScraperKeys({ firecrawl: env.FIRECRAWL_API_KEY });
  let changed = 0;
  for (const w of due.data) {
    const r = await runAudit(String(w.url)).catch(() => null);
    if (!r) continue;
    const verdict = String(r.verdict);
    const { html: _h, mainHtml: _m, ...report } = r as typeof r & { html?: string; mainHtml?: string };
    const saved = await db.from("verification_history").insert({ user_id: w.user_id, url_checked: w.url, url_domain: r.domain, result: verdict, trust_score: Math.round(Number(r.totalScore) || 0), report_data: report, checked_at: new Date().toISOString(), audit_type: "url" }).select("report_id").single();
    if (w.last_verdict && w.last_verdict !== verdict) {
      changed++;
      const worse = ["high-risk", "suspicious"].includes(verdict) && !["high-risk"].includes(String(w.last_verdict));
      await db.from("conference_notifications").insert({
        user_id: w.user_id,
        notification_type: "audit_watch",
        title: `${w.domain} changed: it now ${LABEL[verdict] ?? verdict}`,
        body: `Our weekly re-check of ${w.domain} came out differently from last time${saved.data?.report_id ? ` (report ${saved.data.report_id})` : ""}. Ask AI about it to see what changed before you pay or submit.`,
        action_url: `/research/ask?q=${encodeURIComponent(`Is ${w.domain} genuine?`)}`,
        action_label: "See the audit",
        audience: "user",
        severity: worse ? "warning" : "info",
        dedupe_key: `audit-watch:${w.id}:${saved.data?.report_id ?? Date.now()}`,
        created_by: "dashboard",
      });
    }
    await db.from("audit_watches").update({ last_checked_at: new Date().toISOString(), last_verdict: verdict, updated_at: new Date().toISOString() }).eq("id", w.id);
  }
  return { checked: due.data.length, changed };
}
