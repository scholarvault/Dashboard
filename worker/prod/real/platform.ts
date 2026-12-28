/**
 * Real-data routes for the platform area (designed UI on real data, 12 Dec 2026). Owned by the platform rework.
 * Mounted from worker/index.ts. Read docs/13-real-data-rework-brief.md first.
 *
 * Messages (the designed MessagesStudio, fed real):
 *   GET  /real/platform/messages/audiences?scope=<slug|all>&pick=a,b   counts per audience, the picked recipients
 *   GET  /real/platform/messages/channels                               Email (Resend), WhatsApp (engine), In-app
 *   POST /real/platform/messages/send                                   a broadcast, or a test to yourself
 *   GET  /real/platform/messages/outbox?scope=<slug|all>                the email log (outbox + Resend events)
 *   POST /real/platform/messages/outbox/:id/resend                      the same email again, to the same address
 * Virtual Stage:
 *   GET  /real/platform/stage                                           editions' sessions and your meetings
 *   POST /real/platform/stage/meetings                                  book or start a meeting (stage_meetings)
 *   POST /real/platform/stage/meetings/:id                              end, cancel or hide one
 *
 * Sending is real: email goes into conference_email_outbox and out through Resend at once (like production's
 * emailDelivery.ts, with the provider events recorded); in-app notices are conference_notifications rows; WhatsApp
 * goes through the platform's engine (admin only, it is the company number). On localhost only a test to yourself
 * is sent, unless BROADCAST_FROM_LOCAL=true: the local dev server reads the shared production database.
 */
import type { Context, Hono } from "hono";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createWhatsAppAdapter, normalizePhone } from "../../whatsapp";
import { resolveWhatsAppConfig } from "../../connectors";
import { scheduleConferenceEmail } from "../src/features/conferences/emailDelivery";
import { withEditionMailIdentity } from "../src/features/conferences/acceptanceLetterMail";
import { runInRequest } from "../shim/context";
import { renderConferenceEmail } from "../src/features/conferences/emailOutbox";
import { costPaise } from "../../ai";
import { recordFree } from "../../credits";
import { stageEnd } from "../../stage";
import { roomKey } from "../../registration-access";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type C = Context<any>;
type Helpers = { isPlatformAdmin: (c: C) => Promise<boolean> };

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);
const ORGANIZING = ["chair", "organizer"];
const SPEAKER_ROLES = ["keynote_speaker", "invited_speaker", "speaker", "panelist", "moderator", "session_chair"];
const COMMITTEE_ROLES = ["committee_member", "organizer"];
const LIVE_ROLE = (s: string) => s !== "declined" && s !== "cancelled";
const BROADCAST = "organizer_broadcast";
const APP = "https://app.scholarvault.in";

type Edition = { id: string; slug: string; name: string; short_name: string | null };
type Person = { key: string; email: string | null; name: string; userId: string | null; phone: string | null; groups: Set<string> };

const AUDIENCE_LABEL: Record<string, { label: string; d: string }> = {
  all: { label: "All registrants", d: "Everyone who registered" },
  paid: { label: "Paid registrants", d: "Payment confirmed or waived" },
  unpaid: { label: "Unpaid registrants", d: "Registered, payment not confirmed" },
  authors: { label: "All authors", d: "Corresponding and co-authors" },
  accepted: { label: "Accepted authors", d: "Authors of accepted abstracts" },
  "acc-unpaid": { label: "Accepted, not yet paid", d: "Accepted, no paid registration" },
  speakers: { label: "Speakers", d: "Keynote and invited" },
  committee: { label: "Committee", d: "Technical and organizing" },
  reviewers: { label: "Reviewers", d: "Active for this edition" },
};
const PLATFORM_AUDIENCE: Record<string, { label: string; d: string }> = {
  everyone: { label: "All app users", d: "Every ScholarVault account" },
  organizers: { label: "Organizers", d: "Chairs and organizers of any conference" },
  "all-reviewers": { label: "Reviewers", d: "Reviewers on any conference" },
};

const chunk = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
/** "Dr. R. Aiyshwariya Devi" → "Aiyshwariya": skips titles and initials; falls back to the whole name. */
const firstName = (name: string) => {
  const words = name.trim().split(/\s+/).map((w) => w.replace(/[^\p{L}'-]/gu, ""));
  return words.find((w) => w.length > 1 && !/^(dr|prof|mr|mrs|ms)$/i.test(w)) ?? name.trim();
};
const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[ch] as string);

/* ── who may do what ─────────────────────────────────────── */

async function editionBySlug(db: SupabaseClient, slug: string): Promise<Edition | null> {
  const r = await db.from("conference_editions").select("id,slug,name,short_name").eq("slug", slug).maybeSingle();
  return (r.data as Edition | null) ?? null;
}

/** Editions this person runs: the admin runs every one; others their chair/organizer memberships. */
async function myEditions(c: C, h: Helpers): Promise<Edition[]> {
  const db = c.get("db") as SupabaseClient;
  if (await h.isPlatformAdmin(c)) {
    const r = await db.from("conference_editions").select("id,slug,name,short_name");
    return (r.data as Edition[] | null) ?? [];
  }
  const m = await db.from("conference_members").select("edition:conference_editions(id,slug,name,short_name)").eq("user_id", c.get("userId")).eq("status", "active").in("role", ORGANIZING);
  return ((m.data ?? []) as unknown as { edition: Edition | null }[]).map((x) => x.edition).filter((e): e is Edition => Boolean(e));
}

async function canRun(c: C, h: Helpers, ed: Edition): Promise<boolean> {
  if (await h.isPlatformAdmin(c)) return true;
  const db = c.get("db") as SupabaseClient;
  const m = await db.from("conference_members").select("id").eq("conference_edition_id", ed.id).eq("user_id", c.get("userId")).eq("status", "active").in("role", ORGANIZING).limit(1);
  return Boolean(m.data?.length);
}

/** The scope a request names: an edition you run, or "all" (every app user: admin only). */
async function scopeOf(c: C, h: Helpers, raw: string | undefined): Promise<{ ed: Edition | null } | { error: string; status: 403 | 404 }> {
  const db = c.get("db") as SupabaseClient;
  if (!raw || raw === "all") return (await h.isPlatformAdmin(c)) ? { ed: null } : { error: "Only the ScholarVault team can write to every app user.", status: 403 };
  const ed = await editionBySlug(db, raw);
  if (!ed) return { error: "Conference not found.", status: 404 };
  if (!(await canRun(c, h, ed))) return { error: "You don't run this conference.", status: 403 };
  return { ed };
}

/* ── recipients, counted from the real tables ────────────── */

async function profiles(db: SupabaseClient, ids: string[]) {
  const out = new Map<string, { email: string | null; name: string | null; phone: string | null }>();
  for (const part of chunk([...new Set(ids)].filter(Boolean), 200)) {
    const r = await db.from("user_profiles").select("clerk_id,email,name,phone").in("clerk_id", part);
    for (const p of r.data ?? []) out.set(String(p.clerk_id), { email: (p.email as string | null) ?? null, name: (p.name as string | null) ?? null, phone: (p.phone as string | null) ?? null });
  }
  return out;
}

/** Everyone an edition can write to, grouped by audience. One person (by email, else account) appears once. */
async function editionPeople(db: SupabaseClient, ed: Edition): Promise<Map<string, Person>> {
  const [regs, subs, roles, members] = await Promise.all([
    db.from("conference_registrations").select("user_id,payment_status,registration_status,attendee_snapshot").eq("conference_edition_id", ed.id),
    db.from("conference_submissions").select("id,decision_status,submission_status,withdrawn_at,submitted_at").eq("conference_edition_id", ed.id),
    db.from("conference_person_roles").select("role_code,role_status,person:conference_people(display_name,email,user_id)").eq("conference_edition_id", ed.id),
    db.from("conference_members").select("user_id,role,status").eq("conference_edition_id", ed.id).eq("status", "active"),
  ]);
  const live = (subs.data ?? []).filter((s) => s.submission_status !== "withdrawn" && !s.withdrawn_at && s.submitted_at);
  const subIds = live.map((s) => String(s.id));
  const accepted = new Set(live.filter((s) => s.decision_status === "accepted").map((s) => String(s.id)));
  const authors: { submission_id: string; user_id: string | null; name: string; email: string }[] = [];
  const reviewerIds = new Set<string>();
  for (const part of chunk(subIds, 150)) {
    const [a, r] = await Promise.all([
      db.from("conference_submission_authors").select("submission_id,user_id,name,email").in("submission_id", part),
      db.from("conference_review_assignments").select("reviewer_user_id,status").in("submission_id", part),
    ]);
    authors.push(...((a.data ?? []) as typeof authors));
    for (const x of r.data ?? []) if (x.status !== "declined" && x.status !== "cancelled") reviewerIds.add(String(x.reviewer_user_id));
  }
  for (const m of members.data ?? []) if (m.role === "reviewer") reviewerIds.add(String(m.user_id));

  // Accounts we only know by id: fill email, name and phone from user_profiles.
  const ids = [
    ...(regs.data ?? []).map((r) => String(r.user_id)),
    ...authors.map((a) => a.user_id ?? ""),
    ...reviewerIds,
    ...(members.data ?? []).map((m) => String(m.user_id)),
  ];
  const prof = await profiles(db, ids);

  const people = new Map<string, Person>();
  const byUser = new Map<string, string>();
  const add = (group: string, p: { email?: string | null; name?: string | null; userId?: string | null; phone?: string | null }) => {
    const pr = p.userId ? prof.get(p.userId) : undefined;
    const email = (p.email || pr?.email || "").trim().toLowerCase() || null;
    const key = email ?? (p.userId ? byUser.get(p.userId) ?? `u:${p.userId}` : null);
    if (!key) return;
    const had = people.get(key) ?? (p.userId && byUser.get(p.userId) ? people.get(byUser.get(p.userId) as string) : undefined);
    const row: Person = had ?? { key, email, name: "", userId: null, phone: null, groups: new Set() };
    row.email = row.email ?? email;
    row.name = row.name || (p.name ?? "").trim() || (pr?.name ?? "").trim() || (email ? email.split("@")[0] : "");
    row.userId = row.userId ?? p.userId ?? null;
    row.phone = row.phone ?? (p.phone || pr?.phone || null);
    row.groups.add(group);
    people.set(row.key, row);
    if (row.userId) byUser.set(row.userId, row.key);
  };

  const paidUsers = new Set<string>();
  const paidEmails = new Set<string>();
  for (const r of regs.data ?? []) {
    if (r.registration_status === "cancelled") continue;
    const snap = (r.attendee_snapshot ?? {}) as Record<string, unknown>;
    const p = { email: (snap.email as string | undefined) ?? null, name: ((snap.name ?? snap.full_name) as string | undefined) ?? null, userId: String(r.user_id), phone: (snap.phone as string | undefined) ?? null };
    const paid = r.payment_status === "paid" || r.payment_status === "waived";
    add("all", p);
    add(paid ? "paid" : "unpaid", p);
    if (paid) {
      paidUsers.add(String(r.user_id));
      if (p.email) paidEmails.add(p.email.toLowerCase());
    }
  }
  for (const a of authors) {
    const p = { email: a.email, name: a.name, userId: a.user_id };
    add("authors", p);
    if (accepted.has(a.submission_id)) {
      add("accepted", p);
      if (!(a.user_id && paidUsers.has(a.user_id)) && !paidEmails.has(a.email.toLowerCase())) add("acc-unpaid", p);
    }
  }
  for (const r of (roles.data ?? []) as unknown as { role_code: string; role_status: string; person: { display_name: string; email: string | null; user_id: string | null } | null }[]) {
    if (!r.person || !LIVE_ROLE(r.role_status)) continue;
    const p = { email: r.person.email, name: r.person.display_name, userId: r.person.user_id };
    if (SPEAKER_ROLES.includes(r.role_code)) add("speakers", p);
    if (COMMITTEE_ROLES.includes(r.role_code)) add("committee", p);
  }
  for (const m of members.data ?? []) if (ORGANIZING.includes(String(m.role))) add("committee", { userId: String(m.user_id) });
  for (const id of reviewerIds) add("reviewers", { userId: id });
  return people;
}

/** Every app user (admin only), with organizers and reviewers across all conferences. */
async function platformPeople(db: SupabaseClient): Promise<Map<string, Person>> {
  const [users, members] = await Promise.all([
    db.from("user_profiles").select("clerk_id,email,name,phone").limit(5000),
    db.from("conference_members").select("user_id,role").eq("status", "active"),
  ]);
  const organizers = new Set((members.data ?? []).filter((m) => ORGANIZING.includes(String(m.role))).map((m) => String(m.user_id)));
  const reviewers = new Set((members.data ?? []).filter((m) => m.role === "reviewer").map((m) => String(m.user_id)));
  const people = new Map<string, Person>();
  for (const u of users.data ?? []) {
    const id = String(u.clerk_id);
    const email = ((u.email as string | null) ?? "").trim().toLowerCase() || null;
    const key = email ?? `u:${id}`;
    const groups = new Set(["everyone"]);
    if (organizers.has(id)) groups.add("organizers");
    if (reviewers.has(id)) groups.add("all-reviewers");
    people.set(key, { key, email, name: ((u.name as string | null) ?? "").trim() || (email ? email.split("@")[0] : "ScholarVault user"), userId: id, phone: (u.phone as string | null) ?? null, groups });
  }
  return people;
}

/** Addresses that bounced or complained before: skipped, as the designed preview says. */
async function bouncedEmails(db: SupabaseClient): Promise<Set<string>> {
  const ev = await db.from("conference_email_provider_events").select("recipient_email,outbox_id").in("event_type", ["email.bounced", "email.complained"]).limit(1000);
  const out = new Set<string>();
  const ids: string[] = [];
  for (const e of ev.data ?? []) {
    if (e.recipient_email) out.add(String(e.recipient_email).toLowerCase());
    else if (e.outbox_id) ids.push(String(e.outbox_id));
  }
  for (const part of chunk(ids, 200)) {
    const r = await db.from("conference_email_outbox").select("recipient_email").in("id", part);
    for (const x of r.data ?? []) out.add(String(x.recipient_email).toLowerCase());
  }
  return out;
}

// Only accounts already in the authorized scope. Never expose the delivery addresses.
function accountDirectory(people: Map<string, Person>) {
  const byId = new Map<string, Person>();
  for (const p of people.values()) {
    if (p.userId && p.userId !== "null" && p.userId !== "undefined") byId.set(p.userId, p);
  }
  return byId;
}

function pickPeople(people: Map<string, Person>, pick: string[]) {
  return [...people.values()].filter((p) => pick.some((g) => p.groups.has(g)));
}

/* ── email ───────────────────────────────────────────────── */

function fill(text: string, p: { name: string }, ed: Edition | null) {
  const link = ed ? `${APP}/c/${ed.slug}/register` : APP;
  return text
    .replaceAll("{{first_name}}", firstName(p.name))
    .replaceAll("{{name}}", p.name)
    .replaceAll("{{edition}}", ed ? ed.short_name ?? ed.name : "ScholarVault")
    .replaceAll("{{registration_link}}", link);
}

/** The broadcast email: the organizer's own words, in the brand (cream and ink, Inter), no tracking pixels. */
function broadcastHtml(subject: string, body: string, ed: Edition | null) {
  const who = ed ? `${ed.short_name ?? ed.name} organizers` : "ScholarVault team";
  const paras = body
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 14px 0">${esc(p).replace(/\n/g, "<br>").replace(/(https:\/\/[^\s<]+)/g, '<a href="$1" style="color:#1f2430">$1</a>')}</p>`)
    .join("");
  return `<div style="font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;background:#f6f2ea;padding:32px 16px;color:#1f2430">
  <div style="max-width:560px;margin:auto;background:#fffdf8;border:1px solid #e7e1d5;border-radius:16px;padding:28px 32px">
    ${ed ? `<p style="margin:0 0 10px 0;font-size:10px;font-weight:600;letter-spacing:.06em;color:#6b6457;text-transform:uppercase">${esc(ed.name)}</p>` : ""}
    <h1 style="margin:0 0 16px 0;font-size:19px;font-weight:600;line-height:1.35">${esc(subject)}</h1>
    <div style="font-size:14px;line-height:1.65;color:#3a3a36">${paras}</div>
    <p style="margin:22px 0 0 0;padding-top:12px;border-top:1px solid #e7e1d5;font-size:11px;color:#8a8478">Sent by the ${esc(who)} through ScholarVault.</p>
  </div>
</div>`;
}

type OutMail = { outboxId: string; to: string; subject: string; html: string; text: string };

/** Resend's batch endpoint, 100 at a time; each row's id is its idempotency key. Then the outbox and the events. */
async function deliver(c: C, db: SupabaseClient, mails: OutMail[]) {
  const key = c.env.RESEND_API_KEY as string | undefined;
  const from = (c.env.CONFERENCE_EMAIL_FROM as string | undefined) || "ScholarVault <notifications@scholarvault.in>";
  const replyTo = (c.env.CONFERENCE_EMAIL_REPLY_TO as string | undefined) || "support@scholarvault.in";
  let sent = 0;
  let failed = 0;
  for (const part of chunk(mails, 100)) {
    let ids: (string | null)[] = [];
    let error: string | null = null;
    try {
      const res = await fetch("https://api.resend.com/emails/batch", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `sv-broadcast/${part[0].outboxId}/${part.length}` },
        body: JSON.stringify(part.map((m) => ({ from, reply_to: replyTo, to: [m.to], subject: m.subject, html: m.html, text: m.text }))),
      });
      const j = (await res.json().catch(() => null)) as { data?: { id: string }[]; message?: string } | null;
      if (!res.ok) error = j?.message ?? `Resend answered ${res.status}`;
      else ids = part.map((_, i) => j?.data?.[i]?.id ?? null);
    } catch (e) {
      error = e instanceof Error ? e.message : "Resend could not be reached";
    }
    const now = new Date().toISOString();
    for (const [i, m] of part.entries()) {
      if (error) {
        failed++;
        await db.from("conference_email_outbox").update({ status: "failed", last_error: error.slice(0, 1000), next_attempt_at: null }).eq("id", m.outboxId);
        await db.from("conference_email_provider_events").insert({ outbox_id: m.outboxId, provider: "resend", event_type: "send_failed", recipient_email: m.to, occurred_at: now, payload: { error: error.slice(0, 500) } });
      } else {
        sent++;
        await db.from("conference_email_outbox").update({ status: "sent", provider_message_id: ids[i], sent_at: now, next_attempt_at: null, last_error: null }).eq("id", m.outboxId);
        await db.from("conference_email_provider_events").insert({ outbox_id: m.outboxId, provider: "resend", provider_message_id: ids[i], event_type: "provider_accepted", recipient_email: m.to, occurred_at: now, payload: { attempt: 1 } });
      }
    }
  }
  return { sent, failed };
}

function emailReady(c: C): string | null {
  if (new URL(c.req.url).origin !== "https://app.scholarvault.in" || c.env.CONFERENCE_EMAIL_DRY_RUN === "true") return "Email delivery is available only in production.";
  if (!c.env.RESEND_API_KEY) return "Resend has no API key on this server.";
  if (c.env.CONFERENCE_EMAIL_DELIVERY_ENABLED !== "true") return "Email delivery is switched off on this server (CONFERENCE_EMAIL_DELIVERY_ENABLED).";
  return null;
}

/* ── outbox → the email log's rows ───────────────────────── */

type LogEvent = { what: string; at: string; tone?: "bad" | "ok" };
function mapEvents(row: { status: string; created_at: string; sent_at: string | null }, evs: { event_type: string; occurred_at: string | null; created_at: string }[]) {
  const out: LogEvent[] = [{ what: "Queued in the outbox", at: row.created_at }];
  for (const e of [...evs].sort((a, b) => (a.occurred_at ?? a.created_at).localeCompare(b.occurred_at ?? b.created_at))) {
    const at = e.occurred_at ?? e.created_at;
    const t = e.event_type;
    if (t === "provider_accepted" || t === "email.sent") {
      if (!out.some((x) => x.what === "Sent through Resend")) out.push({ what: "Sent through Resend", at });
    } else if (t === "email.delivered") out.push({ what: "Delivered", at });
    else if (t === "email.delivery_delayed") out.push({ what: "Delivery delayed", at });
    else if (t === "email.bounced") out.push({ what: "Bounced", at, tone: "bad" });
    else if (t === "email.complained") out.push({ what: "Marked as spam", at, tone: "bad" });
    else if (t === "email.opened") out.push({ what: "Opened", at, tone: "ok" });
    else if (t === "email.clicked") out.push({ what: "Clicked a link", at, tone: "ok" });
    else if (t === "send_failed") out.push({ what: "Resend refused it", at, tone: "bad" });
  }
  if (row.status === "sent" && row.sent_at && !out.some((x) => x.what === "Sent through Resend")) out.push({ what: "Sent through Resend", at: row.sent_at });
  const has = (t: string) => evs.some((e) => e.event_type === t);
  const status =
    row.status === "pending" || row.status === "processing"
      ? "Queued"
      : row.status === "failed" || row.status === "cancelled"
        ? "Failed"
        : has("email.bounced") || has("email.complained")
          ? "Bounced"
          : has("email.opened") || has("email.clicked")
            ? "Opened"
            : has("email.delivered")
              ? "Delivered"
              : "Sent";
  return { events: out, status };
}

/* ── routes ──────────────────────────────────────────────── */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mountPlatformReal(app: Hono<any>, h?: Helpers) {
  const helpers: Helpers = h ?? { isPlatformAdmin: async () => false };

  /** Counts per audience for the chosen scope, and who the picked audiences reach (deduplicated). */
  app.get("/real/platform/messages/audiences", async (c: C) => {
    const db = c.get("db") as SupabaseClient;
    const s = await scopeOf(c, helpers, c.req.query("scope"));
    if ("error" in s) return c.json({ error: s.error }, s.status);
    const people = s.ed ? await editionPeople(db, s.ed) : await platformPeople(db);
    const labels = s.ed ? AUDIENCE_LABEL : PLATFORM_AUDIENCE;
    const audiences = Object.entries(labels).map(([id, l]) => ({ id, ...l, n: [...people.values()].filter((p) => p.groups.has(id)).length }));
    const pick = (c.req.query("pick") ?? "").split(",").filter((x) => x in labels);
    const bounced = await bouncedEmails(db);
    const chosen = pickPeople(people, pick);
    const reachable = chosen.filter((p) => !p.email || !bounced.has(p.email));
    const first = reachable.find((p) => p.email) ?? reachable[0];
    // Broadcasts already sent in this scope: email rows grouped by broadcast, plus in-app-only ones.
    let past = db.from("conference_email_outbox").select("template_data,created_at").eq("template_key", BROADCAST).order("created_at", { ascending: false }).limit(500);
    past = s.ed ? past.eq("conference_edition_id", s.ed.id) : past.is("conference_edition_id", null);
    const pastRows = await past;
    const sent = new Map<string, { id: string; subject: string; n: number; at: string; test: boolean }>();
    for (const r of pastRows.data ?? []) {
      const d = (r.template_data ?? {}) as Record<string, unknown>;
      const id = String(d.broadcastId ?? "");
      if (!id) continue;
      const x = sent.get(id) ?? { id, subject: String(d.subject ?? ""), n: 0, at: String(r.created_at), test: Boolean(d.test) };
      x.n++;
      sent.set(id, x);
    }
    return c.json({
      scope: s.ed ? { slug: s.ed.slug, name: s.ed.name, short: s.ed.short_name ?? s.ed.name } : null,
      audiences,
      directory: c.req.query("directory")==="1" ? [...accountDirectory(people)].map(([id,p])=>({
        id, name:p.name || "ScholarVault member", hint:p.email?.includes("@") ? p.email[0]+"•••@"+p.email.split("@").pop() : "Account …"+id.slice(-4),
      })) : undefined,
      picked: {
        count: chosen.length,
        emails: reachable.filter((p) => p.email).length,
        accounts: chosen.filter((p) => p.userId).length,
        phones: chosen.filter((p) => p.phone).length,
        skipped: chosen.length - reachable.length,
        names: reachable.slice(0, 3).map((p) => p.name),
        first: first ? { name: first.name, firstName: firstName(first.name) } : null,
      },
      sent: [...sent.values()].filter((x) => !x.test).slice(0, 6),
    });
  });

  /** What each channel can do right now: Resend configured, the WhatsApp engine's live state, in-app always. */
  app.get("/real/platform/messages/channels", async (c: C) => {
    const db = c.get("db") as SupabaseClient;
    const admin = await helpers.isPlatformAdmin(c);
    const conn = await db.from("connector_connections").select("connector_id,status,last_check_ok,last_checked_at").in("connector_id", ["whatsapp", "resend"]).or(`and(owner_type.eq.platform,owner_id.eq.scholarvault),and(owner_type.eq.user,owner_id.eq.${c.get("userId")})`);
    const row = (id: string) => (conn.data ?? []).find((x) => x.connector_id === id && x.status === "connected");
    let whatsapp: { connected: boolean; state: string; detail: string } = { connected: false, state: "off", detail: "Connect WhatsApp in Connectors first" };
    if (!admin) whatsapp = { connected: false, state: "team", detail: "WhatsApp is the ScholarVault team's number" };
    else if (row("whatsapp")) {
      const st = await createWhatsAppAdapter(resolveWhatsAppConfig(c.env)).checkConnection().catch(() => null);
      whatsapp = st?.ok
        ? { connected: true, state: "open", detail: "Through your Evolution session" }
        : { connected: false, state: st?.state ?? "error", detail: st?.state === "connecting" ? "WhatsApp is reconnecting: scan the code in Connectors" : "The WhatsApp engine isn't answering right now" };
    }
    const emailIssue = emailReady(c);
    return c.json({
      email: { ok: !emailIssue, detail: emailIssue ?? (row("resend") ? "Through Resend · domain verified" : "Through Resend") },
      whatsapp,
      inapp: { ok: true },
      admin,
    });
  });

  /** Send a broadcast, or (test: true) the same message to yourself only. */
  /* ── Seasonal decorations: the platform admin's festival calendar (13 Dec 2026) ── */
  app.get("/real/platform/festivals", async (c: C) => {
    if (!(await helpers.isPlatformAdmin(c))) return c.json({ error: "Only the ScholarVault team can open this." }, 403);
    const db = c.get("db") as SupabaseClient;
    const [list, set] = await Promise.all([
      db.from("platform_festivals").select("*").order("starts_on", { ascending: true }),
      db.from("platform_festival_settings").select("*").eq("id", 1).maybeSingle(),
    ]);
    if (list.error) return c.json({ error: list.error.message }, 502);
    return c.json({ festivals: list.data ?? [], settings: set.data ?? { enabled: true, require_confirmed: true } });
  });
  app.post("/real/platform/festivals/settings", async (c: C) => {
    if (!(await helpers.isPlatformAdmin(c))) return c.json({ error: "Only the ScholarVault team can change this." }, 403);
    const db = c.get("db") as SupabaseClient;
    const b = (await c.req.json().catch(() => ({}))) as { enabled?: boolean; require_confirmed?: boolean };
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString(), updated_by: c.get("userId") };
    if (typeof b.enabled === "boolean") patch.enabled = b.enabled;
    if (typeof b.require_confirmed === "boolean") patch.require_confirmed = b.require_confirmed;
    const r = await db.from("platform_festival_settings").update(patch).eq("id", 1).select("*").maybeSingle();
    if (r.error) return c.json({ error: r.error.message }, 502);
    return c.json({ settings: r.data });
  });
  app.post("/real/platform/festivals/:key", async (c: C) => {
    if (!(await helpers.isPlatformAdmin(c))) return c.json({ error: "Only the ScholarVault team can change this." }, 403);
    const db = c.get("db") as SupabaseClient;
    const b = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const iso = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString(), updated_by: c.get("userId") };
    if (iso(b.starts_on)) patch.starts_on = b.starts_on;
    if (iso(b.ends_on)) patch.ends_on = b.ends_on;
    for (const k of ["enabled", "confirmed"]) if (typeof b[k] === "boolean") patch[k] = b[k];
    for (const k of ["greeting", "greeting_local", "note"]) if (typeof b[k] === "string") patch[k] = String(b[k]).slice(0, 200);
    if (Array.isArray(b.regions)) patch.regions = (b.regions as unknown[]).map((x) => String(x).toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3)).filter(Boolean).slice(0, 20);
    if (patch.starts_on && patch.ends_on && String(patch.ends_on) < String(patch.starts_on)) return c.json({ error: "The end date is before the start." }, 400);
    const r = await db.from("platform_festivals").update(patch).eq("key", c.req.param("key")).select("*").maybeSingle();
    if (r.error) return c.json({ error: r.error.message }, 502);
    if (!r.data) return c.json({ error: "No such festival." }, 404);
    return c.json({ festival: r.data });
  });

  /** Draft with AI (13 Dec 2026): Sarvam writes a subject and body from the organizer's one-line brief and the scope. */
  app.post("/real/platform/messages/draft", async (c: C) => {
    const db = c.get("db") as SupabaseClient;
    const userId = c.get("userId") as string;
    const b = (await c.req.json().catch(() => ({}))) as { scope?: string; brief?: string; audience?: string[]; subject?: string; body?: string };
    const s = await scopeOf(c, helpers, b.scope);
    if ("error" in s) return c.json({ error: s.error }, s.status);
    const key = (c.env as { SARVAM_API_KEY?: string }).SARVAM_API_KEY;
    if (!key) return c.json({ error: "The server has no Sarvam key." }, 503);
    const brief = String(b.brief ?? "").trim().slice(0, 600);
    const audience = (b.audience ?? []).map((x) => String(x)).slice(0, 8).join(", ");
    const where = s.ed ? `${s.ed.name}${s.ed.short_name ? ` (${s.ed.short_name})` : ""}` : "ScholarVault (all app users)";
    const system = [
      "You write short, warm, plain emails from a conference organizing committee to researchers.",
      "Write in British English. No emojis, no exclamation marks, no marketing language, no invented facts, dates, fees or links.",
      "Use these placeholders where useful, exactly as written: {{first_name}}, {{edition}}, {{registration_link}}.",
      'Answer only with JSON: {"subject": "...", "body": "..."}. The subject is under 70 characters; the body is 60 to 140 words, in short paragraphs, signed "The organizing committee".',
    ].join(" ");
    const user = `Sender: ${where}. Recipients: ${audience || "the chosen audience"}.\nWhat to say: ${brief || "a short update"}.${b.body ? `\nCurrent draft to improve:\nSubject: ${String(b.subject ?? "").slice(0, 200)}\n${String(b.body).slice(0, 3000)}` : ""}`;
    const model = "deepseekv4.1-flash";
    const res = await fetch("https://api.sarvam.ai/v2/chat/completions", {
      method: "POST",
      headers: { "api-subscription-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({ model, messages: [{ role: "system", content: system }, { role: "user", content: user }], max_tokens: 1500, temperature: 0.4, reasoning_effort: "low" }),
    }).catch(() => null);
    if (!res?.ok) return c.json({ error: "The AI didn't answer. Try again in a moment." }, 502);
    const j = (await res.json().catch(() => null)) as { choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } } | null;
    const text = String(j?.choices?.[0]?.message?.content ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
    const m = text.match(/\{[\s\S]*\}/);
    let out: { subject?: string; body?: string } = {};
    try {
      out = m ? (JSON.parse(m[0]) as { subject?: string; body?: string }) : {};
    } catch {
      out = {};
    }
    const subject = String(out.subject ?? "").replace(/\p{Extended_Pictographic}/gu, "").trim().slice(0, 200);
    const body = String(out.body ?? "").replace(/\p{Extended_Pictographic}/gu, "").trim().slice(0, 10_000);
    if (!subject || body.length < 20) return c.json({ error: "The AI's draft came back empty. Try again." }, 502);
    const u = { prompt: Number(j?.usage?.prompt_tokens ?? 0), completion: Number(j?.usage?.completion_tokens ?? 0), cached: 0 };
    const usage = recordFree(db, userId, { mode: "draft_message", model, effort: "low", ...u, paise: costPaise(`${model}-1017`, u) }).catch(() => {});
    try {
      c.executionCtx.waitUntil(usage);
    } catch {
      await usage; // no execution context (tests): record before answering
    }
    return c.json({ subject, body });
  });

  app.post("/real/platform/messages/send", async (c: C) => {
    const db = c.get("db") as SupabaseClient;
    const userId = c.get("userId") as string;
    const b = (await c.req.json().catch(() => ({}))) as { scope?: string; pick?: string[]; individualIds?: string[]; channels?: { email?: boolean; inapp?: boolean; whatsapp?: boolean }; subject?: string; body?: string; test?: boolean };
    const s = await scopeOf(c, helpers, b.scope);
    if ("error" in s) return c.json({ error: s.error }, s.status);
    const subject = String(b.subject ?? "").trim().slice(0, 200);
    const body = String(b.body ?? "").trim().slice(0, 10_000);
    if (subject.length < 3 || body.length < 10) return c.json({ error: "Write a subject and a message first." }, 400);
    const ch = { email: Boolean(b.channels?.email), inapp: Boolean(b.channels?.inapp), whatsapp: Boolean(b.channels?.whatsapp) };
    const direct = b.individualIds;
    if (direct !== undefined && (!b.scope || !Array.isArray(direct) || !direct.length || direct.length > 25 ||
      direct.some(x=>typeof x!=="string" || !x) || new Set(direct).size !== direct.length ||
      !Array.isArray(b.pick) || b.pick.length || !ch.inapp || ch.email || ch.whatsapp))
      return c.json({error:"Select individual accounts for an in-app notice only."},400);
    if (!ch.email && !ch.inapp && !ch.whatsapp) return c.json({ error: "Pick at least one channel." }, 400);
    if (ch.whatsapp && !(await helpers.isPlatformAdmin(c))) return c.json({ error: "WhatsApp is the ScholarVault team's number." }, 403);
    if (ch.email && emailReady(c)) return c.json({ error: emailReady(c) }, 503);
    const test = Boolean(b.test);
    const local = LOCAL.has(new URL(c.req.url).hostname);
    if (!test && local && c.env.BROADCAST_FROM_LOCAL !== "true") return c.json({ error: "This is the local dev server on the shared database: only a test to yourself is sent from here. Send the real broadcast from the deployed app (or set BROADCAST_FROM_LOCAL=true)." }, 409);

    let recipients: Person[];
    if (test) {
      const me = (await profiles(db, [userId])).get(userId);
      if (!me?.email) return c.json({ error: "Your account has no email to send a test to." }, 400);
      recipients = [{ key: me.email.toLowerCase(), email: me.email.toLowerCase(), name: me.name || me.email.split("@")[0], userId, phone: me.phone, groups: new Set() }];
    } else {
      const people = s.ed ? await editionPeople(db, s.ed) : await platformPeople(db);
      if (direct) {
        const directory = accountDirectory(people);
        if (!direct.every(id=>directory.has(id))) return c.json({error:"The recipient list changed. Review your selection again."},409);
        recipients = direct.map(id=>directory.get(id)!);
      } else {
        const chosen = pickPeople(people, (b.pick ?? []).map(String));
        if (ch.email || ch.whatsapp) {
          const bounced = await bouncedEmails(db);
          recipients = chosen.filter(p=>!p.email || !bounced.has(p.email));
        } else recipients = [...accountDirectory(new Map(chosen.map(p=>[p.key,p]))).values()];
      }
      if (!recipients.length) return c.json({ error: "Nobody is in the audiences you picked." }, 400);
      if (recipients.length > 2000) return c.json({ error: "That is more than 2,000 people: split it into smaller audiences." }, 400);
    }
    const ed = s.ed;
    const broadcastId = crypto.randomUUID();
    const tag = test ? "[Test] " : "";
    const result = { broadcastId, test, recipients: recipients.length, email: { sent: 0, failed: 0 }, inapp: 0, whatsapp: { sent: 0, failed: 0, skipped: 0 } };

    if (ch.email) {
      const withEmail = recipients.filter((p) => p.email);
      const rows = withEmail.map((p) => {
        const subj = tag + fill(subject, p, ed);
        const text = fill(body, p, ed);
        return {
          conference_edition_id: ed?.id ?? null,
          event_key: `${BROADCAST}:${broadcastId}`,
          idempotency_key: `${BROADCAST}:${broadcastId}:${p.email}`,
          recipient_email: p.email as string,
          recipient_user_id: p.userId,
          template_key: BROADCAST,
          template_data: { broadcastId, subject: subj, recipientName: p.name, conferenceName: ed?.name ?? "ScholarVault", shortName: ed?.short_name ?? null, sentBy: userId, test, channels: ch, text },
          status: "processing",
          attempts: 1,
        };
      });
      const mails: OutMail[] = [];
      for (const part of chunk(rows, 200)) {
        const ins = await db.from("conference_email_outbox").insert(part).select("id,recipient_email,template_data");
        if (ins.error) return c.json({ error: ins.error.message, ...result }, 502);
        for (const r of ins.data ?? []) {
          const d = r.template_data as { subject: string; text: string };
          mails.push({ outboxId: String(r.id), to: String(r.recipient_email), subject: d.subject, html: broadcastHtml(d.subject, d.text, ed), text: d.text });
        }
      }
      result.email = await deliver(c, db, mails);
    }

    if (ch.inapp) {
      const rows = recipients
        .filter((p) => p.userId)
        .map((p) => ({
          user_id: p.userId as string,
          conference_edition_id: ed?.id ?? null,
          notification_type: BROADCAST,
          title: (tag + fill(subject, p, ed)).slice(0, 200),
          body: fill(body, p, ed).slice(0, 1000),
          action_url: ed ? `/c/${ed.slug}` : null,
          action_label: ed ? "Open the conference" : null,
          audience: "user",
          severity: "info",
          dedupe_key: `broadcast:${broadcastId}:${p.userId}`,
          created_by: userId,
        }));
      for (const part of chunk(rows, 200)) {
        const ins = await db.from("conference_notifications").insert(part).select("id");
        if (!ins.error) result.inapp += ins.data?.length ?? 0;
        if (!ch.email && !ch.whatsapp && (ins.error || ins.data?.length !== part.length))
          return c.json({error:"Delivery could not be confirmed. Check the inbox before retrying."},502);
      }
    }

    if (ch.whatsapp) {
      const adapter = createWhatsAppAdapter(resolveWhatsAppConfig(c.env));
      const withPhone = recipients.filter((p) => p.phone && normalizePhone(p.phone));
      result.whatsapp.skipped = recipients.length - withPhone.length;
      // Each send waits for WhatsApp; a broadcast is capped so one request can't run for minutes.
      for (const p of withPhone.slice(0, 40)) {
        const r = await adapter.sendText(p.phone as string, `*${tag}${fill(subject, p, ed)}*\n\n${fill(body, p, ed)}`).catch(() => null);
        if (r?.ok) result.whatsapp.sent++;
        else result.whatsapp.failed++;
      }
      result.whatsapp.skipped += Math.max(0, withPhone.length - 40);
    }
    return c.json(result);
  });

  /** The email log: outbox rows with Resend's events, for one conference or all you run. */
  app.get("/real/platform/messages/outbox", async (c: C) => {
    const db = c.get("db") as SupabaseClient;
    const raw = c.req.query("scope");
    const admin = await helpers.isPlatformAdmin(c);
    let eds: Edition[];
    if (raw && raw !== "all") {
      const s = await scopeOf(c, helpers, raw);
      if ("error" in s) return c.json({ error: s.error }, s.status);
      eds = s.ed ? [s.ed] : [];
    } else eds = await myEditions(c, helpers);
    const slugOf = new Map(eds.map((e) => [e.id, e.slug]));
    const cols = "id,conference_edition_id,template_key,recipient_email,template_data,status,provider_message_id,attempts,last_error,sent_at,created_at";
    const lists = await Promise.all([
      eds.length ? db.from("conference_email_outbox").select(cols).in("conference_edition_id", eds.map((e) => e.id)).order("created_at", { ascending: false }).limit(400) : Promise.resolve({ data: [], error: null }),
      // Broadcasts to every app user have no edition: the admin's only.
      admin && (!raw || raw === "all") ? db.from("conference_email_outbox").select(cols).is("conference_edition_id", null).eq("template_key", BROADCAST).order("created_at", { ascending: false }).limit(100) : Promise.resolve({ data: [], error: null }),
    ]);
    const failed = lists.find((l) => l.error);
    if (failed?.error) return c.json({ error: failed.error.message }, 502);
    const rows = lists.flatMap((l) => (l.data ?? []) as Record<string, unknown>[]);
    const evs: { outbox_id: string; event_type: string; occurred_at: string | null; created_at: string }[] = [];
    for (const part of chunk(rows.map((r) => String(r.id)), 150)) {
      const e = await db.from("conference_email_provider_events").select("outbox_id,event_type,occurred_at,created_at").in("outbox_id", part);
      evs.push(...((e.data ?? []) as typeof evs));
    }
    const items = rows.map((r) => {
      const d = (r.template_data ?? {}) as Record<string, unknown>;
      const mine = evs.filter((e) => e.outbox_id === r.id);
      const { events, status } = mapEvents(r as { status: string; created_at: string; sent_at: string | null }, mine);
      return {
        id: String(r.id),
        conf: r.conference_edition_id ? slugOf.get(String(r.conference_edition_id)) ?? "" : "all",
        template: String(r.template_key),
        subject: r.template_key === BROADCAST ? String(d.subject ?? "") : null,
        to: String(r.recipient_email),
        name: String(d.recipientName ?? "").trim() || String(r.recipient_email).split("@")[0],
        paper: typeof d.submissionNumber === "string" && d.submissionNumber ? d.submissionNumber : null,
        at: String(r.created_at),
        status,
        message: (r.provider_message_id as string | null) ?? "",
        events,
        error: (r.last_error as string | null) ?? null,
        attempts: Number(r.attempts ?? 0),
      };
    });
    return c.json({ items });
  });

  /** The same email again, to the same address: a new outbox row, sent at once. Not for a bounced address. */
  app.post("/real/platform/messages/outbox/:id/resend", async (c: C) => {
    const db = c.get("db") as SupabaseClient;
    const id = c.req.param("id") ?? "";
    if (emailReady(c)) return c.json({ error: emailReady(c) }, 503);
    const r = await db.from("conference_email_outbox").select("*").eq("id", id).maybeSingle();
    if (!r.data) return c.json({ error: "That email isn't in the outbox." }, 404);
    const row = r.data as { id: string; conference_edition_id: string | null; template_key: string; recipient_email: string; recipient_user_id: string | null; template_data: Record<string, unknown>; event_key: string };
    let ed: Edition | null = null;
    if (row.conference_edition_id) {
      const e = await db.from("conference_editions").select("id,slug,name,short_name").eq("id", row.conference_edition_id).maybeSingle();
      ed = (e.data as Edition | null) ?? null;
      if (!ed || !(await canRun(c, helpers, ed))) return c.json({ error: "You don't run this conference." }, 403);
    } else if (!(await helpers.isPlatformAdmin(c))) return c.json({ error: "Only the ScholarVault team can resend this." }, 403);
    const bounced = await bouncedEmails(db);
    if (bounced.has(row.recipient_email.toLowerCase())) return c.json({ error: "This address bounced before. Ask the person for a working address first." }, 409);
    const idempotencyKey = `resend:${row.id}:${Date.now()}`;
    const acceptance = row.template_key === "submission_accepted";
    const ins = await db
      .from("conference_email_outbox")
      .insert({ conference_edition_id: row.conference_edition_id, event_key: row.event_key, idempotency_key: idempotencyKey, recipient_email: row.recipient_email, recipient_user_id: row.recipient_user_id, template_key: row.template_key, template_data: { ...row.template_data, resentFrom: row.id }, status: acceptance ? "pending" : "processing", attempts: acceptance ? 0 : 1 })
      .select("id")
      .single();
    if (ins.error) return c.json({ error: ins.error.message }, 502);
    if (acceptance) {
      // Use the official outbox sender, which checks the current accepted paper and attaches its PDF.
      const result = await runInRequest({ userId: c.get("userId") ?? null, env: c.env, db, request: c.req.raw, cookies: new Map(), background: [] }, () => scheduleConferenceEmail(idempotencyKey));
      const sent = result?.sent ?? 0;
      return c.json({ id: ins.data.id, sent, failed: result?.failed ?? (sent ? 0 : 1) }, sent ? 200 : 502);
    }
    const d = row.template_data as { subject?: string; text?: string };
    const msg =
      row.template_key === BROADCAST
        ? { subject: String(d.subject ?? ""), html: broadcastHtml(String(d.subject ?? ""), String(d.text ?? ""), ed), text: String(d.text ?? "") }
        : renderConferenceEmail(withEditionMailIdentity({ id: String(ins.data.id), conference_edition_id: row.conference_edition_id, template_key: row.template_key, recipient_email: row.recipient_email, template_data: row.template_data, attempts: 1 }, ed), (await db.from("conference_editions").select("settings").eq("id",row.conference_edition_id).maybeSingle()).data?.settings);
    const out = await deliver(c, db, [{ outboxId: String(ins.data.id), to: row.recipient_email, ...msg }]);
    return c.json({ id: ins.data.id, ...out }, out.sent ? 200 : 502);
  });

  /* ── Virtual Stage ─────────────────────────────────────── */

  /** Your editions' stage (conference_live_sessions) and your own meetings (stage_meetings). */
  app.get("/real/platform/stage", async (c: C) => {
    const db = c.get("db") as SupabaseClient;
    const eds = await myEditions(c, helpers);
    if (!eds.length && !(await helpers.isPlatformAdmin(c))) return c.json({ editions: [], meetings: [] });
    const ids = eds.map((e) => e.id);
    const [full, sessions, meetings] = await Promise.all([
      ids.length ? db.from("conference_editions").select("id,starts_at,ends_at").in("id", ids) : Promise.resolve({ data: [] }),
      ids.length ? db.from("conference_live_sessions").select("conference_edition_id,status,scheduled_at,host_name,is_main_room,livekit_room_name,recording_url,peak_participants").in("conference_edition_id", ids).order("id") : Promise.resolve({ data: [] }),
      db.from("stage_meetings").select("id,name,room_key,status,created_at,ended_at,metadata").eq("owner_user_id", c.get("userId")).neq("status", "hidden").order("created_at", { ascending: false }).limit(100),
    ]);
    const dates = new Map(((full.data ?? []) as { id: string; starts_at: string | null; ends_at: string | null }[]).map((d) => [d.id, d]));
    const all = (sessions.data ?? []) as { conference_edition_id: string; status: string; scheduled_at: string | null; host_name: string | null; is_main_room: boolean; livekit_room_name: string; recording_url: string | null; peak_participants: number | null }[];
    const editions = eds
      .map((e) => {
        const xs = all.filter((s) => s.conference_edition_id === e.id);
        const main = xs.find((s) => s.is_main_room) ?? xs[0];
        const d = dates.get(e.id);
        return {
          slug: e.slug,
          short: e.short_name ?? e.name,
          name: e.name,
          starts: d?.starts_at ?? null,
          ends: d?.ends_at ?? null,
          sessions: xs.length,
          live: xs.filter((s) => s.status === "live").length,
          scheduled: xs.filter((s) => s.status === "scheduled" || s.status === "upcoming").length,
          recorded: xs.filter((s) => s.recording_url).length,
          peak: Math.max(0, ...xs.map((s) => s.peak_participants ?? 0)),
          host: main?.host_name ?? null,
          room: main?.livekit_room_name ?? null,
          rooms: xs.filter(s=>typeof s.livekit_room_name==="string"&&!!s.livekit_room_name).map(s=>({room:s.livekit_room_name,main:s.is_main_room,scheduledAt:s.scheduled_at})),
        };
      })
      .filter((e) => e.sessions > 0 || (e.ends && Date.parse(e.ends) > Date.now()));
    return c.json({ editions, meetings: meetings.data ?? [] });
  });

  /** Book (start in the future) or start (now) a meeting. The room is the link's last part. */
  app.post("/real/platform/stage/meetings", async (c: C) => {
    const db = c.get("db") as SupabaseClient;
    const userId = c.get("userId") as string;
    if (!(await helpers.isPlatformAdmin(c)) && !(await myEditions(c, helpers)).length) return c.json({ error: "Organizers only." }, 403);
    const b = (await c.req.json().catch(() => ({}))) as { name?: string; room?: string; start?: string | null; mins?: number; guests?: { name: string; email?: string }[] };
    const name = String(b.name ?? "").trim().slice(0, 120);
    const room = roomKey(String(b.room ?? "")).replace(/-+$/, "");
    if (name.length < 2 || room.length < 2) return c.json({ error: "Give the meeting a name." }, 400);
    const start = b.start && !Number.isNaN(Date.parse(b.start)) ? new Date(b.start).toISOString() : null;
    const me = (await profiles(db, [userId])).get(userId);
    const row = { owner_user_id: userId, owner_name: me?.name ?? null, name, status: start ? "scheduled" : "live", metadata: { start: start ?? new Date().toISOString(), mins: Math.min(600, Math.max(5, Number(b.mins ?? 30) || 30)), guests: (b.guests ?? []).slice(0, 50).map((g) => ({ name: String(g.name).slice(0, 80) })) } };
    // The room key is unique: add a short suffix when the name is taken.
    for (const key of [room, `${room.slice(0, 43)}-${crypto.randomUUID().slice(0, 4)}`]) {
      const ins = await db.from("stage_meetings").insert({ ...row, room_key: key }).select("id,name,room_key,status,created_at,ended_at,metadata").single();
      if (!ins.error) return c.json({ meeting: ins.data });
      if (!/duplicate|unique/i.test(ins.error.message)) return c.json({ error: ins.error.message }, 502);
    }
    return c.json({ error: "That room name is taken. Try another." }, 409);
  });

  /** End for everyone, cancel, or hide a past one. Rows are kept (status only). */
  app.post("/real/platform/stage/meetings/:id", async (c: C) => {
    const db = c.get("db") as SupabaseClient;
    const b = (await c.req.json().catch(() => ({}))) as { status?: string };
    const status = String(b.status ?? "");
    if (!["ended", "cancelled", "hidden", "live", "scheduled"].includes(status)) return c.json({ error: "Unknown change." }, 400);
    const id = c.req.param("id") ?? "";
    const owned = await db.from("stage_meetings").select("id,room_key,status").eq("id", id).eq("owner_user_id", c.get("userId")).maybeSingle();
    if (owned.error) return c.json({ error: owned.error.message }, 502);
    if (!owned.data) return c.json({ error: "Not your meeting." }, 404);
    if (status === "ended") {
      const ending = stageEnd(c.env, db, { room: owned.data.room_key }, c.get("userId"), id);
      c.executionCtx.waitUntil(ending);
      const reply = await ending;
      return c.json(reply.body, reply.status);
    }
    if (owned.data.status === "ended" && status !== "hidden") return c.json({ error: "Ended meetings cannot be reopened. Create a new meeting." }, 400);
    if (owned.data.status === "live" && status === "hidden") return c.json({ error: "End the meeting before deleting it." }, 400);
    const up = await db
      .from("stage_meetings")
      .update({ status })
      .eq("status", owned.data.status)
      .eq("id", c.req.param("id") ?? "")
      .eq("owner_user_id", c.get("userId"))
      .select("id,name,room_key,status,created_at,ended_at,metadata")
      .maybeSingle();
    if (up.error) return c.json({ error: up.error.message }, 502);
    if (!up.data) return c.json({ error: "Not your meeting." }, 404);
    return c.json({ meeting: up.data });
  });
}
