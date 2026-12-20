/**
 * The audit's routes (16 Dec 2026). Mounted after the sign-in middleware, so every one has c.get("userId") and
 * c.get("db").
 *
 *   POST /audit                 { query, fresh? }   audit a conference by name or link (plan limits apply)
 *   GET  /audit/report/:id                          a saved audit as the card (yours or anyone's: a website is public)
 *   POST /audit/scam            { url, reason, note? }   "Report a scam" → community_reports (everyone)
 *   GET  /audit/watch                               the sites you watch (Gold)
 *   POST /audit/watch           { url, on }         watch or unwatch a site (Gold) → audit_watches
 *
 * "Ask a reviewer" is the existing POST /real/researcher/expert-reviews (Gold, production's rules).
 */
import type { Hono } from "hono";
import type { SupabaseClient } from "@supabase/supabase-js";
import { auditForUser, viewOfReport, type AuditEnv } from "./run";

type C = { get: (k: "userId" | "db") => unknown; env: AuditEnv; req: { json: () => Promise<unknown>; param: (k: string) => string }; json: (b: unknown, s?: number) => Response };
const ctx = (c: unknown) => {
  const x = c as C;
  return { userId: x.get("userId") as string, db: x.get("db") as SupabaseClient, env: x.env };
};
const domainOf = (u: string) => {
  try {
    return new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
};
const isGold = async (db: SupabaseClient, userId: string) => {
  const p = await db.from("user_profiles").select("plan_tier").eq("clerk_id", userId).maybeSingle();
  return ["gold", "institution"].includes(String(p.data?.plan_tier ?? "").toLowerCase());
};
const REASONS = ["Asked for money before review", "Fake indexing claim", "Copied website", "No reply after I paid", "Something else"];

export function mountAudit(app: Hono<any>) {
  app.post("/audit", async (c) => {
    const { userId, db, env } = ctx(c);
    const body = (await c.req.json().catch(() => ({}))) as { query?: string; fresh?: boolean; eventName?:string;eventDate?:string };
    const query = String(body.query ?? "").trim();
    if (query.length < 3) return c.json({ error: "Give a conference's name or website." }, 400);
    const r = await auditForUser(env, db, userId, query, { fresh: body.fresh === true, eventName:body.eventName,eventDate:body.eventDate });
    if (!r.ok) return c.json({ error: r.error, code: r.code }, r.code === "limit" ? 402 : 404);
    return c.json({ audit: r.audit });
  });

  app.get("/audit/view/:id", async (c) => {
    const { userId, db } = ctx(c);
    const id = c.req.param("id");
    if (!/^SCH-[\w-]+$/i.test(id)) return c.json({ error: "Not a report number." }, 400);
    const a = await viewOfReport(db, userId, id);
    return a ? c.json({ audit: a }) : c.json({ error: "This report was made before the new audit, so it can't be shown as a card." }, 404);
  });

  app.get("/audit/report/:id", async (c) => {
    const { db } = ctx(c);
    const id = c.req.param("id");
    if (!/^SCH-[\w-]+$/i.test(id)) return c.json({ error: "Not a report number." }, 400);
    const r = await db.from("verification_history").select("url_checked,report_data").eq("report_id", id).maybeSingle();
    if (!r.data?.report_data) return c.json({ error: "No report with that number." }, 404);
    return c.json({ report: { id, url: r.data.url_checked, data: r.data.report_data } });
  });

  app.post("/audit/scam", async (c) => {
    const { userId, db } = ctx(c);
    const b = (await c.req.json().catch(() => ({}))) as { url?: string; reason?: string; note?: string };
    const domain = domainOf(String(b.url ?? ""));
    if (!domain) return c.json({ error: "Which website?" }, 400);
    if (!REASONS.includes(String(b.reason))) return c.json({ error: "Pick what happened." }, 400);
    // One report per person per site a day: enough to count, not enough to pile on.
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const dup = await db.from("community_reports").select("id", { count: "exact", head: true }).eq("reporter_id", userId).ilike("url_reported", `%${domain}%`).gte("created_at", since);
    if ((dup.count ?? 0) > 0) return c.json({ ok: true, again: true });
    const r = await db.from("community_reports").insert({ reporter_id: userId, url_reported: String(b.url).slice(0, 500), reason: String(b.reason), additional_info: String(b.note ?? "").slice(0, 2000) || null, status: "pending" });
    if (r.error) return c.json({ error: r.error.message }, 502);
    return c.json({ ok: true });
  });

  app.get("/audit/watch", async (c) => {
    const { userId, db } = ctx(c);
    const r = await db.from("audit_watches").select("domain,url,created_at,last_checked_at,last_verdict").eq("user_id", userId).eq("active", true).order("created_at", { ascending: false });
    if (r.error) return c.json({ error: r.error.message }, 502);
    return c.json({ watches: r.data ?? [] });
  });

  app.post("/audit/watch", async (c) => {
    const { userId, db } = ctx(c);
    if (!(await isGold(db, userId))) return c.json({ error: "Watching a conference is part of Gold.", code: "gold" }, 402);
    const b = (await c.req.json().catch(() => ({}))) as { url?: string; on?: boolean };
    const domain = domainOf(String(b.url ?? ""));
    if (!domain) return c.json({ error: "Which website?" }, 400);
    // Turning a watch off keeps the row and sets active = false: nothing is deleted.
    const r = await db.from("audit_watches").upsert({ user_id: userId, domain, url: String(b.url).slice(0, 500), active: b.on !== false, updated_at: new Date().toISOString() }, { onConflict: "user_id,domain" });
    if (r.error) return c.json({ error: r.error.message }, 502);
    return c.json({ ok: true, watching: b.on !== false });
  });
}
