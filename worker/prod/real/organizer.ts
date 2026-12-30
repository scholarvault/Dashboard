import {manageSite} from '../../conference-site';
import {designOf,type MailDesign} from "../../../src/lib/conferenceMail";
/**
 * Real-data routes for the organizer area (designed UI on real data, 12 Dec 2026). Owned by the organizer rework.
 * Mounted from worker/index.ts. Read docs/13-real-data-rework-brief.md first.
 *
 * Production's own routes, ported (scripts/port-prod.mjs) and mounted here under production's paths:
 *   GET|PATCH        /conferences/:slug/applications            role applications (approve / decline / ask for details)
 *   GET|PATCH        /conferences/:slug/leads                   enquiries and award nominations from the site
 *   GET|POST|PATCH   /conferences/organizer/:slug/people        the site's speakers and committee (conf_speakers, conf_committee)
 *   GET              /conferences/:slug/public-people           who the public site shows from conference_people
 *   POST             /conferences/organizer/:slug/credentials/:id/resend|revoke
 *   GET|POST|PATCH   /conferences/organizer/:slug/recipients    invited roles: add a recipient, role status, eligibility
 *   GET|POST         /conferences/organizer/:slug/recipient-claims   one-time claim links (revoking one deletes a row: not mounted)
 * Production's DELETE on people is not mounted: nothing is deleted here (a removed person is hidden instead).
 *
 * Read-only views shaped for the designed pages:
 *   GET /real/organizer/:slug/people      speakers + committee (site lists and conference roles, merged) + programme
 *   GET /real/organizer/:slug/requests    applications, enquiries, nominations and fee waivers, one list
 *   GET /real/organizer/:slug/abstracts   per-submission extras: registered, letter downloads, source, emails confirmed
 *   GET /real/organizer/:slug/settings    the edition's own fields, tracks, fees and team
 *   PATCH /real/organizer/:slug/settings  save Conference settings: name, mode, place, dates, tracks (added or switched
 *                                         off, never deleted), fee names and amounts; or close / offline / archive
 *   GET /real/organizer/inbox             what needs the organizer, across every conference they run
 *   GET /real/organizer/:slug/credentials/:id/pdf   a five-minute link to the issued PDF
 */
import type { Hono, Context } from "hono";
import { screeningStatusForMail, summarizeMail, type MailSummary, type ScreeningStatus } from "./screening-mail";
import { confirmedSubmissionIds } from "../../../src/lib/conference-registration-metrics";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { runInRequest } from "../shim/context";
import { getEditionBySlug, userCanManageConference } from "../src/features/conferences/server";
import * as applications from "../src/app/api/conferences/[slug]/applications/route";
import * as leads from "../src/app/api/conferences/[slug]/leads/route";
import * as people from "../src/app/api/conferences/organizer/[slug]/people/route";
import * as publicPeople from "../src/app/api/conferences/[slug]/public-people/route";
import * as credResend from "../src/app/api/conferences/organizer/[slug]/credentials/[id]/resend/route";
import * as credRevoke from "../src/app/api/conferences/organizer/[slug]/credentials/[id]/revoke/route";
import * as recipients from "../src/app/api/conferences/organizer/[slug]/recipients/route";
import * as claims from "../src/app/api/conferences/organizer/[slug]/recipient-claims/route";

type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type C = Context<any>;

function syncEnv(env: Record<string, unknown>) {
  const pe = (globalThis as unknown as { process?: { env: Record<string, string> } }).process?.env;
  if (!pe) return;
  for (const [k, v] of Object.entries(env)) if (typeof v === "string") pe[k] = v;
  if (!pe.SCHOLARVAULT_PLATFORM_ADMIN_EMAILS && pe.PLATFORM_ADMIN_EMAILS) pe.SCHOLARVAULT_PLATFORM_ADMIN_EMAILS = pe.PLATFORM_ADMIN_EMAILS;
  if (!pe.SCHOLARVAULT_PLATFORM_ADMIN_IDS && pe.PLATFORM_ADMIN_IDS) pe.SCHOLARVAULT_PLATFORM_ADMIN_IDS = pe.PLATFORM_ADMIN_IDS;
  if (!pe.NEXT_PUBLIC_SUPABASE_URL && pe.SUPABASE_URL) pe.NEXT_PUBLIC_SUPABASE_URL = pe.SUPABASE_URL;
}

function dbOf(c: C): SupabaseClient {
  const env = c.env as Record<string, unknown>;
  return (c.get("db") as SupabaseClient | undefined) ?? createClient((env.SUPABASE_URL ?? env.NEXT_PUBLIC_SUPABASE_URL) as string, env.SUPABASE_SERVICE_ROLE_KEY as string, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Run inside production's request scope, so its auth(), supabaseAdmin and process.env resolve to this request. */
async function scoped<T>(c: C, fn: () => Promise<T>): Promise<T> {
  const env = c.env as Record<string, unknown>;
  syncEnv(env);
  const background: Promise<unknown>[] = [];
  const out = await runInRequest({ userId: (c.get("userId") as string | undefined) ?? null, env, db: dbOf(c), request: c.req.raw, cookies: new Map(), background }, fn);
  if (background.length) {
    const all = Promise.allSettled(background);
    try {
      c.executionCtx.waitUntil(all);
    } catch {
      await all;
    }
  }
  return out;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mount(app: Hono<any>, path: string, mod: Record<string, unknown>, methods: string[]) {
  for (const m of methods) {
    const h = mod[m] as Handler | undefined;
    if (!h) continue;
    app.on(m, path, (c) =>
      scoped(c, () => {
        const req = c.req.raw as Request & { nextUrl?: URL };
        Object.defineProperty(req, "nextUrl", { value: new URL(req.url), configurable: true });
        return h(req, { params: Promise.resolve(c.req.param() as Record<string, string>) });
      }),
    );
  }
}

type Edition = { id: string; slug: string; name: string; short_name: string | null; starts_at: string | null; ends_at: string | null; [k: string]: unknown };

/** The edition, if this person runs it (or is the platform admin). */
async function access(c: C, slug: string): Promise<{ edition: Edition } | { error: string; status: 403 | 404 | 401 }> {
  const userId = c.get("userId") as string | undefined;
  if (!userId) return { error: "Sign in first.", status: 401 };
  return scoped(c, async () => {
    const { data } = await getEditionBySlug(slug);
    if (!data) return { error: "No such conference.", status: 404 as const };
    if (!(await userCanManageConference(userId, data.id))) return { error: "You don't run this conference.", status: 403 as const };
    return { edition: data as Edition };
  });
}

const SPEAKING = ["keynote_speaker", "invited_speaker", "speaker", "plenary_speaker", "panelist", "session_chair", "moderator"];
const COMMITTEE = ["committee_member", "chair", "general_chair", "programme_chair", "program_chair", "advisory_member", "track_chair", "reviewer_committee"];

/** Production's site lists use these conf ids for its older editions. */
function confIds(slug: string, short: string | null) {
  const ids = [slug];
  if (slug === "research-integrity-responsible-ai-summit-2026") ids.push("svrias", "svrias-2026");
  else if (slug === "icahcr-2026") ids.push("aihealth");
  if (short) ids.push(short.toLowerCase().replace(/\s+/g, "-"));
  return [...new Set(ids)];
}

/** Production's states on the site lists (confirmed, accepted, invited, pending) and on roles, as the page's three. */
function siteStatus(s: string | null | undefined): "invited" | "confirmed" | "hidden" {
  const v = String(s ?? "").toLowerCase();
  if (["confirmed", "accepted", "completed"].includes(v)) return "confirmed";
  if (["invited", "nominated"].includes(v)) return "invited";
  return "hidden";
}

/** A name without its titles (Assoc. Prof. Ts. Dr. …), for matching the same person across lists. */
const nameKey = (n: string) => n.toLowerCase().replace(/^((dr|prof|assoc|asst|ts|mr|ms|mrs|ir|er)\.?\s+)+/, "").replace(/[^a-z]+/g, "");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mountOrganizerReal(app: Hono<any>, platformAccess?: { isPlatformAdmin: (c: C) => Promise<boolean> }) {
  mount(app, "/conferences/:slug/applications", applications, ["GET", "PATCH"]);
  mount(app, "/conferences/:slug/leads", leads, ["GET", "PATCH"]);
  mount(app, "/conferences/organizer/:slug/people", people, ["GET", "POST", "PATCH"]);
  mount(app, "/conferences/:slug/public-people", publicPeople, ["GET"]);
  mount(app, "/conferences/organizer/:slug/credentials/:id/resend", credResend, ["POST"]);
  mount(app, "/conferences/organizer/:slug/credentials/:id/revoke", credRevoke, ["POST"]);
  mount(app, "/conferences/organizer/:slug/recipients", recipients, ["GET", "POST", "PATCH"]);
  mount(app, "/conferences/organizer/:slug/recipient-claims", claims, ["GET", "POST"]);

  app.get("/real/organizer/:slug/credentials/:id/pdf", async (c) => {
    const a = await access(c, c.req.param("slug"));
    if ("error" in a) return c.json({ error: a.error }, a.status);
    const db = dbOf(c);
    const cr = await db.from("conference_credentials").select("storage_bucket,storage_path").eq("id", c.req.param("id")).eq("conference_edition_id", a.edition.id).maybeSingle();
    if (cr.error) return c.json({ error: cr.error.message }, 502);
    if (!cr.data?.storage_path) return c.json({ error: "No PDF is stored for this certificate." }, 404);
    const signed = await db.storage.from((cr.data.storage_bucket as string) || "conference-credentials").createSignedUrl(cr.data.storage_path as string, 300);
    if (signed.error) return c.json({ error: signed.error.message }, 502);
    return c.json({ url: signed.data.signedUrl });
  });

  /**
   * Certificate names (17 Dec 2026). For everyone on this edition's roster who has a ScholarVault account (linked on
   * the person or through an identity link), the name on the roster against the name they set for certificates on
   * their profile (user_profiles.name, "Name on your certificates"). Only the ones that differ come back, so the
   * organizer can match the PDF before publishing. Read only.
   */
  app.get("/real/organizer/:slug/name-check", async (c) => {
    const a = await access(c, c.req.param("slug"));
    if ("error" in a) return c.json({ error: a.error }, a.status);
    const db = dbOf(c);
    const people = await db.from("conference_people").select("id,display_name,user_id").eq("conference_edition_id", a.edition.id).limit(2000);
    if (people.error) return c.json({ error: people.error.message }, 502);
    const rows = (people.data ?? []) as { id: string; display_name: string | null; user_id: string | null }[];
    const ids = rows.map((r) => r.id);
    const links = ids.length ? await db.from("conference_identity_links").select("person_id,user_id").in("person_id", ids) : { data: [] };
    const owner = new Map<string, string>();
    for (const r of rows) if (r.user_id) owner.set(r.id, r.user_id);
    for (const l of (links.data ?? []) as { person_id: string; user_id: string }[]) if (!owner.has(l.person_id)) owner.set(l.person_id, l.user_id);
    const users = [...new Set(owner.values())];
    const profiles = users.length ? await db.from("user_profiles").select("clerk_id,name").in("clerk_id", users) : { data: [] };
    const nameOf = new Map(((profiles.data ?? []) as { clerk_id: string; name: string | null }[]).map((p) => [p.clerk_id, (p.name ?? "").trim()]));
    const norm = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/\b(dr|prof|mr|mrs|ms)\.?\s+/gi, "").replace(/[^a-z0-9]+/gi, " ").trim().toLowerCase();
    const differ = rows
      .map((r) => ({ personId: r.id, roster: (r.display_name ?? "").trim(), profile: nameOf.get(owner.get(r.id) ?? "") ?? "" }))
      .filter((x) => x.roster && x.profile && norm(x.roster) !== norm(x.profile))
      // Same words in another order ("LONDHE ABHISHEK" / "Abhishek Londhe") is a softer case than a different name.
      .map((x) => ({ ...x, kind: norm(x.roster).split(" ").sort().join(" ") === norm(x.profile).split(" ").sort().join(" ") ? ("order" as const) : ("different" as const) }));
    return c.json({ checked: owner.size, differ });
  });

  /* ── people and programme ─────────────────────────────── */
  app.get("/real/organizer/:slug/people", async (c) => {
    const a = await access(c, c.req.param("slug"));
    if ("error" in a) return c.json({ error: a.error }, a.status);
    const db = dbOf(c);
    const ed = a.edition;
    const ids = confIds(ed.slug, ed.short_name);
    const [sp, cm, roles, sessions] = await Promise.all([
      db.from("conf_speakers").select("*").in("conf_id", ids).order("sort_order", { ascending: true }).order("created_at", { ascending: true }),
      db.from("conf_committee").select("*").in("conf_id", ids).order("sort_order", { ascending: true }).order("created_at", { ascending: true }),
      db.from("conference_person_roles").select("id,role_code,role_status,person:conference_people(id,display_name,email,institution,country,metadata)").eq("conference_edition_id", ed.id),
      db.from("conference_live_sessions").select("id,name,session_type,status,scheduled_at,scheduled_end,host_name,is_main_room,parent_session_id").eq("conference_edition_id", ed.id).order("scheduled_at", { ascending: true }),
    ]);
    const failed = [sp, cm, roles, sessions].find((r) => r.error);
    if (failed?.error) return c.json({ error: failed.error.message }, 502);
    type Row = Record<string, unknown>;
    const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
    const speakers = (sp.data ?? []).map((r: Row) => ({
      id: `spk:${r.id}`, source: "site", kind: "speaker", name: String(r.name ?? ""), email: str(r.email), phone: str(r.phone), designation: str(r.designation) ?? "", institution: str(r.institution) ?? "",
      topic: str(r.topic), talkType: str(r.talk_type), country: str(r.country), bio: str(r.bio) ?? str(r.speaker_bio), linkedin: str(r.linkedin), photo: str(r.photo_url), orcid: str(r.orcid_id), status: siteStatus(r.status as string), raw: r.status,
    }));
    const committee = (cm.data ?? []).map((r: Row) => ({
      id: `com:${r.id}`, source: "site", kind: "committee", name: String(r.name ?? ""), email: str(r.email), phone: str(r.phone), designation: str(r.designation) ?? "", institution: str(r.institution) ?? "",
      expertise: str(r.expertise), years: typeof r.years_exp === "number" ? r.years_exp : undefined, country: str(r.country), bio: str(r.statement), photo: str(r.photo_url), orcid: str(r.orcid_id), status: siteStatus(r.status as string), raw: r.status,
    }));
    // People held as conference roles (applications approved, imported programmes) who aren't already on the site lists.
    const seen = new Set([...speakers, ...committee].map((p) => nameKey(p.name)));
    const byPerson = new Map<string, Row>();
    for (const r of (roles.data ?? []) as Row[]) {
      const code = String(r.role_code);
      const kind = SPEAKING.includes(code) ? "speaker" : COMMITTEE.includes(code) ? "committee" : null;
      const p = r.person as Row | null;
      if (!kind || !p) continue;
      const key = `${kind}:${p.id}`;
      if (byPerson.has(key) || seen.has(nameKey(String(p.display_name ?? "")))) continue;
      const meta = (p.metadata ?? {}) as Row;
      const app = (meta.application ?? {}) as Row;
      const profile = (meta.public_profile ?? {}) as Row;
      const proposal = str(app.proposed_contribution);
      const orcid = String(app.profile_url ?? "").match(/\d{4}-\d{4}-\d{4}-\d{3}[\dX]/)?.[0];
      byPerson.set(key, {
        id: `role:${r.id}`, source: "role", roleCode: code, roleStatus: r.role_status, kind, name: String(p.display_name ?? "Unnamed"), email: str(p.email), phone: str(app.phone),
        designation: str(meta.designation) ?? str(profile.designation) ?? code.replace(/_/g, " ").replace(/^./, (x) => x.toUpperCase()), institution: str(p.institution) ?? "", country: str(p.country),
        topic: kind === "speaker" ? str(meta.sessionTitle) ?? str(profile.session_topic) ?? proposal?.split("\n")[0] : undefined,
        expertise: kind === "committee" ? str(app.expertise) : undefined, bio: str(app.bio) ?? str(profile.bio), photo: str(profile.photo_url), orcid, status: siteStatus(r.role_status as string),
      });
    }
    for (const p of byPerson.values()) (p.kind === "speaker" ? speakers : committee).push(p as never);
    const day = (x: string | null | undefined) => (x ? x.slice(0, 10) : null);
    return c.json({
      starts: day(ed.starts_at), ends: day(ed.ends_at),
      speakers, committee,
      sessions: (sessions.data ?? []).filter((s: Row) => !s.parent_session_id).map((s: Row) => ({ id: s.id, title: s.name, type: s.session_type, status: s.status, at: s.scheduled_at, end: s.scheduled_end, host: s.host_name, main: s.is_main_room })),
    });
  });

  /* ── requests ─────────────────────────────────────────── */
  app.get("/real/organizer/:slug/requests", async (c) => {
    const a = await access(c, c.req.param("slug"));
    if ("error" in a) return c.json({ error: a.error }, a.status);
    const db = dbOf(c);
    const id = a.edition.id;
    const [ppl, lds, subs] = await Promise.all([
      db.from("conference_people").select("id,display_name,email,institution,country,metadata,created_at,roles:conference_person_roles(role_code,role_status)").eq("conference_edition_id", id),
      db.from("conference_inbound_leads").select("id,source,full_name,email,institution,message,status,metadata,created_at,updated_at").eq("conference_edition_id", id).order("created_at", { ascending: false }),
      db.from("conference_submissions").select("id,submission_number,title,custom_answers,submitted_at,authors:conference_submission_authors(name,email,institution,is_corresponding)").eq("conference_edition_id", id),
    ]);
    const failed = [ppl, lds, subs].find((r) => r.error);
    if (failed?.error) return c.json({ error: failed.error.message }, 502);
    type Row = Record<string, unknown>;
    const rows: Row[] = [];
    for (const p of (ppl.data ?? []) as Row[]) {
      const app = ((p.metadata ?? {}) as Row).application as Row | undefined;
      if (!app || app.source !== "public_application") continue;
      const st = String(app.status ?? "submitted");
      rows.push({
        id: `app:${p.id}`, ref: p.id, kind: "application", type: app.type, status: st, open: ["submitted", "details_requested"].includes(st),
        name: p.display_name, email: p.email, institution: p.institution, country: p.country,
        subject: app.type === "committee" ? "Committee member" : app.type === "reviewer" ? "Reviewer" : "Speaker",
        body: String(app.proposed_contribution ?? "").split("\n")[0] || String(app.bio ?? "").slice(0, 240),
        facts: [["Expertise", app.expertise], ["Proposed", String(app.proposed_contribution ?? "").split("\n")[0]], ["Profile", app.profile_url], ["Conflicts", app.conflict_declaration ?? "None declared"]].filter((f) => f[1]),
        at: app.submitted_at ?? p.created_at,
      });
    }
    for (const l of (lds.data ?? []) as Row[]) {
      const nom = l.source === "award_nomination";
      const st = String(l.status ?? "new");
      const meta = (l.metadata ?? {}) as Row;
      rows.push({
        id: `lead:${l.id}`, ref: l.id, kind: nom ? "nomination" : "enquiry", source: l.source, status: st, open: nom ? ["new", "reviewed"].includes(st) : st === "new",
        name: l.full_name ?? l.email ?? "Someone", email: l.email, institution: l.institution,
        subject: nom ? String(meta.award ?? meta.award_title ?? "Award nomination") : l.source === "brochure_download" ? "Brochure download" : String(meta.subject ?? "Enquiry from your site"),
        body: l.message ?? (l.source === "brochure_download" ? "Downloaded the brochure from the site." : ""), at: l.created_at,
      });
    }
    for (const s of (subs.data ?? []) as Row[]) {
      const w = ((s.custom_answers ?? {}) as Row).waiver as Row | undefined;
      if (!w) continue;
      const st = String(w.status ?? "requested");
      const au = ((s.authors ?? []) as Row[]).find((x) => x.is_corresponding) ?? ((s.authors ?? []) as Row[])[0];
      rows.push({
        id: `waiver:${s.id}`, ref: s.id, kind: "waiver", status: st, open: !["full_waiver", "concession_50", "dismissed"].includes(st),
        name: au?.name ?? "Author", email: au?.email, institution: au?.institution,
        subject: "Fee waiver", body: String(w.reason ?? w.note ?? `For ${s.submission_number}: ${s.title}`),
        facts: [["Paper", `${s.submission_number} · ${s.title}`], ["Asked", w.requested_percent ? `${w.requested_percent}%` : w.applied ? "Applied on the form" : null], ["Code", w.concession_code]].filter((f) => f[1]),
        at: w.requested_at ?? s.submitted_at,
      });
    }
    rows.sort((x, y) => String(y.at ?? "").localeCompare(String(x.at ?? "")));
    return c.json({ rows });
  });

  /* ── abstracts: what the submissions route doesn't carry ── */
  /**
   * The committee's reviewers' own availability (16 Dec 2026), as each set it in Reviewer → Availability
   * (user_profiles.notification_preferences.reviewer_availability): taking reviews, monthly cap, away dates. Read
   * only; the picker uses it to flag who is paused, away on the due date or at their cap.
   */
  app.get("/real/organizer/:slug/reviewer-availability", async (c) => {
    const a = await access(c, c.req.param("slug"));
    if ("error" in a) return c.json({ error: a.error }, a.status);
    const db = dbOf(c);
    const mem = await db.from("conference_members").select("user_id").eq("conference_edition_id", a.edition.id).eq("role", "reviewer").eq("status", "active");
    if (mem.error) return c.json({ error: mem.error.message }, 502);
    const ids = [...new Set((mem.data ?? []).map((m) => String(m.user_id)))];
    if (!ids.length) return c.json({ availability: {} });
    const prof = await db.from("user_profiles").select("clerk_id,notification_preferences").in("clerk_id", ids.slice(0, 500));
    if (prof.error) return c.json({ error: prof.error.message }, 502);
    // Reviews each has taken on this month, across every conference, for the cap.
    const since = new Date(); since.setUTCDate(1); since.setUTCHours(0, 0, 0, 0);
    const asg = await db.from("conference_review_assignments").select("reviewer_user_id").in("reviewer_user_id", ids.slice(0, 500)).gte("assigned_at", since.toISOString());
    const month: Record<string, number> = {};
    for (const r of asg.data ?? []) month[String(r.reviewer_user_id)] = (month[String(r.reviewer_user_id)] ?? 0) + 1;
    const out: Record<string, { taking: boolean; cap: number | null; away: { from: string; to: string }[]; thisMonth: number }> = {};
    for (const p of prof.data ?? []) {
      const av = ((p.notification_preferences ?? {}) as { reviewer_availability?: { taking?: boolean; cap?: number; away?: { from: string; to: string }[] } }).reviewer_availability;
      if (!av) continue;
      out[String(p.clerk_id)] = { taking: av.taking !== false, cap: typeof av.cap === "number" && av.cap > 0 ? av.cap : null, away: Array.isArray(av.away) ? av.away : [], thisMonth: month[String(p.clerk_id)] ?? 0 };
    }
    return c.json({ availability: out });
  });

  app.get("/real/organizer/:slug/abstracts", async (c) => {
    const a = await access(c, c.req.param("slug"));
    if ("error" in a) return c.json({ error: a.error }, a.status);
    const db = dbOf(c);
    const [regs, accepted, events] = await Promise.all([
      db.from("conference_registrations").select("id,submission_id,participant_type,registration_status,payment_status").eq("conference_edition_id", a.edition.id).not("submission_id", "is", null),
      db.from("conference_submissions").select("id").eq("conference_edition_id", a.edition.id).eq("decision_status", "accepted").is("withdrawn_at", null),
      db.from("conference_submission_events").select("submission_id,event_type,created_at,submission:conference_submissions!inner(conference_edition_id)").eq("submission.conference_edition_id", a.edition.id).in("event_type", ["acceptance_letter_downloaded", "guest_submission_received", "guest_email_verified", "revision_submitted"]).order("created_at", { ascending: true }),
    ]);
    if (regs.error) return c.json({ error: regs.error.message }, 502);
    if (accepted.error) return c.json({ error: accepted.error.message }, 502);
    if (events.error) return c.json({ error: events.error.message }, 502);
    // Latest overall mail and the latest email for each screening verdict. A later
    // acceptance failure must not replace the historical screening delivery.
    const mail = await db.from("conference_email_outbox").select("id,template_key,recipient_email,status,idempotency_key,sent_at,created_at,template_data,provider_message_id").eq("conference_edition_id", a.edition.id).order("created_at", { ascending: false }).limit(2000);
    if (mail.error) return c.json({ error: mail.error.message }, 502);
    const mailIds = (mail.data ?? []).map((m) => m.id as string);
    const prov = mailIds.length ? await db.from("conference_email_provider_events").select("outbox_id,event_type").in("outbox_id", mailIds.slice(0, 1000)) : { data: [] as { outbox_id: string; event_type: string }[] };
    type AiOut = { agents: { name: string; score: number; feedback: string }[]; score: number; verdict: string; comment: string };
    const out: Record<string, { registered?: boolean; letter?: string; guest?: boolean; verified?: boolean; mail?: MailSummary; screeningMail?: Partial<Record<ScreeningStatus, MailSummary>>; ai?: AiOut }> = {};
    const of = (id: string) => (out[id] = out[id] ?? {});
    for (const id of confirmedSubmissionIds(regs.data ?? [], new Set((accepted.data ?? []).map(s => s.id as string)))) of(id).registered = true;
    const latestRevisionAt=new Map<string,number>();
    for (const e of events.data ?? []) {
      const x = of(e.submission_id as string);
      if (e.event_type === "revision_submitted") latestRevisionAt.set(e.submission_id as string,Date.parse(String(e.created_at)));
      if (e.event_type === "acceptance_letter_downloaded") x.letter = x.letter ?? (e.created_at as string);
      if (e.event_type === "guest_submission_received") x.guest = true;
      if (e.event_type === "guest_email_verified") x.verified = true;
    }
    const uuid = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
    for (const m of mail.data ?? []) {
      const sid = String(m.idempotency_key ?? "").match(uuid)?.[0];
      if (!sid) continue;
      const x = of(sid);
      const screening = screeningStatusForMail(m);
      if (x.mail && (!screening || x.screeningMail?.[screening])) continue;
      const ev = (prov.data ?? []).filter((p) => p.outbox_id === m.id).map((p) => String(p.event_type));
      const summary = summarizeMail(m, ev);
      x.mail ??= summary;
      if (screening) {
        x.screeningMail ??= {};
        x.screeningMail[screening] ??= summary;
      }
    }
    // The latest AI committee review per paper (kept in its audit entry since 13 Dec 2026; older ones had no notes).
    const ai = await db.from("conference_audit_log").select("entity_id,new_data,created_at").eq("conference_edition_id", a.edition.id).eq("action", "submission.ai_reviewed").order("created_at", { ascending: false }).limit(1000);
    for (const row of ai.data ?? []) {
      const r = (row.new_data as { review?: { consensus?: { verdict?: string; score?: number; summary?: string; chair_comment?: string }; agents?: { name: string; score: number; feedback: string }[] } } | null)?.review;
      const x = of(row.entity_id as string);
      // Unlike the immutable audit history, the current desk must not reuse a report made before a revision.
      if (x.ai || !r?.consensus || !Array.isArray(r.agents) || (latestRevisionAt.has(row.entity_id as string)&&Date.parse(String(row.created_at))<=latestRevisionAt.get(row.entity_id as string)!)) continue;
      x.ai = { agents: r.agents.map((g) => ({ name: String(g.name), score: Number(g.score), feedback: String(g.feedback ?? "") })), score: Number(r.consensus.score), verdict: String(r.consensus.verdict ?? ""), comment: String(r.consensus.chair_comment || r.consensus.summary || "") };
    }
    return c.json({ submissions: out });
  });

  /* ── conference settings: the edition's own fields ─────── */
  app.on(["GET","POST"], "/real/organizer/:slug/website", async c=>{
    const a=await access(c,c.req.param("slug"));
    if ("error" in a) return c.json({error:a.error},a.status);
    return manageSite(c.req.raw,dbOf(c),a.edition,String(c.get("userId")),{admin:!!await platformAccess?.isPlatformAdmin(c),token:c.env.STUDIO_DOMAIN_TOKEN||c.env.CLOUDFLARE_API_TOKEN});
  });
  app.get("/real/organizer/:slug/settings", async (c) => {
    const a = await access(c, c.req.param("slug"));
    if ("error" in a) return c.json({ error: a.error }, a.status);
    const db = dbOf(c);
    const id = a.edition.id;
    const [tracks, cats, team] = await Promise.all([
      db.from("conference_tracks").select("id,name,code,is_active").eq("conference_edition_id", id).order("name"),
      db.from("conference_registration_categories").select("id,name,code,participant_type,amount,currency,is_active,opens_at,closes_at").eq("conference_edition_id", id).order("amount"),
      db.from("conference_members").select("user_id,role,status").eq("conference_edition_id", id).eq("status", "active"),
    ]);
    const failed = [tracks, cats, team].find((r) => r.error);
    if (failed?.error) return c.json({ error: failed.error.message }, 502);
    const uids = [...new Set((team.data ?? []).map((m) => m.user_id as string))];
    const prof = uids.length ? await db.from("user_profiles").select("clerk_id,name,email").in("clerk_id", uids) : { data: [] as Record<string, unknown>[] };
    const pm = new Map((prof.data ?? []).map((p) => [p.clerk_id as string, p]));
    const e = a.edition as Record<string, unknown>;
    const pick = ["name", "short_name", "slug", "year", "status", "lifecycle_status", "delivery_mode", "city", "country", "venue_name", "timezone", "currency", "starts_at", "ends_at", "submission_opens_at", "submission_closes_at", "registration_opens_at", "registration_closes_at", "website_url", "description", "settings", "allowed_embed_origins", "stage_provider"];
    return c.json({
      edition: Object.fromEntries(pick.filter((k) => k in e).map((k) => [k, e[k]])),
      tracks: tracks.data ?? [],
      fees: (cats.data ?? []).map((x) => ({ ...x, amount: Number(x.amount) })),
      team: (team.data ?? []).map((m) => ({ id: m.user_id, role: m.role, name: (pm.get(m.user_id as string)?.name as string | undefined) ?? null, email: (pm.get(m.user_id as string)?.email as string | undefined) ?? null })),
    });
  });

  app.patch("/real/organizer/:slug/settings", async (c) => {
    const a = await access(c, c.req.param("slug"));
    if ("error" in a) return c.json({ error: a.error }, a.status);
    const db = dbOf(c);
    const id = a.edition.id;
    const now = new Date().toISOString();
    type Body = {
      action?: "close" | "offline" | "archive";
      name?: string; short?: string; mode?: string; city?: string; starts?: string; ends?: string;
      dates?: { id: string; at: string }[];
      tracks?: string[];
      fees?: { id: string; label: string; amount: number | null; currency: string }[];
      /** The brand colour, "#RRGGBB" or "" to clear (kept in settings.brand_color). */
      brand?: string; mail?:MailDesign; submissionOpen?:string; registrationOpen?:string;
    };
    const b = (await c.req.json().catch(() => ({}))) as Body;
    const audit = (action: string, data: unknown) => db.from("conference_audit_log").insert({ organization_id: (a.edition as Record<string, unknown>).organization_id, conference_edition_id: id, actor_user_id: c.get("userId"), action, entity_type: "edition", entity_id: id, new_data: data });
    if (b.action) {
      const patch = b.action === "close" ? { submission_closes_at: now } : b.action === "offline" ? { status: "draft" } : { status: "archived" };
      const r = await db.from("conference_editions").update({ ...patch, updated_at: now }).eq("id", id);
      if (r.error) return c.json({ error: r.error.message }, 502);
      await audit(`edition.${b.action}`, patch);
      return c.json({ ok: true });
    }
    const day = (x: string | undefined, time: string) => (x && /^\d{4}-\d{2}-\d{2}$/.test(x) ? `${x}T${time}+05:30` : undefined);
    const at = (k: string) => b.dates?.find((d) => d.id === k)?.at;
    const edPatch: Record<string, unknown> = {
      name: b.name?.trim() || undefined,
      short_name: b.short?.trim() || undefined,
      delivery_mode: b.mode ? (b.mode === "online" ? "virtual" : b.mode === "hybrid" ? "hybrid" : "physical") : undefined,
      city: b.city !== undefined ? b.city.trim() || null : undefined,
      starts_at: day(b.starts, "09:00:00"),
      ends_at: day(b.ends, "18:00:00"),
      submission_closes_at: day(at("abstracts"), "23:59:00"),
      registration_closes_at: day(at("registration"), "23:59:00"),
    };
    for(const [value,open,close] of [[b.submissionOpen,"submission_opens_at","submission_closes_at"],[b.registrationOpen,"registration_opens_at","registration_closes_at"]] as const){
      if(value===undefined&&edPatch[close]===undefined)continue;
      if(value!==undefined){
        if(typeof value!=="string"||(value!==""&&(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)||!Number.isFinite(Date.parse(value+"+05:30")))))return c.json({error:"Invalid opening time."},400);
        edPatch[open]=value?value+"+05:30":null;
      }
      const existing=a.edition as Record<string,unknown>;
      const starts=value===undefined?existing[open]:edPatch[open];
      const ends=edPatch[close]??existing[close];
      if(starts&&ends&&Date.parse(String(starts))>=Date.parse(String(ends)))return c.json({error:"Opening time must precede the closing deadline."},400);
    }
    // The brand colour lives in settings (16 Dec 2026); the rest of settings is left exactly as it is.
    if (typeof b.brand === "string" && (b.brand === "" || /^#[0-9a-f]{6}$/i.test(b.brand))) {
      const cur = ((a.edition as Record<string, unknown>).settings ?? {}) as Record<string, unknown>;
      if ((cur.brand_color ?? "") !== b.brand) {
        const next = { ...cur };
        if (b.brand) next.brand_color = b.brand.toUpperCase();
        else delete next.brand_color;
        edPatch.settings = next;
      }
    }
    if(b.mail!==undefined){
      const design=designOf({email_design:b.mail});
      if(!b.mail||design.logo!==b.mail.logo||design.accent!==b.mail.accent||typeof b.mail.signature!=="string"||b.mail.signature.length>110)return c.json({error:"Check the email logo, colour and closing line."},400);
      const current=edPatch.settings ?? (a.edition as Record<string,unknown>).settings ?? {};
      edPatch.settings={...(current as Record<string,unknown>),email_design:design};
    }
    for (const k of Object.keys(edPatch)) if (edPatch[k] === undefined) delete edPatch[k];
    if (Object.keys(edPatch).length) {
      const r = await db.from("conference_editions").update({ ...edPatch, updated_at: now }).eq("id", id);
      if (r.error) return c.json({ error: r.error.message }, 502);
    }
    if (b.tracks) {
      const cur = await db.from("conference_tracks").select("id,name,is_active").eq("conference_edition_id", id);
      if (cur.error) return c.json({ error: cur.error.message }, 502);
      const want = new Set(b.tracks.map((t) => t.trim()).filter(Boolean));
      const have = cur.data ?? [];
      for (const t of have) {
        const on = want.has(t.name as string);
        if (Boolean(t.is_active) !== on) await db.from("conference_tracks").update({ is_active: on }).eq("id", t.id);
      }
      const fresh = [...want].filter((n) => !have.some((t) => t.name === n));
      if (fresh.length) {
        const r = await db.from("conference_tracks").insert(fresh.map((name, i) => ({ conference_edition_id: id, name, code: name.toUpperCase().replace(/[^A-Z0-9]+/g, "-").slice(0, 20), sort_order: have.length + i + 1, is_active: true })));
        if (r.error) return c.json({ error: r.error.message }, 502);
      }
    }
    if (b.fees) {
      for (const f of b.fees) {
        if (f.amount == null || !f.label.trim()) continue;
        if (/^[0-9a-f-]{36}$/i.test(f.id)) {
          const r = await db.from("conference_registration_categories").update({ name: f.label.trim(), amount: f.amount, currency: f.currency }).eq("id", f.id).eq("conference_edition_id", id);
          if (r.error) return c.json({ error: r.error.message }, 502);
        } else {
          const r = await db.from("conference_registration_categories").insert({ conference_edition_id: id, name: f.label.trim(), code: f.label.toUpperCase().replace(/[^A-Z0-9]+/g, "-").slice(0, 24), participant_type: "delegate", amount: f.amount, currency: f.currency, is_active: true });
          if (r.error) return c.json({ error: r.error.message }, 502);
        }
      }
    }
    await audit("edition.settings_updated", { edition: edPatch, tracks: b.tracks, fees: b.fees?.length });
    return c.json({ ok: true });
  });

  /* ── organizer inbox ──────────────────────────────────── */
  app.get("/real/organizer/inbox", async (c) => {
    const userId = c.get("userId") as string | undefined;
    if (!userId) return c.json({ error: "Sign in first." }, 401);
    const db = dbOf(c);
    const admin = platformAccess ? await platformAccess.isPlatformAdmin(c) : false;
    let query = db.from("conference_notifications").select("id,conference_edition_id,notification_type,title,body,action_url,action_label,severity,audience,read_at,created_at,expires_at,edition:conference_editions(slug,short_name,name)").eq("user_id", userId).like("notification_type", "organizer\\_%").neq("notification_type", "organizer_broadcast");
    if (!admin) query = query.neq("notification_type", "organizer_billing_checkout");
    const n = await query.order("created_at", { ascending: false }).limit(200);
    if (n.error) return c.json({ error: n.error.message }, 502);
    // Only what organizers are told (notifyOrganizers: organizer_*); an organizer broadcast is a message to delegates.
    return c.json({ items: (n.data ?? []).filter(item => item.notification_type !== "organizer_billing_checkout" || !item.expires_at || Date.parse(item.expires_at) > Date.now()) });
  });
}
