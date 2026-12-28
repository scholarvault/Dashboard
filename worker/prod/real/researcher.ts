import {paid,registrations,stageDate,eligible,roomKey,closedRoom} from "../../registration-access";
import { mountCatalogue } from "../../conference-catalogue";
/**
 * Real-data routes for the researcher area (designed UI on real data, 12 Dec 2026). Owned by the researcher rework.
 * Mounted from worker/index.ts. Read docs/13-real-data-rework-brief.md first.
 *
 *   GET  /real/researcher/overview       conferences you are in (saved, submitted, registered), drafts, open calls,
 *                                        your last conference checks: Home widgets and My conferences
 *   POST|DELETE /real/researcher/saved   save or unsave a call (saved_conference_editions / saved_items), your own rows only
 *   GET  /real/researcher/checks         your conference checks (verification_history), shaped as the designed report
 *   GET  /real/researcher/checks/lookup  the latest check on record for a site (?q=), anyone's: a website is public
 *   GET  /real/researcher/vault          vault_documents, vault_folders, research_vault_items (saved checks)
 *   GET  /real/researcher/vault/:id/file one of your own files, from the private bucket
 *   POST /real/researcher/vault          one file into the research-vault bucket + vault_documents (production's rules)
 *   POST /real/researcher/papers/:ref/message  write to the organizers about your paper (organizer notices + your receipt)
 *   GET  /real/researcher/map            citation map from OpenAlex around one of your works (by the ORCID on your profile)
 *   GET  /real/researcher/cv             dossier_resumes (production's CV builder)
 *   GET|POST /real/researcher/expert-reviews   conference_doubts: ask the team to check a conference (Gold)
 *
 * Everything reads, except the Vault upload, which inserts one row and one object, as production's /api/vault does.
 */
import { cardVerdict, displayTitle, goodTitle } from "../../audit/run";
import type { Context, Hono } from "hono";
import { profileOrcid } from "../../orcid";
import type { SupabaseClient } from "@supabase/supabase-js";
import { notifyOrganizers } from "../extras";
import {myPaperRows,myPaper} from "../../paper-access";
import {listLinkedVaultDocuments,findLinkedVaultVersion,vaultAttachmentDisposition} from "../../vault-submissions";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type C = Context<any>;
const db = (c: C) => c.get("db") as SupabaseClient;
const uid = (c: C) => c.get("userId") as string;

type Ed = { id: string; slug: string; name: string; short_name: string | null; year: number | null; starts_at: string | null; ends_at: string | null; submission_closes_at: string | null; registration_closes_at: string | null; delivery_mode: string | null; city: string | null; country: string | null; website_url: string | null; series?: { name: string | null; acronym: string | null } | null };
const ED = "id,slug,name,short_name,year,starts_at,ends_at,submission_closes_at,registration_closes_at,delivery_mode,city,country,website_url,series:conference_series(name,acronym)";

function edition(e: Ed | null | undefined) {
  if (!e) return null;
  return {
    id: e.id,
    slug: e.slug,
    name: e.short_name ?? e.name,
    fullName: e.series?.name ?? e.name,
    mark: (e.series?.acronym ?? e.short_name ?? e.name).split(/\s+/)[0].slice(0, 5).toUpperCase(),
    startsAt: e.starts_at,
    endsAt: e.ends_at,
    closesAt: e.submission_closes_at,
    registrationClosesAt: e.registration_closes_at,
    mode: e.delivery_mode,
    place: [e.city, e.country].filter(Boolean).join(", ") || null,
    website: e.website_url,
  };
}

/* ── conference check: production's stored report → the designed report ─────────────── */

type Point = { id?: number; name?: string; detail?: string; status?: string; passed?: boolean; score?: number; weight?: number; category?: string };
type Row = { id: string; url_checked: string | null; url_domain: string | null; result: string | null; trust_score: number | null; report_id: string | null; checked_at: string; audit_type?: string | null; report_data?: Record<string, unknown> | null };

const groupOf = (p: Point): "site" | "people" | "indexing" | "money" => {
  const n = `${p.name ?? ""}`.toLowerCase();
  if (/scopus|wos|doaj|impact|indexing|publication|peer review/.test(n)) return "indexing";
  if (/committee|organizer|acronym|history|social|community|venue/.test(n)) return "people";
  if (/registration|fee|refund|payment|timeline|clause/.test(n)) return "money";
  return "site";
};
const stateOf = (p: Point): "pass" | "warn" | "fail" | "skip" =>
  p.status === "supported" || (p.status === undefined && p.passed) ? "pass" : p.status === "not_assessed" || p.status === "not_found" ? "skip" : p.status === "critical" || p.status === "failed" ? "fail" : "warn";
const verdictOf = (r: string | null, score: number | null): "verified" | "caution" | "risk" | "pending" =>
  r === "safe" || r === "verified" ? "verified" : r === "suspicious" || r === "caution" ? "caution" : r === "unsafe" || r === "predatory" || r === "high_risk" || r === "risk" ? "risk" : score == null ? "pending" : score >= 80 ? "verified" : score >= 50 ? "caution" : "risk";

const VERDICT_KIT = { genuine: "verified", careful: "caution", avoid: "risk", unknown: "pending", "not-conference": "pending" } as const;
function report(row: Row, watched = false) {
  const d = (row.report_data ?? {}) as { points?: Point[]; summary?: string; redFlags?: string[]; researcherActions?: string[]; targetTitle?: string; domain?: string; hiddenClauses?: unknown[]; indexingWarning?: string };
  const points = Array.isArray(d.points) ? d.points : [];
  const domain = row.url_domain ?? d.domain ?? domainOf(row.url_checked ?? "") ?? "";
  // Audits made since 16 Dec 2026 carry the card's rules: the same name, verdict and banded score (worker/audit/run.ts).
  const isNew = Array.isArray((d as { categorySummaries?: unknown }).categorySummaries);
  const card = isNew ? cardVerdict(d as Record<string, unknown>, watched) : null;
  const title = isNew ? displayTitle(d as Record<string, unknown>, domain) : typeof d.targetTitle === "string" && d.targetTitle.trim().length > 3 && !/^[A-Z\s]+$/.test(d.targetTitle.trim()) && goodTitle(d.targetTitle) ? d.targetTitle.trim() : domain;
  return {
    id: row.report_id ?? row.id,
    match: [domain, row.url_checked ?? ""].filter(Boolean),
    name: title || row.url_checked || row.report_id || "A conference",
    domain,
    url: row.url_checked,
    verdict: card ? VERDICT_KIT[card.verdict] : watched ? "risk" : verdictOf(row.result, row.trust_score),
    score: card ? card.score : watched ? Math.min(35, row.trust_score ?? 0) : Math.min(100, row.trust_score ?? 0),
    summary: typeof d.summary === "string" ? d.summary : "",
    checks: points.map((p, i) => ({ id: `C${p.id ?? i + 1}`, label: p.name ?? `Check ${i + 1}`, group: groupOf(p), state: stateOf(p), heavy: (p.weight ?? 0) >= 8, found: p.detail ?? "" })),
    flags: [...(Array.isArray(d.redFlags) ? d.redFlags : []), ...(Array.isArray(d.hiddenClauses) ? d.hiddenClauses : []), ...(d.indexingWarning ? [d.indexingWarning] : [])]
      .map((f: unknown) => (typeof f === "string" ? f : f && typeof f === "object" ? [(f as { text?: string }).text, (f as { explanation?: string }).explanation].filter(Boolean).join(". ") : ""))
      .filter(Boolean)
      .map((text) => ({ text })),
    todo: Array.isArray(d.researcherActions) ? d.researcherActions.map(String) : [],
    at: row.checked_at,
  };
}
/** Conference checks only: production also keeps document audits in this table. */
const CONF_ONLY = "audit_type.is.null,audit_type.eq.url";
const CHECK_COLS = "id,url_checked,url_domain,result,trust_score,report_id,checked_at,audit_type,report_data";

const domainOf = (q: string) => {
  const t = q.trim().toLowerCase();
  if (!/[.]/.test(t) || /\s/.test(t)) return null;
  try {
    return new URL(/^https?:\/\//.test(t) ? t : `https://${t}`).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
};

/* ── files ─────────────────────────────────────────────────── */

const DOC_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function readSavedConferences(d:SupabaseClient,user:string) {
  const data:Record<string,unknown>[]=[];
  for(;;){
    const page=await d.from("saved_items").select("id,item_name,item_type,item_url,item_domain,saved_at,notes")
      .eq("user_id",user).eq("item_type","conference").order("saved_at",{ascending:false}).order("id").range(data.length,data.length+199);
    if(page.error) return {data,error:page.error};
    data.push(...page.data);
    if(page.data.length<200) return {data,error:null};
  }
}

export function mountResearcherReal(app: Hono<any>) {
  mountCatalogue(app);
  app.get("/real/researcher/confirmed",async(c:C)=>{
    c.header("Cache-Control","private, no-store");
    const rows=await registrations(db(c),uid(c),c.env);
    return c.json(rows.data.filter(paid).map(r=>({slug:r.edition?.slug,number:r.registration_number,payment:r.payment_status,mode:r.participation_mode})));
  });
  app.get("/real/researcher/stages",async(c:C)=>{
    c.header("Cache-Control","private, no-store");
    const d=db(c);
    const regs=await registrations(d,uid(c),c.env);
    const editions=new Map(regs.data.flatMap(r=>r.edition&&eligible(r)&&stageDate(r.edition)?[[r.edition.id,r.edition] as const]:[]));
    if(!editions.size)return c.json([]);
    const sessions=await d.from("conference_live_sessions").select("conference_edition_id,is_main_room,livekit_room_name,status")
      .in("conference_edition_id",[...editions.keys()]).order("id");
    if(sessions.error)return c.json({error:"Cannot load sessions"},503);
    const entries=[...editions.values()].flatMap(e=>{
      const rooms=(sessions.data??[]).filter(s=>s.conference_edition_id===e.id);
      const main=rooms.find(s=>s.is_main_room)??rooms[0];
      if(main&&closedRoom(main.status))return [];
      const room=roomKey(main?.livekit_room_name||e.slug);
      if(!room)return [];
      return [{slug:e.slug,name:e.short_name||e.name,starts:e.starts_at,room,today:stageDate(e)==="today"}];
    });
    return c.json(entries);
  });
  app.get("/real/researcher/overview", async (c: C) => {
    const d = db(c);
    const me = uid(c);
    c.header("Cache-Control","private, no-store");
    // Calls that still leave time to write: closing tomorrow or later.
    const today = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    const [saved, subs, regs, subDrafts, absDrafts, checks, checkCount, calls, members, open, items] = await Promise.all([
      d.from("saved_conference_editions").select(`created_at,edition:conference_editions(${ED})`).eq("user_id", me).order("created_at", { ascending: false }),
      myPaperRows(d,me,c.env,new URL(c.req.url).origin,`id,submission_number,title,submission_type,screening_status,decision_status,linked_reference:custom_answers->duplicate_link->>canonical_reference,revision_due_at,updated_at,edition:conference_editions(${ED})`,{},"updated_at"),
      registrations(d,me,c.env),
      d.from("conference_submission_drafts").select(`id,title,step,updated_at,edition:conference_editions(${ED})`).eq("user_id", me).is("submitted_submission_id", null).order("updated_at", { ascending: false }).limit(10),
      d.from("scholar_abstract_drafts").select("id,title,word_count,target_format,kind,updated_at").eq("user_id", me).order("updated_at", { ascending: false }).limit(10),
      d.from("verification_history").select("id,url_checked,url_domain,result,trust_score,report_id,checked_at,report_data->targetTitle").eq("user_id", me).or(CONF_ONLY).order("checked_at", { ascending: false }).limit(6),
      d.from("verification_history").select("id", { count: "exact", head: true }).eq("user_id", me).or(CONF_ONLY),
      d
        .from("conference_index")
        .select("id,title,starts_on,ends_on,submission_deadline,city,country_name,delivery_mode,official_url,evidence_status,category")
        .eq("is_active", true)
        .gte("submission_deadline", today)
        .order("submission_deadline", { ascending: true })
        .limit(8),
      d.from("conference_members").select(`role,status,edition:conference_editions(${ED})`).eq("user_id", me).eq("status", "active"),
      // Conferences run on ScholarVault with their call open: verified by being here.
      d.from("conference_editions").select(ED).gte("submission_closes_at", new Date().toISOString()).in("lifecycle_status", ["live", "published"]).order("submission_closes_at").limit(6),
      readSavedConferences(d,me),
    ]);
    const failed = [saved, subs, regs, subDrafts, absDrafts, checks, calls, items].find((r) => r.error);
    if (failed?.error) return c.json({ error: failed.error.message }, 502);
    return c.json({
      saved: (saved.data ?? []).map((s) => ({ at: s.created_at as string, edition: edition(s.edition as unknown as Ed) })).filter((s) => s.edition),
      submissions: (subs.data ?? []).map((s) => ({
        id: s.id as string,
        number: (s.submission_number as string | null) ?? null,
        title: (s.title as string) || "Untitled paper",
        type: (s.submission_type as string | null) ?? null,
        screening: (s.screening_status as string | null) ?? null,
        decision: (s.decision_status as string | null) ?? null,
        linkedReference: typeof s.linked_reference==="string"?s.linked_reference:null,
        revisionDue: (s.revision_due_at as string | null) ?? null,
        updatedAt: s.updated_at as string,
        edition: edition(s.edition as unknown as Ed),
      })),
      registrations: (regs.data ?? []).map((r) => ({ id: r.id as string, number: (r.registration_number as string | null) ?? null, payment: (r.payment_status as string | null) ?? null, status: (r.registration_status as string | null) ?? null, amount: Number(r.amount_due ?? 0), currency: (r.currency as string | null) ?? "INR", at: r.created_at as string, edition: edition(r.edition as unknown as Ed) })),
      roles: (members.data ?? []).map((m) => ({ role: m.role as string, edition: edition(m.edition as unknown as Ed) })).filter((m) => m.edition),
      drafts: [
        ...(subDrafts.data ?? []).map((x) => ({ id: x.id as string, kind: "submission" as const, title: (x.title as string | null) ?? null, step: (x.step as string | null) ?? null, updatedAt: x.updated_at as string, edition: edition(x.edition as unknown as Ed) })),
        ...(absDrafts.data ?? []).map((x) => ({ id: x.id as string, kind: ((x.kind as string | null) === "manuscript" ? "manuscript" : "abstract") as "manuscript" | "abstract", title: (x.title as string | null) ?? null, words: (x.word_count as number | null) ?? null, format: (x.target_format as string | null) ?? null, updatedAt: x.updated_at as string, edition: null })),
      ].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      checks: {
        total: checkCount.count ?? 0,
        recent: (checks.data ?? []).map((r) => ({ id: (r.report_id as string | null) ?? (r.id as string), url: r.url_checked as string | null, domain: (r.url_domain as string | null) ?? "", title: ((r as Record<string, unknown>).targetTitle as string | null) ?? null, verdict: verdictOf(r.result as string | null, r.trust_score as number | null), score: Math.min(100, (r.trust_score as number | null) ?? 0), at: r.checked_at as string })),
      },
      savedItems: (items.data ?? []).map((x) => ({ id: x.id as string, name: (x.item_name as string | null) ?? (x.item_domain as string | null) ?? "Saved conference", type: (x.item_type as string | null) ?? null, url: (x.item_url as string | null) ?? null, domain: (x.item_domain as string | null) ?? null, starts: /starts (\d{4}-\d{2}-\d{2})/.exec(String(x.notes??""))?.[1]??null, closes: /^closes (\d{4}-\d{2}-\d{2})/.exec(String(x.notes??""))?.[1] ?? null, at: x.saved_at as string })),
      open: (open.data ?? []).map((e) => edition(e as unknown as Ed)),
      calls: (calls.data ?? []).map((x) => ({ id: x.id as string, name: x.title as string, closes: x.submission_deadline as string, starts: (x.starts_on as string | null) ?? null, ends: (x.ends_on as string | null) ?? null, place: [x.city, x.country_name].filter(Boolean).join(", ") || null, mode: (x.delivery_mode as string | null) ?? null, url: (x.official_url as string | null) ?? null, evidence: (x.evidence_status as string | null) ?? null, field: (x.category as string | null) ?? null })),
    });
  });

  /** Save a call: a ScholarVault edition (saved_conference_editions) or any other conference by its page (saved_items), as production's /api/saved-conferences. */
  app.post("/real/researcher/saved", async (c: C) => {
    const d = db(c);
    const me = uid(c);
    const b = (await c.req.json().catch(() => ({}))) as { editionId?: string; url?: string; name?: string; starts?:string;closes?: string };
    if (b.editionId && /^[0-9a-f-]{36}$/i.test(b.editionId)) {
      const r = await d.from("saved_conference_editions").upsert({ user_id: me, conference_edition_id: b.editionId }, { onConflict: "user_id,conference_edition_id" });
      if (r.error) return c.json({ error: r.error.message }, 502);
      return c.json({ saved: true, editionId: b.editionId });
    }
    const url = String(b.url ?? "").trim();
    const domain = domainOf(url);
    if (!domain) return c.json({ error: "A conference's website is needed to save it." }, 400);
    const day=(value:unknown)=>/^\d{4}-\d{2}-\d{2}/.exec(String(value??""))?.[0];
    const starts=day(b.starts), closes=day(b.closes);
    const name=String(b.name??domain).slice(0,300);
    const had = await d.from("saved_items").select("id,notes").eq("user_id", me).eq("item_type","conference").eq("item_url", url).eq("item_name",name);
    if (had.error) return c.json({error:"Could not check your saved conferences."},502);
    const existing=had.data?.find(row=>!starts||!row.notes?.includes("starts ")||row.notes.includes("starts "+starts));
    if(existing) return c.json({saved:true,id:existing.id});
    const r = await d.from("saved_items").insert({ user_id: me, item_name: String(b.name ?? domain).slice(0, 300), item_type: "conference", item_url: url, item_domain: domain, notes:[closes&&"closes "+closes,starts&&"starts "+starts].filter(Boolean).join(" ")||null }).select("id").single();
    if (r.error) return c.json({ error: r.error.message }, 502);
    return c.json({ saved: true, id: r.data.id as string }, 201);
  });

  /** Unsave: only this person's own saved row, as production's DELETE does. */
  app.delete("/real/researcher/saved", async (c: C) => {
    const d = db(c);
    const me = uid(c);
    const editionId = c.req.query("editionId");
    const id = c.req.query("id");
    if (editionId && /^[0-9a-f-]{36}$/i.test(editionId)) {
      const r = await d.from("saved_conference_editions").delete().eq("user_id", me).eq("conference_edition_id", editionId);
      if (r.error) return c.json({ error: r.error.message }, 502);
      return c.json({ saved: false });
    }
    if (id && /^[0-9a-f-]{36}$/i.test(id)) {
      const r = await d.from("saved_items").delete().eq("user_id", me).eq("id", id);
      if (r.error) return c.json({ error: r.error.message }, 502);
      return c.json({ saved: false });
    }
    return c.json({ error: "Which saved conference?" }, 400);
  });

  app.get("/real/researcher/checks", async (c: C) => {
    const limit = Math.min(50, Math.max(1, Math.trunc(Number(c.req.query("limit")) || 20)));
    const offset = Math.min(1000000, Math.max(0, Math.trunc(Number(c.req.query("offset")) || 0)));
    const [rows, count] = await Promise.all([
      db(c).from("verification_history").select(CHECK_COLS).eq("user_id", uid(c)).or(CONF_ONLY).order("checked_at", { ascending: false }).order("id", { ascending: false }).range(offset, offset + limit - 1),
      db(c).from("verification_history").select("id", { count: "exact", head: true }).eq("user_id", uid(c)).or(CONF_ONLY),
    ]);
    if (rows.error) return c.json({ error: rows.error.message }, 502);
    // Watch-listed sites show as risk in the list too, as on the card.
    const domains = [...new Set((rows.data as Row[]).map((r) => r.url_domain).filter(Boolean))] as string[];
    const watch = domains.length ? await db(c).from("blacklist").select("entity_value").in("entity_value", [...domains, ...domains.map((x) => `www.${x}`)]) : { data: [] as { entity_value: string }[] };
    const listed = new Set((watch.data ?? []).map((w) => String(w.entity_value).replace(/^www\./, "")));
    return c.json({ total: count.count ?? 0, items: (rows.data as Row[]).map((r) => report(r, listed.has(String(r.url_domain ?? "").replace(/^www\./, "")))) });
  });

  /** A site's latest stored check. Only the report: who ran it is never returned. */
  app.get("/real/researcher/checks/lookup", async (c: C) => {
    const q = String(c.req.query("q") ?? "").slice(0, 300);
    const id = q.trim().match(/^SCH-[\w-]+$/i)?.[0];
    const domain = domainOf(q);
    if (!id && !domain) return c.json({ report: null, reason: "not-a-site" as const });
    let query = db(c).from("verification_history").select(CHECK_COLS).order("checked_at", { ascending: false }).limit(1);
    if (id) query = query.eq("report_id", id);
    else query = query.in("url_domain", [domain!, `www.${domain}`]);
    const r = await query;
    if (r.error) return c.json({ error: r.error.message }, 502);
    const row = (r.data as Row[])[0];
    return c.json({ report: row ? report(row) : null, domain });
  });

  app.get("/real/researcher/vault", async (c: C) => {
    c.header("Cache-Control","private, no-store");
    const d = db(c);
    const me = uid(c);
    const [docs, folders, items, profile, sent] = await Promise.all([
      d.from("vault_documents").select("id,folder_id,name,document_type,category,size_bytes,checksum_sha256,is_favorite,metadata,created_at,updated_at").eq("user_id", me).order("updated_at", { ascending: false }),
      d.from("vault_folders").select("id,name,parent_folder_id,updated_at").eq("user_id", me),
      d.from("research_vault_items").select("id,item_type,title,canonical_url,canonical_domain,created_at,updated_at").eq("user_id", me).order("updated_at", { ascending: false }),
      d.from("user_profiles").select("plan_tier").eq("clerk_id", me).maybeSingle(),
      listLinkedVaultDocuments(d,me,c.env,new URL(c.req.url).origin),
    ]);
    const failed = [docs, folders, items].find((r) => r.error);
    if (failed?.error) return c.json({ error: failed.error.message }, 502);
    // A saved check carries its report: the newest stored check of that site.
    const domains = [...new Set((items.data ?? []).map((i) => i.canonical_domain as string | null).filter(Boolean))] as string[];
    const reports = domains.length ? await d.from("verification_history").select("url_domain,result,trust_score,report_id,checked_at").in("url_domain", domains).order("checked_at", { ascending: false }).limit(200) : { data: [] };
    const latest = new Map<string, { id: string; verdict: string; score: number; at: string }>();
    for (const r of reports.data ?? []) if (!latest.has(r.url_domain as string)) latest.set(r.url_domain as string, { id: r.report_id as string, verdict: verdictOf(r.result as string | null, r.trust_score as number | null), score: (r.trust_score as number | null) ?? 0, at: r.checked_at as string });
    return c.json({
      limitBytes: profile.data?.plan_tier === "gold" || profile.data?.plan_tier === "institution" ? 500 * 1024 * 1024 : 200 * 1024 * 1024,
      usedBytes: (docs.data ?? []).reduce((n,x)=>n+Number(x.size_bytes??0),0),
      sentUnavailable: !!sent.error,
      documents: [...(docs.data ?? []).map((x) => ({ id: x.id as string, name: x.name as string, type: (x.document_type as string | null) ?? null, category: (x.category as string | null) ?? null, size: Number(x.size_bytes ?? 0), sha: (x.checksum_sha256 as string | null) ?? null, folder: (folders.data ?? []).find((f) => f.id === x.folder_id)?.name ?? null, createdAt: x.created_at as string, updatedAt: x.updated_at as string })), ...sent.data],
      items: (items.data ?? []).map((x) => ({ id: x.id as string, type: x.item_type as string, title: (x.title as string | null) ?? (x.canonical_domain as string | null) ?? "Saved item", url: (x.canonical_url as string | null) ?? null, domain: (x.canonical_domain as string | null) ?? null, at: x.updated_at as string, report: x.canonical_domain ? latest.get(x.canonical_domain as string) ?? null : null })),
    });
  });

  /** One of your own Vault files, streamed from the private bucket. */
  app.get("/real/researcher/vault/:id/file", async (c: C) => {
    c.header("Cache-Control","private, no-store");
    const d = db(c);
    const id=c.req.param("id")??"";
    if(!id)return c.json({error:"Not found"},404);
    if(id.startsWith("sent-")){
      const linked=await findLinkedVaultVersion(d,uid(c),c.env,new URL(c.req.url).origin,id);
      if(linked.error)return c.json({error:"Could not load your file."},502);
      if(!linked.data)return c.json({error:"Not found"},404);
      const f=await d.storage.from("conference-submissions").download(linked.data.storagePath);
      if(f.error||!f.data||f.data.size!==linked.data.doc.size)return c.json({error:"The file could not be read."},502);
      return new Response(await f.data.arrayBuffer(),{headers:{"Content-Type":linked.data.mime,"Content-Disposition":vaultAttachmentDisposition(linked.data.doc.name),"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
    }
    const r = await d.from("vault_documents").select("name,storage_path,mime_type").eq("id", c.req.param("id")).eq("user_id", uid(c)).maybeSingle();
    if (r.error) return c.json({ error: r.error.message }, 502);
    if (!r.data?.storage_path) return c.json({ error: "Not found" }, 404);
    const f = await d.storage.from("research-vault").download(r.data.storage_path as string);
    if (f.error || !f.data) return c.json({ error: f.error?.message ?? "The file could not be read." }, 502);
    return new Response(await f.data.arrayBuffer(), { headers: { "Content-Type": (r.data.mime_type as string | null) ?? "application/octet-stream", "Content-Disposition": `attachment; filename="${String(r.data.name).replace(/"/g, "")}"`, "Cache-Control": "private, no-store" } });
  });

  /** Production's upload rules (/api/vault POST): PDF, DOCX, PPTX or XLSX, 50 MB a file, 200 MB free / 500 MB Gold. */
  app.post("/real/researcher/vault", async (c: C) => {
    const d = db(c);
    const me = uid(c);
    const form = await c.req.formData().catch(() => null);
    const file = form?.get("file");
    if (!file || typeof file === "string") return c.json({ error: "Choose a document to upload." }, 400);
    const name = file.name.replace(/[\\/\x00-\x1f\x7f]/g, " ").trim().slice(0, 180); // eslint-disable-line no-control-regex
    const ext = name.split(".").pop()?.toLowerCase() ?? "";
    const type = DOC_TYPES[ext];
    if (!name || !type) return c.json({ error: "The Vault keeps PDF, DOCX, PPTX or XLSX documents." }, 400);
    if (!file.size || file.size > 50 * 1024 * 1024) return c.json({ error: "A document must be between 1 byte and 50 MB." }, 400);
    const [have, profile] = await Promise.all([d.from("vault_documents").select("size_bytes").eq("user_id", me), d.from("user_profiles").select("plan_tier").eq("clerk_id", me).maybeSingle()]);
    if (have.error) return c.json({ error: have.error.message }, 502);
    const used = (have.data ?? []).reduce((n, x) => n + Number(x.size_bytes ?? 0), 0);
    const limit = profile.data?.plan_tier === "gold" || profile.data?.plan_tier === "institution" ? 500 * 1024 * 1024 : 200 * 1024 * 1024;
    if (used + file.size > limit) return c.json({ error: "Your Vault storage is full. Remove documents or review your plan to continue uploading." }, 400);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const head = new TextDecoder().decode(bytes.subarray(0, 1024));
    const ok = ext === "pdf" ? head.includes("%PDF-") : bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
    if (!ok) return c.json({ error: "The file's content does not match its type." }, 400);
    const sha = hex(await crypto.subtle.digest("SHA-256", bytes));
    const path = `${me}/${crypto.randomUUID()}.${ext}`;
    const up = await d.storage.from("research-vault").upload(path, bytes, { contentType: type, upsert: false });
    if (up.error) return c.json({ error: up.error.message }, 502);
    const category = form?.get("category") === "Abstract Draft" ? "Abstract Draft" : "Research Papers";
    const ins = await d.from("vault_documents").insert({ user_id: me, name, document_type: ext, category, author_text: "You", storage_path: path, mime_type: type, size_bytes: file.size, checksum_sha256: sha }).select("id,created_at").single();
    if (ins.error) {
      await d.storage.from("research-vault").remove([path]);
      return c.json({ error: ins.error.message }, 502);
    }
    return c.json({ id: ins.data.id as string, sha, at: ins.data.created_at as string }, 201);
  });

  /** Expert reviews: production's conference_doubts (a person on the team checks a conference by hand). */
  app.get("/real/researcher/expert-reviews", async (c: C) => {
    const r = await db(c).from("conference_doubts").select("id,conference_url,conference_name,message,status,created_at").eq("user_id", uid(c)).order("created_at", { ascending: false }).limit(20);
    if (r.error) return c.json({ error: r.error.message }, 502);
    return c.json({ items: (r.data ?? []).map((x) => ({ id: x.id as string, url: x.conference_url as string, name: (x.conference_name as string | null) ?? (x.conference_url as string), message: x.message as string, status: x.status as string, at: x.created_at as string })) });
  });

  /** Production's /api/submit-doubt rules: Gold only, 10–4,000 characters, three a day per site. */
  app.post("/real/researcher/expert-reviews", async (c: C) => {
    const d = db(c);
    const me = uid(c);
    const b = (await c.req.json().catch(() => ({}))) as { url?: string; name?: string; message?: string };
    const profile = await d.from("user_profiles").select("plan_tier,email").eq("clerk_id", me).maybeSingle();
    if (profile.data?.plan_tier !== "gold" && profile.data?.plan_tier !== "institution") return c.json({ error: "Expert reviews are part of Gold." }, 403);
    const message = String(b.message ?? "").trim();
    if (message.length < 10 || message.length > 4000) return c.json({ error: "Say what worries you in 10 to 4,000 characters." }, 400);
    let url: string;
    try {
      const u = new URL(/^https?:\/\//.test(String(b.url)) ? String(b.url) : `https://${b.url}`);
      url = u.toString();
    } catch {
      return c.json({ error: "Enter the conference's website." }, 400);
    }
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const recent = await d.from("conference_doubts").select("id", { count: "exact", head: true }).eq("user_id", me).eq("conference_url", url).gte("created_at", since);
    if ((recent.count ?? 0) >= 3) return c.json({ error: "You asked about this conference three times today. Our team will answer." }, 429);
    const email = (profile.data?.email as string | null) ?? null;
    if (!email) return c.json({ error: "Your account has no email for the answer." }, 400);
    const ins = await d.from("conference_doubts").insert({ user_id: me, email, conference_url: url, conference_name: String(b.name ?? "").slice(0, 300) || null, message, status: "pending" }).select("id,created_at").single();
    if (ins.error) return c.json({ error: ins.error.message }, 502);
    return c.json({ id: ins.data.id as string, at: ins.data.created_at as string }, 201);
  });

  /**
   * Write to the organizers about one of your papers: a notice to every chair and organizer of its conference
   * (conference_notifications, as the dashboard's other organizer notices), and a receipt in your own inbox.
   */
  app.post("/real/researcher/papers/:ref/message", async (c: C) => {
    const d = db(c);
    const me = uid(c);
    const ref = c.req.param("ref") ?? "";
    const b = (await c.req.json().catch(() => ({}))) as { topic?: string; text?: string };
    const TOPIC: Record<string, string> = { question: "A question", authors: "Change the author list", withdraw: "Withdraw this paper" };
    const topic = TOPIC[String(b.topic)] ? String(b.topic) : "question";
    const text = String(b.text ?? "").trim().slice(0, 4000);
    if (text.length < 6) return c.json({ error: "Write a few words first." }, 400);
    const sub = await myPaper(d,me,c.env,new URL(c.req.url).origin,"id,submission_number,title,conference_edition_id,edition:conference_editions(name,short_name)",{reference:ref});
    if (sub.error) return c.json({ error: sub.error.message }, 502);
    if (!sub.data) return c.json({ error: "That paper isn't one of yours." }, 404);
    const ed = sub.data.edition as unknown as { name: string; short_name: string | null } | null;
    const at = Date.now();
    await notifyOrganizers(d, sub.data.conference_edition_id as string, { type: "organizer_author_message", title: `${TOPIC[topic]}: ${ref}`, body: text, url: "/organize/abstracts", dedupe: `author_message:${sub.data.id}:${at}`, except: me });
    const receipt = await d.from("conference_notifications").insert({ user_id: me, conference_edition_id: sub.data.conference_edition_id, notification_type: "author_message_sent", title: `Sent to the ${ed?.short_name ?? ed?.name ?? "conference"} organizers`, body: `${TOPIC[topic]} about ${ref}. Their answer comes back here.`, action_url: `/p/${ref}`, audience: "user", severity: "info", dedupe_key: `author_message_receipt:${sub.data.id}:${at}`, created_by: "dashboard", read_at: new Date().toISOString() });
    if (receipt.error) return c.json({ error: receipt.error.message }, 502);
    return c.json({ ok: true });
  });

  /**
   * Citation map from OpenAlex: one paper in the centre (?work=W…, or your most-cited work by the ORCID on your
   * profile), what it cites and the most-cited works that cite it. Public data; nothing is stored.
   */
  app.get("/real/researcher/map", async (c: C) => {
    const profile = await db(c).from("user_profiles").select("orcid_id").eq("clerk_id", uid(c)).maybeSingle();
    const orcid = profileOrcid(profile.data?.orcid_id);
    if (!orcid) return c.json({ status: "no-orcid" as const });
    const OA = "https://api.openalex.org";
    const SEL = "id,title,publication_year,cited_by_count,authorships,primary_location,referenced_works";
    const get = async (u: string) => {
      const r = await fetch(`${OA}${u}${u.includes("?") ? "&" : "?"}mailto=support@scholarvault.org`, { headers: { Accept: "application/json" }, cf: { cacheTtl: 3600, cacheEverything: true } } as RequestInit).catch(() => null);
      return r?.ok ? ((await r.json()) as { results?: OaWork[] } & OaWork) : null;
    };
    type OaWork = { id: string; title: string | null; publication_year: number | null; cited_by_count: number; authorships?: { author: { display_name: string } }[]; primary_location?: { source?: { display_name?: string } | null } | null; referenced_works?: string[] };
    const short = (id: string) => id.replace("https://openalex.org/", "");
    const mineRes = await get(`/works?filter=author.orcid:${orcid}&sort=cited_by_count:desc&per-page=12&select=${SEL}`);
    if (!mineRes) return c.json({ status: "unavailable" as const });
    const mine = mineRes.results ?? [];
    if (!mine.length) return c.json({ status: "no-works" as const, orcid });
    const want = String(c.req.query("work") ?? "").match(/^W\d+$/)?.[0];
    const center = want ? ((await get(`/works/${want}?select=${SEL}`)) as OaWork | null) : mine[0];
    if (!center) return c.json({ status: "unavailable" as const });
    const refIds = (center.referenced_works ?? []).map(short).slice(0, 40);
    const [refs, citing] = await Promise.all([
      refIds.length ? get(`/works?filter=openalex_id:${refIds.join("|")}&sort=cited_by_count:desc&per-page=8&select=${SEL}`) : Promise.resolve({ results: [] as OaWork[] }),
      get(`/works?filter=cites:${short(center.id)}&sort=cited_by_count:desc&per-page=8&select=${SEL}`),
    ]);
    const mineIds = new Set(mine.map((w) => short(w.id)));
    const authors = (w: OaWork) => {
      const names = (w.authorships ?? []).map((a) => a.author.display_name.split(" ").slice(-1)[0]);
      return names.length > 3 ? `${names.slice(0, 2).join(", ")} et al.` : names.join(", ");
    };
    const paper = (w: OaWork, refsOf: string[]) => ({ id: short(w.id), title: w.title ?? "Untitled", authors: authors(w), year: w.publication_year ?? new Date().getFullYear(), venue: w.primary_location?.source?.display_name ?? "", cites: w.cited_by_count ?? 0, mine: mineIds.has(short(w.id)), refs: refsOf });
    const cid = short(center.id);
    const refList = (refs?.results ?? []).map((w) => paper(w, []));
    const papers = [paper(center, refList.map((r) => r.id)), ...refList, ...(citing?.results ?? []).filter((w) => short(w.id) !== cid).map((w) => paper(w, [cid]))];
    return c.json({ status: "ok" as const, orcid, seed: short(mine[0].id), center: cid, papers, mine: mine.map((w) => ({ id: short(w.id), title: w.title ?? "Untitled", year: w.publication_year, cites: w.cited_by_count })) });
  });

  /**
   * Your works from OpenAlex by the ORCID on your profile, most cited first (up to 200), shaped as Research in numbers'
   * Work: venue, year, kind, citations, DOI, author count and your position. Public data; nothing is stored.
   */
  app.get("/real/researcher/works", async (c: C) => {
    const profile = await db(c).from("user_profiles").select("orcid_id").eq("clerk_id", uid(c)).maybeSingle();
    const orcid = profileOrcid(profile.data?.orcid_id);
    if (!orcid) return c.json({ status: "no-orcid" as const });
    type W = { id: string; title: string | null; publication_year: number | null; cited_by_count: number; doi: string | null; type: string | null; authorships?: { author_position?: string; author: { orcid?: string | null } }[]; primary_location?: { source?: { display_name?: string; type?: string } | null } | null };
    // The same OpenAlex author the figures read (/research/openalex), so the staircase and the h-index agree.
    const au = await fetch(`https://api.openalex.org/authors/orcid:${orcid}?select=id&mailto=support@scholarvault.org`, { headers: { Accept: "application/json" }, cf: { cacheTtl: 3600, cacheEverything: true } } as RequestInit).catch(() => null);
    if (au && au.status === 404) return c.json({ status: "unavailable" as const });
    const authorId = au?.ok ? String(((await au.json()) as { id?: string }).id ?? "").replace("https://openalex.org/", "") : "";
    const filter = authorId ? `author.id:${authorId}` : `author.orcid:${orcid}`;
    const url = `https://api.openalex.org/works?filter=${filter}&sort=cited_by_count:desc&per-page=200&select=id,title,publication_year,cited_by_count,doi,type,authorships,primary_location&mailto=support@scholarvault.org`;
    const r = await fetch(url, { headers: { Accept: "application/json" }, cf: { cacheTtl: 3600, cacheEverything: true } } as RequestInit).catch(() => null);
    if (!r?.ok) return c.json({ status: "unavailable" as const });
    const j = (await r.json()) as { results?: W[]; meta?: { count?: number } };
    const works = (j.results ?? []).map((w) => {
      const n = w.authorships?.length ?? 0;
      const me = w.authorships?.find((a) => (a.author.orcid ?? "").endsWith(orcid) || (authorId && (a.author as { id?: string }).id?.endsWith(authorId)));
      const role = n === 1 ? "single" : me?.author_position === "first" ? "first" : "other";
      const src = w.primary_location?.source;
      const kind = src?.type === "conference" || /proceedings/i.test(w.type ?? "") ? "conference" : "journal";
      return { id: w.id.replace("https://openalex.org/", ""), title: w.title ?? "Untitled", venue: src?.display_name ?? "Venue not listed", year: w.publication_year ?? 0, kind, cites: w.cited_by_count ?? 0, doi: (w.doi ?? "").replace("https://doi.org/", ""), authors: Math.max(1, n), role, jif: 0, via: ["OpenAlex", ...(me ? ["ORCID"] : [])] };
    });
    return c.json({ status: "ok" as const, orcid, total: j.meta?.count ?? works.length, works });
  });

  app.get("/real/researcher/cv", async (c: C) => {
    const r = await db(c).from("dossier_resumes").select("id,document_name,template_id,target_role,profile,sections,ats_score,updated_at,created_at").eq("clerk_id", uid(c)).order("updated_at", { ascending: false });
    if (r.error) return c.json({ error: r.error.message }, 502);
    return c.json({ items: r.data ?? [] });
  });
}
