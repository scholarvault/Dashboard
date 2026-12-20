import { auditIdentity } from "./identity";
/**
 * The conference audit, upgraded (16 Dec 2026). Production's SCVS engine (./engine.ts, 21 weighted checks over the
 * site's pages) does the reading; this layer adds what production lacked:
 *
 *   by name        a conference's name finds its official site first (our index, verified list, then the web),
 *                  so people can ask the way they actually search
 *   real age       the domain's registration date from RDAP, not a guess from its name
 *   who runs it    the organiser from our conference index, how many other events they run, scam reports
 *   honest score   the score shown always sits inside its verdict's band ("Don't pay" can't show 58)
 *   plan limits    Free: 3 new audits a month; Gold: unlimited. A site checked in the last 7 days is reused, free
 *   five areas     the 21 checks are never shown: only 5 plain areas, a level each and one line, so a predatory
 *                  site can't learn which rule it broke
 *
 * Saved to verification_history as production did (a trigger numbers it SCH-001-…).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { runAudit, type AuditResult } from "./engine";
import { setAuditDb } from "./supabase";

/** The checker's version, kept with each report. Change it whenever a check changes what it finds. */
export const ENGINE = "2026-12-17b";
import { setScraperKeys } from "./scraper";

export type AuditEnv = { FIRECRAWL_API_KEY?: string };
export type Verdict = "genuine" | "careful" | "avoid" | "unknown" | "not-conference";
export type AuditArea = { id: string; title: string; level: 0 | 1 | 2 | 3 | 4; label: string; line: string };
export type PublicAudit = {
  reportId: string | null;
  url: string;
  domain: string;
  name: string;
  found: "link" | "name";
  verdict: Verdict;
  verdictLabel: string;
  why: string;
  score: number;
  checked: number;
  total: number;
  areas: AuditArea[];
  organiser: { name: string | null; line: string | null; reports: number };
  actions: string[];
  indexingWarning: string | null;
  checkedAt: string;
  reused: boolean;
  plan: "free" | "gold";
  left: number | null;
};

export const FREE_AUDITS_A_MONTH = 3;

const AREA_TITLE: Record<string, string> = {
  digital_identity: "Website and identity",
  academic_governance: "Committee and review",
  publication_integrity: "Publishing honesty",
  venue_registration: "Fees and venue",
  operator_signals: "Reputation",
};
const LEVEL: Record<string, [AuditArea["level"], string]> = { strong: [4, "Strong"], moderate: [3, "Good"], limited: [2, "Some gaps"], critical: [1, "Weak"], not_assessed: [0, "Not checked"] };
const VERDICT_LABEL: Record<Verdict, string> = { genuine: "Looks genuine", careful: "Be careful", avoid: "Don’t pay or submit", unknown: "Not enough to judge", "not-conference": "Not a conference site" };

const domainOf = (u: string) => {
  try {
    return new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
};
const looksLikeSite = (q: string) => /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(q.trim());
/** A page title worth showing: not a test page, a bare "Home" or a site slogan longer than a name. */
export const goodTitle = (t: unknown) => {
  const s = String(t ?? "").trim();
  return s.length >= 4 && s.length <= 140 && !/^(home|index|welcome|untitled|test|csp test|loading|just a moment)\b/i.test(s) && !/\btest\b/i.test(s) && !/(>>|\u00bb)/.test(s);
};
const clip = (s: unknown, n: number) => {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

/** The name to show for a saved audit: the one we resolved it by, else a sane page title, else the domain. */
export function displayTitle(rd: Record<string, any>, domain: string): string {
  if (typeof rd.displayName === "string" && rd.displayName.trim()) return rd.displayName.trim();
  return goodTitle(rd.targetTitle) ? String(rd.targetTitle).trim() : domain;
}

/** The card's verdict and banded score for a saved audit (also used by the history list). */
export function cardVerdict(rd: Record<string, any>, watched: boolean): { verdict: Verdict; score: number } {
  const tier = String(rd.assessmentTier ?? "");
  const verdict: Verdict = watched ? "avoid" : rd.verdict === "not-applicable" ? "not-conference" : tier === "strong_evidence" ? "genuine" : tier === "critical_concerns" ? "avoid" : tier === "insufficient_evidence" || rd.verdict === "unknown" ? "unknown" : rd.points?.length ? "careful" : "unknown";
  const raw = Math.max(0, Math.min(100, Math.round(Number(rd.totalScore) || 0)));
  const score = verdict === "genuine" ? Math.max(75, raw) : verdict === "avoid" ? Math.min(35, raw) : verdict === "careful" ? Math.max(40, Math.min(74, raw)) : raw;
  return { verdict, score };
}

/** A name into its official site: our index, then the verified list, then the open web (Firecrawl search). */
export async function resolveTarget(env: AuditEnv, db: SupabaseClient, query: string): Promise<{ url: string; found: "link" | "name"; title?: string } | { error: string }> {
  const q = query.trim();
  if (looksLikeSite(q)) return { url: /^https?:\/\//i.test(q) ? q : `https://${q}`, found: "link" };
  const like = `%${q.replace(/[%_,()]/g, " ").trim()}%`;
  const idx = await db.from("conference_index").select("title,official_url").ilike("title", like).not("official_url", "is", null).limit(1).maybeSingle();
  if (idx.data?.official_url) return { url: String(idx.data.official_url), found: "name", title: String(idx.data.title) };
  const ver = await db.from("verified_conferences").select("title,url").or(`title.ilike.${like},acronym.ilike.${like}`).not("url", "is", null).limit(1).maybeSingle();
  if (ver.data?.url) return { url: String(ver.data.url), found: "name", title: String(ver.data.title) };
  if (!env.FIRECRAWL_API_KEY) return { error: "Paste the conference's website: searching the web isn't set up here." };
  const r = await fetch("https://api.firecrawl.dev/v2/search", { method: "POST", headers: { Authorization: `Bearer ${env.FIRECRAWL_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ query: `${q} conference official website`, limit: 8, sources: ["web"] }) }).catch(() => null);
  const j = (await r?.json().catch(() => null)) as { data?: { web?: { url?: string; title?: string }[] } | { url?: string; title?: string }[] } | null;
  const list = (Array.isArray(j?.data) ? j?.data : j?.data?.web) ?? [];
  // The event's own site, not a listing, social post or aggregator.
  const skip = /(facebook|instagram|linkedin|twitter|x\.com|youtube|wikipedia|conferenceindex|allconferencealert|conferencealerts|10times|waset|eventbrite|researchgate|scholar\.google)/i;
  const hit = list.find((x) => x.url && !skip.test(x.url));
  return hit?.url ? { url: hit.url, found: "name", title: hit.title } : { error: "We couldn't find this conference's website. Paste its link instead." };
}

/** The domain's registration date from RDAP (free, public). Null when the registry doesn't say. */
async function domainAgeYears(domain: string): Promise<number | null> {
  const base = domain.split(".").slice(-2).join(".");
  const get = (u: string) => fetch(u, { redirect: "follow", headers: { Accept: "application/rdap+json, application/json", "User-Agent": "ScholarVault/1.0 (conference audit; support@scholarvault.org)" } }).catch(() => null);
  let r = await get(`https://rdap.org/domain/${base}`);
  // rdap.org answers with a redirect to the registry; follow it by hand if the runtime didn't.
  const loc = r && r.status >= 300 && r.status < 400 ? r.headers.get("location") : null;
  if (loc) r = await get(loc);
  if (!r?.ok) return null;
  const j = (await r.json().catch(() => null)) as { events?: { eventAction?: string; eventDate?: string }[] } | null;
  const at = j?.events?.find((e) => e.eventAction === "registration")?.eventDate;
  const t = at ? Date.parse(at) : NaN;
  return Number.isFinite(t) ? (Date.now() - t) / (365.25 * 86_400_000) : null;
}

/** Production's result, turned into the card: verdict, honest score, five areas, the organiser. */
async function publicView(db: SupabaseClient, r: AuditResult & Record<string, any>, found: "link" | "name", title: string | undefined, ageYears: number | null): Promise<Omit<PublicAudit, "reportId" | "reused" | "plan" | "left">> {
  const domain = r.domain;
  if (r.verdict === "not-applicable") {
    return { url: r.url, domain, name: title ?? domain, found, verdict: "not-conference", verdictLabel: VERDICT_LABEL["not-conference"], why: "We couldn’t find a conference or academic event on this website.", score: 0, checked: 0, total: 21, areas: [], organiser: { name: null, line: null, reports: 0 }, actions: [], indexingWarning: null, checkedAt: r.checkedAt };
  }
  // Who runs it, and the watch list, first: a watch-listed site is never anything but "don't pay".
  const [idx, reports, watch] = await Promise.all([
    db.from("conference_index").select("organizer_name").ilike("official_url", `%${domain}%`).not("organizer_name", "is", null).limit(1).maybeSingle(),
    db.from("community_reports").select("id", { count: "exact", head: true }).ilike("url_reported", `%${domain}%`).neq("status", "rejected"),
    db.from("blacklist").select("reporter_count,reason").ilike("entity_value", `%${domain}%`).limit(1).maybeSingle(),
  ]);
  const watched = Boolean(watch.data);
  const tier = String(r.assessmentTier ?? "");
  const verdict: Verdict = watched ? "avoid" : tier === "strong_evidence" ? "genuine" : tier === "critical_concerns" ? "avoid" : tier === "insufficient_evidence" || r.verdict === "unknown" ? "unknown" : r.points?.length ? "careful" : "unknown";
  const raw = Math.max(0, Math.min(100, Math.round(Number(r.totalScore) || 0)));
  // The score always sits in its verdict's band, so the bar and the words agree.
  const score = verdict === "genuine" ? Math.max(75, raw) : verdict === "avoid" ? Math.min(35, raw) : verdict === "careful" ? Math.max(40, Math.min(74, raw)) : raw;
  const areas: AuditArea[] = (r.categorySummaries ?? []).map((c: any) => {
    const [level, label] = watched && c.id === "operator_signals" ? LEVEL.critical : (LEVEL[c.status] ?? LEVEL.not_assessed);
    const line = level <= 2 ? (c.concernSummary ?? c.positiveSummary) : (c.positiveSummary ?? c.concernSummary);
    return { id: c.id, title: AREA_TITLE[c.id] ?? c.title, level, label, line: clip(line ?? "Not enough on the site to judge this.", 150) };
  });
  // The real domain age, written into the identity area when it says something the name-guess couldn't.
  if (ageYears !== null) {
    const id = areas.find((a) => a.id === "digital_identity");
    const age = ageYears < 1 ? `Registered ${Math.max(1, Math.round(ageYears * 12))} months ago` : `Registered ${Math.floor(ageYears)} ${Math.floor(ageYears) === 1 ? "year" : "years"} ago`;
    if (id) id.line = clip(`${age}. ${id.line}`, 150);
    if (id && ageYears < 1 && id.level > 2) (id.level = 2), (id.label = "Some gaps");
  }
  const weakest = [...areas].filter((a) => a.level > 0).sort((a, b) => a.level - b.level)[0];
  const critical = (r.criticalFlags ?? [])[0] as string | undefined;
  const why =
    verdict === "genuine"
      ? "Strong public evidence across the areas we check."
      : verdict === "avoid"
        ? clip(watched ? `It’s on our watch list${watch.data?.reason ? `: ${watch.data.reason}` : "."}` : (critical ?? "Serious warning signs in what the site shows."), 170)
        : verdict === "careful"
          ? `Some good signs, but ${weakest ? `“${weakest.title.toLowerCase()}”` : "parts of it"} needs a closer look before you pay.`
          : "The site shows too little for a reliable automated check. Ask a reviewer, or ask the organiser for details.";

  // Who runs it: the organiser in our index, how many other events they run, and reports against the site.
  const orgName = idx.data?.organizer_name ? String(idx.data.organizer_name) : null;
  let orgLine: string | null = null;
  if (orgName) {
    const others = await db.from("conference_index").select("id", { count: "exact", head: true }).eq("organizer_name", orgName).not("official_url", "ilike", `%${domain}%`);
    orgLine = others.count ? `Runs ${others.count} other ${others.count === 1 ? "event" : "events"} in our index.` : "No other events by them in our index.";
  }
  const mass = (r.points ?? []).find((p: any) => p.id === 19 && p.passed === false);
  if (mass) orgLine = clip(mass.detail, 150);
  if (watched) orgLine = "On our watch list.";
  const reportCount = (reports.count ?? 0) + Number(watch.data?.reporter_count ?? 0);

  const checked = (r.points ?? []).filter((p: any) => p.status !== "not_assessed" && p.passed !== null).length;
  return {
    url: r.url,
    domain,
    name: clip(title ?? displayTitle(r, domain), 120),
    found,
    verdict,
    verdictLabel: VERDICT_LABEL[verdict],
    why,
    score,
    checked,
    total: 21,
    areas,
    organiser: { name: orgName, line: orgLine, reports: reportCount },
    actions: (r.researcherActions ?? []).slice(0, 4).map((a: string) => clip(a, 200)),
    indexingWarning: r.indexingWarning ? clip(r.indexingWarning, 300) : null,
    checkedAt: r.checkedAt,
  };
}

/** A saved audit as the card (reopening one from history): no new audit, nothing counted. */
export async function viewOfReport(db: SupabaseClient, userId: string, reportId: string): Promise<PublicAudit | null> {
  const row = await db.from("verification_history").select("report_id,report_data,url_checked").eq("report_id", reportId).maybeSingle();
  const rd = row.data?.report_data as (AuditResult & Record<string, any>) | null;
  if (!rd?.categorySummaries) return null;
  const profile = await db.from("user_profiles").select("plan_tier").eq("clerk_id", userId).maybeSingle();
  const gold = ["gold", "institution"].includes(String(profile.data?.plan_tier ?? "").toLowerCase());
  const view = await publicView(db, rd, "link", undefined, typeof rd.domainAgeYears === "number" ? rd.domainAgeYears : null);
  return { ...view, reportId, reused: true, plan: gold ? "gold" : "free", left: null };
}

/**
 * Audit a conference for a user: resolve, reuse a fresh audit, check the plan, run, save, and return the card.
 * `fresh` re-runs even when a recent audit exists (it counts toward the month for Free).
 */
export async function auditForUser(env: AuditEnv, db: SupabaseClient, userId: string, query: string, opts: { fresh?: boolean; eventName?:string; eventDate?:string } = {}): Promise<{ ok: true; audit: PublicAudit } | { ok: false; error: string; code?: "limit" | "not-found" }> {
  const target = await resolveTarget(env, db, query);
  if ("error" in target) return { ok: false, error: target.error, code: "not-found" };
  const domain = domainOf(target.url);
  if (!domain) return { ok: false, error: "That doesn't look like a website.", code: "not-found" };

  const profile = await db.from("user_profiles").select("plan_tier").eq("clerk_id", userId).maybeSingle();
  const gold = ["gold", "institution"].includes(String(profile.data?.plan_tier ?? "").toLowerCase());
  const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString();
  const used = gold ? 0 : ((await db.from("verification_history").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("audit_type", "url").gte("checked_at", monthStart)).count ?? 0);

  // A check of this site in the last 7 days is reused: no wait, and it doesn't count. Only one made by today's
  // checker (ENGINE): a fix to the checks must not leave last week's wrong verdict standing (17 Dec 2026: the indexing
  // check counted "Sciences" and logo links as claims, and those reports were being reused).
  const identity=auditIdentity(target.url,opts.eventName||target.title,opts.eventDate);
  if (!opts.fresh && identity) {
    const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const recent = await db.from("verification_history").select("report_id,report_data,checked_at").eq("report_data->>conferenceIdentity",identity).in("url_domain", [domain, `www.${domain}`]).gte("checked_at", since).not("report_data", "is", null).order("checked_at", { ascending: false }).limit(1).maybeSingle();
    const rd = recent.data?.report_data as (AuditResult & Record<string, any>) | null;
    if (rd?.categorySummaries && rd.engine === ENGINE && rd.conferenceIdentity===identity) {
      const view = await publicView(db, rd, target.found, target.title, typeof rd.domainAgeYears === "number" ? rd.domainAgeYears : null);
      return { ok: true, audit: { ...view, reportId: recent.data!.report_id as string | null, reused: true, plan: gold ? "gold" : "free", left: gold ? null : Math.max(0, FREE_AUDITS_A_MONTH - used) } };
    }
  }

  if (!gold && used >= FREE_AUDITS_A_MONTH) return { ok: false, error: `You've used your ${FREE_AUDITS_A_MONTH} free audits this month. Gold has unlimited audits.`, code: "limit" };

  setAuditDb(db);
  setScraperKeys({ firecrawl: env.FIRECRAWL_API_KEY });
  const [result, age] = await Promise.all([runAudit(target.url), domainAgeYears(domain)]);
  const r = result as AuditResult & Record<string, any>;
  const { html: _h, mainHtml: _m, ...report } = r;
  // The name people know it by (what they typed, or what we found), kept with the report for history and the PDF.
  (report as Record<string, unknown>).displayName = target.title ?? (goodTitle(r.targetTitle) ? r.targetTitle : r.domain);
  if (age !== null) (report as Record<string, unknown>).domainAgeYears = Math.round(age * 10) / 10;
  (report as Record<string, unknown>).engine = ENGINE;
  (report as Record<string, unknown>).conferenceIdentity=identity;
  const saved = await db
    .from("verification_history")
    .insert({ user_id: userId, url_checked: target.url, url_domain: r.domain, result: r.verdict, trust_score: Math.round(Number(r.totalScore) || 0), report_data: report, gtm_id: r.gtmId ?? null, ga_id: r.gaId ?? null, checked_at: r.checkedAt ?? new Date().toISOString(), audit_type: "url" })
    .select("report_id")
    .single();
  const view = await publicView(db, r, target.found, target.title, age);
  return { ok: true, audit: { ...view, reportId: (saved.data?.report_id as string | null) ?? null, reused: false, plan: gold ? "gold" : "free", left: gold ? null : Math.max(0, FREE_AUDITS_A_MONTH - used - 1) } };
}
