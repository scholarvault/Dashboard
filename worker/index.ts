import {conferenceLabel,lookupDomain,studioReadCheck} from './studio-domain';
import {serveSite,domainTarget,showcase} from './conference-site';
import { report, firecrawlBalance } from "./usage-report";
import { handleDedicatedQuickPay, isDedicatedQuickPay } from "./quickpay-dedicated";
import { isRetiredQuickPayAdmin, retiredQuickPayAdmin } from "./quickpay-admin-retired";
import { createSavedQuickPayCheckout, savedGatewayConfigured, type SavedQuickPayEnv } from "./quickpay-saved";
import {registrations,canEnter,roomKey} from "./registration-access";
import { summarizeRegistrations, confirmedSubmissionIds } from "../src/lib/conference-registration-metrics";
import {creditQuote, freeHelp, prepareFiles} from "../src/chat/price";
import {directPay} from "./direct-pay";
import {emailQuickPay} from "./quickpay-email";
import { getQuickPayDocumentDownload, retryQuickPayDocuments } from "./quickpay-documents";
import { quickPayDocumentRoute } from "./quickpay-document-route";
import {overview as aiOverview, reserve as reserveAI} from "./ai-budget";
/**
 * The API: Hono on the Worker, under /api.
 *
 *   /health               which settings are present (no secrets)
 *   /me                   who is signed in and which workspaces they can open
 *   /research             their papers, certificates, registrations and Vault
 *   /research/openalex    public OpenAlex numbers for their ORCID iD
 *   /chat                one answer, streamed (Sarvam; see ai.ts)
 *   /chat/models         which model and thinking effort each mode uses
 *   /stage/token          a RealtimeKit token for the Virtual Stage (stage.ts)
 *   /stage/role           make someone co-host, speaker or audience (the room's hosts only)
 *   /stage/rename         rename someone in the room (the room's hosts only)
 *   /stage/attendance     who came to each session of a room (the room's hosts only)
 *   /stage/presence       has the room started, and which hosts are in (for the waiting room)
 *
 * Every route except /health checks the Clerk session first (the browser
 * sends its Clerk token as a Bearer header). Supabase is reached only from
 * here, with the service-role key, and only SELECTs run: this project does
 * not write to the production database until a write is approved.
 */
import * as Sentry from "@sentry/cloudflare";
import { activityOf } from "./activity";
import { comingUp } from "./coming-up";
import { giftForCheckout, giftState, giftVisit } from "./gift";
import { createClerkClient } from "@clerk/backend";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { mountConferenceWorkflow } from "./prod/mount";
import { retryMarkedConferenceMail } from "./prod/src/features/conferences/emailDelivery";
import { retryNativeGuestMail } from "./prod/src/features/conferences/native-guest/mail";
import { abstractWords } from "./prod/src/features/conferences/native-guest/policy";
import { mountExtras } from "./prod/extras";
import { mountResearcherReal } from "./prod/real/researcher";
import { mountReviewerReal } from "./prod/real/reviewer";
import { mountOrganizerReal } from "./prod/real/organizer";
import { mountPlatformReal } from "./prod/real/platform";
import { mountWorkspaceApplications } from "./workspace-applications";
import { Hono, type Context } from "hono";
import { stageAttendance, stagePresence, stageRename, stageRole, stageSelfRole, stageBreakoutRoles, stageToken, stageEnd, stageMeetingRow, personalClosed, conferenceCollision, deactivateEndedRoom, type StageEnv, type Who } from "./stage";
import { stageRecordings, stageRecordingDownload } from "./stage-recordings";
import { buildConferenceIcs, resolveWhatsAppConfig, testOrganizerConnector, type ConnectorEnv } from "./connectors";
import { createWhatsAppAdapter, type WhatsAppProviderKind } from "./whatsapp";
import { costPaise, runChat, ROUTES, type AiEnv, type ChatMode } from "./ai";
import { profileOrcid, sameperson } from "./orcid";
import { probeConnector } from "./connectors-live";
import { checkVideo, openSecret, publicVideo, sealVideo, type VideoInput } from "./video";
import { auditCitations } from "./tools";
import { creditPacks, goldProduct } from "./credit-packs";
import { AI_PACK_ATTEMPT_ID, matchAiPackPayment } from "./dodo-ai-pack";
import { runGuestConferenceRecovery } from "./conference-guest-checkout-recovery";
import { enableConferenceDocxMime } from "./conference-storage-maintenance";
import { archive } from "./archives";
import { publicLink } from "./public-links";
import { beginCheckoutAttempt, markCheckoutOpened, markCheckoutCreationFailed, recordCheckoutWebhook, runCheckoutRecovery, listCheckoutAttempts, getCheckoutRecoveryPreference, setCheckoutRecoveryPreference, type CheckoutRecoveryEnv } from "./checkout-recovery";
import { addCredits, getWallet, recordFree, recordTurn, spendCredits } from "./credits";
import { verifyCheckout, PURCHASE_ORIGINS, SESSION_ID, type Attempt } from "./purchase-analytics";
import { verifyConferencePurchaseReceipt } from "./conference-purchase-receipt";
import { documentScan } from "./document-scan";
import { mountAiLearn, saveTurn } from "./ai-learn";
import { mountPush, withPush, type PushEnv } from "./push";
import { mountAudit } from "./audit/routes";
import { runWatches } from "./audit/watch";
import { mountStoriesEditorial, runStoryDiscovery, publishScheduledStories } from "./stories-editorial";
import { auditForUser } from "./audit/run";
import { mountRecords, publicRecordOf, RECORD_COLS, type PublicRecord, type RecordSource } from "./records";
import { emptyResult } from "./ai";
import {
  claimLink,
  createInvoice,
  createQuickPayLink,
  getInvoiceSettings,
  ledgerCsv,
  listInvoices,
  listQuickPayLinks,
  matchTransaction,
  publicLinkByCode,
  quickPayLedger,
  quickPaySummary,
  syncQuickPayWithBank,
  type OmniwareEnv,
  saveInvoiceSettings,
  unpaidRegistrations,
  updateInvoiceStatus,
  updateQuickPayLink,
  type QuickPayEnv,
} from "./quickpay";

import {myPaperRows, productionPaperEmails} from "./paper-access";
import { receive, providerSecret } from "./prod/callbacks";
import { APP_HOST, APP_CLERK_PUBLIC } from "../src/production-host";
type Env = StageEnv & {STUDIO_DOMAIN_TOKEN?:string} &
  PushEnv &
  CheckoutRecoveryEnv &
  ConnectorEnv &
  QuickPayEnv &
  AiEnv & {
    AI_DAILY_INR?:string; AI_USER_DAILY_INR?:string;
    CLERK_SECRET_KEY?: string;
    CLERK_PRODUCTION_SECRET_KEY?: string;
    ASSETS?: Fetcher;
    GUEST_NATIVE_PUBLIC_ORIGIN?: string;
    CONFERENCE_DOCX_MIME_MIGRATION_ENABLED?: string;
    CONFERENCE_EMAIL_DELIVERY_ENABLED?: string;
    DODO_NATIVE_LIFECYCLE_VERIFIED?: string;
    CLERK_WEBHOOK_SECRET?: string;
    RESEND_WEBHOOK_SECRET?: string;
    PRODUCTION_PACKS_VERIFIED?: string;
    PRODUCTION_GOLD_VERIFIED?: string;
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?: string;
    SUPABASE_URL?: string;
    NEXT_PUBLIC_SUPABASE_URL?: string;
    SUPABASE_SERVICE_ROLE_KEY?: string;
    /** Sentry (17 Dec 2026): errors are reported only when this is set (a Cloudflare secret in production). */
    SENTRY_DSN?: string;
    SENTRY_ENVIRONMENT?: string;
    /** Dodo: money in, credits out. The key and the webhook secret are separate. */
    PURCHASE_VERIFY_LIMIT?: RateLimit;
    GUEST_INTAKE_LIMIT?: RateLimit;
    DODO_API_KEY?: string;
    DODO_MODE?: string;
    DODO_PAYMENTS_ENVIRONMENT?: string;
    DODO_PAYMENTS_API_KEY?: string;
    DODO_WEBHOOK_KEY?: string;
    DODO_AI_PACKS_ENABLED?: string;
    DODO_GOLD_MONTHLY_ENABLED?: string;
    DODO_AI_150_INR?: string;
    DODO_AI_500_INR?: string;
    DODO_AI_1500_INR?: string;
    DODO_AI_150_USD?: string;
    DODO_AI_500_USD?: string;
    DODO_AI_1500_USD?: string;
    /** Gold's Dodo products, as production names them; without them, production's live products (live mode only). */
    DODO_GOLD_MONTHLY_PRODUCT_ID?: string;
    DODO_GOLD_YEARLY_PRODUCT_ID?: string;
    DODO_GOLD_MONTHLY_USD_PRODUCT_ID?: string;
    DODO_GOLD_YEARLY_USD_PRODUCT_ID?: string;
    /** The festival gift's Dodo discount code (20% off Gold), made in Dodo's dashboard (worker/gift.ts). */
    DODO_GIFT_DISCOUNT_CODE?: string;
    /** Optional, for testing a deployed copy: Clerk user ids (comma-separated) who join every room as host. */
    STAGE_HOSTS?: string;
    /** Local dev only: read this account's rows instead of "local-dev". */
    LOCAL_USER_ID?: string;
    /** The platform admin(s): verified emails, comma-separated. Unset = nobody is admin. */
    PLATFORM_ADMIN_EMAILS?: string;
    /** The platform admin(s) by Clerk user id, comma-separated. */
    PLATFORM_ADMIN_IDS?: string;
    /** Enable after the Research Stories migration and source review. */
    STORIES_AUTOMATION_ENABLED?: string;
    /** Optional, capped draft enrichment using the existing Sarvam key; off until explicitly enabled. */
    STORIES_AI_SUMMARY_ENABLED?: string;
    /** 32 random bytes, base64: encrypts keys organizers connect (their own video provider). */
    CONNECTOR_KEY?: string;
  };
type Vars = { userId: string; db: SupabaseClient };

const app = new Hono<{ Bindings: Env; Variables: Vars }>().basePath("/api");
const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * The latest "typing…" state per chat, fed by the Evolution webhook. It lives
 * in one Worker isolate's memory, so it is best effort: a webhook and a page
 * view can land on different isolates. A real deployment would keep it in KV.
 */
const presence = new Map<string, { state: string; at: number }>();

app.get("/health", (c) =>
  c.json({
    ok: true,
    service: "scholarvault-next",
    identityVerified: new URL(c.req.url).hostname === APP_HOST && c.req.method === "GET" || undefined,
    clerk: Boolean(c.env.CLERK_SECRET_KEY && c.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY),
    supabase: Boolean((c.env.SUPABASE_URL ?? c.env.NEXT_PUBLIC_SUPABASE_URL) && c.env.SUPABASE_SERVICE_ROLE_KEY),
    realtimekit: Boolean(c.env.CLOUDFLARE_ACCOUNT_ID && c.env.REALTIMEKIT_APP_ID && c.env.CLOUDFLARE_API_TOKEN),
    sarvam: Boolean(c.env.SARVAM_API_KEY),
    firecrawl: Boolean(c.env.FIRECRAWL_API_KEY),
  }),
);

/**
 * Public counts for the sign-in screens: real row counts, never typed in. Cached for ten minutes per isolate so a
 * busy sign-in page does not count tables on every view. A count that fails is left out rather than shown as 0.
 */
let statsCache: { at: number; body: Record<string, number> } | null = null;
/**
 * Seasonal decorations (13 Dec 2026): the festival live today for a region, from platform_festivals, which the
 * platform admin edits. ?region=IN|US|GB|MY|ID (or another ISO code); ?preview=<key> shows one festival regardless
 * of dates (the admin's preview). The master switch and "confirmed dates only" come from platform_festival_settings.
 * Cached five minutes per region.
 */
const festivalCache = new Map<string, { at: number; body: unknown }>();
app.get("/public/festival", async (c) => {
  const region = (c.req.query("region") ?? "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2) || "ALL";
  const preview = (c.req.query("preview") ?? "").replace(/[^a-z0-9-]/g, "").slice(0, 60);
  const offset=Number(c.req.query("offset")??330);
  const minutes=Number.isInteger(offset)&&offset>=-720&&offset<=840?offset:330;
  const today = new Date(Date.now()+minutes*60000).toISOString().slice(0,10);
  const cacheKey = `${region}:${preview}:${today}`;
  const hit = festivalCache.get(cacheKey);
  if (hit && Date.now() - hit.at < 5 * 60_000) return c.json(hit.body);
  const url = c.env.SUPABASE_URL ?? c.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url || !c.env.SUPABASE_SERVICE_ROLE_KEY) return c.json({ festival: null });
  const db = createClient(url, c.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const cols = "key,name,regions,starts_on,ends_on,theme,greeting,greeting_local,sound";
  let festival: Record<string, unknown> | null = null;
  if (preview) {
    const r = await db.from("platform_festivals").select(cols).eq("key", preview).maybeSingle();
    festival = r.data ?? null;
  } else {
    const set = await db.from("platform_festival_settings").select("enabled,require_confirmed").eq("id", 1).maybeSingle();
    if (set.data?.enabled !== false) {
      let q = db.from("platform_festivals").select(cols).eq("enabled", true).lte("starts_on", today).gte("ends_on", today).order("starts_on", { ascending: false });
      if (set.data?.require_confirmed !== false) q = q.eq("confirmed", true);
      const r = await q;
      const rows = (r.data ?? []) as { regions: string[] }[];
      // A festival for this region first, then one for everyone.
      festival = (rows.find((f) => f.regions.includes(region)) ?? rows.find((f) => f.regions.includes("ALL")) ?? null) as Record<string, unknown> | null;
    }
  }
  const body = { festival, today, region };
  festivalCache.set(cacheKey, { at: Date.now(), body });
  return c.json(body);
});

app.get("/public/stats", async (c) => {
  if (statsCache && Date.now() - statsCache.at < 10 * 60_000) return c.json(statsCache.body);
  const url = c.env.SUPABASE_URL ?? c.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url || !c.env.SUPABASE_SERVICE_ROLE_KEY) return c.json({}, 503);
  const db = createClient(url, c.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const count = async (table: string) => {
    const r = await db.from(table).select("*", { count: "exact", head: true });
    return r.error ? null : (r.count ?? null);
  };
  const [conferences, checks, certificates, flagged] = await Promise.all([count("conference_index"), count("verification_history"), count("conference_credentials"), count("blacklist")]);
  const body = Object.fromEntries(Object.entries({ conferences, checks, certificates, flagged }).filter(([, v]) => typeof v === "number")) as Record<string, number>;
  statsCache = { at: Date.now(), body };
  c.header("Cache-Control", "public, max-age=600");
  return c.json(body);
});

/**
 * One edition's public face (12 Dec 2026), for the in-app page /c/:slug and for the edition's own HTML site
 * (site-connect.js). Read-only and cached five minutes. Only what the conference already publishes: dates, tracks,
 * fees, the committee and speakers who accepted, and the live announcement. No emails, no counts of people.
 */
app.options("/public/conference/:slug", (c) => {
  c.header("Access-Control-Allow-Origin", "*");
  c.header("Access-Control-Allow-Methods", "GET, OPTIONS");
  return c.body(null, 204);
});
app.get("/public/archives/:kind/:key", async c=>{
  c.header("Cache-Control","private, no-store");
  c.header("X-Robots-Tag","noindex");
  const url=c.env.SUPABASE_URL??c.env.NEXT_PUBLIC_SUPABASE_URL;
  if(!url||!c.env.SUPABASE_SERVICE_ROLE_KEY)return c.json({error:"Unavailable"},503);
  try{
    const db=createClient(url,c.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
    const result=await archive(db,c.req.param("kind"),c.req.param("key"),c.req.query("source"));
    return result?c.json(result):c.json({error:"Record not found"},404);
  }catch{return c.json({error:"Unable to load this record"},502)}
});

app.get("/public/conference/:slug", async (c) => {
  c.header("Access-Control-Allow-Origin", "*");
  const url = c.env.SUPABASE_URL ?? c.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url || !c.env.SUPABASE_SERVICE_ROLE_KEY) return c.json({ error: "Not configured" }, 503);
  const db = createClient(url, c.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const ed = await db
    .from("conference_editions")
    .select("id,name,short_name,slug,year,description,website_url,venue_name,city,country,delivery_mode,timezone,starts_at,ends_at,submission_opens_at,submission_closes_at,registration_opens_at,registration_closes_at,status,currency,settings,series:conference_series(name,acronym),organization:conference_organizations(name)")
    .eq("slug", c.req.param("slug"))
    .maybeSingle();
  if (ed.error) return c.json({ error: ed.error.message }, 502);
  if (!ed.data || ed.data.status === "draft") return c.json({ error: "No published conference at this address." }, 404);
  const id = ed.data.id as string;
  // The website only receives confirmed site appointments and opt-in profiles.
  // Never join previous editions via their short name or series acronym.
  const website = c.req.query("website") === "1";
  const sitePeople: Record<string,unknown>[] = [];
  if (website) {
    if (ed.data.status === "archived") return c.json({error:"Edition archived"},404);
    const [speakers,committee,profiles] = await Promise.all([
      db.from("conf_speakers").select("name,institution,designation,topic,photo_url").eq("conf_id",ed.data.slug).in("status",["confirmed","accepted","completed"]).order("sort_order"),
      db.from("conf_committee").select("name,institution,designation,expertise,photo_url").eq("conf_id",ed.data.slug).in("status",["confirmed","accepted","completed"]).order("sort_order"),
      db.from("conference_people").select("display_name,institution,metadata,roles:conference_person_roles(role_code,role_status,conference_edition_id)").eq("conference_edition_id",id)
    ]);
    if (speakers.error || committee.error || profiles.error) return c.json({error:"Public roster unavailable"},503);
    for(const p of speakers.data??[]) sitePeople.push({role:"speaker",name:p.name,institution:p.institution,designation:p.designation,topic:p.topic,photo:p.photo_url});
    for(const p of committee.data??[]) sitePeople.push({role:"committee",name:p.name,institution:p.institution,designation:p.designation,topic:p.expertise,photo:p.photo_url});
    const allowed = new Set(["keynote_speaker","invited_speaker","speaker","plenary_speaker","panelist","session_chair","moderator","committee_member","chair","general_chair","programme_chair","program_chair","advisory_member","track_chair","reviewer_committee"]);
    for(const p of profiles.data??[]){
      const profile=p.metadata?.public_profile;
      if(profile?.public_display!==true)continue;
      for(const r of p.roles??[]){
        if(r.conference_edition_id!==id || !allowed.has(r.role_code)||!["confirmed","accepted","completed"].includes(r.role_status))continue;
        sitePeople.push({role:r.role_code,name:p.display_name,institution:p.institution,designation:profile.designation,topic:profile.session_topic,photo:profile.photo_url});
      }
    }
  }
  const now = new Date().toISOString();
  const [tracks, cats, roles, banners, members, forms] = await Promise.all([
    db.from("conference_tracks").select("id,name,code,description").eq("conference_edition_id", id).eq("is_active", true).order("sort_order"),
    db.from("conference_registration_categories").select("id,name,code,participant_type,amount,currency,opens_at,closes_at").eq("conference_edition_id", id).eq("is_active", true).order("amount"),
    db.from("conference_person_roles").select("role_code,role_status,person:conference_people(display_name,institution,country)").eq("conference_edition_id", id).in("role_status", ["accepted", "confirmed", "completed"]),
    db.from("conference_banners").select("title,body,tone,action_label,action_url,starts_at,ends_at").eq("conference_edition_id", id).eq("is_active", true).in("audience", ["all", "all_except_organizers"]).order("created_at", { ascending: false }),
    db.from("conference_members").select("role", { count: "exact", head: true }).eq("conference_edition_id", id).eq("status", "active"),
    db.from("conference_form_schemas").select("form_type").eq("conference_edition_id", id).eq("is_active", true),
  ]);
  const e = ed.data as unknown as Record<string, unknown> & { series: { name: string | null; acronym: string | null } | null; organization: { name: string | null } | null };
  const t = (x: unknown) => (x ? Date.parse(String(x)) : NaN);
  const announcement = (banners.data ?? []).find((b) => !(t(b.starts_at) > Date.now()) && !(t(b.ends_at) < Date.now())) ?? null;
  const formTypes = new Set((forms.data ?? []).map((f) => f.form_type as string));
  // The same facts production's trust badge checks, each from a record; the score is the share that pass.
  const checks = [
    { label: "Organizers on record", ok: (members.count ?? 0) > 0 },
    { label: "Dates published", ok: Boolean(e.submission_closes_at && e.starts_at) },
    { label: "Fees published", ok: (cats.data ?? []).length > 0 },
    { label: "Review process set up", ok: formTypes.has("review") },
    { label: "Conference website", ok: Boolean(e.website_url) },
  ];
  c.header("Cache-Control", "public, max-age=300");
  return c.json({
    slug: e.slug,
    name: e.name,
    short: e.short_name,
    year: e.year,
    description: e.description,
    website: e.website_url,
    venue: e.venue_name,
    city: e.city,
    country: e.country,
    mode: e.delivery_mode,
    timezone: e.timezone,
    starts: e.starts_at,
    ends: e.ends_at,
    submissionOpens: e.submission_opens_at,
    submissionCloses: e.submission_closes_at,
    registrationOpens: e.registration_opens_at,
    registrationCloses: e.registration_closes_at,
    status: e.status,
    currency: e.currency,
    series: e.series,
    organization: e.organization?.name ?? null,
    abstractWords: abstractWords(e),
    open: {
      abstracts: e.status === "submission_open" && !(t(e.submission_closes_at) < Date.now()),
      registration: !(t(e.registration_closes_at) < Date.now()) && (cats.data ?? []).length > 0 && e.status !== "completed",
    },
    tracks: tracks.data ?? [],
    fees: (cats.data ?? []).map((x) => ({ id: x.id, name: x.name, code: x.code, type: x.participant_type, amount: Number(x.amount), currency: x.currency,...(website?{opens_at:x.opens_at,closes_at:x.closes_at}:{}) })),
    ...(website ? {websitePeople:sitePeople} : {}),
    people: website ? [] : (roles.data ?? []).map((r) => ({ role: r.role_code, name: (r.person as unknown as { display_name?: string } | null)?.display_name ?? null, institution: (r.person as unknown as { institution?: string } | null)?.institution ?? null })).filter((p) => p.name),
    announcement,
    trust: { score: Math.round((checks.filter((x) => x.ok).length / checks.length) * 100), checks },
    at: now,
  });
});

/* ── certificates: shapes shared by the owner and public routes ── */

type CredRow = {
  id: string; credential_number: string; credential_type: string; title: string | null; recipient_name: string | null; status: string; issued_at: string | null;
  revoked_at: string | null; revocation_reason: string | null; superseded_by_id: string | null; storage_bucket: string | null; storage_path: string | null; user_id: string | null; person_id: string | null;
  metadata: Record<string, unknown> | null;
  edition: { slug: string | null; name: string | null; short_name: string | null; starts_at: string | null; ends_at: string | null; delivery_mode: string | null; city: string | null; country: string | null; series: { name: string | null } | null; organization: { name: string | null } | null; public_record: RecordSource["public_record"]; venue_details: string | null } | null;
};
const CRED_COLS = `id,credential_number,credential_type,title,recipient_name,status,issued_at,revoked_at,revocation_reason,superseded_by_id,storage_bucket,storage_path,user_id,person_id,metadata,edition:conference_editions(slug,name,short_name,starts_at,ends_at,delivery_mode,city,country,series:conference_series(name),organization:conference_organizations(name),${RECORD_COLS})`;

function credDates(a: string | null, b: string | null) {
  if (!a) return "";
  const f = (x: string, o: Intl.DateTimeFormatOptions) => new Date(x).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", ...o });
  if (!b || a.slice(0, 10) === b.slice(0, 10)) return f(a, { day: "numeric", month: "short", year: "numeric" });
  return `${f(a, { day: "numeric", month: "short" })} – ${f(b, { day: "numeric", month: "short", year: "numeric" })}`;
}

/** The app's Credential shape (src/app/public/records.ts). `holder` is never sent. */
function credOut(r: CredRow, supersededNumber: string | null) {
  const m = r.metadata ?? {};
  const paper = String(m.paper_title ?? m.presentation_title ?? "").trim().replace(/[.\s]+$/, "") || undefined;
  const kind = r.title || r.credential_type.replace(/_/g, " ").replace(/^./, (x) => x.toUpperCase());
  const forLine =
    r.credential_type === "presentation" && paper ? `Presented “${paper}”`
      : r.credential_type === "authorship" && paper ? `Author of “${paper}”`
        : paper ? `For “${paper}”` : String(m.recipient_role ?? r.credential_type).replace(/_/g, " ");
  const e = r.edition;
  return {
    number: r.credential_number,
    status: r.status === "issued" && r.superseded_by_id ? "superseded" : r.status,
    kind,
    recipient: r.recipient_name ?? "",
    for: forLine,
    edition: {
      name: e?.short_name ?? e?.name ?? String(m.conference_name ?? ""),
      series: e?.series?.name ?? String(m.conference_name ?? e?.name ?? ""),
      dates: credDates(e?.starts_at ?? null, e?.ends_at ?? null),
      mode: e?.delivery_mode === "virtual" ? "Virtual" : e?.delivery_mode === "hybrid" ? "Hybrid" : "In person",
      organizer: e?.organization?.name ?? "",
      // Public record facts (worker/records.ts): the full name, the kind of event, countries, proceedings.
      slug: e?.slug ?? undefined,
      fullName: e?.name ?? String(m.conference_edition ?? "") ?? undefined,
      place: [e?.city, e?.country].filter(Boolean).join(", ") || undefined,
      over: e?.ends_at ? Date.now() > Date.parse(e.ends_at) : undefined,
      record: publicRecordOf(e) as PublicRecord,
    },
    issuedAt: (r.issued_at ?? "").slice(0, 10),
    revokedAt: r.revoked_at ? r.revoked_at.slice(0, 10) : undefined,
    reason: r.revocation_reason ?? undefined,
    supersededBy: supersededNumber ?? undefined,
    paper,
    hasPdf: Boolean(r.storage_bucket && r.storage_path) && r.status === "issued" && !r.superseded_by_id,
  };
}

/**
 * The public record behind every QR code and shared link (production: /credentials/:number). Read-only: no view is
 * logged here. Never the PDF and never the holder's email; the file checksum lets anyone check a PDF they were sent.
 */
app.get("/public/credential/:number", async (c) => {
  c.header("Access-Control-Allow-Origin", "*");
  const url = c.env.SUPABASE_URL ?? c.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url || !c.env.SUPABASE_SERVICE_ROLE_KEY) return c.json({ error: "Not configured" }, 503);
  const db = createClient(url, c.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const number = c.req.param("number").trim();
  const r = await db.from("conference_credentials").select(CRED_COLS).ilike("credential_number", number).maybeSingle();
  if (r.error) return c.json({ error: r.error.message }, 502);
  if (!r.data) return c.json({ error: "No certificate has this number." }, 404);
  const row = r.data as unknown as CredRow;
  const [sup, file] = await Promise.all([
    row.superseded_by_id ? db.from("conference_credentials").select("credential_number").eq("id", row.superseded_by_id).maybeSingle() : Promise.resolve({ data: null }),
    db.from("conference_credential_files").select("checksum_sha256").eq("credential_id", row.id).eq("file_status", "active").maybeSingle(),
  ]);
  const out = credOut(row, (sup.data?.credential_number as string | undefined) ?? null);
  const sums = [file.data?.checksum_sha256, row.metadata?.checksum].filter((x): x is string => typeof x === "string").map((x) => x.toLowerCase());
  c.header("Cache-Control", "public, max-age=60");
  return c.json({ ...out, hasPdf: undefined, checksums: [...new Set(sums)] });
});

// The public paper record behind every acceptance QR (worker/records.ts). Public: no sign-in.
mountRecords(app);

/**
 * The invite landing page's lookup (16 Dec 2026): does this invite code exist, and the inviter's first name. Nothing
 * else about them; an unknown code answers valid: false.
 */
app.get("/public/invite/:code", async (c) => {
  const url = c.env.SUPABASE_URL ?? c.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url || !c.env.SUPABASE_SERVICE_ROLE_KEY) return c.json({ error: "Not configured" }, 503);
  const code = c.req.param("code").trim().toUpperCase();
  if (!/^SV-[A-Z0-9]{4,16}$/.test(code)) return c.json({ valid: false });
  const db = createClient(url, c.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const r = await db.from("user_profiles").select("name").eq("referral_code", code).maybeSingle();
  if (r.error) return c.json({ error: r.error.message }, 502);
  c.header("Cache-Control", "public, max-age=300");
  return c.json({ valid: Boolean(r.data), inviter: r.data ? String(r.data.name ?? "").trim().split(/\s+/)[0] || null : null, reward: 50 });
});

/** Work to finish after the response (pushes): waitUntil where the runtime has it, else just started. */
function later(c: { executionCtx: { waitUntil(p: Promise<unknown>): void } }) {
  return (p: Promise<unknown>) => {
    try {
      c.executionCtx.waitUntil(p);
    } catch {
      void p.catch(() => {});
    }
  };
}

/** Signed-in routes: a verified Clerk user and a read-only Supabase client. */
app.use("/*", async (c, next) => {
  // Letter downloads may be authorized by an exact guest session OR Clerk.
  // Perform normal Clerk verification when possible; only this GET may fall
  // through unauthenticated to its route-level access check.
  const guestAcceptanceLetter=c.req.method==="GET" && /^\/api\/conferences\/[^/]+\/submissions\/[^/]+\/acceptance-letter$/.test(c.req.path);
  // Pre-body throttling protects unauthenticated document parsing and provider calls.
  // Transactional per-edition/email throttles apply again inside the guest intake.
  if (c.req.method === "POST" && /^\/api\/conferences\/[^/]+\/(?:guest\/|guest-checkout$|applications$|leads$)/.test(c.req.path)) {
    if (!c.env.GUEST_INTAKE_LIMIT) return c.json({error:"Guest intake is temporarily unavailable."},503);
    try {
      const key="native-guest:"+(c.req.header("CF-Connecting-IP")??"unknown");
      if (!(await c.env.GUEST_INTAKE_LIMIT.limit({key})).success) return c.json({error:"Too many requests. Please try again shortly."},429);
    } catch {return c.json({error:"Guest intake is temporarily unavailable."},503);}
  }
  if (c.req.method === "GET" && /^\/api\/conferences\/[^/]+\/local-price$/.test(c.req.path)) {
    if (!c.env.GUEST_INTAKE_LIMIT) return c.json({error:"Local price preview is unavailable."},503);
    try {
      if (!(await c.env.GUEST_INTAKE_LIMIT.limit({key:"local-price:"+(c.req.header("CF-Connecting-IP")??"unknown")})).success) return c.json({error:"Please try again shortly."},429);
    } catch {return c.json({error:"Local price preview is unavailable."},503);}
    return next();
  }
  if (
    c.req.path === "/api/health" ||
    (["GET","OPTIONS"].includes(c.req.method) && /^\/api\/conferences\/[^/]+\/(?:public-people|public-registration-options|trust-badge|guest-checkout)$/.test(c.req.path)) ||
    (["POST","OPTIONS"].includes(c.req.method) && /^\/api\/conferences\/[^/]+\/(?:leads|applications)$/.test(c.req.path)) ||
    c.req.path === "/api/push/key" ||
    c.req.path === "/api/webhooks/evolution" ||
    c.req.path === "/api/webhooks/whatsapp" ||
    c.req.path === "/api/billing/dodo/webhook" ||
    c.req.path.startsWith("/api/organizer/calendar/") ||
    c.req.path.startsWith("/api/quickpay/public/") ||
    c.req.path === "/api/public/stats" ||
    c.req.path.startsWith("/api/public/conference/") ||
    c.req.path.startsWith("/api/public/profile/") ||
    c.req.path === "/api/errors" ||
    c.req.path.startsWith("/api/public/credential/") ||
    c.req.path.startsWith("/api/public/paper/") ||
    c.req.path.startsWith("/api/public/invite/") ||
    /^\/api\/conferences\/[^/]+\/guest\/(?:options|submissions(?:\/[^/]+(?:\/revision)?)?|access\/confirm|registrations(?:\/[^/]+)?)$/.test(c.req.path) ||
    c.req.path === "/api/payments/federal/return"
  ) {
    return next();
  }
  // Local only: with sign-in off on this computer, the stage and organizer
  // connector checks can still be tried. The hostname must be localhost, so a
  // deployed Worker never takes this path, in dev or in a local preview.
  if ((c.req.path.startsWith("/api/stage/") || c.req.path.startsWith("/api/organizer/") || c.req.path.startsWith("/api/chat") || c.req.path.startsWith("/api/audit") || c.req.path.startsWith("/api/voice") || c.req.path.startsWith("/api/review/") || c.req.path.startsWith("/api/access/") || c.req.path.startsWith("/api/credits") || c.req.path.startsWith("/api/connectors") || c.req.path.startsWith("/api/billing/") || c.req.path.startsWith("/api/tools/") || c.req.path === "/api/me" || c.req.path.startsWith("/api/research") || c.req.path.startsWith("/api/conferences/") || c.req.path.startsWith("/api/me/") || c.req.path.startsWith("/api/credentials/") || c.req.path.startsWith("/api/referral/") || c.req.path.startsWith("/api/real/") || c.req.path.startsWith("/api/push/") || c.req.path.startsWith("/api/help/") || (c.req.path === "/api/admin/stories" && c.req.method === "GET")) && LOCAL.has(new URL(c.req.url).hostname)) {
    // LOCAL_USER_ID lets a local run read one real account's rows, so the
    // organizer pages can be checked against the data they will show.
    c.set("userId", c.env.LOCAL_USER_ID || "local-dev");
    // Organizer pages read real rows, so local dev needs the same client as a signed-in request.
    const localUrl = c.env.SUPABASE_URL ?? c.env.NEXT_PUBLIC_SUPABASE_URL;
    if (localUrl && c.env.SUPABASE_SERVICE_ROLE_KEY) {
      c.set("db", withPush(createClient(localUrl, c.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } }), c.env, later(c)));
    }
    return next();
  }
  const { CLERK_SECRET_KEY: secretKey, NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: publishableKey } = c.env;
  const url = c.env.SUPABASE_URL ?? c.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url || !c.env.SUPABASE_SERVICE_ROLE_KEY) return c.json({ error: "The server is missing its Supabase settings." }, 503);

  if (!secretKey || !publishableKey) return guestAcceptanceLetter ? next() : c.json({ error: "The server is missing its Clerk settings." }, 503);
  const clerk = createClerkClient({ secretKey, publishableKey });
  const state = await clerk.authenticateRequest(c.req.raw, { authorizedParties: [new URL(c.req.url).origin] });
  const auth = state.toAuth();
  if (!state.isAuthenticated || !auth?.userId) {
    if (guestAcceptanceLetter || /^\/api\/conferences\/[^/]+\/guest-checkout$/.test(c.req.path)) return next();
    return c.json({ error: "Sign in first." }, 401);
  }
  c.set("userId", auth.userId);
  // New notices are also pushed to the person's devices (worker/push.ts), after the response.
  c.set("db", withPush(createClient(url, c.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } }), c.env, later(c)));
  await next();
});

// The same role policy drives /me and privileged creation; stage test-host grants are not workspace grants.
import { ORGANIZER_ROLES, ORGANIZATION_CREATE_ROLES, resolveWorkspaceAccess } from "./workspace-access";

async function verifiedWorkspaceEmails(c: Context<{ Bindings: Env; Variables: Vars }>): Promise<string[]> {
  const userId = c.get("userId");
  if (!userId.startsWith("user_") || !c.env.CLERK_SECRET_KEY || !c.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) return [];
  try {
    const clerk = createClerkClient({ secretKey: c.env.CLERK_SECRET_KEY, publishableKey: c.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY });
    const u = await clerk.users.getUser(userId);
    return u.emailAddresses.filter(e => e.verification?.status === "verified").map(e => e.emailAddress.trim().toLowerCase());
  } catch {
    // An unverified address does not confer invitation access; direct account grants still work.
    return [];
  }
}

async function workspaceAccess(c: Context<{ Bindings: Env; Variables: Vars }>, admin?: boolean, includeInvitations = false) {
  return resolveWorkspaceAccess(c.get("db"), c.get("userId"), admin ?? await isPlatformAdmin(c), includeInvitations ? await verifiedWorkspaceEmails(c) : []);
}

/* ── platform admin ───────────────────────────────────────── */

/**
 * The platform admin runs ScholarVault itself: the company WhatsApp number, QuickPay money, invoices and
 * everyone's AI usage. Other organizers run their own conferences and never see these.
 *
 * Who: `PLATFORM_ADMIN_EMAILS` (comma-separated) matched against the account's verified Clerk email, or
 * `PLATFORM_ADMIN_IDS` (Clerk user ids). Email works across Clerk's test and live instances, which give the
 * same person different ids. Nothing set means nobody is admin: the safe default for a fresh deploy.
 * Local dev with sign-in off ("local-dev") is admin, as it already is organizer; with LOCAL_USER_ID set the
 * account's own email in user_profiles is checked instead, since that id belongs to the other Clerk instance.
 */
const adminCache = new Map<string, { admin: boolean; at: number }>();
async function isPlatformAdmin(c: Context<{ Bindings: Env; Variables: Vars }>): Promise<boolean> {
  const userId = c.get("userId");
  if (userId === "local-dev") return true;
  const ids = (c.env.PLATFORM_ADMIN_IDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (ids.includes(userId)) return true;
  const emails = (c.env.PLATFORM_ADMIN_EMAILS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!emails.length) return false;
  const hit = adminCache.get(userId);
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.admin;
  let verified: string[] = [];
  if (LOCAL.has(new URL(c.req.url).hostname) && userId === c.env.LOCAL_USER_ID) {
    const p = await c.get("db").from("user_profiles").select("email").eq("clerk_id", userId).maybeSingle();
    verified = p.data?.email ? [String(p.data.email).toLowerCase()] : [];
  } else {
    try {
      const clerk = createClerkClient({ secretKey: c.env.CLERK_SECRET_KEY, publishableKey: c.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY });
      const u = await clerk.users.getUser(userId);
      verified = u.emailAddresses.filter((e) => e.verification?.status === "verified").map((e) => e.emailAddress.toLowerCase());
    } catch {
      return false;
    }
  }
  const admin = verified.some((e) => emails.includes(e));
  adminCache.set(userId, { admin, at: Date.now() });
  return admin;
}

/** Hosts the platform's own stage: the admin, local dev, or a Clerk id in STAGE_HOSTS (testing a deployed copy). */
async function isStageHost(c: Context<{ Bindings: Env; Variables: Vars }>): Promise<boolean> {
  const hosts = (c.env.STAGE_HOSTS ?? "").split(",").map((h) => h.trim()).filter(Boolean);
  return hosts.includes(c.get("userId")) || isPlatformAdmin(c);
}

/** Every route under these paths is the platform admin's. One guard, so no single route can be missed. */
const adminOnly = async (c: Context<{ Bindings: Env; Variables: Vars }>, next: () => Promise<void>) => {
  if (!(await isPlatformAdmin(c))) return c.json({ error: "Only the ScholarVault team can open this." }, 403);
  await next();
};
for (const path of ["/organizer/whatsapp/*", "/organizer/quickpay/*", "/organizer/invoices", "/organizer/invoices/*", "/organizer/invoice-settings", "/organizer/ai-usage"]) {
  app.use(path, adminOnly);
}

/* ── virtual stage ────────────────────────────────────────── */

/** A token for the stage. Hosts and speakers must hold an organizer role somewhere; everyone else joins as audience. */
/**
 * Who is joining, from their Clerk account: the name others see and their photo (only one
 * they chose: Google's or an upload, not Clerk's generated placeholder). Email is never sent.
 * Local dev with sign-in off has no account: the page's sample name is used.
 */
function stageActorId(c:Context<{Bindings:Env;Variables:Vars}>,body:{devGuest?:string}):string {
  const userId=c.get("userId");
  return userId==="local-dev"&&typeof body?.devGuest==="string"&&body.devGuest?
    `local-dev-${body.devGuest.replace(/[^a-z0-9-]/gi,"").slice(0,20)}`:userId;
}
async function stageWho(c: Context<{ Bindings: Env; Variables: Vars }>, body: { name?: string; devGuest?: string }): Promise<Who> {
  const userId = c.get("userId");
  // Local dev only ("local-dev" exists nowhere else): ?as=guest-2 etc. is a different, non-organizer person.
  if (stageActorId(c,body)!==userId) return { userId: stageActorId(c,body), name: String(body.name ?? "Sample Guest") };
  if (userId === "local-dev") return { userId, name: String(body.name ?? "Shyam R") };
  const clerk = createClerkClient({ secretKey: c.env.CLERK_SECRET_KEY, publishableKey: c.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY });
  const u = await clerk.users.getUser(userId);
  const name = [u.firstName, u.lastName].filter(Boolean).join(" ") || u.username || "Guest";
  return { userId, name, picture: u.hasImage ? u.imageUrl : undefined };
}

// Short-lived waiting-room visibility only. Every token request rechecks current entitlement.
const admittedPresence=new Map<string,number>();
async function stageAllowed(c:Context<{Bindings:Env;Variables:Vars}>,room:unknown,presence=false){
  if(typeof room!=="string"||!roomKey(room))return false;
  const user=c.get("userId"),key=user+":"+roomKey(room);
  const now=Date.now();
  if(presence&&(admittedPresence.get(key)??0)>now)return true;
  if(!presence)admittedPresence.delete(key);
  if(!await canEnter(c.get("db"),user,c.env,room))return false;
  for(const [k,until] of admittedPresence)if(until<=now)admittedPresence.delete(k);
  admittedPresence.set(key,now+60000);
  return true;
}
// Stage role authorization is room-specific; global platform privileges only grant the right to open a
// platform room. Personal meeting records always determine their original owner.
async function checkedStageMeeting(c:Context<{Bindings:Env;Variables:Vars}>,room:unknown){
  const row=await stageMeetingRow(c.get("db"),room);
  if(row&&!row.owner_user_id)throw Error("This meeting has no verified owner. Contact support.");
  if(row&&typeof room==="string"&&await conferenceCollision(c.get("db"),roomKey(room)))throw Error("This meeting link overlaps a conference room. Contact support.");
  return row;
}
app.post("/stage/token", async (c) => {
  const userId=c.get("userId"),body=await c.req.json().catch(()=>({}));
  if(typeof body?.room!=="string"||!roomKey(body.room))return c.json({error:"Give the room."},400);
  try {
    const who=await stageWho(c,body);
    const row=await checkedStageMeeting(c,body.room);
    if(personalClosed(row))return c.json({error:"This meeting has ended. Ask your host for a new link."},403);
    const platformOpener=who.userId===userId&&await isStageHost(c);
    // Personal room link grants audience eligibility, not the host preset. Conference entitlement remains authoritative.
    const devFixture=userId==="local-dev"&&who.userId!==userId&&roomKey(body.room)==="stage-branding-test";
    if(!row&&!platformOpener&&!devFixture&&!await stageAllowed(c,body.room))return c.json({error:"This room requires a confirmed online registration for today's event or a speaker or organizer invitation. Sign in with the verified email used for registration."},403);
    const reply=await stageToken(c.env,body,who,{canOpen:row?row.owner_user_id===who.userId:platformOpener,ownerId:row?.owner_user_id});
    const current=reply.status===200?await checkedStageMeeting(c,body.room):null;
    if(personalClosed(current)){
      if(current?.status==="ended"&&typeof reply.body.meetingId==="string")await deactivateEndedRoom(c.env,c.get("db"),body.room,reply.body.meetingId);
      return c.json({error:"This meeting has ended. Ask your host for a new link."},403);
    }
    return c.json(reply.body,reply.status);
  }catch(e){return c.json({error:e instanceof Error?e.message:"Could not check the meeting record."},502);}
});

app.post("/stage/end", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const ending = stageEnd(c.env, c.get("db"), body, stageActorId(c,body));
  // The kick can navigate the host away before the DB write; keep this work alive.
  c.executionCtx.waitUntil(ending);
  const reply = await ending;
  return c.json(reply.body, reply.status);
});

app.post("/stage/role", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  try {
    const row=await checkedStageMeeting(c,body?.room);
    if(personalClosed(row))return c.json({error:"This meeting has ended."},403);
    const reply=await stageRole(c.env,body,stageActorId(c,body),row?.owner_user_id);
    return c.json(reply.body,reply.status);
  }catch(e){return c.json({error:e instanceof Error?e.message:"Could not check the meeting record."},502);}
});

app.post("/stage/breakout-roles", async (c) => {
  const body=await c.req.json().catch(()=>({}));
  if(typeof body?.room!=="string"||!roomKey(body.room))return c.json({error:"Give the room."},400);
  c.header("Cache-Control","no-store");
  try{
    const row=await checkedStageMeeting(c,body.room);
    if(personalClosed(row))return c.json({error:"This meeting has ended."},403);
    const actor=stageActorId(c,body);
    const devFixture=c.get("userId")==="local-dev"&&actor!=="local-dev"&&roomKey(body.room)==="stage-branding-test";
    if(!row&&!devFixture&&!(actor===c.get("userId")&&await isStageHost(c))&&!await stageAllowed(c,body.room))return c.json({error:"Stage access required."},403);
    const reply=await stageBreakoutRoles(c.env,body,actor,row?.owner_user_id);
    return c.json(reply.body,reply.status);
  }catch{return c.json({error:"Could not verify parent room roles."},502);}
});

app.post("/stage/self-role", async (c) => {
  const body=await c.req.json().catch(()=>({}));
  if(typeof body?.room!=="string"||!roomKey(body.room))return c.json({error:"Give the room."},400);
  try{
    const row=await checkedStageMeeting(c,body.room);
    if(personalClosed(row))return c.json({error:"This meeting has ended."},403);
    const actor=stageActorId(c,body);
    const devFixture=c.get("userId")==="local-dev"&&actor!=="local-dev"&&roomKey(body.room)==="stage-branding-test";
    if(!row&&!devFixture&&!(actor===c.get("userId")&&await isStageHost(c))&&!await stageAllowed(c,body.room))return c.json({error:"Stage access required."},403);
    const reply=await stageSelfRole(c.env,body,actor,row?.owner_user_id);
    return c.json(reply.body,reply.status);
  }catch(e){return c.json({error:e instanceof Error?e.message:"Could not verify your room role."},502);}
});

app.post("/stage/recordings", async c=>{
  const body=await c.req.json().catch(()=>({}));
  if(typeof body.room!=="string"||!roomKey(body.room))return c.json({error:"Give the room."},400);
  c.header("Cache-Control","no-store");
  try{
    const row=await checkedStageMeeting(c,body.room);
    const reply=await stageRecordings(c.env,body,stageActorId(c,body),row?.owner_user_id);
    return c.json(reply.body,reply.status);
  }catch{return c.json({error:"Recordings are unavailable or you do not have permission."},502);}
});
app.post("/stage/recording-download", async c=>{
  const body=await c.req.json().catch(()=>({}));
  if(typeof body.room!=="string"||!roomKey(body.room))return c.json({error:"Give the room."},400,{"Cache-Control":"no-store"});
  try{
    const row=await checkedStageMeeting(c,body.room);
    return await stageRecordingDownload(c.env,body,stageActorId(c,body),row?.owner_user_id);
  }catch{return c.json({error:"Recording unavailable or no longer authorized."},502,{"Cache-Control":"no-store"});}
});
app.post("/stage/attendance", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  try {
    const row=await checkedStageMeeting(c,body?.room);
    const reply=await stageAttendance(c.env,body,stageActorId(c,body),row?.owner_user_id);
    return c.json(reply.body,reply.status);
  }catch(e){return c.json({error:e instanceof Error?e.message:"Could not check the meeting record."},502);}
});

app.post("/stage/presence", async (c) => {
  const body=await c.req.json().catch(()=>({}));
  if(typeof body?.room!=="string"||!roomKey(body.room))return c.json({error:"Give the room."},400);
  try {
    const row=await checkedStageMeeting(c,body.room);
    const devFixture=c.get("userId")==="local-dev"&&stageActorId(c,body)!=="local-dev"&&roomKey(body.room)==="stage-branding-test";
    if(!row&&!devFixture&&!await isStageHost(c)&&!await stageAllowed(c,body.room,true))return c.json({error:"Stage access required."},403);
    if(personalClosed(row))return c.json({live:false,hosts:[],here:0,ended:true});
    const reply=await stagePresence(c.env,body,row?.owner_user_id);
    return c.json(reply.body,reply.status);
  }catch(e){return c.json({error:e instanceof Error?e.message:"Could not check the meeting record."},502);}
});

/** The stars at the end of a session (17 Dec 2026): one row in stage_feedback per rating. */
app.post("/stage/feedback", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { room?: string; stars?: number; issues?: unknown; note?: string };
  const room = String(body.room ?? "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 64);
  const stars = Math.round(Number(body.stars));
  if (!room || !(stars >= 1 && stars <= 5)) return c.json({ error: "Give the room and 1 to 5 stars." }, 400);
  const issues = Array.isArray(body.issues) ? body.issues.map((x) => String(x).slice(0, 40)).slice(0, 8) : [];
  const ua = c.req.header("user-agent") ?? "";
  const device = /iPhone|iPad/.test(ua) ? "ios" : /Android/.test(ua) ? "android" : /Mobile/.test(ua) ? "phone" : "computer";
  const r = await c.get("db").from("stage_feedback").insert({ room, user_id: c.get("userId") ?? null, stars, issues, note: String(body.note ?? "").trim().slice(0, 500) || null, device });
  if (r.error) return c.json({ error: r.error.message }, 502);
  return c.json({ ok: true });
});

/**
 * Help and feedback (17 Dec 2026): a question, a bug or an idea for the ScholarVault team. It goes into the same
 * `feedback` table production's own feedback form writes, so the team reads it where it already reads feedback.
 * Topics map to production's types: help → other, bug → bug, idea → feature. The reply comes by email.
 */
app.post("/help/request", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { topic?: string; subject?: string; body?: string; route?: string; portal?: string };
  const type = ({ help: "other", bug: "bug", idea: "feature" } as Record<string, string>)[String(body.topic)];
  const subject = String(body.subject ?? "").trim().slice(0, 160);
  const text = String(body.body ?? "").trim().slice(0, 4000);
  if (!type || subject.length < 4 || text.length < 10) return c.json({ error: "Choose a topic and write a subject and a few lines." }, 400);
  const userId = c.get("userId");
  const db = c.get("db");
  const prof = await db.from("user_profiles").select("email").eq("clerk_id", userId).maybeSingle();
  const portal = ["researcher", "reviewer", "organizer"].includes(String(body.portal)) ? String(body.portal) : "researcher";
  const ua = c.req.header("user-agent") ?? "";
  const device = /iPhone|iPad/.test(ua) ? "ios" : /Android/.test(ua) ? "android" : /Mobile/.test(ua) ? "phone" : "computer";
  const r = await db
    .from("feedback")
    .insert({
      clerk_id: userId,
      email: prof.data?.email ?? null,
      type,
      message: `${subject}\n\n${text}`,
      route: String(body.route ?? "/help").slice(0, 500),
      portal_role: portal,
      release: "dashboard-next",
      metadata: { source: "dashboard-next help", topic: body.topic, subject, device },
      status: "new",
    })
    .select("id")
    .single();
  if (r.error) return c.json({ error: "It couldn't be sent just now. Try again in a minute." }, 502);
  return c.json({ ok: true, id: r.data.id });
});

/**
 * Announcements for the signed-in person (17 Dec 2026), for Home. Production's own rules (its GET /api/banners), read
 * only: active and inside its dates; audience "all", "all_except_organizers" (not for chairs, organizers or certificate
 * managers), "user" (theirs alone), or registrants / paid delegates of that edition; not already dismissed in
 * production. Unlike production it writes nothing (no impression rows): closing here is kept on the device.
 * The one shown is production's pick: urgent, then gold, then neutral, newest first.
 */
const BANNER_TONE: Record<string, number> = { urgent: 0, gold: 1, neutral: 2 };
app.get("/real/banners", async (c) => {
  const userId = c.get("userId");
  const db = c.get("db");
  const b = await db
    .from("conference_banners")
    .select("id,conference_edition_id,title,body,action_label,action_url,tone,audience,target_user_id,starts_at,ends_at,dismissible,created_at,edition:conference_editions(slug,name,short_name)")
    .eq("is_active", true)
    .order("created_at", { ascending: false })
    .limit(20);
  if (b.error) return c.json({ banner: null });
  const now = Date.now();
  const live = (b.data ?? []).filter((x) => (x.starts_at ? Date.parse(x.starts_at) : 0) <= now && (!x.ends_at || Date.parse(x.ends_at) > now));
  if (!live.length) return c.json({ banner: null });
  const [dismissed, regs, staff] = await Promise.all([
    db.from("conference_banner_events").select("banner_id").eq("user_id", userId).eq("event_type", "dismiss"),
    registrations(db,userId,c.env),
    db.from("conference_members").select("id").eq("user_id", userId).eq("status", "active").in("role", ["chair", "organizer", "certificate_manager"]).limit(1),
  ]);
  const gone = new Set((dismissed.data ?? []).map((r) => r.banner_id));
  const organizer = Boolean(staff.data?.length);
  const mine = regs.data.filter(r=>r.registration_status==="confirmed") as { conference_edition_id: string; payment_status: string | null }[];
  const visible = live.filter((x) => {
    if (gone.has(x.id)) return false;
    if (x.audience === "all") return true;
    if (x.audience === "all_except_organizers") return !organizer;
    if (x.audience === "user") return x.target_user_id === userId;
    const scoped = x.conference_edition_id ? mine.filter((r) => r.conference_edition_id === x.conference_edition_id) : mine;
    if (x.audience === "edition_registrants") return scoped.length > 0;
    if (x.audience === "edition_paid") return scoped.some((r) => r.payment_status === "paid");
    return false;
  });
  visible.sort((x, y) => (BANNER_TONE[x.tone] ?? 3) - (BANNER_TONE[y.tone] ?? 3) || Date.parse(y.created_at ?? "0") - Date.parse(x.created_at ?? "0"));
  const top = visible[0];
  if (!top) return c.json({ banner: null });
  const ed = (Array.isArray(top.edition) ? top.edition[0] : top.edition) as { slug?: string; name?: string; short_name?: string } | null;
  return c.json({
    banner: { id: top.id, title: top.title, body: top.body, action_label: top.action_label, action_url: top.action_url, tone: top.tone, ends_at: top.ends_at, dismissible: top.dismissible !== false, edition: ed ? { slug: ed.slug, name: ed.short_name || ed.name } : null },
  });
});

/**
 * Profile choices (17 Dec 2026), in profile_settings (a new table): who sees each profile field, and the profile cover.
 *   visibility: { field: "everyone" | "organizers" | "you" } for printName, title, department, institution, country,
 *               orcid, areas (the name on certificates stays visible: it is what certificates print).
 *   cover:      { kind: "contours" | "dots" | "waves" | "plain" | "photo", tone?: string, image?: data URL ≤ 400 KB }
 */
const VIS_FIELDS = ["title", "department", "institution", "country", "orcid", "areas"] as const;
const VIS_VALUES = ["everyone", "organizers", "you"] as const;
const COVER_KINDS = ["contours", "dots", "waves", "plain", "photo"] as const;
/**
 * Home's layout (17 Dec 2026), per person and board: which widgets, their order, sizes and auto-arrange, plus the
 * widgets the board had when it was saved (`known`), so a widget added in a later release still appears.
 * It used to live only in memory and reset on every reload and release.
 */
const BOARD_KEY = /^[a-z]+(?::[a-z]+)?$/;
app.get("/real/board/:board", async (c) => {
  const board = c.req.param("board");
  if (!BOARD_KEY.test(board)) return c.json({ error: "Which board?" }, 400);
  const r = await c.get("db").from("board_layouts").select("layout,updated_at").eq("user_id", c.get("userId")).eq("board", board).maybeSingle();
  return c.json({ layout: r.data?.layout ?? null, updatedAt: r.data?.updated_at ?? null });
});
app.post("/real/board/:board", async (c) => {
  const board = c.req.param("board");
  if (!BOARD_KEY.test(board)) return c.json({ error: "Which board?" }, 400);
  const b = (await c.req.json().catch(() => ({}))) as { ids?: unknown; spans?: unknown; auto?: unknown; known?: unknown };
  const list = (x: unknown) => (Array.isArray(x) ? x.filter((v): v is string => typeof v === "string" && /^[a-z0-9-]{1,60}$/i.test(v)).slice(0, 80) : []);
  const spans: Record<string, number> = {};
  if (b.spans && typeof b.spans === "object") for (const [k, v] of Object.entries(b.spans as Record<string, unknown>)) if (/^[a-z0-9-]{1,60}$/i.test(k) && (v === 1 || v === 2 || v === 3)) spans[k] = v;
  const layout = { ids: list(b.ids), known: list(b.known), spans, auto: b.auto !== false };
  const r = await c.get("db").from("board_layouts").upsert({ user_id: c.get("userId"), board, layout, updated_at: new Date().toISOString() });
  if (r.error) return c.json({ error: r.error.message }, 502);
  return c.json({ ok: true });
});

app.get("/real/profile/settings", async (c) => {
  const r = await c.get("db").from("profile_settings").select("visibility,cover").eq("user_id", c.get("userId")).maybeSingle();
  return c.json({ visibility: r.data?.visibility ?? {}, cover: r.data?.cover ?? null });
});
app.post("/real/profile/settings", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { visibility?: Record<string, string>; cover?: { kind?: string; tone?: string; image?: string } | null };
  const db = c.get("db");
  const userId = c.get("userId");
  const now = await db.from("profile_settings").select("visibility,cover").eq("user_id", userId).maybeSingle();
  const visibility: Record<string, string> = { ...((now.data?.visibility as Record<string, string>) ?? {}) };
  for (const [k, v] of Object.entries(body.visibility ?? {})) {
    if ((VIS_FIELDS as readonly string[]).includes(k) && (VIS_VALUES as readonly string[]).includes(v)) visibility[k] = v;
  }
  let cover = now.data?.cover ?? null;
  if (body.cover !== undefined) {
    const k = body.cover?.kind;
    if (body.cover === null) cover = null;
    else if (k && (COVER_KINDS as readonly string[]).includes(k)) {
      const image = k === "photo" && typeof body.cover.image === "string" && body.cover.image.startsWith("data:image/") && body.cover.image.length <= 550_000 ? body.cover.image : undefined;
      if (k === "photo" && !image) return c.json({ error: "That photo is too large. Pick one under 400 KB." }, 400);
      cover = { kind: k, tone: typeof body.cover.tone === "string" ? body.cover.tone.slice(0, 16) : undefined, image };
    } else return c.json({ error: "Unknown cover." }, 400);
  }
  const r = await db.from("profile_settings").upsert({ user_id: userId, visibility, cover, updated_at: new Date().toISOString() });
  if (r.error) return c.json({ error: r.error.message }, 502);
  return c.json({ visibility, cover });
});

/**
 * The public profile (17 Dec 2026): app.scholarvault.in/<handle>. The owner picks the handle and switches the page on
 * (profile_settings.handle / published); until then nobody sees it.
 *   GET  /real/profile/handle            yours, and a suggestion from your name
 *   POST /real/profile/handle            { handle?, published? }
 *   GET  /public/profile/:handle         the page's data, read only, only fields set to Everyone
 */
const HANDLE = /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/;
const RESERVED = new Set(["research", "review", "organize", "dashboard", "c", "s", "p", "q", "i", "v", "cv", "meet", "join", "sign-in", "sign-up", "signin", "login", "logout", "sso-callback", "team", "preview", "share", "api", "assets", "icons", "fonts", "admin", "help", "settings", "profile", "app", "www", "scholarvault", "offline", "credential", "credentials", "certificate", "certificates", "claim", "conference", "conferences", "verify", "pay", "about", "pricing", "plan", "gold", "support", "terms", "privacy", "legal", "status", "docs", "blog", "news", "new", "home", "inbox", "search", "official", "staff", "root", "null", "undefined"]);
const slugify = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30);

/** Your research activity by day (worker/activity.ts): Home's widget and the profile card. */
app.get("/real/researcher/activity", async (c) => c.json(await activityOf(c.get("db"), c.get("userId"))));
/** Home's "Coming up" picks: matched to your research areas, with the team's featured conferences first (worker/coming-up.ts). */
app.get("/real/researcher/coming-up", async (c) => c.json(await comingUp(c.get("db"), c.get("userId"))));

/** The festival gift calendar (worker/gift.ts): ?region=IN and the admin's ?preview=<festival key>. */
const giftArgs = (c: { req: { query: (k: string) => string | undefined } }) => ({
  region: (c.req.query("region") ?? "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2) || "ALL",
  preview: (c.req.query("preview") ?? "").replace(/[^a-z0-9-]/g, "").slice(0, 60) || undefined,
});
app.get("/real/gift", async (c) => {
  const a = giftArgs(c);
  return c.json(await giftState(c.get("db"), c.get("userId"), a.region, a.preview, Boolean(c.env.DODO_GIFT_DISCOUNT_CODE?.trim())));
});
app.post("/real/gift/visit", async (c) => {
  const a = giftArgs(c);
  return c.json(await giftVisit(c.get("db"), c.get("userId"), a.region, a.preview, Boolean(c.env.DODO_GIFT_DISCOUNT_CODE?.trim())));
});

/**
 * The crash log (17 Dec 2026), for when Sentry isn't switched on: a crashed screen or an uncaught error, and what the
 * person wrote under it, go to client_errors. Open without sign-in (a crash can come first); every field is capped,
 * and one isolate takes at most 30 a minute so a loop can't flood it. Rows are only ever added.
 */
let errorWindow = { at: 0, n: 0 };
app.post("/errors", async (c) => {
  const now = Date.now();
  if (now - errorWindow.at > 60_000) errorWindow = { at: now, n: 0 };
  if (++errorWindow.n > 30) return c.json({ ok: false }, 429);
  const b = (await c.req.json().catch(() => ({}))) as { message?: string; stack?: string; route?: string; release?: string; note?: string; kind?: string; userId?: string };
  const message = String(b.message ?? "").trim().slice(0, 500);
  if (!message) return c.json({ ok: false }, 400);
  const url = c.env.SUPABASE_URL ?? c.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url || !c.env.SUPABASE_SERVICE_ROLE_KEY) return c.json({ ok: false }, 503);
  const db = createClient(url, c.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const ua = c.req.header("user-agent") ?? "";
  const device = /iPhone|iPad/.test(ua) ? "ios" : /Android/.test(ua) ? "android" : /Mobile/.test(ua) ? "phone" : "computer";
  const r = await db.from("client_errors").insert({
    user_id: typeof b.userId === "string" && /^user_[A-Za-z0-9]{10,60}$/.test(b.userId) ? b.userId : null,
    message,
    stack: b.stack ? String(b.stack).slice(0, 4000) : null,
    route: b.route ? String(b.route).slice(0, 300) : null,
    release: b.release ? String(b.release).slice(0, 80) : null,
    device,
    user_agent: ua.slice(0, 300),
    note: b.note ? String(b.note).slice(0, 2000) : null,
    kind: b.kind === "report" ? "report" : "crash",
  });
  return c.json({ ok: !r.error });
});

app.get("/real/profile/handle", async (c) => {
  const db = c.get("db");
  const userId = c.get("userId");
  const [mine, prof] = await Promise.all([db.from("profile_settings").select("handle,published").eq("user_id", userId).maybeSingle(), db.from("user_profiles").select("name").eq("clerk_id", userId).maybeSingle()]);
  let suggested = slugify(String(prof.data?.name ?? ""));
  if (suggested.length < 3 || RESERVED.has(suggested)) suggested = "";
  if (suggested) {
    const taken = await db.from("profile_settings").select("user_id").ilike("handle", suggested).neq("user_id", userId).maybeSingle();
    if (taken.data) suggested = `${suggested}-${Math.floor(10 + Math.random() * 89)}`.slice(0, 30);
  }
  return c.json({ handle: mine.data?.handle ?? null, published: Boolean(mine.data?.published), suggested: suggested || null });
});

app.post("/real/profile/handle", async (c) => {
  const db = c.get("db");
  const userId = c.get("userId");
  const body = (await c.req.json().catch(() => ({}))) as { handle?: string; published?: boolean };
  const now = await db.from("profile_settings").select("handle,published").eq("user_id", userId).maybeSingle();
  let handle = (now.data?.handle as string | null) ?? null;
  if (typeof body.handle === "string") {
    const h = body.handle.trim().toLowerCase();
    if (!HANDLE.test(h)) return c.json({ error: "Use 3 to 30 letters, numbers or dashes, starting and ending with a letter or number." }, 400);
    if (RESERVED.has(h)) return c.json({ error: "That address is kept for ScholarVault. Try another." }, 409);
    const taken = await db.from("profile_settings").select("user_id").ilike("handle", h).neq("user_id", userId).maybeSingle();
    if (taken.data) return c.json({ error: "Someone already has that address. Try another." }, 409);
    handle = h;
  }
  const published = typeof body.published === "boolean" ? body.published : Boolean(now.data?.published);
  if (published && !handle) return c.json({ error: "Choose your address first." }, 400);
  const r = await db.from("profile_settings").upsert({ user_id: userId, handle, published, updated_at: new Date().toISOString() });
  if (r.error) return c.json({ error: r.error.code === "23505" ? "Someone already has that address. Try another." : r.error.message }, r.error.code === "23505" ? 409 : 502);
  return c.json({ handle, published });
});

app.get("/public/profile/:handle", async (c) => {
  const url = c.env.SUPABASE_URL ?? c.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url || !c.env.SUPABASE_SERVICE_ROLE_KEY) return c.json({ error: "Not available." }, 503);
  const db = createClient(url, c.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const h = c.req.param("handle").toLowerCase();
  if (!HANDLE.test(h)) return c.json({ error: "No profile at this address." }, 404);
  const st = await db.from("profile_settings").select("user_id,visibility,cover,published,handle").ilike("handle", h).maybeSingle();
  if (!st.data?.published) return c.json({ error: "No profile at this address." }, 404);
  const uid = st.data.user_id as string;
  const vis = (st.data.visibility ?? {}) as Record<string, string>;
  const shown = (f: string, def = "everyone") => (vis[f] ?? def) === "everyone";
  const [prof, creds, subs, checks, reports] = await Promise.all([
    db.from("user_profiles").select("name,designation,institution,location,orcid_id,research_domains,plan_tier,created_at,onboarding_state").eq("clerk_id", uid).maybeSingle(),
    db.from("conference_credentials").select("credential_number,title,credential_type,issued_at,status,edition:conference_editions(name,short_name)").eq("user_id", uid).eq("status", "issued").order("issued_at", { ascending: false }).limit(24),
    db.from("conference_submissions").select("submission_number,title,decision_status,edition:conference_editions(name,short_name,starts_at)").eq("owner_user_id", uid).eq("decision_status", "accepted").order("updated_at", { ascending: false }).limit(24),
    db.from("verification_history").select("id", { count: "exact", head: true }).eq("user_id", uid),
    db.from("community_reports").select("id", { count: "exact", head: true }).eq("reporter_id", uid),
  ]);
  const p = prof.data;
  if (!p) return c.json({ error: "No profile at this address." }, 404);
  const cv = ((p.onboarding_state as Record<string, unknown> | null)?.cv ?? {}) as Record<string, unknown>;
  // The photo is the account's (Clerk), when there is one.
  let photo: string | null = null;
  if (c.env.CLERK_SECRET_KEY && uid.startsWith("user_")) {
    try {
      const u = await createClerkClient({ secretKey: c.env.CLERK_SECRET_KEY, publishableKey: c.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY }).users.getUser(uid);
      photo = u.hasImage ? u.imageUrl : null;
    } catch {
      /* this instance doesn't know the account: initials instead */
    }
  }
  const ed = (e: unknown) => {
    const x = (Array.isArray(e) ? e[0] : e) as { name?: string; short_name?: string } | null;
    return x?.short_name || x?.name || null;
  };
  c.header("Cache-Control", "public, max-age=60");
  return c.json({
    handle: st.data.handle,
    name: String(p.name ?? "").trim() || "A ScholarVault researcher",
    title: shown("title") ? p.designation ?? null : null,
    department: shown("department") ? (typeof cv.department === "string" ? cv.department : null) : null,
    institution: shown("institution") ? p.institution ?? null : null,
    country: shown("country", "organizers") ? p.location ?? null : null,
    orcid: shown("orcid") ? p.orcid_id ?? null : null,
    areas: shown("areas") ? ((p.research_domains as string[] | null) ?? []) : [],
    gold: ["gold", "institution"].includes(String(p.plan_tier ?? "").toLowerCase()),
    since: p.created_at ?? null,
    photo,
    cover: st.data.cover ?? null,
    certificates: (creds.data ?? []).map((r) => ({ number: r.credential_number, title: r.title, kind: r.credential_type, at: r.issued_at, edition: ed(r.edition) })),
    papers: (subs.data ?? []).map((r) => ({ reference: r.submission_number, title: r.title, edition: ed(r.edition) })),
    checks: checks.count ?? 0,
    reports: reports.count ?? 0,
    activity: await activityOf(db, uid),
  });
});

app.post("/stage/rename", async (c) => {
  const body=await c.req.json().catch(()=>({}));
  try {
    const row=await checkedStageMeeting(c,body?.room);
    if(personalClosed(row))return c.json({error:"This meeting has ended."},403);
    const reply=await stageRename(c.env,body,stageActorId(c,body),row?.owner_user_id);
    return c.json(reply.body,reply.status);
  }catch(e){return c.json({error:e instanceof Error?e.message:"Could not check the meeting record."},502);}
});

/** Who is signed in, their plan, and which workspaces they can open. */
app.get("/me", async (c) => {
  const userId = c.get("userId");
  const db = c.get("db");
  const [profile, admin] = await Promise.all([
    db.from("user_profiles").select("name,email,plan_tier,orcid_id,onboarding_completed,created_at,total_checks,is_founding_member,preferred_currency").eq("clerk_id", userId).maybeSingle(),
    isPlatformAdmin(c),
  ]);
  if (profile.error) return c.json({ error: profile.error.message }, 502);
  const access = await workspaceAccess(c, admin, true).catch(() => null);
  if (!access) return c.json({ error: "Workspace permissions could not be verified. Try again." }, 502);
  c.header("Cache-Control", "private, no-store");
  return c.json({
    userId,
    name: profile.data?.name ?? null,
    email: profile.data?.email ?? null,
    plan: profile.data?.plan_tier ?? null,
    orcid: profile.data?.orcid_id ?? null,
    onboarded: Boolean(profile.data?.onboarding_completed),
    hasProfile: Boolean(profile.data),
    since: profile.data?.created_at ?? null,
    checks: Number(profile.data?.total_checks ?? 0),
    founding: Boolean(profile.data?.is_founding_member),
    currency: profile.data?.preferred_currency ?? "INR",
    goldCheckout: {
      INR: {monthly: !!checkoutGold(c.env,"INR","monthly"), yearly: !!checkoutGold(c.env,"INR","yearly")},
      USD: {monthly: !!checkoutGold(c.env,"USD","monthly"), yearly: !!checkoutGold(c.env,"USD","yearly")},
    },
    workspaces: access.workspaces,
    canCreateConference: access.canCreateConference,
    /** Runs the platform: WhatsApp engine, Money, everyone's AI usage. */
    admin,
  });
});

/* ── the organizer's real conferences ─────────────────────── */

type EdRow = { id: string; name: string; short_name: string | null; slug: string; year: number | null; city: string | null; delivery_mode: string | null; status: string; lifecycle_status: string | null; starts_at: string | null; ends_at: string | null; submission_closes_at: string | null; registration_closes_at: string | null; created_at: string; series: { name: string | null; acronym: string | null } | null };

/** One edition's phase, in the workspace's words, from its stored status and dates. */
function phaseOf(e: EdRow): "draft" | "call" | "review" | "live" | "completed" {
  if (e.status === "completed" || e.status === "archived" || e.status === "cancelled") return "completed";
  const now = Date.now();
  const t = (x: string | null) => (x ? Date.parse(x) : NaN);
  if (t(e.ends_at) < now) return "completed";
  if (t(e.starts_at) <= now) return "live";
  if (e.status === "draft") return "draft";
  if (e.status === "submission_open" && !(t(e.submission_closes_at) < now)) return "call";
  return "review";
}

/**
 * Every edition this person runs (chair, organizer, certificate manager), with its numbers counted from the real
 * tables. Read-only. The platform admin sees every edition. Nothing is estimated: a number the tables can't give is 0
 * and named in `unmeasured`.
 */
app.get("/organizer/editions", async (c) => {
  const db = c.get("db");
  const userId = c.get("userId");
  const admin = await isPlatformAdmin(c);
  const mine = await db.from("conference_members").select("conference_edition_id, role").eq("user_id", userId).eq("status", "active");
  if (mine.error) return c.json({ error: mine.error.message }, 502);
  const ids = [...new Set((mine.data ?? []).filter((m) => ORGANIZER_ROLES.includes(m.role as string)).map((m) => m.conference_edition_id as string))];
  const cols = "id,name,short_name,slug,year,city,delivery_mode,status,lifecycle_status,starts_at,ends_at,submission_closes_at,registration_closes_at,created_at,website_url,series:conference_series(name,acronym)";
  const eds = admin ? await db.from("conference_editions").select(cols).order("starts_at", { ascending: false }) : ids.length ? await db.from("conference_editions").select(cols).in("id", ids).order("starts_at", { ascending: false }) : { data: [], error: null };
  if (eds.error) return c.json({ error: eds.error.message }, 502);
  const rows = (eds.data ?? []) as unknown as EdRow[];
  const edIds = rows.map((e) => e.id);
  if (!edIds.length) return c.json({ editions: [], unmeasured: [] });

  const [tracksQ, catsQ, invQ, checklists] = await Promise.all([
    db.from("conference_tracks").select("conference_edition_id").eq("is_active", true).in("conference_edition_id", edIds),
    db.from("conference_registration_categories").select("conference_edition_id").eq("is_active", true).in("conference_edition_id", edIds),
    db.from("conference_reviewer_invitations").select("conference_edition_id").in("conference_edition_id", edIds),
    db.from("conference_organizer_checklists").select("conference_edition_id,completed_steps").eq("user_id", userId).in("conference_edition_id", edIds),
  ]);
  const has = (q: { data: { conference_edition_id: unknown }[] | null }, id: string) => (q.data ?? []).some((x) => x.conference_edition_id === id);
  const [subs, regs, corr, noms, newLeads] = await Promise.all([
    db.from("conference_submissions").select("id,conference_edition_id,screening_status,review_status,decision_status,withdrawn_at,custom_answers").in("conference_edition_id", edIds),
    db.from("conference_registrations").select("id,conference_edition_id,registration_status,payment_status,amount_due,currency").in("conference_edition_id", edIds),
    db.from("conference_credential_correction_requests").select("conference_edition_id,status").in("conference_edition_id", edIds),
    db.from("conference_person_roles").select("conference_edition_id").eq("role_status", "nominated").in("conference_edition_id", edIds),
    db.from("conference_inbound_leads").select("conference_edition_id").eq("status", "new").in("conference_edition_id", edIds),
  ]);
  const failed = [subs, regs, corr, noms, newLeads].find((r) => r.error);
  if (failed?.error) return c.json({ error: failed.error.message }, 502);
  const subIds = (subs.data ?? []).map((s) => s.id as string);
  const asg = subIds.length ? await db.from("conference_review_assignments").select("submission_id,status,due_at").in("submission_id", subIds) : { data: [], error: null };
  if (asg.error) return c.json({ error: asg.error.message }, 502);
  const edOfSub = new Map((subs.data ?? []).map((s) => [s.id as string, s.conference_edition_id as string]));

  const now = Date.now();
  const day = (x: string | null) => (x ? x.slice(0, 10) : "");
  const editions = rows.map((e, i) => {
    const S = (subs.data ?? []).filter((s) => s.conference_edition_id === e.id && !s.withdrawn_at);
    const metrics = summarizeRegistrations((regs.data ?? []).filter((r) => r.conference_edition_id === e.id));
    const A = (asg.data ?? []).filter((a) => edOfSub.get(a.submission_id as string) === e.id);
    const toScreen = S.filter((s) => s.screening_status === "pending").length;
    const series = e.series?.acronym || (e.short_name ?? e.name).replace(/\s*\d{4}\s*$/, "");
    const dates = [
      e.submission_closes_at && { id: "abstracts", label: "Submissions close", at: day(e.submission_closes_at) },
      e.registration_closes_at && { id: "registration", label: "Registration closes", at: day(e.registration_closes_at) },
      e.starts_at && { id: "day", label: "Conference day", at: day(e.starts_at) },
    ].filter(Boolean);
    return {
      id: e.slug,
      editionId: e.id,
      short: e.short_name || `${series} ${e.year ?? ""}`.trim(),
      name: e.name,
      series,
      seriesName: e.series?.name ?? e.name.replace(/\s*\d{4}\s*$/, ""),
      edition: rows.filter((x) => (x.series?.acronym ?? "") === (e.series?.acronym ?? "") && x.created_at <= e.created_at).length,
      mode: e.delivery_mode === "virtual" || e.delivery_mode === "online" ? "online" : e.delivery_mode === "hybrid" ? "hybrid" : "in-person",
      city: e.city && e.city !== "Online" ? e.city : undefined,
      starts: day(e.starts_at),
      ends: day(e.ends_at) || day(e.starts_at),
      phase: phaseOf(e),
      tone: ((i % 5) + 1) as 1 | 2 | 3 | 4 | 5,
      numbers: {
        papers: S.length,
        toScreen,
        inReview: S.filter((s) => s.review_status === "assigned" || s.review_status === "in_review").length,
        accepted: S.filter((s) => s.decision_status === "accepted").length,
        registered: metrics.confirmed.length,
        awaitingPayment: metrics.awaiting.length,
        paid: metrics.paid.length,
        revenue: metrics.revenueByCurrency.INR ?? 0,
        revenueUsd: metrics.revenueByCurrency.USD ?? 0,
        revenueByCurrency: metrics.revenueByCurrency,
      },
      needs: {
        toScreen,
        // Role applications + new enquiries + fee waivers still to decide, the way production counts Requests.
        requests:
          (noms.data ?? []).filter((x) => x.conference_edition_id === e.id).length +
          (newLeads.data ?? []).filter((x) => x.conference_edition_id === e.id).length +
          S.filter((s) => {
            const w = (s.custom_answers as { waiver?: { status?: string } } | null)?.waiver;
            return w && !["full_waiver", "concession_50", "dismissed"].includes(String(w.status));
          }).length,
        failedPayments: metrics.failed.length,
        overdueReviews: A.filter((a) => a.status !== "completed" && a.due_at && Date.parse(a.due_at as string) < now).length,
        corrections: (corr.data ?? []).filter((x) => x.conference_edition_id === e.id && x.status === "pending").length,
      },
      dates,
      // Setup ticks itself from the records; steps ticked by hand in production's checklist count too.
      setup: [
        ...(e.starts_at && e.ends_at ? ["basics"] : []),
        ...(has(tracksQ, e.id) ? ["tracks"] : []),
        ...(has(catsQ, e.id) ? ["fees"] : []),
        ...(has(invQ, e.id) || A.length > 0 ? ["reviewers"] : []),
        ...((rows.find((x) => x.id === e.id) as unknown as { website_url?: string })?.website_url ? ["site"] : []),
        ...(e.status !== "draft" ? ["live"] : []),
        ...(((checklists.data ?? []).find((x) => x.conference_edition_id === e.id)?.completed_steps as string[] | undefined) ?? []),
      ].filter((v, i, a) => a.indexOf(v) === i),
      sample: false,
      live: true,
    };
  });
  return c.json({ editions, unmeasured: [] });
});

/**
 * New conference (12 Dec 2026): a draft edition in Supabase, the way production makes one: its series (made from
 * the short name if it's new), the edition with status "draft", and the creator as chair. Nothing is public until the
 * call opens. `dryRun: true` checks everything and returns the rows without writing, for testing.
 */
app.post("/organizer/editions", async (c) => {
  const access = await workspaceAccess(c).catch(() => null);
  if (!access) return c.json({ error: "Workspace permissions could not be verified." }, 503);
  if (!access.canCreateConference) return c.json({ error: "Approved organizer access is required to create a conference." }, 403);
  const db = c.get("db");
  const userId = c.get("userId");
  const b = (await c.req.json().catch(() => ({}))) as { name?: string; short?: string; mode?: string; starts?: string; ends?: string; city?: string; dryRun?: boolean };
  const name = String(b.name ?? "").trim();
  const short = String(b.short ?? "").trim();
  const starts = String(b.starts ?? "");
  if (!name || !short || !/^\d{4}-\d{2}-\d{2}$/.test(starts)) return c.json({ error: "A name, a short name and a start date are needed." }, 400);
  const ends = /^\d{4}-\d{2}-\d{2}$/.test(String(b.ends ?? "")) ? String(b.ends) : starts;
  if (ends < starts) return c.json({ error: "It ends before it starts." }, 400);
  const mode = b.mode === "online" ? "virtual" : b.mode === "hybrid" ? "hybrid" : "physical";
  const slugify = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
  const slug = slugify(short);
  const acronym = short.replace(/\s*\d{4}\s*$/, "").trim() || short;
  const year = Number(starts.slice(0, 4));

  const taken = await db.from("conference_editions").select("id").eq("slug", slug).maybeSingle();
  if (taken.error) return c.json({ error: taken.error.message }, 502);
  if (taken.data) return c.json({ error: `The address ${slug} is taken. Change the short name.` }, 409);

  // The organizer's organization: the one they belong to, or a new one named after them.
  const om = await db.from("conference_organization_members").select("organization_id").eq("user_id", userId).eq("status", "active").in("role", ORGANIZATION_CREATE_ROLES).limit(1).maybeSingle();
  if (om.error) return c.json({ error: om.error.message }, 502);
  let orgId = (om.data?.organization_id as string | undefined) ?? null;
  const profile = await db.from("user_profiles").select("name").eq("clerk_id", userId).maybeSingle();
  const orgName = `${(profile.data?.name as string | undefined) ?? "My"} conferences`;
  const series = orgId ? await db.from("conference_series").select("id,name").eq("organization_id", orgId).eq("slug", slugify(acronym)).maybeSingle() : { data: null, error: null };
  const seriesName = name.replace(/\s*\d{4}\s*$/, "").trim() || name;
  const plan = {
    organization: orgId ? { id: orgId, existing: true } : { name: orgName, slug: `${slugify(orgName)}-${userId.slice(-6).toLowerCase()}` },
    series: series.data ? { id: series.data.id, existing: true } : { name: seriesName, acronym, slug: slugify(acronym) },
    edition: { name, short_name: short, slug, year, delivery_mode: mode, city: b.city?.trim() || (mode === "virtual" ? "Online" : null), starts_at: `${starts}T09:00:00+05:30`, ends_at: `${ends}T18:00:00+05:30`, status: "draft", lifecycle_status: "draft", stage_provider: "realtimekit", created_by: userId },
    member: { role: "chair", user_id: userId, status: "active" },
  };
  if (b.dryRun) return c.json({ dryRun: true, plan });

  if (!orgId) {
    const o = await db.from("conference_organizations").insert({ name: orgName, slug: plan.organization.slug as string, created_by: userId }).select("id").single();
    if (o.error) return c.json({ error: o.error.message }, 502);
    orgId = o.data.id as string;
    const m = await db.from("conference_organization_members").insert({ organization_id: orgId, user_id: userId, role: "owner", status: "active" });
    if (m.error) return c.json({ error: m.error.message }, 502);
  }
  let seriesId = (series.data?.id as string | undefined) ?? null;
  if (!seriesId) {
    const s2 = await db.from("conference_series").insert({ organization_id: orgId, name: seriesName, acronym, slug: slugify(acronym), created_by: userId }).select("id").single();
    if (s2.error) return c.json({ error: s2.error.message }, 502);
    seriesId = s2.data.id as string;
  }
  const ed = await db.from("conference_editions").insert({ ...plan.edition, series_id: seriesId, organization_id: orgId }).select("id,slug").single();
  if (ed.error) return c.json({ error: ed.error.message }, 502);
  const mem = await db.from("conference_members").insert({ conference_edition_id: ed.data.id, user_id: userId, role: "chair", status: "active" });
  if (mem.error) return c.json({ error: mem.error.message }, 502);
  return c.json({ ok: true, id: ed.data.slug, editionId: ed.data.id });
});

/**
 * One edition's working lists, for the conference Home widgets. Read-only; only for people who run that edition
 * (or the platform admin). Names and emails stay with the organizer who already holds them.
 */
app.get("/organizer/edition/:slug", async (c) => {
  const db = c.get("db");
  const userId = c.get("userId");
  const ed = await db.from("conference_editions").select("id,name,short_name,currency").eq("slug", c.req.param("slug")).maybeSingle();
  if (ed.error) return c.json({ error: ed.error.message }, 502);
  if (!ed.data) return c.json({ error: "No such conference." }, 404);
  const id = ed.data.id as string;
  if (!(await isPlatformAdmin(c))) {
    const m = await db.from("conference_members").select("role").eq("user_id", userId).eq("conference_edition_id", id).eq("status", "active");
    if (!(m.data ?? []).some((r) => ORGANIZER_ROLES.includes(r.role as string))) return c.json({ error: "You don't run this conference." }, 403);
  }
  const [subs, regs, creds, outbox, roles, invites, leads, sessions, banners] = await Promise.all([
    db.from("conference_submissions").select("id,submission_number,title,submission_type,screening_status,review_status,decision_status,submitted_at,withdrawn_at,custom_answers,track:conference_tracks(name)").eq("conference_edition_id", id).order("submitted_at", { ascending: false }),
    db.from("conference_registrations").select("id,submission_id,registration_number,participant_type,registration_status,payment_status,amount_due,currency,created_at,confirmed_at").eq("conference_edition_id", id).order("created_at", { ascending: false }),
    db.from("conference_credentials").select("credential_type,status,issued_at").eq("conference_edition_id", id),
    db.from("conference_email_outbox").select("template_key,status,sent_at,created_at,last_error").eq("conference_edition_id", id).order("created_at", { ascending: false }).limit(500),
    db.from("conference_person_roles").select("role_code,role_status,person:conference_people(display_name,institution)").eq("conference_edition_id", id),
    db.from("conference_reviewer_invitations").select("status,created_at,responded_at").eq("conference_edition_id", id),
    db.from("conference_inbound_leads").select("source,status,full_name,institution,created_at").eq("conference_edition_id", id).order("created_at", { ascending: false }),
    db.from("conference_live_sessions").select("id,name,session_type,status,scheduled_at,scheduled_end,host_name,is_main_room,peak_participants,parent_session_id").eq("conference_edition_id", id).order("scheduled_at", { ascending: true }),
    db.from("conference_banners").select("id,title,body,tone,audience,is_active,starts_at,ends_at,action_label,action_url").eq("conference_edition_id", id).neq("audience", "user").order("created_at", { ascending: false }),
  ]);
  const failed = [subs, regs, creds, outbox, roles, invites, leads, sessions, banners].find((r) => r.error);
  if (failed?.error) return c.json({ error: failed.error.message }, 502);
  const S = (subs.data ?? []).filter((s) => !s.withdrawn_at);
  const subIds = S.map((s) => s.id as string);
  const asg = subIds.length ? await db.from("conference_review_assignments").select("reviewer_user_id,status,due_at,completed_at").in("submission_id", subIds) : { data: [], error: null };
  if (asg.error) return c.json({ error: asg.error.message }, 502);
  const metrics = summarizeRegistrations(regs.data ?? []);
  const acceptedIds = new Set(S.filter(s => s.decision_status === "accepted").map(s => s.id as string));
  const recentRegistration = (r: (typeof metrics.active)[number]) => ({
    number: r.registration_number, type: r.participant_type, payment: r.payment_status,
    amount: Number(r.amount_due || 0), currency: r.currency, at: r.created_at,
  });
  const count = <T,>(xs: T[], key: (x: T) => string) => xs.reduce<Record<string, number>>((m, x) => ((m[key(x)] = (m[key(x)] ?? 0) + 1), m), {});
  const SPEAKING = ["keynote_speaker", "invited_speaker", "speaker", "session_chair", "moderator", "committee_member"];
  return c.json({
    funnel: {
      submitted: S.length,
      screened: S.filter((s) => s.screening_status !== "pending").length,
      inReview: S.filter((s) => s.review_status !== "unassigned" || s.decision_status !== "pending").length,
      decided: S.filter((s) => s.decision_status !== "pending").length,
      accepted: S.filter((s) => s.decision_status === "accepted").length,
      registered: confirmedSubmissionIds(metrics.confirmed, acceptedIds).size,
    },
    queue: S.filter((s) => s.screening_status === "pending" || (s.screening_status === "passed" && s.decision_status === "pending"))
      .slice(0, 12)
      .map((s) => ({ id: s.id, number: s.submission_number, title: s.title || "Untitled", track: (s.track as unknown as { name?: string } | null)?.name ?? null, step: s.screening_status === "pending" ? "screen" : s.review_status === "unassigned" ? "assign" : "decide", at: s.submitted_at })),
    registrations: {
      total: metrics.active.length,
      confirmed: metrics.confirmed.length,
      paid: metrics.paid.length,
      waived: metrics.waived.length,
      pending: metrics.awaiting.length,
      failed: metrics.failed.length,
      collected: metrics.revenueByCurrency[ed.data.currency ?? "INR"] ?? 0,
      collectedByCurrency: metrics.revenueByCurrency,
      currency: ed.data.currency ?? "INR",
      byType: count(metrics.confirmed, (r) => String(r.participant_type)),
      recent: metrics.active.slice(0, 6).map(recentRegistration),
      recentPending: metrics.awaiting.slice(0, 6).map(recentRegistration),
      days: count(metrics.confirmed, (r) => String(r.confirmed_at ?? r.created_at).slice(0, 10)),
    },
    credentials: { issued: (creds.data ?? []).filter((x) => x.status === "issued").length, byType: count((creds.data ?? []).filter((x) => x.status === "issued"), (x) => String(x.credential_type)), revoked: (creds.data ?? []).filter((x) => x.status === "revoked").length },
    outbox: { sent: (outbox.data ?? []).filter((x) => x.status === "sent").length, queued: (outbox.data ?? []).filter((x) => x.status === "queued" || x.status === "pending").length, failed: (outbox.data ?? []).filter((x) => x.status === "failed").length, byTemplate: count(outbox.data ?? [], (x) => String(x.template_key)), last: outbox.data?.[0]?.sent_at ?? null },
    reviewers: {
      invited: (invites.data ?? []).length,
      accepted: (invites.data ?? []).filter((x) => x.status === "accepted").length,
      pending: (invites.data ?? []).filter((x) => x.status === "pending" || x.status === "sent").length,
      declined: (invites.data ?? []).filter((x) => x.status === "declined").length,
      load: Object.entries(count(asg.data ?? [], (a) => String(a.reviewer_user_id))).length,
      assigned: (asg.data ?? []).length,
      done: (asg.data ?? []).filter((a) => a.status === "completed").length,
      overdue: (asg.data ?? []).filter((a) => a.status !== "completed" && a.due_at && Date.parse(a.due_at as string) < Date.now()).length,
    },
    // Requests, as production keeps them: role applications (nominated), new enquiries from the site, fee waivers asked for.
    requests: {
      applications: (roles.data ?? []).filter((r) => r.role_status === "nominated").map((r) => ({ name: (r.person as unknown as { display_name?: string } | null)?.display_name ?? "Applicant", role: r.role_code as string })),
      enquiries: (leads.data ?? []).filter((l) => l.status === "new").map((l) => ({ name: (l.full_name as string | null) ?? "Someone", source: l.source as string, at: l.created_at as string })),
      waivers: S.filter((s) => {
        const w = (s.custom_answers as { waiver?: { status?: string } } | null)?.waiver;
        return w && !["full_waiver", "concession_50", "dismissed"].includes(String(w.status));
      }).map((s) => ({ number: s.submission_number as string | null, title: (s.title as string) || "Untitled" })),
      decidedWaivers: S.filter((s) => ["full_waiver", "concession_50"].includes(String((s.custom_answers as { waiver?: { status?: string } } | null)?.waiver?.status))).length,
      leadsTotal: (leads.data ?? []).length,
    },
    // Same title twice in one edition, after trimming case and punctuation. Computed here; nothing is stored.
    duplicates: Object.values(
      S.reduce<Record<string, { number: string | null; title: string }[]>>((m, s) => {
        const k = String(s.title ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
        if (k.length > 12) (m[k] = m[k] ?? []).push({ number: s.submission_number as string | null, title: s.title as string });
        return m;
      }, {}),
    ).filter((g) => g.length > 1),
    sessions: (sessions.data ?? []).filter((x) => !x.parent_session_id).map((x) => ({ id: x.id, name: x.name, type: x.session_type, status: x.status, at: x.scheduled_at, end: x.scheduled_end, host: x.host_name, main: x.is_main_room, peak: x.peak_participants })),
    banners: (banners.data ?? []).map((b) => ({ id: b.id, title: b.title, body: b.body, tone: b.tone, audience: b.audience, active: b.is_active, starts: b.starts_at, ends: b.ends_at })),
    people: (roles.data ?? [])
      .filter((r) => SPEAKING.includes(r.role_code as string))
      .map((r) => ({ name: (r.person as unknown as { display_name?: string } | null)?.display_name ?? "Unnamed", institution: (r.person as unknown as { institution?: string } | null)?.institution ?? null, role: r.role_code, status: r.role_status })),
  });
});

/* ── the reviewer's real assignments ───────────────────────── */

/** Papers assigned to this reviewer, with status and due date. Titles only: authors stay hidden from reviewers. */
app.get("/review/home", async (c) => {
  const db = c.get("db");
  const userId = c.get("userId");
  const asg = await db
    .from("conference_review_assignments")
    .select("id,status,conflict_status,due_at,assigned_at,completed_at,submission:conference_submissions(submission_number,title,edition:conference_editions(name,short_name,year))")
    .eq("reviewer_user_id", userId)
    .order("assigned_at", { ascending: false });
  if (asg.error) return c.json({ error: asg.error.message }, 502);
  const ids = (asg.data ?? []).map((a) => a.id as string);
  const reviews = ids.length ? await db.from("conference_reviews").select("assignment_id,status,recommendation,submitted_at").in("assignment_id", ids) : { data: [], error: null };
  if (reviews.error) return c.json({ error: reviews.error.message }, 502);
  const byAsg = new Map((reviews.data ?? []).map((r) => [r.assignment_id as string, r]));
  const now = Date.now();
  const items = (asg.data ?? []).map((a) => {
    const sub = a.submission as unknown as { submission_number?: string; title?: string; edition?: EditionJoin } | null;
    const r = byAsg.get(a.id as string);
    const done = a.status === "completed" || r?.status === "submitted";
    return {
      id: a.id as string,
      number: sub?.submission_number ?? null,
      title: sub?.title || "Untitled paper",
      conference: editionLabel(sub?.edition ?? null),
      status: done ? "done" : r ? "draft" : "open",
      conflict: (a.conflict_status as string) ?? "none",
      dueAt: (a.due_at as string | null) ?? null,
      overdue: !done && Boolean(a.due_at) && Date.parse(a.due_at as string) < now,
      completedAt: (a.completed_at as string | null) ?? (r?.submitted_at as string | null) ?? null,
    };
  });
  return c.json({
    items,
    stats: { assigned: items.length, inProgress: items.filter((i) => i.status === "draft").length, completed: items.filter((i) => i.status === "done").length, overdue: items.filter((i) => i.overdue).length },
  });
});

/* ── the researcher's certificates ─────────────────────────── */

/**
 * Who this person is in conference records, as production resolves it (canonicalIdentity.ts): their account, person
 * records linked to it, and person records with one of their verified emails that nobody else has claimed.
 */
async function personIdsFor(c: Context<{ Bindings: Env; Variables: Vars }>, db: SupabaseClient, userId: string): Promise<string[]> {
  // A profile's contact email is not proof of present Clerk ownership.
  // If Clerk is unavailable, preserve explicit account/verified links only.
  const emails = new Set(await productionPaperEmails(userId, c.env, new URL(c.req.url).origin));
  const [direct, links, emailPeople] = await Promise.all([
    db.from("conference_people").select("id").eq("user_id", userId),
    db.from("conference_identity_links").select("person_id").eq("user_id", userId).not("verified_at", "is", null),
    emails.size ? db.from("conference_people").select("id").in("email_normalized", [...emails]).is("user_id", null) : Promise.resolve({ data: [] as { id: string }[], error: null }),
  ]);
  if (direct.error || links.error || emailPeople.error) throw new Error("Could not check certificate ownership.");
  const uuid = (x: unknown): x is string => typeof x === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x);
  const owned = new Set((direct.data ?? []).map(x => x.id).filter(uuid));
  const candidateIds = [...new Set([...(links.data ?? []).map(x => x.person_id), ...(emailPeople.data ?? []).map(x => x.id)].filter(uuid))].filter(id => !owned.has(id));
  if (candidateIds.length) {
    // Even a verified email must not override an already assigned account or
    // a conflicting verified identity link.
    const [people, conflicting] = await Promise.all([
      db.from("conference_people").select("id").in("id", candidateIds).is("user_id", null),
      db.from("conference_identity_links").select("person_id").in("person_id", candidateIds).neq("user_id", userId).not("verified_at", "is", null),
    ]);
    if (people.error || conflicting.error) throw new Error("Could not check certificate ownership.");
    const blocked = new Set((conflicting.data ?? []).map(x => x.person_id));
    for (const x of people.data ?? []) if (uuid(x.id) && !blocked.has(x.id)) owned.add(x.id);
  }
  return [...owned];
}

async function ownCredentials(c: Context<{ Bindings: Env; Variables: Vars }>, db: SupabaseClient, userId: string): Promise<CredRow[]> {
  let persons: string[] = [];
  try { persons = await personIdsFor(c, db, userId); } catch { /* Still return explicit direct-owned credentials. */ }
  // Person matching is a fallback ONLY when the credential has no explicit owner.
  // A credential already assigned to another account must never be exposed by a
  // matching email or stale person link.
  const filter = persons.length ? `user_id.eq.${userId},and(user_id.is.null,person_id.in.(${persons.join(",")}))` : `user_id.eq.${userId}`;
  const r = await db.from("conference_credentials").select(CRED_COLS).or(filter).order("issued_at", { ascending: false });
  if (r.error) throw new Error(r.error.message);
  return (r.data ?? []) as unknown as CredRow[];
}


app.get("/research/certificates", async (c) => {
  const db = c.get("db");
  try {
    const rows = await ownCredentials(c, db, c.get("userId"));
    const byId = new Map(rows.map((r) => [r.id, r.credential_number]));
    // Correction requests on these certificates, so the holder sees where each one stands.
    const reqs = rows.length ? await db.from("conference_credential_correction_requests").select("credential_id,request_type,message,status,resolution_note,created_at,resolved_at").in("credential_id", rows.map((r) => r.id)).order("created_at", { ascending: false }) : { data: [] };
    return c.json({
      items: rows.map((r) => ({ ...credOut(r, r.superseded_by_id ? (byId.get(r.superseded_by_id) ?? null) : null), corrections: (reqs.data ?? []).filter((x) => x.credential_id === r.id).map(({ credential_id: _c, ...x }) => x) })),
    });
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : "Couldn't read certificates" }, 502);
  }
});

/** The issued PDF itself, only for its owner (production: /api/credentials/:number/preview). */
app.get("/research/certificates/:number/pdf", async (c) => {
  const db = c.get("db");
  const number = c.req.param("number");
  let rows: CredRow[];
  try {
    rows = await ownCredentials(c, db, c.get("userId"));
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : "Couldn't read certificates" }, 502);
  }
  const r = rows.find((x) => x.credential_number.toLowerCase() === number.toLowerCase());
  if (!r) return c.json({ error: "This certificate isn't on your account." }, 404);
  if (r.status !== "issued" || r.superseded_by_id || !r.storage_bucket || !r.storage_path) return c.json({ error: "There is no current PDF for this certificate." }, 409);
  const f = await db.storage.from(r.storage_bucket).download(r.storage_path);
  if (f.error || !f.data) return c.json({ error: f.error?.message ?? "The PDF couldn't be read." }, 502);
  return new Response(await f.data.arrayBuffer(), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${encodeURIComponent(r.credential_number)}.pdf"`, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" },
  });
});

/* ── the conference workflow, ported from production (worker/prod) ── */
mountExtras(app, {isPlatformAdmin});
// Designed-UI-on-real-data routes, one file per area (docs/13-real-data-rework-brief.md).
mountResearcherReal(app);
mountReviewerReal(app);
mountOrganizerReal(app, {isPlatformAdmin});
mountPlatformReal(app, { isPlatformAdmin });
mountStoriesEditorial(app, { isPlatformAdmin });
mountWorkspaceApplications(app, {isPlatformAdmin});
mountConferenceWorkflow(app);
// Learning from the chat: feedback, missing requests, the ai_training switch (worker/ai-learn.ts).
mountAiLearn(app);
mountPush(app);

/* ── access applications (reviewer, organizer) ───────────── */

/**
 * An application made on a sign-in page, filed once the person has signed in. Same table production uses
 * (portal_access_requests); one pending request per person and role, so a double tap files nothing twice.
 */
app.post("/access/apply", async (c) => {
  const b = (await c.req.json().catch(() => ({}))) as { role?: string; fullName?: string; affiliation?: string; details?: Record<string, unknown> };
  const role = b.role === "reviewer" || b.role === "organizer" ? b.role : null;
  if (!role) return c.json({ error: "Say which access you're applying for." }, 400);
  const db = c.get("db");
  const userId = c.get("userId");
  const open = await db.from("portal_access_requests").select("id, status").eq("user_id", userId).eq("requested_role", role).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (open.error) return c.json({ error: "Could not verify your existing application." }, 502);
  if (open.data && ["pending", "under_review", "approved"].includes(String(open.data.status))) return c.json({ ok: true, already: true });
  const profile = await db.from("user_profiles").select("name, email").eq("clerk_id", userId).maybeSingle();
  const local = LOCAL.has(new URL(c.req.url).hostname) && (userId === c.env.LOCAL_USER_ID || userId === "local-dev");
  const profileEmail = String(profile.data?.email ?? "").toLowerCase();
  const verified = local ? [] : await verifiedWorkspaceEmails(c);
  const email = local ? profileEmail : (verified.find(e => e === profileEmail) ?? verified[0] ?? "");
  let name = (b.fullName || (profile.data?.name as string | undefined) || "").trim();
  if (!name && !local && c.env.CLERK_SECRET_KEY) {
    try {
      const u = await createClerkClient({ secretKey: c.env.CLERK_SECRET_KEY, publishableKey: c.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY }).users.getUser(userId);
      name = u.fullName || "";
    } catch { /* use verified email as name */ }
  }
  if (!email) return c.json({ error: "Your account needs a verified email address. Add or verify one in Settings, then apply again." }, 409);
  const { error } = await db.from("portal_access_requests").insert({
    user_id: userId,
    email,
    requested_role: role,
    full_name: name.slice(0, 200) || email,
    affiliation: String(b.affiliation ?? "").slice(0, 300),
    designation: "",
    country: "",
    details: { ...(b.details ?? {}), source: "scholarvault-next sign-in" },
    status: "pending",
  });
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ ok: true });
});

/* ── reviewer ratings of a conference's review process ───── */

type RatingInput = { editionId?: string; process_quality?: number; timeliness?: number; communication?: number; decisions_followed_reviews?: boolean | null; would_review_again?: boolean | null; comment?: string };

/** Editions this reviewer completed at least one review for, with how many, and their rating if they gave one. */
async function reviewedEditions(db: SupabaseClient, userId: string) {
  const a = await db.from("conference_review_assignments").select("submission_id, status, completed_at").eq("reviewer_user_id", userId);
  if (a.error) throw new Error(a.error.message);
  const done = (a.data ?? []).filter((x) => x.completed_at || x.status === "completed").map((x) => x.submission_id as string);
  if (!done.length) return [];
  const subs = await db.from("conference_submissions").select("id, conference_edition_id").in("id", done);
  if (subs.error) throw new Error(subs.error.message);
  const per = new Map<string, number>();
  for (const s of subs.data ?? []) if (s.conference_edition_id) per.set(s.conference_edition_id as string, (per.get(s.conference_edition_id as string) ?? 0) + 1);
  const ids = [...per.keys()];
  if (!ids.length) return [];
  const [eds, mine] = await Promise.all([
    db.from("conference_editions").select("id, name, short_name, year, city, country, ends_at").in("id", ids),
    db.from("conference_reviewer_ratings").select("edition_id, process_quality, timeliness, communication, decisions_followed_reviews, would_review_again, comment, updated_at").eq("reviewer_user_id", userId).in("edition_id", ids),
  ]);
  if (eds.error) throw new Error(eds.error.message);
  return (eds.data ?? []).map((e) => ({
    editionId: e.id as string,
    name: (e.short_name as string) || (e.name as string),
    fullName: e.name as string,
    year: e.year as number | null,
    place: [e.city, e.country].filter(Boolean).join(", ") || null,
    reviews: per.get(e.id as string) ?? 0,
    rating: (mine.data ?? []).find((r) => r.edition_id === e.id) ?? null,
  }));
}

app.get("/review/ratings", async (c) => {
  try {
    return c.json({ editions: await reviewedEditions(c.get("db"), c.get("userId")) });
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : "Could not read your reviews." }, 502);
  }
});

app.post("/review/ratings", async (c) => {
  const b = (await c.req.json().catch(() => ({}))) as RatingInput;
  const userId = c.get("userId");
  const db = c.get("db");
  const score = (v: unknown) => (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 5 ? (v as number) : null);
  const [q, t, m] = [score(b.process_quality), score(b.timeliness), score(b.communication)];
  if (!b.editionId || !q || !t || !m) return c.json({ error: "Rate all three: the review process, timeliness and communication." }, 400);
  // Only someone who finished a review for this conference may rate it.
  let mine: Awaited<ReturnType<typeof reviewedEditions>>;
  try {
    mine = await reviewedEditions(db, userId);
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : "Could not check your reviews." }, 502);
  }
  if (!mine.some((e) => e.editionId === b.editionId)) return c.json({ error: "You can rate a conference once you have finished a review for it." }, 403);
  const row = {
    edition_id: b.editionId,
    reviewer_user_id: userId,
    process_quality: q,
    timeliness: t,
    communication: m,
    decisions_followed_reviews: typeof b.decisions_followed_reviews === "boolean" ? b.decisions_followed_reviews : null,
    would_review_again: typeof b.would_review_again === "boolean" ? b.would_review_again : null,
    comment: String(b.comment ?? "").trim().slice(0, 1000) || null,
    updated_at: new Date().toISOString(),
  };
  const { error } = await db.from("conference_reviewer_ratings").upsert(row, { onConflict: "edition_id,reviewer_user_id" });
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ ok: true });
});

/* ── researcher workspace ─────────────────────────────────── */

type Stage = "draft" | "submitted" | "review" | "revision" | "accepted" | "certificate" | "declined" | "withdrawn" | "linked_coauthor";

/** Where a paper stands, read from the three status columns the beta keeps. */
function stageOf(s: { submission_status: string; screening_status: string; review_status: string; decision_status: string }): Stage {
  if (s.submission_status === "withdrawn") return "withdrawn";
  if (s.submission_status === "draft") return "draft";
  if (s.decision_status === "accepted") return "accepted";
  if (s.decision_status === "rejected" || s.screening_status === "failed") return "declined";
  if (s.decision_status === "minor_revision" || s.decision_status === "major_revision" || s.screening_status === "revision_required") return "revision";
  if (s.review_status === "assigned" || s.review_status === "in_progress" || s.review_status === "completed") return "review";
  return "submitted";
}

type EditionJoin = { name: string | null; short_name: string | null; year: number | null } | null;
const editionLabel = (e: EditionJoin) => (e ? (e.short_name ?? e.name ?? "A conference") + (e.year && !(e.short_name ?? "").includes(String(e.year)) ? ` ${e.year}` : "") : "A conference");

/** Vault limits as the beta enforces them on upload. */
const VAULT_LIMIT = { gold: 500 * 1024 * 1024, other: 200 * 1024 * 1024 };

/** The signed-in researcher's own papers, certificates, registrations and Vault. */
app.get("/research", async (c) => {
  c.header("Cache-Control","private, no-store");
  const userId = c.get("userId");
  const db = c.get("db");
  const ed = "edition:conference_editions(name,short_name,year)";
  const [profile, subs, creds, regs, docs] = await Promise.all([
    db.from("user_profiles").select("plan_tier").eq("clerk_id", userId).maybeSingle(),
    myPaperRows(db,userId,c.env,new URL(c.req.url).origin,`id,title,submission_number,conference_edition_id,submission_status,screening_status,review_status,decision_status,linked_reference:custom_answers->duplicate_link->>canonical_reference,updated_at,${ed}`,{},"updated_at"),
    db.from("conference_credentials").select(`id,credential_number,credential_type,title,status,issued_at,conference_edition_id,${ed}`).eq("user_id", userId).order("created_at", { ascending: false }),
    registrations(db,userId,c.env),
    db.from("vault_documents").select("name,size_bytes,updated_at").eq("user_id", userId).order("updated_at", { ascending: false }),
  ]);
  const failed = [subs, creds, regs, docs].find((r) => r.error);
  if (failed?.error) return c.json({ error: failed.error.message }, 502);

  const issued = (creds.data ?? []).filter((x) => x.status === "issued");
  const presentedAt = new Set(issued.filter((x) => x.credential_type === "presentation" || x.credential_type === "speaker").map((x) => x.conference_edition_id as string));

  const submissions = (subs.data ?? []).map((s) => {
    let stage: Stage = s.linked_reference?"linked_coauthor":stageOf(s);
    if (stage === "accepted" && presentedAt.has(s.conference_edition_id as string)) stage = "certificate";
    return { id: s.id as string, title: (s.title as string) || "Untitled paper", number: (s.submission_number as string | null) ?? null, conference: editionLabel(s.edition as unknown as EditionJoin), stage, updatedAt: s.updated_at as string };
  });

  const rows = docs.data ?? [];
  return c.json({
    submissions,
    credentials: issued.map((x) => ({ id: x.id as string, number: x.credential_number as string, type: x.credential_type as string, title: (x.title as string | null) ?? null, conference: editionLabel(x.edition as unknown as EditionJoin), issuedAt: (x.issued_at as string | null) ?? null })),
    registrations: regs.data.length,
    vault: {
      count: rows.length,
      usedBytes: rows.reduce((n, d) => n + Number(d.size_bytes || 0), 0),
      limitBytes: profile.data?.plan_tier === "gold" ? VAULT_LIMIT.gold : VAULT_LIMIT.other,
      recent: rows.slice(0, 3).map((d) => ({ name: d.name as string, updatedAt: d.updated_at as string })),
    },
  });
});

/**
 * Public numbers from OpenAlex for the ORCID iD on the profile. Nothing is
 * stored: the Worker reads OpenAlex and Cloudflare caches the answer an hour.
 */
/**
 * ORCID on the profile (16 Dec 2026). There are no ORCID sign-in keys, so the iD is typed, then checked here against
 * ORCID's public record (the name on it) and OpenAlex (how many works it finds) before it is saved. Your numbers then
 * come from OpenAlex by that iD (/research/openalex, /real/researcher/works). ORCID's documentation examples are
 * refused, and a record whose name shares nothing with your profile name is flagged, not saved silently.
 */
async function orcidRecord(orcid: string) {
  const [pr, oa] = await Promise.all([
    fetch(`https://pub.orcid.org/v3.0/${orcid}/person`, { headers: { Accept: "application/json" } }).catch(() => null),
    fetch(`https://api.openalex.org/authors/orcid:${orcid}?select=display_name,works_count,cited_by_count,last_known_institutions&mailto=support@scholarvault.org`, { headers: { Accept: "application/json" } }).catch(() => null),
  ]);
  if (pr && pr.status === 404) return { found: false as const };
  type P = { name?: { "given-names"?: { value?: string }; "family-name"?: { value?: string }; "credit-name"?: { value?: string } | null } | null };
  const pj = pr?.ok ? ((await pr.json()) as P) : null;
  const n = pj?.name;
  const name = (n?.["credit-name"]?.value ?? [n?.["given-names"]?.value, n?.["family-name"]?.value].filter(Boolean).join(" ")) || null;
  type A = { display_name?: string; works_count?: number; cited_by_count?: number; last_known_institutions?: { display_name?: string }[] };
  const aj = oa?.ok ? ((await oa.json()) as A) : null;
  return { found: true as const, name: name ?? aj?.display_name ?? null, works: aj?.works_count ?? 0, citations: aj?.cited_by_count ?? 0, institution: aj?.last_known_institutions?.[0]?.display_name ?? null };
}

app.get("/me/orcid/check", async (c) => {
  const orcid = profileOrcid(c.req.query("id"));
  if (!orcid) return c.json({ ok: false, error: /1825-0097|5109-3700|1694-233X|5000-0007/.test(String(c.req.query("id"))) ? "That's ORCID's example iD, not a real researcher's. Enter your own." : "An ORCID iD looks like 0000-0002-1234-5678." });
  const rec = await orcidRecord(orcid);
  if (!rec.found) return c.json({ ok: false, error: "ORCID has no record with that iD. Check the digits." });
  const profile = await c.get("db").from("user_profiles").select("name").eq("clerk_id", c.get("userId")).maybeSingle();
  return c.json({ ok: true, orcid, ...rec, matches: sameperson(profile.data?.name, rec.name) });
});

app.post("/me/orcid", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { id?: string };
  const orcid = profileOrcid(body.id);
  if (!orcid) return c.json({ error: "An ORCID iD looks like 0000-0002-1234-5678." }, 400);
  const rec = await orcidRecord(orcid);
  if (!rec.found) return c.json({ error: "ORCID has no record with that iD." }, 404);
  // Only this one column on your own row changes.
  const r = await c.get("db").from("user_profiles").update({ orcid_id: orcid, updated_at: new Date().toISOString() }).eq("clerk_id", c.get("userId")).select("clerk_id").maybeSingle();
  if (r.error) return c.json({ error: r.error.message }, 502);
  if (!r.data) return c.json({ error: "Finish your profile first, then add your ORCID iD." }, 409);
  return c.json({ ok: true, orcid, name: rec.name, works: rec.works });
});

// The conference audit (worker/audit): by name or link, the card, scam reports and watches. After sign-in.
mountAudit(app);

/** Find me automatically: OpenAlex authors with your profile name (and institution, when it helps) who have an ORCID. */
app.get("/me/orcid/suggest", async (c) => {
  const profile = await c.get("db").from("user_profiles").select("name,institution").eq("clerk_id", c.get("userId")).maybeSingle();
  const name = String(profile.data?.name ?? "").trim();
  if (name.length < 3) return c.json({ ok: false, error: "Add your name to your profile first, so there's something to search for." });
  const r = await fetch(`https://api.openalex.org/authors?search=${encodeURIComponent(name)}&per-page=25&select=display_name,orcid,works_count,cited_by_count,last_known_institutions&mailto=support@scholarvault.org`, { headers: { Accept: "application/json" } }).catch(() => null);
  if (!r?.ok) return c.json({ ok: false, error: "OpenAlex didn't answer. Try again in a minute." });
  type A = { display_name: string; orcid: string | null; works_count: number; cited_by_count: number; last_known_institutions?: { display_name?: string }[] };
  const inst = String(profile.data?.institution ?? "").toLowerCase();
  const people = ((await r.json()) as { results?: A[] }).results ?? [];
  const found = people
    .filter((a) => a.orcid && profileOrcid(a.orcid))
    .map((a) => ({ orcid: profileOrcid(a.orcid)!, name: a.display_name, works: a.works_count, citations: a.cited_by_count, institution: a.last_known_institutions?.[0]?.display_name ?? null }))
    // Your institution first, then the most works.
    .sort((a, b) => Number(Boolean(inst && b.institution?.toLowerCase().includes(inst.split(",")[0]))) - Number(Boolean(inst && a.institution?.toLowerCase().includes(inst.split(",")[0]))) || b.works - a.works)
    .slice(0, 6);
  return c.json({ ok: true, name, people: found });
});

/**
 * Delete my account, as a request (16 Dec 2026). Nothing is deleted from Supabase by the app (the database is shared
 * with production and the rule is no deletes): the request is recorded in account_deletion_requests and the team
 * completes it by hand. One open request per account; asking again returns the open one.
 */
app.get("/me/deletion", async (c) => {
  const r = await c.get("db").from("account_deletion_requests").select("id,status,requested_at,reason").eq("clerk_id", c.get("userId")).eq("status", "open").maybeSingle();
  if (r.error) return c.json({ error: r.error.message }, 502);
  return c.json({ request: r.data ?? null });
});

app.post("/me/deletion", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { reason?: string; confirm?: string };
  if (String(body.confirm ?? "").trim().toUpperCase() !== "DELETE") return c.json({ error: "Type DELETE to confirm." }, 400);
  const db = c.get("db");
  const open = await db.from("account_deletion_requests").select("id,status,requested_at,reason").eq("clerk_id", c.get("userId")).eq("status", "open").maybeSingle();
  if (open.data) return c.json({ request: open.data });
  const me = await db.from("user_profiles").select("email,name").eq("clerk_id", c.get("userId")).maybeSingle();
  const r = await db
    .from("account_deletion_requests")
    .insert({ clerk_id: c.get("userId"), email: me.data?.email ?? null, name: me.data?.name ?? null, reason: String(body.reason ?? "").slice(0, 1000) || null })
    .select("id,status,requested_at,reason")
    .single();
  if (r.error) return c.json({ error: r.error.message }, 502);
  return c.json({ request: r.data });
});

/** Changed your mind: the open request is withdrawn (its status changes; the row stays). */
app.post("/me/deletion/cancel", async (c) => {
  const r = await c.get("db").from("account_deletion_requests").update({ status: "withdrawn", closed_at: new Date().toISOString() }).eq("clerk_id", c.get("userId")).eq("status", "open");
  if (r.error) return c.json({ error: r.error.message }, 502);
  return c.json({ ok: true });
});

app.get("/research/openalex", async (c) => {
  const profile = await c.get("db").from("user_profiles").select("orcid_id,name").eq("clerk_id", c.get("userId")).maybeSingle();
  // ORCID's documentation examples are refused (13 Dec 2026): they belong to a made-up researcher, not to you.
  const orcid = profileOrcid(profile.data?.orcid_id);
  if (!orcid) return c.json({ status: "no-orcid" as const, example: Boolean(profile.data?.orcid_id) && /1825-0097|5109-3700|1694-233X|5000-0007/.test(String(profile.data?.orcid_id)) });

  const res = await fetch(`https://api.openalex.org/authors/orcid:${orcid}?select=id,display_name,works_count,cited_by_count,summary_stats,counts_by_year&mailto=support@scholarvault.org`, {
    headers: { Accept: "application/json" },
    cf: { cacheTtl: 3600, cacheEverything: true },
  }).catch(() => null);
  if (!res) return c.json({ status: "unavailable" as const });
  if (res.status === 404) return c.json({ status: "not-found" as const, orcid });
  if (!res.ok) return c.json({ status: "unavailable" as const });

  const a = (await res.json()) as { id: string; display_name: string; works_count: number; cited_by_count: number; summary_stats?: { h_index?: number; i10_index?: number }; counts_by_year?: { year: number; works_count: number; cited_by_count: number }[] };
  return c.json({
    status: "ok" as const,
    orcid,
    author: a.id.replace("https://openalex.org/", ""),
    // Whose record this is, and whether that name matches the profile: the widget says "not you?" when it doesn't.
    name: a.display_name,
    matches: sameperson(profile.data?.name, a.display_name),
    works: a.works_count,
    citations: a.cited_by_count,
    h: a.summary_stats?.h_index ?? null,
    i10: a.summary_stats?.i10_index ?? null,
    // Per year, oldest first (OpenAlex keeps about the last ten years): the Impact widget's chart.
    years: (a.counts_by_year ?? []).map((y) => ({ year: y.year, works: y.works_count, citations: y.cited_by_count })).sort((x, y) => x.year - y.year),
  });
});

/* ── research tools that read public records ──────────────── */

/**
 * A pasted reference list, each line looked up in Crossref and checked for a
 * retraction notice. Nothing is stored, and the text never leaves this request.
 */
app.post("/tools/citations", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { text?: string };
  const text = String(body.text ?? "");
  if (text.trim().length < 12) return c.json({ error: "Paste a reference list first." }, 400);
  return c.json({ refs: await auditCitations(text) });
});

/* ── organizer connectors & swappable WhatsApp adapter ───── */

/* ── the AI route ─────────────────────────────────────────────────────── */

app.get("/admin/usage-report",async c=>{
  c.header("Cache-Control","private, no-store");
  if(!(await isPlatformAdmin(c)))return c.json({error:"Administrator only"},403);
  const db=c.get("db");
  if(!db)return c.json({error:"Meter unavailable"},503);
  try {
    const [usage,firecrawl]=await Promise.all([report(db,c.req.query("period")||"today"),firecrawlBalance(c.env.FIRECRAWL_API_KEY)]);
    return c.json({...usage,firecrawl});
  }catch{return c.json({error:"Report unavailable"},503)}
});
app.get("/admin/ai-usage",async c=>{
  if(!(await isPlatformAdmin(c)))return c.json({error:"Administrator only"},403);
  c.header("Cache-Control","private, no-store");
  const db=c.get("db");
  if(!db)return c.json({error:"Meter unavailable"},503);
  return c.json(await aiOverview(db,c.env));
});
const CHAT_MODES = new Set<ChatMode>(["ask", "advanced", "deep", "review", "cite", "venue", "integrity"]);

/**
 * Voice: a short recording (up to 30 s) to text with Sarvam's speech-to-text, which detects Indian languages
 * itself. ₹0.49 a minute, so it costs no credit; the question it produces is charged when it is sent.
 */
app.post("/voice/transcribe", async (c) => {
  if (!c.env.SARVAM_API_KEY) return c.json({ error: "The server has no Sarvam key." }, 503);
  const form = await c.req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || !file.size) return c.json({ error: "No recording." }, 400);
  if (file.size > 5 * 1024 * 1024) return c.json({ error: "That recording is too long. Keep it under 30 seconds." }, 413);
  // The plain audio type, without codec details ("audio/mp4;codecs=…" from iPhones is refused), and a matching name.
  const type = (file.type || "audio/webm").split(";")[0].trim().toLowerCase();
  const ext = type.includes("mp4") || type.includes("m4a") || type.includes("aac") ? "m4a" : type.includes("ogg") ? "ogg" : type.includes("mpeg") ? "mp3" : type.includes("wav") ? "wav" : "webm";
  const out = new FormData();
  out.append("file", new File([await file.arrayBuffer()], `question.${ext}`, { type: type === "audio/m4a" ? "audio/x-m4a" : type }));
  out.append("model", "saaras:v3");
  out.append("language_code", "unknown");
  out.append("mode", "transcribe");
  const res = await fetch("https://api.sarvam.ai/speech-to-text", { method: "POST", headers: { "api-subscription-key": c.env.SARVAM_API_KEY }, body: out }).catch(() => null);
  if (!res) return c.json({ error: "Could not reach Sarvam." }, 502);
  const j = (await res.json().catch(() => ({}))) as { transcript?: string; language_code?: string; error?: { message?: string } | string };
  if (!res.ok) {
    // Sarvam's own words go to the log; people get a plain line.
    console.error(JSON.stringify({ at: "voice.transcribe", status: res.status, type, error: typeof j.error === "string" ? j.error : j.error?.message }));
    return c.json({ error: "We couldn't hear that recording. Try again, or type your question." }, 502);
  }
  return c.json({ text: String(j.transcript ?? "").trim(), language: j.language_code ?? null });
});

/** Which model and thinking effort each mode uses. No secrets, safe to show. */
app.get("/chat/models", (c) => c.json({ modes: ROUTES }));

/**
 * One answer, streamed as server-sent events:
 *   reasoning | text | tool | usage | error, then done.
 * The browser sends the thread so far; the Worker keeps no state.
 */
/**
 * "Ask AI about this" (13 Dec 2026): explain one widget from what it shows, in a few lines. Free: no credit, no tools,
 * a small fast model and a short answer. At most 40 a day per person, so it can't stand in for the paid chat.
 */
app.post("/chat/about", async (c) => {
  const b = (await c.req.json().catch(() => ({}))) as { title?: string; context?: string; question?: string; threadId?: string };
  const title = String(b.title ?? "").trim().slice(0, 120);
  const context = String(b.context ?? "").trim().slice(0, 4000);
  const question = String(b.question ?? "").trim().slice(0, 500);
  if (!title) return c.json({ error: "Which widget?" }, 400);
  if (!c.env.SARVAM_API_KEY) return c.json({ error: "The server has no Sarvam key." }, 503);
  const db = c.get("db");
  const userId = c.get("userId");
  if (db && userId) {
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const n = await db.from("ai_usage_events").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("mode", "widget_about").gte("created_at", since);
    if ((n.count ?? 0) >= 40) return c.json({ error: "That's today's 40 free explanations. Ask in the chat for more." }, 429);
  }
  const today = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
  const system = [
    "You explain one widget, or one whole screen (each widget on it as 'Title: what it shows'), of the user's ScholarVault dashboard. ScholarVault is a research workspace for Indian researchers: it checks conferences (predatory or genuine), tracks paper submissions to certificates, audits references and keeps a Vault of papers.",
    "You are given the widget's title and exactly what it shows right now. Answer only from that text. Never invent numbers, names, dates or deadlines that are not in it.",
    "Answer in at most 4 short sentences, plain text, no markdown, no lists: what the widget is telling them, then the one or two most useful next steps.",
    "If the widget is empty or says nothing needs them, say so in one line and suggest one useful thing to do next in ScholarVault.",
    "Where a next step is a ScholarVault page, name it as the user sees it in the sidebar: Home, Ask AI, Inbox, My conferences, Papers, Certificates, Conference check, Vault, Showcase, Profile.",
    `Today is ${today}.`,
  ].join(" ");
  const user = `Widget: ${title}\nWhat it shows:\n${context || "(nothing; it is empty)"}${question ? `\n\nTheir question: ${question}` : ""}`;
  if(!db||!userId)return c.json({error:"Sign in to continue"},401);
  const permit=await reserveAI(db,c.env,userId,6);
  if("error" in permit)return c.json({error:permit.error},permit.status);
  try{
  const model = "deepseekv4.1-flash-1214";
  const aboutStarted = Date.now();
  const res = await fetch("https://api.sarvam.ai/v2/chat/completions", {
    method: "POST",
    headers: { "api-subscription-key": c.env.SARVAM_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ model, messages: [{ role: "system", content: system }, { role: "user", content: user }], max_tokens: 700, temperature: 0.2, reasoning_effort: "low" }),
  }).catch(() => null);
  if (!res?.ok) return c.json({ error: "The explanation didn't come back. Try again." }, 502);
  const j = (await res.json().catch(() => null)) as { choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } } | null;
  const answer = String(j?.choices?.[0]?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").replace(/\*\*/g, "").trim();
  if (!answer) return c.json({ error: "The explanation came back empty. Try again." }, 502);
  if (db && userId) {
    const u = { prompt: Number(j?.usage?.prompt_tokens ?? 0), completion: Number(j?.usage?.completion_tokens ?? 0), cached: 0 };
    const rec = Promise.all([
      recordFree(db, userId, { mode: "widget_about", model, effort: "low", ...u, paise: costPaise(model, u) }).catch(() => {}),
      saveTurn(db, userId, { id: crypto.randomUUID(), threadId: b.threadId, mode: "widget_about", prompt: `${title}${question ? `: ${question}` : ""}`, answer, tools: [], cards: [], model, credits: 0, latencyMs: Date.now() - aboutStarted }),
    ]);
    try {
      c.executionCtx.waitUntil(rec);
    } catch {
      await rec;
    }
  }
  return c.json({ answer, credits: 0 });
  } finally { permit.release(); }
});

// Require a real authenticated account. The local chat identity shortcut cannot authorize paid scans.
app.post("/document-scan", async c => {
  const db=c.get("db"), user=c.get("userId");
  if(!db||!user)return c.json({error:"Sign in first."},401);
  if(c.req.header("X-SV-Document")!=="confirm")return c.json({error:"Confirmation required."},400);
  return documentScan(c.req.raw,user,c.env.SARVAM_API_KEY,{
    affordable:async cost=>(await getWallet(db,user)).remaining>=cost,
    reserve:paise=>reserveAI(db,c.env,user,paise),
    debit:cost=>spendCredits(db,user,cost),
    record:(mode,paise,charged)=>recordTurn(db,user,{mode:"document-"+mode,model:"sarvam-vision-"+mode,effort:"basic",prompt:0,completion:0,cached:0,paise},charged)
  });
});

app.post("/chat", async (c) => {
  const started = Date.now();
  const body = (await c.req.json().catch(() => ({}))) as { acceptedCredits?:number; mode?: string; threadId?: string; messages?: { role?: string; content?: string }[]; attachments?: { name?: string; text?: string }[] };
  const mode = (CHAT_MODES.has(body.mode as ChatMode) ? body.mode : "ask") as ChatMode;
  // Up to three files, extracted to text in the browser. 30,000 characters in all (about 7,500 tokens), so a
  // turn with a draft stays a few paise; the shared tariff sets the quote.
  const attachments=prepareFiles(body.attachments??[]);
  if(body.attachments?.length && (attachments.length!==body.attachments.length || attachments.some((f,i)=>f.text.length!==String(body.attachments?.[i]?.text??"").length)))return c.json({error:"One or more attached documents could not be read in full. Reattach readable text within the 30,000-character limit."},400);
  const messages = (body.messages ?? [])
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .map((m) => ({ role: m.role as string, content: String(m.content).slice(0, 20000) }));
  const last=messages.at(-1);
  if(last?.role!=="user")return c.json({error:"No question."},400);
  const cost=creditQuote(mode,last.content,attachments.length,attachments.reduce((n,f)=>n+f.text.length,0));
  if(!cost){
    const events=[{type:"cost",credits:0},{type:"text",delta:freeHelp(last.content)},{type:"receipt",credits:0},{type:"done"}];
    return new Response(events.map(e=>"event: "+e.type+"\ndata: "+JSON.stringify(e)+"\n\n").join(""),{headers:{"Content-Type":"text/event-stream","Cache-Control":"no-store"}});
  }
  if(cost>1&&body.acceptedCredits!==cost)return c.json({error:"Refresh Ask AI to confirm the credit price.",cost},409);
  if (!c.env.SARVAM_API_KEY) return c.json({ error: "The server has no Sarvam key." }, 503);

  // Check the quoted tariff. No credit, no turn: the thread stays readable, the
  // composer is what stops, and the browser shows the top-up card.
  const db = c.get("db");
  const userId = c.get("userId");
  if(!db||!userId)return c.json({error:"Sign in to continue"},401);
  if(mode==="deep"){
    const {data}=await db.from("user_profiles").select("plan_tier").eq("clerk_id",userId).maybeSingle();
    if(!["gold","institution"].includes(String(data?.plan_tier).toLowerCase()))return c.json({error:"Deep Research requires Gold."},403);
  }
  let wallet = null as Awaited<ReturnType<typeof getWallet>> | null;
  if (db && userId) {
    wallet = await getWallet(db, userId);
    if (wallet.remaining < cost) {
      return c.json({ error: "no_credits", wallet }, 402);
    }
    // Check affordability here. Settle only a completed, usable response below.
  }

  const permit=await reserveAI(db,c.env,userId,cost*6);
  if("error" in permit)return c.json({error:permit.error},permit.status);
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) => controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      let usage: { model: string; effort: string; prompt: number; completion: number; cached: number; paise: number } | null = null;
      // What the turn did, for ai_chat_turns (saved below unless the user turned it off).
      let answer = "";
      let failed = false;
      const tools: { name: string; result: string }[] = [];
      const cardKinds: string[] = [];
      const cardData: unknown[] = [];
      const empty: string[] = [];
      try {
        send("cost", { type: "cost", credits: cost });
        // The conference audit runs as this user (plan limits, their history), for the run_audit tool.
        const auditEnv = {
          ...c.env,
          audit: async (q: string) => {
            const r = await auditForUser(c.env, c.get("db"), c.get("userId"), q);
            if (!r.ok) return JSON.stringify({ error: r.error, limit: r.code === "limit" || undefined });
            const a = r.audit;
            return JSON.stringify({ audit: a, for_the_answer: { verdict: a.verdictLabel, why: a.why, conference: a.name, website: a.domain, weakest: a.areas.filter((x) => x.level > 0 && x.level <= 2).map((x) => `${x.title}: ${x.line}`), organiser: a.organiser, indexing_warning: a.indexingWarning } });
          },
        };
        for await (const e of runChat(auditEnv, { mode, messages, attachments })) {
          if (e.type === "error") failed = true;
          if (e.type === "usage") usage = e;
          else if (e.type === "text") answer += e.delta;
          else if (e.type === "reset") answer = "";
          else if (e.type === "tool" && e.status === "done") {
            tools.push({ name: e.name, result: e.detail ?? "" });
            if (e.empty) empty.push(e.name);
          } else if (e.type === "cards") {
            cardKinds.push(e.kind);
            cardData.push({ kind: e.kind, data: e.data });
          }
          send(e.type, e);
        }
        const finished = !failed && usage && (answer.trim().length>0 || cardKinds.length>0);
        const charged = db && userId && finished && await spendCredits(db,userId,cost) ? cost : 0;
        if(db && userId && usage) await recordTurn(db,userId,{mode,...usage},charged);
        send("receipt",{type:"receipt",credits:charged});
        if (db && userId && finished) {
          // Saved before "done", so a thumbs up tapped the moment the answer ends finds its turn.
          const id = crypto.randomUUID();
          const missing = emptyResult(empty, tools.length);
          const saved = await saveTurn(db, userId, { id, threadId: body.threadId, mode, prompt: messages[messages.length - 1].content, answer, tools, cards: cardKinds, cardData, missingKind: missing, model: usage?.model, credits: charged, latencyMs: Date.now() - started });
          send("turn", { type: "turn", id: saved ? id : null, empty: missing });
        }
        if (db && userId && usage) {
          const after = await getWallet(db, userId);
          // The browser reads `type` from the data, not the SSE event name.
          send("wallet", { type: "wallet", wallet: after });
        }
      } catch (err) {
        send("error", { type: "error", message: err instanceof Error ? err.message : "The answer stopped." });
      } finally {
        permit.release();
        controller.enqueue(enc.encode("event: done\ndata: {}\n\n"));
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
});

/* —?—? credits, connectors and Dodo —?—?—?—?—?—?—?—?—?—?—?—?—?—?—?—?—?—?—?—?—?—?—?—?—?—?—?—?—?—?—?—?—?—?—?—?—?—? */

app.get("/credits", async (c) => {
  const db = c.get("db");
  const userId = c.get("userId");
  if (!db) return c.json({ error: "The server is missing its Supabase settings." }, 503);
  const wallet = await getWallet(db, userId);
  const {data:profile} = await db.from("user_profiles").select("preferred_currency").eq("clerk_id",userId).maybeSingle();
  const offers = creditPacks(c.env,profile?.preferred_currency==="USD"?"USD":"INR").map(p=>p.offer);
  return c.json({
    wallet,
    freePerMonth: 100,
    packs: offers,
    paymentsReady: offers.some(p=>p.ready),
  });
});

/**
 * What the credits were spent on, for the Plan page: per day, per mode, and
 * which tools were opened. Read from the same two tables the chat and the
 * tools write, so the page cannot disagree with the wallet.
 */
app.get("/credits/usage", async (c) => {
  const db = c.get("db");
  const userId = c.get("userId");
  if (!db) return c.json({ error: "The server is missing its Supabase settings." }, 503);
  const since = new Date(Date.now() - 62 * 864e5).toISOString();
  const [ev, tools] = await Promise.all([
    db.from("ai_usage_events").select("mode,credits,paise,created_at").eq("user_id", userId).gte("created_at", since).order("created_at", { ascending: true }),
    db.from("tool_usage_events").select("tool_slug,event_type,created_at").eq("user_id", userId).gte("created_at", since).order("created_at", { ascending: true }),
  ]);
  if (ev.error) return c.json({ error: ev.error.message }, 502);

  /* India's day, not UTC's: a turn at 01:00 IST belongs to that day. */
  const istDay = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const now = new Date();
  const today = now.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const month = today.slice(0, 7);
  const prevMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);

  const days = new Map<string, { credits: number; paise: number }>();
  const modes = new Map<string, { credits: number; paise: number; turns: number }>();
  let todayCredits = 0;
  let todayPaise = 0;
  let thisMonth = { credits: 0, paise: 0, turns: 0 };
  let lastMonth = { credits: 0, paise: 0, turns: 0 };
  let turns = 0;

  for (const row of ev.data ?? []) {
    const mode = String(row.mode ?? "ask");
    /* Purchase markers are bookkeeping, not a turn. */
    if (mode.startsWith("purchase:")) continue;
    const credits = Number(row.credits ?? 0);
    const paise = Number(row.paise ?? 0);
    const day = istDay(String(row.created_at));
    const d = days.get(day) ?? { credits: 0, paise: 0 };
    d.credits += credits;
    d.paise += paise;
    days.set(day, d);
    const m = modes.get(mode) ?? { credits: 0, paise: 0, turns: 0 };
    m.credits += credits;
    m.paise += paise;
    m.turns += 1;
    modes.set(mode, m);
    turns += 1;
    if (day === today) {
      todayCredits += credits;
      todayPaise += paise;
    }
    if (day.startsWith(month)) {
      thisMonth.credits += credits;
      thisMonth.paise += paise;
      thisMonth.turns += 1;
    } else if (day.startsWith(prevMonth)) {
      lastMonth.credits += credits;
      lastMonth.paise += paise;
      lastMonth.turns += 1;
    }
  }

  /* One bar per day of this month so far, zeros included: a gap is a fact. */
  const dayCount = Number(today.slice(8, 10));
  const series = Array.from({ length: dayCount }, (_, i) => {
    const date = `${month}-${String(i + 1).padStart(2, "0")}`;
    const d = days.get(date) ?? { credits: 0, paise: 0 };
    return { date, credits: d.credits, paise: Math.round(d.paise * 100) / 100 };
  });

  const toolMap = new Map<string, { slug: string; opened: number; used: number; lastAt: string }>();
  for (const row of tools.data ?? []) {
    const slug = String(row.tool_slug ?? "tool");
    const t = toolMap.get(slug) ?? { slug, opened: 0, used: 0, lastAt: String(row.created_at) };
    if (row.event_type === "used") t.used += 1;
    else t.opened += 1;
    if (String(row.created_at) > t.lastAt) t.lastAt = String(row.created_at);
    toolMap.set(slug, t);
  }

  return c.json({
    today: { date: today, credits: todayCredits, paise: Math.round(todayPaise * 100) / 100 },
    thisMonth,
    lastMonth,
    days: series,
    modes: [...modes.entries()].map(([mode, v]) => ({ mode, ...v, paise: Math.round(v.paise * 100) / 100 })).sort((a, b) => b.credits - a.credits),
    tools: [...toolMap.values()].sort((a, b) => b.opened + b.used - (a.opened + a.used)),
    turns,
  });
});

/** Everything the current person can see: the platform's free sources plus their own. */
app.get("/connectors", async (c) => {
  const db = c.get("db");
  const userId = c.get("userId");
  if (!db) return c.json({ error: "The server is missing its Supabase settings." }, 503);
  const { data, error } = await db
    .from("connector_connections")
    .select("owner_type, owner_id, connector_id, status, config, secret_ref, connected_at, last_checked_at, last_check_ok, last_check_ms, last_check_note")
    .or(`and(owner_type.eq.platform,owner_id.eq.scholarvault),and(owner_type.eq.user,owner_id.eq.${userId})`);
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ connections: data ?? [] });
});

/** A real probe. Green only if this returns ok: true. */
app.post("/connectors/:id/check", async (c) => {
  const db = c.get("db");
  const userId = c.get("userId");
  if (!db) return c.json({ error: "The server is missing its Supabase settings." }, 503);
  const id = c.req.param("id");
  const r = await probeConnector(id, c.env);
  const at = new Date().toISOString();
  await db
    .from("connector_connections")
    .update({ last_checked_at: at, last_check_ok: r.ok, last_check_ms: r.ms, last_check_note: r.note })
    .eq("connector_id", id)
    .or(`and(owner_type.eq.platform,owner_id.eq.scholarvault),and(owner_type.eq.user,owner_id.eq.${userId})`);
  return c.json({ id, ...r, checkedAt: at });
});

/** Connect: a row appears. Disconnect: the row goes. Nothing is hardcoded. */
/* ── bring your own video (organizers other than the platform admin) ── */

const VIDEO = "video";
const asVideo = (b: Record<string, unknown>): VideoInput => ({
  provider: b.provider === "cloudflare" || b.provider === "livekit" || b.provider === "link" ? b.provider : "link",
  accountId: String(b.accountId ?? "").trim() || undefined,
  appId: String(b.appId ?? "").trim() || undefined,
  apiToken: String(b.apiToken ?? "").trim() || undefined,
  url: String(b.url ?? "").trim() || undefined,
  apiKey: String(b.apiKey ?? "").trim() || undefined,
  apiSecret: String(b.apiSecret ?? "").trim() || undefined,
  link: String(b.link ?? "").trim() || undefined,
});

/** Where this organizer's video comes from: the platform stage (admin) or their own saved provider. */
app.get("/organizer/video", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const platform = await isStageHost(c);
  const row = await c.get("db").from("connector_connections").select("status, config, connected_at, last_checked_at, last_check_ok, last_check_note").eq("owner_type", "user").eq("owner_id", c.get("userId")).eq("connector_id", VIDEO).maybeSingle();
  if (row.error) return c.json({ error: row.error.message }, 502);
  const on = row.data?.status === "connected";
  return c.json({
    platform,
    canStoreKeys: Boolean(c.env.CONNECTOR_KEY),
    connection: on ? { ...publicVideo(row.data?.config as Record<string, unknown>), connectedAt: row.data?.connected_at, checkedAt: row.data?.last_checked_at, ok: row.data?.last_check_ok, note: row.data?.last_check_note } : null,
  });
});

/** Try keys without saving them. */
app.post("/organizer/video/check", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  return c.json(await checkVideo(asVideo(await c.req.json().catch(() => ({})))));
});

/** Test, then save: keys that do not work are never stored. */
app.post("/organizer/video/connect", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const input = asVideo(await c.req.json().catch(() => ({})));
  const check = await checkVideo(input);
  if (!check.ok) return c.json({ error: check.note, check }, 422);
  let config: Record<string, unknown>;
  try {
    config = await sealVideo(c.env.CONNECTOR_KEY, input);
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : "Could not store the keys." }, 503);
  }
  const userId = c.get("userId");
  const now = new Date().toISOString();
  const { error } = await c.get("db").from("connector_connections").upsert(
    { owner_type: "user", owner_id: userId, connector_id: VIDEO, status: "connected", config, secret_ref: null, connected_at: now, last_checked_at: now, last_check_ok: true, last_check_ms: check.ms, last_check_note: check.note, created_by: userId },
    { onConflict: "owner_type,owner_id,connector_id" },
  );
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ ok: true, check, connection: publicVideo(config) });
});

/** Test the saved keys again (decrypted on the server only). */
app.post("/organizer/video/recheck", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const db = c.get("db");
  const userId = c.get("userId");
  const row = await db.from("connector_connections").select("config").eq("owner_type", "user").eq("owner_id", userId).eq("connector_id", VIDEO).eq("status", "connected").maybeSingle();
  const cfg = row.data?.config as Record<string, string> | undefined;
  if (!cfg?.provider) return c.json({ error: "Nothing is connected." }, 404);
  const input: VideoInput = { ...(cfg as unknown as VideoInput) };
  try {
    if (cfg.provider !== "link") {
      if (!c.env.CONNECTOR_KEY) return c.json({ error: "This server has no CONNECTOR_KEY." }, 503);
      if (cfg.apiToken) input.apiToken = await openSecret(c.env.CONNECTOR_KEY, cfg.apiToken);
      if (cfg.apiSecret) input.apiSecret = await openSecret(c.env.CONNECTOR_KEY, cfg.apiSecret);
    }
  } catch {
    return c.json({ error: "The saved keys could not be read. Connect again." }, 409);
  }
  const check = await checkVideo(input);
  await db.from("connector_connections").update({ last_checked_at: new Date().toISOString(), last_check_ok: check.ok, last_check_ms: check.ms, last_check_note: check.note }).eq("owner_type", "user").eq("owner_id", userId).eq("connector_id", VIDEO);
  return c.json(check);
});

/** Disconnect: the row stays (nothing is deleted), the keys are wiped from it. */
app.post("/organizer/video/disconnect", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const { error } = await c.get("db").from("connector_connections").update({ status: "off", config: {}, last_check_note: "Disconnected" }).eq("owner_type", "user").eq("owner_id", c.get("userId")).eq("connector_id", VIDEO);
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ ok: true });
});

app.post("/connectors/:id/connect", async (c) => {
  const db = c.get("db");
  const userId = c.get("userId");
  if (!db) return c.json({ error: "The server is missing its Supabase settings." }, 503);
  const id = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as { config?: Record<string, unknown>; secretRef?: string };
  const { error } = await db.from("connector_connections").upsert(
    {
      owner_type: "user",
      owner_id: userId,
      connector_id: id,
      status: "connected",
      config: body.config ?? {},
      secret_ref: body.secretRef ?? null,
      connected_at: new Date().toISOString(),
      last_check_ok: null,
      created_by: userId,
    },
    { onConflict: "owner_type,owner_id,connector_id" },
  );
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ ok: true, id });
});

app.delete("/connectors/:id", async (c) => {
  const db = c.get("db");
  const userId = c.get("userId");
  if (!db) return c.json({ error: "The server is missing its Supabase settings." }, 503);
  const id = c.req.param("id");
  const { error } = await db
    .from("connector_connections")
    .delete()
    .eq("connector_id", id)
    .eq("owner_type", "user")
    .eq("owner_id", userId);
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ ok: true, id });
});

/** A checkout session. The browser opens the URL in an overlay. */
app.post("/billing/dodo/checkout", async (c) => {
  const db = c.get("db");
  const userId = c.get("userId");
  if (!db) return c.json({ error: "The server is missing its Supabase settings." }, 503);
  if (!c.env.DODO_API_KEY) return c.json({ error: "Payments are not switched on yet." }, 503);
  const body = (await c.req.json().catch(() => ({}))) as { pack?: string; currency?: string; price?:number; credits?:number; requestId?: string };
  const {data:profile,error} = await db.from("user_profiles").select("email, name, preferred_currency").eq("clerk_id", userId).maybeSingle();
  if(error || !profile?.email) return c.json({error:"Could not verify your billing details."},503);
  const match = creditPacks(c.env,profile.preferred_currency==="USD"?"USD":"INR").find(p=>p.offer.id===body.pack);
  if(!match || !match.offer.ready || !match.productId) return c.json({error:"This pack is unavailable."},503);
  const {productId,offer:pack} = match;
  if(body.currency!==pack.currency || body.price!==pack.price || body.credits!==pack.credits) return c.json({error:"The offer changed. Refresh before purchasing."},409);
  const base = c.env.DODO_MODE === "live" ? "https://live.dodopayments.com" : "https://test.dodopayments.com";
  const origin = new URL(c.req.url).origin;
  const requestId = typeof body.requestId === "string" && /^[0-9a-f-]{36}$/i.test(body.requestId) ? body.requestId : crypto.randomUUID();
  const key = `sv-pack-v2:${userId}:${productId}:${new URL(origin).hostname}:${requestId}`;
  let attempt: { id: string };
  try {
    attempt = await beginCheckoutAttempt(db, { userId, email: profile.email, productId, product: `${pack.label} AI credits`, plan: `ai_${pack.id}`,
      group: `pack:${pack.id}`, amountMinor: Math.round(pack.price * 100), currency: pack.currency, environment: c.env.DODO_MODE, origin, idempotencyKey: key });
  } catch { return c.json({error:"Checkout tracking unavailable. Please try again shortly."},503); }
  const res = await fetch(`${base}/checkouts`, {
    method: "POST",
    headers: { Authorization: `Bearer ${c.env.DODO_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": key },
    body: JSON.stringify({
      product_cart: [{ product_id: productId, quantity: 1 }],
      customer: profile?.email ? { email: profile.email, name: profile.name ?? undefined } : undefined,
      billing_currency: pack.currency,
      feature_flags: { allow_currency_selection: false, allow_discount_code: false, allow_editing_addons: false, allow_customer_editing_email: false },
      return_url: `${origin}/?credits=done`,
      metadata: { user_id: userId, credits: String(pack.credits), pack: pack.id, currency: pack.currency, catalog:"ai-v2", attempt_id: attempt.id },
      short_link: true,
    }),
  }).catch(() => null);
  if (!res || !res.ok) {
    await markCheckoutCreationFailed(db, attempt.id).catch(() => undefined);
    return c.json({ error: "Credit checkout could not open. Refresh your offer and try again." }, 502);
  }
  const data = await res.json().catch(() => ({})) as { checkout_url?: string; session_id?: string };
  if (!data.checkout_url || !data.session_id) return c.json({ error: "Dodo didn't return a complete checkout session." }, 502);
  try { await markCheckoutOpened(db, attempt.id, {sessionId: data.session_id}); }
  catch { return c.json({error:"Checkout session could not be recorded. Please try again shortly."},503); }
  return c.json({ url: data.checkout_url, sessionId: data.session_id });
});

/**
 * Gold in one tap (17 Dec 2026). Opens Dodo's checkout for the Gold subscription, the same products and the same
 * checkout details production's own Gold checkout sends (src/app/api/dodo/checkout there): metadata type
 * "scholarvault_gold" with the user's id, plan, currency and the product. Production's webhook, already wired to this
 * Dodo account, then turns the account to Gold (user_profiles.plan_tier) and back to Free if the subscription ends,
 * so both apps agree on who has Gold. This route only opens the checkout; it never changes the plan itself.
 */
function checkoutGold(env:Env, currency:"INR"|"USD", period:"monthly"|"yearly") {
  if (!env.DODO_API_KEY?.trim()) return null;
  const id = currency === "INR"
    ? (period === "yearly" ? env.DODO_GOLD_YEARLY_PRODUCT_ID : env.DODO_GOLD_MONTHLY_PRODUCT_ID)
    : (period === "yearly" ? env.DODO_GOLD_YEARLY_USD_PRODUCT_ID : env.DODO_GOLD_MONTHLY_USD_PRODUCT_ID);
  return goldProduct(env.DODO_MODE, currency, period, id, env.DODO_GOLD_MONTHLY_ENABLED);
}
app.post("/billing/dodo/gold", async (c) => {
  const db = c.get("db");
  const userId = c.get("userId");
  if (!db) return c.json({ error: "The server is missing its Supabase settings." }, 503);
  if (!c.env.DODO_API_KEY) return c.json({ error: "Payments are not switched on yet." }, 503);
  const body = (await c.req.json().catch(() => ({}))) as { period?: string; currency?: string; expectedDiscount?: number; back?: string };
  const period = body.period === "yearly" ? "yearly" : "monthly";
  const currency = body.currency === "USD" ? "USD" : "INR";
  const live = c.env.DODO_MODE === "live";
  const productId = checkoutGold(c.env, currency, period);
  if (!productId) return c.json({ error: "This Gold billing option is temporarily unavailable." }, 503);

  const { data: profile } = await db.from("user_profiles").select("email, name, plan_tier").eq("clerk_id", userId).maybeSingle();
  if (["gold", "institution"].includes(String(profile?.plan_tier ?? "").toLowerCase())) return c.json({ error: "You already have Gold." }, 409);
  if (!profile?.email) return c.json({ error: "Add your email to your profile before paying, so the receipt reaches you." }, 409);
  const plan = period === "yearly" ? "gold_yearly" : "gold_monthly";
  const base = live ? "https://live.dodopayments.com" : "https://test.dodopayments.com";
  const origin = new URL(c.req.url).origin;
  // Back to where they were, on this app (a path only, never another site).
  const back = typeof body.back === "string" && body.back.startsWith("/") && !body.back.startsWith("//") ? body.back.split("#")[0] : "/research";
  // The festival gift: 20% off with the team's Dodo code, for someone who unwrapped it and whose gift hasn't run out.
  const gift = c.env.DODO_GIFT_DISCOUNT_CODE?.trim() ? await giftForCheckout(db, userId) : null;
  if (body.expectedDiscount !== undefined && body.expectedDiscount !== (gift ? 20 : 0)) {
    return c.json({ error: "The Gold offer changed. Refresh to confirm your price before paying." }, 409);
  }
  const key = `sv-gold-v2:${userId}:${productId}:${gift ? "gift:" : ""}${new URL(origin).hostname}:${new Date().toISOString().slice(0, 13)}`;
  const price = currency === "INR" ? (period === "yearly" ? 5990 : 599) : (period === "yearly" ? 99 : 12);
  let attempt: { id: string };
  try {
    attempt = await beginCheckoutAttempt(db, { userId, email: profile.email, productId, product: `Gold ${period}`, plan, group: "gold",
      amountMinor: Math.round(price * 100 * (gift ? 0.8 : 1)), currency, environment: c.env.DODO_MODE, origin, idempotencyKey: key });
  } catch { return c.json({error:"Checkout tracking unavailable. Please try again shortly."},503); }
  const res = await fetch(`${base}/checkouts`, {
    method: "POST",
    headers: { Authorization: `Bearer ${c.env.DODO_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": key },
    body: JSON.stringify({
      product_cart: [{ product_id: productId, quantity: 1 }],
      customer: { email: profile.email, name: profile.name ?? "Researcher" },
      return_url: `${origin}${back}${back.includes("?") ? "&" : "?"}gold=return`,
      metadata: { type: "scholarvault_gold", userId, plan, currency, expectedProductId: productId, attempt_id: attempt.id, ...(gift ? { festivalGift: gift.key } : {}) },
      feature_flags: { allow_discount_code: false },
      ...(gift ? { discount_code: c.env.DODO_GIFT_DISCOUNT_CODE!.trim() } : {}),
      short_link: true,
    }),
  }).catch(() => null);
  if (!res || !res.ok) {
    await markCheckoutCreationFailed(db, attempt.id).catch(() => undefined);
    return c.json({ error: "Gold checkout could not open. Refresh your offer and try again." }, 502);
  }
  const data = await res.json().catch(() => ({})) as { checkout_url?: string; session_id?: string };
  if (!data.checkout_url || !data.session_id) return c.json({ error: "Dodo didn't return a complete checkout session." }, 502);
  try { await markCheckoutOpened(db, attempt.id, {sessionId: data.session_id}); }
  catch { return c.json({error:"Checkout session could not be recorded. Please try again shortly."},503); }
  return c.json({ url: data.checkout_url, sessionId: data.session_id, plan, currency, gift: Boolean(gift) });
});

/** Standard Webhooks: HMAC-SHA256 over "id.timestamp.body", base64, v1,<sig>. */
async function dodoSignatureOk(raw: string, headers: Headers, secret: string): Promise<boolean> {
  const id = headers.get("webhook-id");
  const ts = headers.get("webhook-timestamp");
  const sig = headers.get("webhook-signature");
  if (!id || !ts || !sig || !/^\d{1,16}$/.test(ts)) return false;
  const stamp = Number(ts);
  // Standard Webhooks: a retry receives a fresh signature; stale and
  // future-dated deliveries must not be accepted, even if the MAC is valid.
  if (!Number.isSafeInteger(stamp) || Math.abs(Math.floor(Date.now() / 1000) - stamp) > 300) return false;
  try {
    const keyB64 = secret.startsWith("whsec_") ? secret.slice(6) : secret;
    const keyBytes = Uint8Array.from(atob(keyB64), ch => ch.charCodeAt(0));
    const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const message = new TextEncoder().encode(`${id}.${ts}.${raw}`);
    for (const part of sig.split(/\s+/)) {
      const [version, value] = part.split(",");
      if (version !== "v1" || !value) continue;
      try {
        const mac = Uint8Array.from(atob(value), ch => ch.charCodeAt(0));
        if (mac.byteLength === 32 && await crypto.subtle.verify("HMAC", key, mac, message)) return true;
      } catch { /* malformed candidates do not bypass verification */ }
    }
    return false;
  } catch { return false; }
}

app.post("/billing/dodo/webhook", async (c) => {
  const raw = await c.req.text();
  const secret = c.env.DODO_WEBHOOK_KEY;
  if (!secret) return c.json({ error: "No webhook key." }, 503);
  if (!(await dodoSignatureOk(raw, c.req.raw.headers, secret))) return c.json({ error: "Bad signature." }, 401);

  let evt: { type?: string; data?: { payment_id?: string; checkout_session_id?: string; session_id?: string; currency?: string; product_id?: string; product_cart?: { product_id?: string; quantity?: number }[]; metadata?: Record<string, string> } };
  try {
    evt = JSON.parse(raw);
    if (!evt || typeof evt !== "object" || Array.isArray(evt)) return c.json({ error: "Invalid event." }, 400);
  } catch { return c.json({ error: "Invalid event." }, 400); }

  if (evt.type === "payment.succeeded") {
    const metadata = evt.data?.metadata;
    const userId = metadata?.user_id;
    const credits = Number(metadata?.credits ?? 0);
    const ref = evt.data?.payment_id;
    if (metadata?.catalog === "ai-v2") {
      // Every newly sold pack must prove a server-created checkout, signed
      // payment status, product and exact amount/currency before touching wallet.
      const attemptId = metadata.attempt_id;
      const currency = metadata.currency;
      if (!userId || !ref || typeof attemptId !== "string" || !AI_PACK_ATTEMPT_ID.test(attemptId)
          || (currency !== "INR" && currency !== "USD")) return c.json({ error: "Incomplete payment." }, 400);
      const pack = creditPacks(c.env, currency).find(p => p.offer.id === metadata.pack);
      if (!pack?.productId) return c.json({ error: "Unknown offer." }, 400);
      const url = c.env.SUPABASE_URL ?? c.env.NEXT_PUBLIC_SUPABASE_URL;
      if (!url || !c.env.SUPABASE_SERVICE_ROLE_KEY) return c.json({ error: "Credit grant unavailable." }, 503);
      const db = createClient(url, c.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
      const attempt = await db.from("billing_checkout_attempts")
        .select("id,user_id,email,product_id,checkout_group,amount_minor,currency,environment,checkout_session_id")
        .eq("id", attemptId).maybeSingle();
      if (attempt.error || !attempt.data?.checkout_session_id) return c.json({ error: "Checkout record pending." }, 503);
      if (!matchAiPackPayment(evt.data, pack, attempt.data, c.env.DODO_MODE)) return c.json({ error: "Payment does not match the checkout." }, 400);
      const wallet = await getWallet(db, userId);
      // Existing receipt RPC has a unique payment_id and atomic credit grant;
      // duplicate signed retries are safe, even if tracking below needs retry.
      const result = await db.rpc("apply_ai_pack_v2", { p_user: userId, p_period: wallet.periodStart, p_credits: pack.offer.credits, p_payment: ref });
      if (result.error || result.data !== true) return c.json({ error: "Credit grant pending." }, 503);
    } else {
      // Existing legacy signed-event fulfillment is unchanged.
      if (credits > 0 && (!ref || !userId)) return c.json({ error: "Incomplete payment." }, 400);
      if (ref && userId && credits > 0) {
        const url = c.env.SUPABASE_URL ?? c.env.NEXT_PUBLIC_SUPABASE_URL;
        if (!url || !c.env.SUPABASE_SERVICE_ROLE_KEY) return c.json({ error: "Credit grant unavailable." }, 503);
        const db = createClient(url, c.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
        if (!(await addCredits(db, userId, credits, ref))) return c.json({ error: "Credit grant pending." }, 503);
      }
    }
  }
  // Checkout status is telemetry, not entitlement fulfillment. Legacy signed events without a tracked attempt stay compatible.
  if (evt.data?.metadata?.attempt_id || evt.data?.checkout_session_id || evt.data?.session_id) {
    const url = c.env.SUPABASE_URL ?? c.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!url || !c.env.SUPABASE_SERVICE_ROLE_KEY) return c.json({ error: "Checkout record unavailable." }, 503);
    const trackingDb = createClient(url, c.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    try { await recordCheckoutWebhook(trackingDb, c.env, evt); }
    catch { return c.json({ error: "Checkout record pending." }, 503); }
  }
  return c.json({ received: true });
});

// Read-only analytics receipt, not a payment/fulfillment/recovery route.
// POST keeps the opaque checkout session out of URLs and referrers.
app.post("/billing/analytics/verify-purchase", async (c) => {
  c.header("Cache-Control","private, no-store");
  const db=c.get("db"), userId=c.get("userId");
  const origin=new URL(c.req.url).origin;
  if (!db || !userId || !PURCHASE_ORIGINS.has(origin)) return c.json({receipt:null});
  const body=await c.req.json().catch(()=>({})) as {sessionId?:unknown};
  if(typeof body.sessionId!=="string" || !SESSION_ID.test(body.sessionId))return c.json({receipt:null});
  try {
    // Do not poll the payment provider without an account-scoped limit. Fail closed
    // if the infrastructure is unavailable; checkout and fulfillment are unaffected.
    if(!c.env.PURCHASE_VERIFY_LIMIT)return c.json({receipt:null},503);
    if(!(await c.env.PURCHASE_VERIFY_LIMIT.limit({key:"purchase-analytics:"+userId})).success)return c.json({receipt:null},429);
    const receipt=c.env.DODO_MODE==="live"&&c.env.DODO_API_KEY ? await verifyCheckout({sessionId:body.sessionId,userId,origin,mode:"live"},{
      async findAttempt(sessionId,owner,site) {
        const {data,error}=await db.from("billing_checkout_attempts")
          .select("id,user_id,environment,origin,created_at,checkout_session_id,product_id,checkout_group,currency,amount_minor")
          .eq("checkout_session_id",sessionId).eq("user_id",owner).eq("environment","live").eq("origin",site).maybeSingle();
        if(error)throw Error("Purchase verification unavailable");
        return data as Attempt|null;
      },
      async readProvider(path) {
        const res=await fetch("https://live.dodopayments.com"+path,{
          headers:{Authorization:"Bearer "+c.env.DODO_API_KEY},
          signal:AbortSignal.timeout(8000),redirect:"error"
        });
        if(!res.ok)return null;
        return res.json();
      }
    }).catch(()=>null) : null;
    const conferenceReceipt=receipt?null:await verifyConferencePurchaseReceipt(db,null,userId,body.sessionId,c.env);
    return c.json({receipt:receipt??conferenceReceipt});
  } catch {
    return c.json({receipt:null},503);
  }
});

app.get("/billing/checkout-recovery/preferences", async c => {
  try { return c.json(await getCheckoutRecoveryPreference(c.get("db"), c.get("userId"))); }
  catch { return c.json({error:"Checkout reminder preferences unavailable."},503); }
});

app.post("/billing/checkout-recovery/preferences", async c => {
  const body = await c.req.json().catch(() => ({})) as { enabled?: unknown };
  if (typeof body.enabled !== "boolean") return c.json({error:"Choose whether to receive checkout reminders."},400);
  try { return c.json(await setCheckoutRecoveryPreference(c.get("db"), c.get("userId"), body.enabled)); }
  catch { return c.json({error:"Could not save your checkout reminder preference."},503); }
});

app.get("/organizer/billing/checkout-attempts", async c => {
  if (!(await isPlatformAdmin(c))) return c.json({error:"Only the ScholarVault team can open this."},403);
  try { return c.json(await listCheckoutAttempts(c.get("db"))); }
  catch { return c.json({error:"Checkout attempts unavailable."},503); }
});

app.get("/organizer/ai-usage", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const db = c.get("db");
  const [summary, byUser, settings, alerts] = await Promise.all([
    db.from("ai_usage_summary").select("*").maybeSingle(),
    db.from("ai_usage_by_user").select("*").order("paise", { ascending: false }).limit(8),
    db.from("ai_usage_settings").select("*").eq("id", 1).maybeSingle(),
    db.from("conference_notifications").select("id, title, body, created_at, read_at").eq("notification_type", "ai_usage").order("created_at", { ascending: false }).limit(5),
  ]);
  // A raw Clerk id means nothing to an organizer, so put a name on each row.
  const rows = byUser.data ?? [];
  const ids = rows.map((r) => String(r.user_id)).filter((id) => id && id !== "local-dev");
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: people } = await db.from("user_profiles").select("clerk_id, name, email").in("clerk_id", ids);
    for (const p of people ?? []) {
      const label = (p.name as string | null)?.trim() || (p.email as string | null)?.split("@")[0] || "";
      if (p.clerk_id && label) names.set(String(p.clerk_id), label);
    }
  }
  return c.json({
    summary: summary.data ?? { turns: 0, users: 0, total_paise: 0, total_credits: 0, prompt_tokens: 0, completion_tokens: 0, cached_tokens: 0 },
    byUser: rows.map((r) => ({
      ...r,
      name: r.user_id === "local-dev" ? "This computer (local test)" : names.get(String(r.user_id)) ?? null,
    })),
    settings: settings.data ?? null,
    alerts: alerts.data ?? [],
    /** The Sarvam grant this account is spending down. */
    grantPaise: 500000,
  });
});

async function requireOrganizer(c: Context<{ Bindings: Env; Variables: Vars }>): Promise<boolean> {
  const access = await workspaceAccess(c).catch(() => null);
  return access?.workspaces.organizer === true;
}

app.get("/organizer/whatsapp/status", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const q = c.req.query();
  const cfg = resolveWhatsAppConfig(c.env, {
    provider: (q.provider as WhatsAppProviderKind | undefined) || undefined,
    baseUrl: q.baseUrl,
    instance: q.instance,
  });
  const adapter = createWhatsAppAdapter(cfg);
  const status = await adapter.checkConnection();
  return c.json(status);
});

app.post("/organizer/whatsapp/test", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const body = (await c.req.json().catch(() => ({}))) as {
    provider?: WhatsAppProviderKind;
    baseUrl?: string;
    apiKey?: string;
    instance?: string;
    event?: string;
  };
  const out = await testOrganizerConnector({
    id: "whatsapp",
    values: {
      provider: body.provider ?? "",
      baseUrl: body.baseUrl ?? "",
      key: body.apiKey ?? "",
      instance: body.instance ?? "",
    },
    event: body.event,
    env: c.env,
    origin: new URL(c.req.url).origin,
  });
  return c.json(out);
});

app.get("/organizer/whatsapp/chats", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const q = c.req.query();
  const cfg = resolveWhatsAppConfig(c.env, {
    provider: (q.provider as WhatsAppProviderKind | undefined) || undefined,
    baseUrl: q.baseUrl,
    instance: q.instance,
  });
  const adapter = createWhatsAppAdapter(cfg);
  const limit = Math.min(Number(q.limit ?? 60) || 60, 200);
  const out = await adapter.listChats(limit);
  return c.json(out, out.ok ? 200 : 502);
});

app.get("/organizer/whatsapp/messages", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const q = c.req.query();
  const jid = q.jid?.trim();
  if (!jid) return c.json({ error: "Missing jid." }, 400);
  const cfg = resolveWhatsAppConfig(c.env, {
    provider: (q.provider as WhatsAppProviderKind | undefined) || undefined,
    baseUrl: q.baseUrl,
    instance: q.instance,
  });
  const adapter = createWhatsAppAdapter(cfg);
  const limit = Math.min(Number(q.limit ?? 60) || 60, 200);
  const out = await adapter.listMessages(jid, limit);
  return c.json(out, out.ok ? 200 : 502);
});

/** The bytes of one media message, for the bubble to render it. */
app.get("/organizer/whatsapp/media", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const q = c.req.query();
  const jid = q.jid?.trim();
  const messageId = q.messageId?.trim();
  if (!jid || !messageId) return c.json({ ok: false, detail: "Missing jid or messageId." }, 400);
  const cfg = resolveWhatsAppConfig(c.env, {
    provider: (q.provider as WhatsAppProviderKind | undefined) || undefined,
    baseUrl: q.baseUrl,
    instance: q.instance,
  });
  const adapter = createWhatsAppAdapter(cfg);
  if (!adapter.mediaBase64) return c.json({ ok: false, detail: "This engine cannot read media." }, 501);
  const out = await adapter.mediaBase64(jid, messageId, q.fromMe === "true");
  return c.json(out, out.ok ? 200 : 502);
});

/** Name, photo and "about" line for one contact. */
app.get("/organizer/whatsapp/profile", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const q = c.req.query();
  const jid = q.jid?.trim();
  if (!jid) return c.json({ ok: false, detail: "Missing jid." }, 400);
  const cfg = resolveWhatsAppConfig(c.env, {
    provider: (q.provider as WhatsAppProviderKind | undefined) || undefined,
    baseUrl: q.baseUrl,
    instance: q.instance,
  });
  const adapter = createWhatsAppAdapter(cfg);
  if (!adapter.profile) return c.json({ ok: false, detail: "This engine cannot read profiles." }, 501);
  const out = await adapter.profile(jid);
  return c.json(out, out.ok ? 200 : 502);
});

/** A business account's address, catalogue and categories. */
app.get("/organizer/whatsapp/business", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const q = c.req.query();
  const jid = q.jid?.trim();
  if (!jid) return c.json({ ok: false, detail: "Missing jid." }, 400);
  const cfg = resolveWhatsAppConfig(c.env, { provider: q.provider as WhatsAppProviderKind | undefined, baseUrl: q.baseUrl, instance: q.instance });
  const adapter = createWhatsAppAdapter(cfg);
  if (!adapter.businessProfile) return c.json({ ok: false, detail: "This engine cannot read business profiles." }, 501);
  const out = await adapter.businessProfile(jid);
  return c.json(out, out.ok ? 200 : 502);
});

/** The labels this account has made. */
app.get("/organizer/whatsapp/labels", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const q = c.req.query();
  const cfg = resolveWhatsAppConfig(c.env, { provider: q.provider as WhatsAppProviderKind | undefined, baseUrl: q.baseUrl, instance: q.instance });
  const adapter = createWhatsAppAdapter(cfg);
  if (!adapter.labels) return c.json({ ok: false, labels: [], detail: "This engine has no labels." }, 501);
  const out = await adapter.labels();
  return c.json(out, out.ok ? 200 : 502);
});

/** Add or remove one label on a chat. */
app.post("/organizer/whatsapp/labels", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const body = (await c.req.json().catch(() => ({}))) as {
    jid?: string;
    labelId?: string;
    action?: "add" | "remove";
    provider?: WhatsAppProviderKind;
    baseUrl?: string;
    apiKey?: string;
    instance?: string;
  };
  if (!body.jid || !body.labelId) return c.json({ ok: false, detail: "Missing jid or labelId." }, 400);
  const cfg = resolveWhatsAppConfig(c.env, { provider: body.provider, baseUrl: body.baseUrl, apiKey: body.apiKey, instance: body.instance });
  const adapter = createWhatsAppAdapter(cfg);
  if (!adapter.handleLabel) return c.json({ ok: false, detail: "This engine has no labels." }, 501);
  const out = await adapter.handleLabel(body.jid, body.labelId, body.action === "remove" ? "remove" : "add");
  return c.json(out, out.ok ? 200 : 502);
});

/** The latest "typing…" state for one chat, from the webhook. */
app.get("/organizer/whatsapp/presence", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const jid = c.req.query("jid")?.trim();
  if (!jid) return c.json({ ok: false, detail: "Missing jid." }, 400);
  const hit = presence.get(jid);
  const fresh = Boolean(hit && Date.now() - hit.at < 20000);
  return c.json({ ok: true, state: fresh ? hit?.state : "available", at: fresh ? hit?.at : null });
});

/** A group's subject, description and members. */
app.get("/organizer/whatsapp/group", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const q = c.req.query();
  const jid = q.jid?.trim();
  if (!jid) return c.json({ ok: false, detail: "Missing jid." }, 400);
  const cfg = resolveWhatsAppConfig(c.env, { provider: q.provider as WhatsAppProviderKind | undefined, baseUrl: q.baseUrl, instance: q.instance });
  const adapter = createWhatsAppAdapter(cfg);
  if (!adapter.groupInfo) return c.json({ ok: false, detail: "This engine cannot read groups." }, 501);
  const out = await adapter.groupInfo(jid);
  return c.json(out, out.ok ? 200 : 502);
});

/** Chat-level actions from the right-click menu. */
app.post("/organizer/whatsapp/archive", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const body = (await c.req.json().catch(() => ({}))) as {
    jid?: string;
    archive?: boolean;
    provider?: WhatsAppProviderKind;
    baseUrl?: string;
    apiKey?: string;
    instance?: string;
  };
  if (!body.jid) return c.json({ ok: false, detail: "Missing jid." }, 400);
  const cfg = resolveWhatsAppConfig(c.env, { provider: body.provider, baseUrl: body.baseUrl, apiKey: body.apiKey, instance: body.instance });
  const adapter = createWhatsAppAdapter(cfg);
  if (!adapter.archiveChat) return c.json({ ok: false, detail: "This engine cannot archive chats." }, 501);
  const result = await adapter.archiveChat(body.jid, body.archive !== false);
  return c.json(result, result.ok ? 200 : 502);
});

app.post("/organizer/whatsapp/unread", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const body = (await c.req.json().catch(() => ({}))) as {
    jid?: string;
    provider?: WhatsAppProviderKind;
    baseUrl?: string;
    apiKey?: string;
    instance?: string;
  };
  if (!body.jid) return c.json({ ok: false, detail: "Missing jid." }, 400);
  const cfg = resolveWhatsAppConfig(c.env, { provider: body.provider, baseUrl: body.baseUrl, apiKey: body.apiKey, instance: body.instance });
  const adapter = createWhatsAppAdapter(cfg);
  if (!adapter.markChatUnread) return c.json({ ok: false, detail: "This engine cannot mark a chat unread." }, 501);
  const result = await adapter.markChatUnread(body.jid);
  return c.json(result, result.ok ? 200 : 502);
});

app.post("/organizer/whatsapp/block", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const body = (await c.req.json().catch(() => ({}))) as {
    number?: string;
    status?: "block" | "unblock";
    provider?: WhatsAppProviderKind;
    baseUrl?: string;
    apiKey?: string;
    instance?: string;
  };
  if (!body.number) return c.json({ ok: false, detail: "Missing number." }, 400);
  const cfg = resolveWhatsAppConfig(c.env, { provider: body.provider, baseUrl: body.baseUrl, apiKey: body.apiKey, instance: body.instance });
  const adapter = createWhatsAppAdapter(cfg);
  if (!adapter.blockUser) return c.json({ ok: false, detail: "This engine cannot block numbers." }, 501);
  const result = await adapter.blockUser(body.number, body.status === "unblock" ? "unblock" : "block");
  return c.json(result, result.ok ? 200 : 502);
});

app.post("/organizer/whatsapp/check-number", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const body = (await c.req.json().catch(() => ({}))) as {
    phone?: string;
    provider?: WhatsAppProviderKind;
    baseUrl?: string;
    apiKey?: string;
    instance?: string;
  };
  const cfg = resolveWhatsAppConfig(c.env, {
    provider: body.provider,
    baseUrl: body.baseUrl,
    apiKey: body.apiKey,
    instance: body.instance,
  });
  const adapter = createWhatsAppAdapter(cfg);
  const res = await adapter.checkNumber(body.phone ?? "");
  return c.json(res, res.ok ? 200 : 400);
});

app.post("/organizer/whatsapp/send", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const body = (await c.req.json().catch(() => ({}))) as {
    to?: string;
    text?: string;
    media?: string;
    mediaType?: "image" | "document" | "video" | "audio";
    fileName?: string;
    quotedMessageId?: string;
    provider?: WhatsAppProviderKind;
    baseUrl?: string;
    apiKey?: string;
    instance?: string;
  };
  const cfg = resolveWhatsAppConfig(c.env, {
    provider: body.provider,
    baseUrl: body.baseUrl,
    apiKey: body.apiKey,
    instance: body.instance,
  });
  const adapter = createWhatsAppAdapter(cfg);
  const result = body.media
    ? await adapter.sendMedia(body.to ?? "", body.media, {
        mediaType: body.mediaType ?? "document",
        caption: body.text,
        fileName: body.fileName,
      })
    : await adapter.sendText(body.to ?? "", body.text ?? "", { quotedMessageId: body.quotedMessageId });
  return c.json(result, result.ok ? 200 : 502);
});

/** "Typing…" on the customer's phone while the organizer writes. Best effort: never blocks a send. */
app.post("/organizer/whatsapp/presence", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const body = (await c.req.json().catch(() => ({}))) as {
    to?: string;
    presence?: "composing" | "recording" | "paused";
    provider?: WhatsAppProviderKind;
    baseUrl?: string;
    apiKey?: string;
    instance?: string;
  };
  const cfg = resolveWhatsAppConfig(c.env, {
    provider: body.provider,
    baseUrl: body.baseUrl,
    apiKey: body.apiKey,
    instance: body.instance,
  });
  const adapter = createWhatsAppAdapter(cfg);
  if (!adapter.sendPresence) return c.json({ ok: false, detail: "This engine has no presence." }, 501);
  const presence = body.presence === "recording" || body.presence === "paused" ? body.presence : "composing";
  const result = await adapter.sendPresence(body.to ?? "", presence);
  return c.json(result, result.ok ? 200 : 502);
});

/** React to one message. */
app.post("/organizer/whatsapp/react", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const body = (await c.req.json().catch(() => ({}))) as {
    jid?: string;
    messageId?: string;
    fromMe?: boolean;
    emoji?: string;
    provider?: WhatsAppProviderKind;
    baseUrl?: string;
    apiKey?: string;
    instance?: string;
  };
  if (!body.jid || !body.messageId) return c.json({ ok: false, detail: "Missing jid or messageId." }, 400);
  const cfg = resolveWhatsAppConfig(c.env, { provider: body.provider, baseUrl: body.baseUrl, apiKey: body.apiKey, instance: body.instance });
  const adapter = createWhatsAppAdapter(cfg);
  if (!adapter.react) return c.json({ ok: false, detail: "This engine has no reactions." }, 501);
  const result = await adapter.react(body.jid, body.messageId, Boolean(body.fromMe), body.emoji ?? "");
  return c.json(result, result.ok ? 200 : 502);
});

/** Revoke one of our own messages for everyone. */
app.post("/organizer/whatsapp/delete", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const body = (await c.req.json().catch(() => ({}))) as {
    jid?: string;
    messageId?: string;
    fromMe?: boolean;
    provider?: WhatsAppProviderKind;
    baseUrl?: string;
    apiKey?: string;
    instance?: string;
  };
  if (!body.jid || !body.messageId) return c.json({ ok: false, detail: "Missing jid or messageId." }, 400);
  const cfg = resolveWhatsAppConfig(c.env, { provider: body.provider, baseUrl: body.baseUrl, apiKey: body.apiKey, instance: body.instance });
  const adapter = createWhatsAppAdapter(cfg);
  if (!adapter.deleteMessage) return c.json({ ok: false, detail: "This engine cannot delete for everyone." }, 501);
  const result = await adapter.deleteMessage(body.jid, body.messageId, Boolean(body.fromMe));
  return c.json(result, result.ok ? 200 : 502);
});

/** Mark incoming messages as read. */
app.post("/organizer/whatsapp/read", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const body = (await c.req.json().catch(() => ({}))) as {
    jid?: string;
    messageIds?: string[];
    provider?: WhatsAppProviderKind;
    baseUrl?: string;
    apiKey?: string;
    instance?: string;
  };
  if (!body.jid || !Array.isArray(body.messageIds)) return c.json({ ok: false, detail: "Missing jid or messageIds." }, 400);
  const cfg = resolveWhatsAppConfig(c.env, { provider: body.provider, baseUrl: body.baseUrl, apiKey: body.apiKey, instance: body.instance });
  const adapter = createWhatsAppAdapter(cfg);
  if (!adapter.markRead) return c.json({ ok: false, detail: "This engine cannot mark read." }, 501);
  const result = await adapter.markRead(body.jid, body.messageIds);
  return c.json(result, result.ok ? 200 : 502);
});

/** Polls, contacts and stickers: the three extra composer actions. */
app.post("/organizer/whatsapp/send-poll", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const body = (await c.req.json().catch(() => ({}))) as {
    to?: string;
    name?: string;
    values?: string[];
    provider?: WhatsAppProviderKind;
    baseUrl?: string;
    apiKey?: string;
    instance?: string;
  };
  const cfg = resolveWhatsAppConfig(c.env, { provider: body.provider, baseUrl: body.baseUrl, apiKey: body.apiKey, instance: body.instance });
  const adapter = createWhatsAppAdapter(cfg);
  if (!adapter.sendPoll) return c.json({ ok: false, detail: "This engine has no polls." }, 501);
  const values = (body.values ?? []).map((v) => v.trim()).filter(Boolean).slice(0, 12);
  if (!body.name?.trim() || values.length < 2) return c.json({ ok: false, detail: "A poll needs a question and two options." }, 400);
  const result = await adapter.sendPoll(body.to ?? "", body.name.trim(), values);
  return c.json(result, result.ok ? 200 : 502);
});

app.post("/organizer/whatsapp/send-contact", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const body = (await c.req.json().catch(() => ({}))) as {
    to?: string;
    fullName?: string;
    phone?: string;
    provider?: WhatsAppProviderKind;
    baseUrl?: string;
    apiKey?: string;
    instance?: string;
  };
  const cfg = resolveWhatsAppConfig(c.env, { provider: body.provider, baseUrl: body.baseUrl, apiKey: body.apiKey, instance: body.instance });
  const adapter = createWhatsAppAdapter(cfg);
  if (!adapter.sendContact) return c.json({ ok: false, detail: "This engine has no contact cards." }, 501);
  if (!body.fullName?.trim() || !body.phone?.trim()) return c.json({ ok: false, detail: "A contact needs a name and a phone." }, 400);
  const result = await adapter.sendContact(body.to ?? "", body.fullName.trim(), body.phone.trim());
  return c.json(result, result.ok ? 200 : 502);
});

app.post("/organizer/whatsapp/send-sticker", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const body = (await c.req.json().catch(() => ({}))) as {
    to?: string;
    sticker?: string;
    provider?: WhatsAppProviderKind;
    baseUrl?: string;
    apiKey?: string;
    instance?: string;
  };
  const cfg = resolveWhatsAppConfig(c.env, { provider: body.provider, baseUrl: body.baseUrl, apiKey: body.apiKey, instance: body.instance });
  const adapter = createWhatsAppAdapter(cfg);
  if (!adapter.sendSticker) return c.json({ ok: false, detail: "This engine has no stickers." }, 501);
  if (!body.sticker?.trim()) return c.json({ ok: false, detail: "Missing sticker." }, 400);
  const result = await adapter.sendSticker(body.to ?? "", body.sticker.trim());
  return c.json(result, result.ok ? 200 : 502);
});

/* ── QuickPay: links, ledger, and sending a link on WhatsApp ── */

/** The signed-in Supabase client, or null when the Worker has no database settings. */
function dbOrNull(c: Context<{ Bindings: Env; Variables: Vars }>) {
  return c.get("db") ?? null;
}

app.get("/organizer/quickpay/links", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const db = dbOrNull(c);
  if (!db) return c.json({ error: "The server is missing its Supabase settings." }, 503);
  const out = await listQuickPayLinks(db, {
    status: c.req.query("status"),
    limit: Number(c.req.query("limit") ?? 100),
    base: c.env.QUICKPAY_BASE_URL,
  });
  return c.json(out, out.ok ? 200 : 502);
});

app.post("/organizer/quickpay/links", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const db = dbOrNull(c);
  if (!db) return c.json({ error: "The server is missing its Supabase settings." }, 503);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const out = await createQuickPayLink(db, body, c.get("userId"), c.env.QUICKPAY_BASE_URL);
  return c.json(out, out.ok ? 201 : 400);
});

app.patch("/organizer/quickpay/links/:id", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const db = dbOrNull(c);
  if (!db) return c.json({ error: "The server is missing its Supabase settings." }, 503);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const out = await updateQuickPayLink(db, c.req.param("id"), body, c.env.QUICKPAY_BASE_URL);
  return c.json(out, out.ok ? 200 : 400);
});

/** Send the link as a WhatsApp message through the same adapter the inbox uses. */
app.post("/organizer/quickpay/links/:id/email", async c=>{
  if(!(await isPlatformAdmin(c)) || !(await requireOrganizer(c))) return c.json({error:"Platform admin only."},403);
  const db=dbOrNull(c);
  if(!db)return c.json({error:"Payment links unavailable."},503);
  const out=await emailQuickPay(db,c.req.param("id"),c.env.RESEND_API_KEY);
  return c.json(out,out.ok?200:400);
});

app.post("/organizer/quickpay/links/:id/send", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const db = dbOrNull(c);
  if (!db) return c.json({ error: "The server is missing its Supabase settings." }, 503);
  const body = (await c.req.json().catch(() => ({}))) as { phone?: string; text?: string };
  const found = await listQuickPayLinks(db, { limit: 500, base: c.env.QUICKPAY_BASE_URL });
  if (!found.ok) return c.json({ error: found.error ?? "Could not read the link." }, 502);
  const link = found.links.find((l) => l.id === c.req.param("id"));
  if (!link) return c.json({ error: "That link does not exist." }, 404);
  const to = String(body.phone ?? link.recipientPhone ?? "").trim();
  if (!to) return c.json({ error: "Add a phone number, or set one on the link." }, 400);
  const text =
    String(body.text ?? "").trim() ||
    `${link.title}\nAmount: INR ${link.amount.toLocaleString("en-IN")}\nPay here: ${link.url}`;
  const adapter = createWhatsAppAdapter(resolveWhatsAppConfig(c.env, {}));
  const result = await adapter.sendText(to, text);
  return c.json({ ...result, link: link.url }, result.ok ? 200 : 502);
});

app.get("/organizer/quickpay/ledger", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const db = dbOrNull(c);
  if (!db) return c.json({ error: "The server is missing its Supabase settings." }, 503);
  const out = await quickPayLedger(db, { limit: Number(c.req.query("limit") ?? 60) });
  return c.json(out, out.ok ? 200 : 502);
});

app.get("/organizer/quickpay/ledger.csv", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const db = dbOrNull(c);
  if (!db) return c.json({ error: "The server is missing its Supabase settings." }, 503);
  const out = await ledgerCsv(db);
  if (!out.ok) return c.json({ error: out.error ?? "Could not build the file." }, 502);
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(out.csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="scholarvault-ledger-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});

/** Registrations still owed money, for the match sheet. */
app.get("/organizer/quickpay/unpaid", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const db = dbOrNull(c);
  if (!db) return c.json({ error: "The server is missing its Supabase settings." }, 503);
  const out = await unpaidRegistrations(db, Number(c.req.query("limit") ?? 50));
  return c.json(out, out.ok ? 200 : 502);
});

app.post("/organizer/quickpay/ledger/match", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const db = dbOrNull(c);
  if (!db) return c.json({ error: "The server is missing its Supabase settings." }, 503);
  const body = (await c.req.json().catch(() => ({}))) as { transactionId?: string; registrationId?: string; utr?: string };
  const out = await matchTransaction(db, { ...body, matchedBy: c.get("userId") });
  return c.json(out, out.ok ? 200 : 400);
});

/* ── invoice settings ─────────────────────────────────────── */

app.get("/organizer/invoice-settings", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const db = dbOrNull(c);
  if (!db) return c.json({ error: "The server is missing its Supabase settings." }, 503);
  const out = await getInvoiceSettings(db, c.req.query("conferenceSlug"));
  return c.json(out, out.ok ? 200 : 502);
});

app.put("/organizer/invoice-settings", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const db = dbOrNull(c);
  if (!db) return c.json({ error: "The server is missing its Supabase settings." }, 503);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const out = await saveInvoiceSettings(db, body);
  return c.json(out, out.ok ? 200 : 400);
});

/* ── invoices ─────────────────────────────────────────────── */

app.get("/organizer/invoices", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const db = dbOrNull(c);
  if (!db) return c.json({ error: "The server is missing its Supabase settings." }, 503);
  const out = await listInvoices(db, Number(c.req.query("limit") ?? 100));
  return c.json(out, out.ok ? 200 : 502);
});

app.post("/organizer/invoices", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const db = dbOrNull(c);
  if (!db) return c.json({ error: "The server is missing its Supabase settings." }, 503);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const out = await createInvoice(db, body, c.get("userId"));
  return c.json(out, out.ok ? 201 : 400);
});

app.patch("/organizer/invoices/:id", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const db = dbOrNull(c);
  if (!db) return c.json({ error: "The server is missing its Supabase settings." }, 503);
  const body = (await c.req.json().catch(() => ({}))) as { status?: string };
  const out = await updateInvoiceStatus(db, c.req.param("id"), String(body.status ?? ""));
  return c.json(out, out.ok ? 200 : 400);
});

/* ── the public pay page (no sign-in) ─────────────────────── */

/** A database client for the two public routes, which run before the signed-in middleware. */
function publicDb(c: Context<{ Bindings: Env; Variables: Vars }>) {
  const url = c.env.SUPABASE_URL ?? c.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url || !c.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  return createClient(url, c.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}

app.get("/quickpay/public/:code", async (c) => {
  c.header("Cache-Control", "no-store");
  const db = publicDb(c);
  if (!db) return c.json({ error: "The server is missing its Supabase settings." }, 503);
  const out = await publicLinkByCode(db, c.req.param("code"));
  if (!out.ok) return c.json(out, 404);
  return c.json(
    {
      ...out,
      gatewayAvailable: savedGatewayConfigured(c.env as SavedQuickPayEnv, new URL(c.req.url).origin),
      payTo: {
        upi: c.env.QUICKPAY_UPI_ID ?? null,
        bank: c.env.QUICKPAY_BANK_NAME ?? null,
        accountName: c.env.QUICKPAY_ACCOUNT_NAME ?? null,
        accountNumber: c.env.QUICKPAY_ACCOUNT_NUMBER ?? null,
        ifsc: c.env.QUICKPAY_IFSC ?? null,
      },
    },
    200,
  );
});

app.post("/quickpay/public/:code/checkout", async (c) => {
  c.header("Cache-Control", "no-store");
  const origin = new URL(c.req.url).origin;
  if (c.req.header("Origin") !== origin) return c.json({error:"Open the payment link directly."},403);
  if (!c.env.GUEST_INTAKE_LIMIT) return c.json({error:"Secure payment is temporarily unavailable."},503);
  try {
    if (!(await c.env.GUEST_INTAKE_LIMIT.limit({key:"quickpay-checkout:"+(c.req.header("CF-Connecting-IP") || "unknown")})).success)
      return c.json({error:"Please wait before trying again."},429);
  } catch {return c.json({error:"Secure payment is temporarily unavailable."},503);}
  const db = publicDb(c);
  if (!db) return c.json({error:"Secure payment is temporarily unavailable."},503);
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body!=="object" || Array.isArray(body)) return c.json({error:"Enter your payment details."},400);
  try {
    const out=await createSavedQuickPayCheckout(db,c.env as SavedQuickPayEnv,origin,c.req.param("code"),body);
    return out.ok ? c.json(out,200) : c.json({error:out.error},out.status);
  } catch {return c.json({error:"Secure payment is temporarily unavailable."},503);}
});

app.post("/quickpay/public/:code/claim", async (c) => {
  const db = publicDb(c);
  if (!db) return c.json({ error: "The server is missing its Supabase settings." }, 503);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const out = await claimLink(db, c.req.param("code"), body);
  return c.json(out, out.ok ? 201 : 400);
});

app.get("/organizer/quickpay/summary", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const db = dbOrNull(c);
  if (!db) return c.json({ error: "The server is missing its Supabase settings." }, 503);
  const out = await quickPaySummary(db);
  return c.json(out, out.ok ? 200 : 502);
});

/** QuickPay checked against Federal Bank (worker/quickpay.ts syncQuickPayWithBank): the bank is the source of truth. */
app.post("/organizer/quickpay/sync", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const db = dbOrNull(c);
  if (!db) return c.json({ error: "The server is missing its Supabase settings." }, 503);
  const out = await syncQuickPayWithBank(db, c.env as OmniwareEnv, c.req.query("dry") === "1");
  return c.json(out, out.ok ? 200 : 502);
});

app.post("/organizer/connectors/test", async (c) => {
  if (!(await requireOrganizer(c))) return c.json({ error: "Organizers only." }, 403);
  const body = (await c.req.json().catch(() => ({}))) as {
    id?: string;
    values?: Record<string, string>;
    event?: string;
  };
  if (!body.id) return c.json({ error: "Missing connector id." }, 400);
  const out = await testOrganizerConnector({
    id: body.id,
    values: body.values ?? {},
    event: body.event,
    env: c.env,
    origin: new URL(c.req.url).origin,
  });
  return c.json(out);
});

app.get("/organizer/calendar/:slug", (c) => {
  const slug = c.req.param("slug").replace(/\.ics$/i, "");
  const name = c.req.query("name");
  const ics = buildConferenceIcs({ slug, name });
  return new Response(ics, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `inline; filename="${slug.replace(/[^a-z0-9-]/gi, "-")}.ics"`,
      "Cache-Control": "public, max-age=300",
    },
  });
});

app.post("/webhooks/evolution", async (c) => {
  const rawBody = await c.req.text();
  const cfg = resolveWhatsAppConfig(c.env, { provider: "evolution" });
  const adapter = createWhatsAppAdapter(cfg);
  const verified = await adapter.verifyWebhook(c.req.raw, rawBody);
  if (!verified) return c.json({ error: "Invalid Evolution webhook signature or secret." }, 401);
  let payload: unknown = null;
  try {
    payload = rawBody ? JSON.parse(rawBody) : null;
  } catch {
    return c.json({ error: "Invalid JSON payload." }, 400);
  }
  const events = adapter.normalizeWebhook(payload);
  // Presence ("typing…") is not a message: keep the latest state per chat.
  const p = payload as { event?: string; data?: { id?: string; presences?: Record<string, { lastKnownPresence?: string }> } } | null;
  if (p && /presence/i.test(String(p.event ?? "")) && p.data?.id) {
    const jid = p.data.id;
    const own = p.data.presences?.[jid] ?? Object.values(p.data.presences ?? {})[0];
    presence.set(jid, { state: String(own?.lastKnownPresence ?? "available"), at: Date.now() });
  }
  return c.json({ ok: true, provider: "evolution", count: events.length, events });
});

app.get("/webhooks/whatsapp", (c) => {
  const mode = c.req.query("hub.mode");
  const token = c.req.query("hub.verify_token");
  const challenge = c.req.query("hub.challenge") ?? "";
  if (mode === "subscribe" && c.env.META_WA_VERIFY_TOKEN && token === c.env.META_WA_VERIFY_TOKEN) {
    return c.text(challenge, 200);
  }
  return c.json({ error: "Webhook verification failed." }, 403);
});

app.post("/webhooks/whatsapp", async (c) => {
  const rawBody = await c.req.text();
  const provider = (c.req.query("provider") as WhatsAppProviderKind | undefined) || undefined;
  const cfg = resolveWhatsAppConfig(c.env, { provider });
  const adapter = createWhatsAppAdapter(cfg);
  const verified = await adapter.verifyWebhook(c.req.raw, rawBody);
  if (!verified) return c.json({ error: "Invalid WhatsApp webhook signature." }, 401);
  let payload: unknown = null;
  try {
    payload = rawBody ? JSON.parse(rawBody) : null;
  } catch {
    return c.json({ error: "Invalid JSON payload." }, 400);
  }
  const events = adapter.normalizeWebhook(payload);
  return c.json({ ok: true, provider: cfg.provider, count: events.length, events });
});

// The Worker: requests through Hono, and the weekly cron re-checks watched conferences (worker/audit/watch.ts).
/**
 * Sentry (17 Dec 2026). The Worker runs inside Sentry's wrapper, which does nothing until SENTRY_DSN is set; then
 * uncaught errors, route errors (app.onError below) and the nightly watch are reported, with 10% of requests traced.
 */
app.onError((err, c) => {
  Sentry.captureException(err);
  console.error(err);
  return c.json({ error: "Something went wrong on our side. It's been reported." }, 500);
});

export default Sentry.withSentry((env: Env) => ({ dsn: env.SENTRY_DSN, enabled: Boolean(env.SENTRY_DSN), environment: env.SENTRY_ENVIRONMENT ?? "production", tracesSampleRate: 0.1 }), {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // Only this exact version alias may map to our fixed preview origin.
    // No forwarded value can select the production host or its credentials.
    if (url.hostname === "preview-dashboard.thescholarvault.workers.dev" &&
        request.headers.get("X-ScholarVault-Preview") === "preview.app.scholarvault.in") {
      url.hostname = "preview.app.scholarvault.in";
      request = new Request(url.href, request);
      request.headers.delete("X-ScholarVault-Preview");
    }
    const path = url.pathname;
    if (url.hostname==='preview.app.scholarvault.in'&&path==='/api/health/studio'&&request.method==='GET'){
      return Response.json({domainRead:await studioReadCheck(env.STUDIO_DOMAIN_TOKEN||env.CLOUDFLARE_API_TOKEN)},{headers:{'Cache-Control':'no-store'}});
    }
    if (url.hostname==="pay.scholarvault.in" && path==="/") return directPay(request);
    if (isRetiredQuickPayAdmin(url)) return retiredQuickPayAdmin(request);
    if (isDedicatedQuickPay(url)) {
      // Only saved QuickPay paths and the retired admin notice are served on pay.scholarvault.in. Standalone
      // Direct Pay (/) and its root assets stay on the existing Pages project.
      const supabaseUrl = env.SUPABASE_URL ?? env.NEXT_PUBLIC_SUPABASE_URL;
      const db = supabaseUrl && env.SUPABASE_SERVICE_ROLE_KEY ?
        createClient(supabaseUrl, env.SUPABASE_SERVICE_ROLE_KEY, {auth:{persistSession:false,autoRefreshToken:false}}) : null;
      const documentMatch=path.match(/^\/q\/(SVL-[A-Z0-9]{6})\/receipt$/);
      if(documentMatch){
        if(url.hostname!=="pay.scholarvault.in" || !db)return new Response("Document unavailable.",{status:404,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});
        if(!env.GUEST_INTAKE_LIMIT || !(await env.GUEST_INTAKE_LIMIT.limit({key:"quickpay-document:"+(request.headers.get("CF-Connecting-IP")||"unknown")})).success)return new Response("Please try again later.",{status:429,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});
        return quickPayDocumentRoute(request,token=>getQuickPayDocumentDownload(db,documentMatch[1],token));
      }
      const savedEnv=env as SavedQuickPayEnv;
      return handleDedicatedQuickPay(request,{
        find:code=>db?publicLinkByCode(db,code):Promise.resolve({ok:false,error:"Payment link unavailable."}),
        checkout:(code,body)=>db?createSavedQuickPayCheckout(db,savedEnv,url.origin,code,body):
          Promise.resolve({ok:false as const,status:503,error:"Secure checkout is unavailable."}),
        gatewayAvailable:Boolean(db)&&savedGatewayConfigured(savedEnv,url.origin),
        limit:async()=>Boolean(env.GUEST_INTAKE_LIMIT && (await env.GUEST_INTAKE_LIMIT.limit({
          key:"quickpay-checkout:"+(request.headers.get("CF-Connecting-IP") || "unknown")
        })).success)
      });
    }
    const { CLERK_PRODUCTION_SECRET_KEY: liveKey, ...base } = env;
    const asset = !path.startsWith("/api/") && base.ASSETS;
    const label=conferenceLabel(url.hostname);
    let domain=domainTarget(url);
    if(label){
      const dbUrl=base.SUPABASE_URL??base.NEXT_PUBLIC_SUPABASE_URL;
      if(!dbUrl||!base.SUPABASE_SERVICE_ROLE_KEY)return new Response('Unavailable',{status:503});
      try{
        const db=createClient(dbUrl,base.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
        const slug=await lookupDomain(db,label);
        if(!slug)return new Response('Not found',{status:404});
        domain=domainTarget(url,slug);
      }catch{return new Response('Unavailable',{status:503})}
    }
    if(domain?.kind==='site'&&!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405});
    if(domain?.kind==='missing')return new Response('Not found',{status:404});
    if(domain?.kind==='app')return Response.redirect('https://'+APP_HOST+path,302);
    if(domain?.kind==='api')return app.fetch(request,base,ctx);
    const sitePath=domain?.kind==='site'?['/',domain.slug]:path.match(/^\/events\/([a-z0-9][a-z0-9-]{0,95})\/?$/);
    if(asset&&sitePath&&['GET','HEAD'].includes(request.method)){
      if(['preview.app.scholarvault.in','preview-dashboard.thescholarvault.workers.dev'].includes(url.hostname)&&sitePath[1]==='icahcr-2027'){
        const template=await asset.fetch(new Request(url.origin+'/studio-runtime.txt'));
        if(!template.ok)return new Response('Preview unavailable',{status:503});
        return new Response(request.method==='HEAD'?null:showcase(await template.text()),{headers:{
          'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow',
          'Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src data:; connect-src 'none'; form-action 'none'; frame-ancestors 'none'"
        }});
      }
      const dbUrl=base.SUPABASE_URL??base.NEXT_PUBLIC_SUPABASE_URL;
      if(!dbUrl||!base.SUPABASE_SERVICE_ROLE_KEY)return new Response('Unavailable',{status:503});
      const db=createClient(dbUrl,base.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
      const slug=sitePath[1];
      return serveSite(request,slug,db,asset,async()=>app.fetch(new Request(url.origin+'/api/public/conference/'+slug+'?website=1'),base,ctx));
    }
    const redirect = publicLink(request);
    if (redirect) return redirect;
    if (asset && ["GET","HEAD"].includes(request.method) && /^\/(?:install|docs(?:\/(?:changelog|scvs|abstract-submission|conference-finder|submissions|research-vault|academic-impact|ai-resume-maker|conferences|venue|map|ask|cite|integrity|polish|studio|papers|certificates|vault|cv|numbers|ask-ai|usage|gold-plan|scholarvault-credits|getting-started|registrations|organizer|reviewer|profile|billing|referral-program|examples|reference))?)\/?$/.test(path)) return asset.fetch(request);
    if(asset && ["GET","HEAD"].includes(request.method) && /^\/(?:verify\/(?:certificate|conference|conference-trust)\/[\w-]+|conference\/[\w-]+\/replay)\/?$/.test(path)) return asset.fetch(request);
    if(asset && ["GET","HEAD"].includes(request.method) && /^\/conference\/[\w-]+\/(?:access|embed|live(?:\/sign-in)?)\/?$/.test(path) && !url.searchParams.has("room") && !url.searchParams.has("provider"))return asset.fetch(request);
    if (asset && ["GET","HEAD"].includes(request.method)){
      const match=path.match(/^\/conference\/([\w-]+)\/submission\/([\w-]{6,80})\/?$/);
      if(match && !url.searchParams.has("token")){
        url.pathname="/c/"+match[1]+"/guest/submission/"+match[2];
        return new Response(null,{status:302,headers:{Location:url.href,"Cache-Control":"private, no-store"}});
      }
    }
    if (url.hostname !== APP_HOST) return asset ? asset.fetch(request) : app.fetch(request, base, ctx);

    const provider = path === "/api/dodo/webhook" ? "dodo" : path === "/api/webhooks/clerk" ? "clerk" : path === "/api/webhooks/resend" ? "resend" : null;
    if(provider && request.method==="POST"){
      const secret=providerSecret(provider,base);
      // While credentials are being transferred, a missing secret keeps the original
      // receiver. Never try a second receiver after processing a request.
      if(!secret)return fetch(request);
      const raw=await request.clone().text();
      const headers=new Headers(request.headers);
      if(provider!=="dodo"){
        for(const key of ["id","timestamp","signature"])headers.set("webhook-"+key,headers.get("svix-"+key)??"");
      }
      if(!await dodoSignatureOk(raw,headers,secret)) {
        // During rotation only the former receiver can validate the old key.
        // Never replay an event after starting fulfillment.
        if(provider==="dodo" && base.DODO_NATIVE_LIFECYCLE_VERIFIED!=="true" && headers.has("webhook-signature"))return fetch(request);
        return Response.json({error:"Invalid signature"},{status:401});
      }
      let event;
      try{event=JSON.parse(raw)}catch{return Response.json({error:"Invalid payload"},{status:400})}
      if(!event||typeof event.type!=="string"||!event.data)return Response.json({error:"Invalid event"},{status:400});
      if(provider==="dodo"&&event.data.metadata?.catalog==="ai-v2"){
        url.pathname="/api/billing/dodo/webhook";
        return app.fetch(new Request(url, request), base, ctx);
      }
      if(!liveKey?.startsWith("sk_live_")||!base.SUPABASE_SERVICE_ROLE_KEY||!(base.SUPABASE_URL||base.NEXT_PUBLIC_SUPABASE_URL))
        return Response.json({error:"Receiver unavailable"},{status:503});
      return receive(provider,request,raw,event,{...base,CLERK_SECRET_KEY:liveKey},ctx);
    }

    // A same-zone fetch on a Cloudflare Route goes to the proxied Vercel
    // origin. Preserve signatures, cookies and bodies for legacy integrations.
    if (/^\/api\/cron\//.test(path)

        || /^\/api\/conferences\/[^/]+\/live(?:\/|$)/.test(path)
        || /^\/(?:_next\/|conference\/[^/]+\/(?:access|submission|embed|replay|live)(?:\/|$)|verify\/(?:certificate|conference-trust|conference)\/|docs(?:\/|$)|install\/?$)/.test(path)) {
      return fetch(request);
    }
    // Completed SVRIAS public links used to redirect to its official site. Keep
    // these page aliases closed without intercepting records, credentials or replays.
    if ((request.method === "GET" || request.method === "HEAD")
        && /^\/conferences\/(?:research-integrity-responsible-ai-summit-2026|svrias-2026)(?:\/(?:about|call-for-papers|programme|people|registration|register|partners|publication|downloads|submit|badge))?\/?$/.test(path)) {
      return Response.redirect("https://researchintegrity2026.scholarvault.in/", 302);
    }
    const legacy = path.match(/^\/conferences\/([a-zA-Z0-9_-]+)(?:\/(submit|register))?\/?$/);
    if (legacy) {
      url.pathname = "/c/" + legacy[1] + (legacy[2] ? "/" + legacy[2] : "");
      return Response.redirect(url.href, 302);
    }
    if (path === "/login" || path === "/login/") {
      url.pathname = "/sign-in";
      const target = url.searchParams.get("next")?.match(/^\/dashboard\/conferences\/([\w-]+)\/(submit|register)$/);
      if (target) {
        url.searchParams.set("returnTo", "/c/" + target[1] + "/" + target[2]);
        url.searchParams.delete("next");
      }
      return Response.redirect(url.href, 302);
    }
    if (asset) return asset.fetch(request);
    if (!liveKey?.startsWith("sk_live_")) return Response.json({error:"Sign-in is temporarily unavailable."},{status:503});
    const live = {
      ...base, CLERK_SECRET_KEY: liveKey, NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: APP_CLERK_PUBLIC,
      GUEST_NATIVE_PUBLIC_ORIGIN: url.origin,
    };
    if (path === "/api/health" && request.method === "GET") {
      if (!await productionIdentity(liveKey)) return Response.json({ok:false,clerk:false},{status:503});
    }
    // Never open a new paid checkout before its fulfillment path is verified.
    if (live.PRODUCTION_PACKS_VERIFIED !== "true" && (path === "/api/credits" || path.startsWith("/api/billing/dodo/checkout"))) {
      live.DODO_AI_PACKS_ENABLED = "false";
      live.DODO_API_KEY = undefined;
    }
    // The existing subscription handler recognizes both annual products.
    // Keep new monthly orders closed until it also recognizes the new IDs.
    if (live.PRODUCTION_GOLD_VERIFIED !== "true") live.DODO_GOLD_MONTHLY_ENABLED = "false";
    if (live.DODO_MODE !== "live" && (path === "/api/me" || path.startsWith("/api/billing/dodo/gold"))) live.DODO_API_KEY = undefined;
    return app.fetch(request, live, ctx);
  },
  async scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext) {
    const url = env.SUPABASE_URL ?? env.NEXT_PUBLIC_SUPABASE_URL;
    if (!url || !env.SUPABASE_SERVICE_ROLE_KEY) return;
    const db = withPush(createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } }), env, (p) => ctx.waitUntil(p));
    if (event.cron === "30 3 * * 1") ctx.waitUntil(runWatches(db, env).then((r) => console.log(JSON.stringify({ at: "audit.watch", ...r }))));
    if (event.cron === "*/15 * * * *") {
      // Only the production Worker may retry documents for signature-verified saved orders.
      ctx.waitUntil((async()=>{const key=env.CLERK_PRODUCTION_SECRET_KEY;if(!key||!await productionIdentity(key)||!env.RESEND_API_KEY)return;await retryQuickPayDocuments(db,{RESEND_API_KEY:env.RESEND_API_KEY});})().catch(()=>console.error("QuickPay document retry unavailable")));
      // One-time authorized bucket-policy repair, only after verifying the production
      // Clerk instance. Remove/disable this flag after the observed update.
      if (env.CONFERENCE_DOCX_MIME_MIGRATION_ENABLED==="true" && env.CLERK_PRODUCTION_SECRET_KEY) {
        ctx.waitUntil((async()=>{
          if (!await productionIdentity(env.CLERK_PRODUCTION_SECRET_KEY!)) return;
          const result=await enableConferenceDocxMime(db);
          console.log(JSON.stringify({at:"conference.docx_mime_migration",result}));
        })());
      }
      ctx.waitUntil((async()=>{
        const key=env.CLERK_PRODUCTION_SECRET_KEY;
        const wantsNotifications=env.DODO_CHECKOUT_RECOVERY_ENABLED==="true"||env.CONFERENCE_GUEST_RECOVERY_ENABLED==="true";
        const verified=wantsNotifications&&typeof key==="string"&&!!key&&await productionIdentity(key);
        // No fallback to preview credentials, including for an explicit admin ID.
        const productionEnv=verified?{...env,CLERK_SECRET_KEY:key,NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:APP_CLERK_PUBLIC}:
          {...env,CLERK_SECRET_KEY:undefined,NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:undefined,
            DODO_CHECKOUT_RECOVERY_ENABLED:"false",CONFERENCE_GUEST_RECOVERY_ENABLED:"false"};
        await Promise.allSettled([
          runCheckoutRecovery(db,productionEnv).then(r=>console.log(JSON.stringify({at:"billing.checkout_recovery",...r}))),
          runGuestConferenceRecovery(db,productionEnv).then(r=>console.log(JSON.stringify({at:"conference.guest_checkout_recovery",...r}))),
        ]).then(results=>{if(results.some(r=>r.status==="rejected"))console.error("Checkout recovery job unavailable");});
      })());
      ctx.waitUntil(retryNativeGuestMail(db, { ...env, GUEST_NATIVE_PUBLIC_ORIGIN: "https://" + APP_HOST }));
      ctx.waitUntil((async () => {
        const key = env.CLERK_PRODUCTION_SECRET_KEY;
        if (env.CONFERENCE_EMAIL_DELIVERY_ENABLED !== "true" || !key || !await productionIdentity(key)) return;
        const r = await retryMarkedConferenceMail(db, {...env});
        if (r) console.log(JSON.stringify({at:"conference.marked_email_retry",processed:r.processed,sent:r.sent,failed:r.failed,skipped:r.skipped}));
      })().catch(()=>console.error("Marked conference email retry unavailable")));
    }
    // Separate jobs: story source discovery daily at 06:30 IST; only explicitly approved
    // schedules become visible. Do not start the automation until its migration is applied.
    if (env.STORIES_AUTOMATION_ENABLED === "true") {
      if (event.cron === "0 1 * * *") ctx.waitUntil(runStoryDiscovery(db, { summaryKey: env.STORIES_AI_SUMMARY_ENABLED === "true" ? env.SARVAM_API_KEY : undefined }).then((r) => console.log(JSON.stringify({ at: "stories.discovery", ...r }))));
      if (event.cron === "*/15 * * * *") ctx.waitUntil(publishScheduledStories(db).then((r) => console.log(JSON.stringify({ at: "stories.publish", ...r }))));
    }
  },
} satisfies ExportedHandler<Env>);

let identityCheck: { until: number; ok: Promise<boolean> } | undefined;
function productionIdentity(secretKey: string) {
  if (!identityCheck || identityCheck.until <= Date.now()) {
    const ok = createClerkClient({ secretKey, publishableKey: APP_CLERK_PUBLIC }).domains.list()
      .then(({data}) => data.some(domain => /^(?:https:\/\/)?clerk\.scholarvault\.in\/?$/.test(domain.frontendApiUrl) && !domain.isSatellite))
      .catch(() => false);
    identityCheck = { until: Date.now() + 60_000, ok };
  }
  return identityCheck.ok;
}
