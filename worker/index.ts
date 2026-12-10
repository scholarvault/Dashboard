/**
 * The API: Hono on the Worker, under /api.
 *
 *   /health               which settings are present (no secrets)
 *   /me                   who is signed in and which workspaces they can open
 *   /research             their papers, certificates, registrations and Vault
 *   /research/openalex    public OpenAlex numbers for their ORCID iD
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
import { createClerkClient } from "@clerk/backend";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { Hono, type Context } from "hono";
import { stageAttendance, stagePresence, stageRename, stageRole, stageToken, type StageEnv, type Who } from "./stage";

type Env = StageEnv & {
  CLERK_SECRET_KEY?: string;
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?: string;
  SUPABASE_URL?: string;
  NEXT_PUBLIC_SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  /** Optional, for testing a deployed copy: Clerk user ids (comma-separated) who join every room as host. */
  STAGE_HOSTS?: string;
};
type Vars = { userId: string; db: SupabaseClient };

const app = new Hono<{ Bindings: Env; Variables: Vars }>().basePath("/api");
const DEV = Boolean((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV);
const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

app.get("/health", (c) =>
  c.json({
    ok: true,
    service: "scholarvault-next",
    clerk: Boolean(c.env.CLERK_SECRET_KEY && c.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY),
    supabase: Boolean((c.env.SUPABASE_URL ?? c.env.NEXT_PUBLIC_SUPABASE_URL) && c.env.SUPABASE_SERVICE_ROLE_KEY),
    realtimekit: Boolean(c.env.CLOUDFLARE_ACCOUNT_ID && c.env.REALTIMEKIT_APP_ID && c.env.CLOUDFLARE_API_TOKEN),
  }),
);

/** Signed-in routes: a verified Clerk user and a read-only Supabase client. */
app.use("/*", async (c, next) => {
  if (c.req.path === "/api/health") return next();
  // Local only: with sign-in off on this computer, the stage can still be
  // tried. Needs both the dev server and a localhost address, so a deployed
  // Worker never takes this path.
  if (c.req.path.startsWith("/api/stage/") && DEV && LOCAL.has(new URL(c.req.url).hostname)) {
    c.set("userId", "local-dev");
    return next();
  }
  const { CLERK_SECRET_KEY: secretKey, NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: publishableKey } = c.env;
  const url = c.env.SUPABASE_URL ?? c.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url || !c.env.SUPABASE_SERVICE_ROLE_KEY) return c.json({ error: "The server is missing its Supabase settings." }, 503);

  if (!secretKey || !publishableKey) return c.json({ error: "The server is missing its Clerk settings." }, 503);
  const clerk = createClerkClient({ secretKey, publishableKey });
  const state = await clerk.authenticateRequest(c.req.raw, { authorizedParties: [new URL(c.req.url).origin] });
  const auth = state.toAuth();
  if (!state.isAuthenticated || !auth?.userId) return c.json({ error: "Sign in first." }, 401);
  c.set("userId", auth.userId);
  c.set("db", createClient(url, c.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } }));
  await next();
});

const ORGANIZER_ROLES = ["chair", "organizer", "certificate_manager"];

/* ── virtual stage ────────────────────────────────────────── */

/** A token for the stage. Hosts and speakers must hold an organizer role somewhere; everyone else joins as audience. */
/** Organizer of any conference (rooms are not tied to one conference yet). "local-dev" is dev on localhost. */
async function isOrganizer(userId: string, db: SupabaseClient, hosts = "") {
  if (userId === "local-dev") return true;
  // A test deploy signs in with Clerk's test instance, whose ids aren't the ones in conference_members.
  if (hosts.split(",").map((h) => h.trim()).includes(userId)) return true;
  const members = await db.from("conference_members").select("role").eq("user_id", userId).eq("status", "active");
  return (members.data ?? []).some((m) => ORGANIZER_ROLES.includes(m.role as string));
}

/**
 * Who is joining, from their Clerk account: the name others see and their photo (only one
 * they chose: Google's or an upload, not Clerk's generated placeholder). Email is never sent.
 * Local dev with sign-in off has no account: the page's sample name is used.
 */
async function stageWho(c: Context<{ Bindings: Env; Variables: Vars }>, body: { name?: string; devGuest?: string }): Promise<Who> {
  const userId = c.get("userId");
  // Local dev only ("local-dev" exists nowhere else): ?as=guest-2 etc. is a different, non-organizer person.
  if (userId === "local-dev" && body.devGuest) return { userId: `local-dev-${String(body.devGuest).replace(/[^a-z0-9-]/gi, "").slice(0, 20)}`, name: String(body.name ?? "Sample Guest") };
  if (userId === "local-dev") return { userId, name: String(body.name ?? "Shyam R") };
  const clerk = createClerkClient({ secretKey: c.env.CLERK_SECRET_KEY, publishableKey: c.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY });
  const u = await clerk.users.getUser(userId);
  const name = [u.firstName, u.lastName].filter(Boolean).join(" ") || u.username || "Guest";
  return { userId, name, picture: u.hasImage ? u.imageUrl : undefined };
}

app.post("/stage/token", async (c) => {
  const userId = c.get("userId");
  const body = await c.req.json().catch(() => ({}));
  const who = await stageWho(c, body);
  const reply = await stageToken(c.env, body, who, who.userId === userId && (await isOrganizer(userId, c.get("db"), c.env.STAGE_HOSTS)));
  return c.json(reply.body, reply.status);
});

app.post("/stage/role", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const reply = await stageRole(c.env, body, c.get("userId"));
  return c.json(reply.body, reply.status);
});

app.post("/stage/attendance", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const reply = await stageAttendance(c.env, body, c.get("userId"));
  return c.json(reply.body, reply.status);
});

app.post("/stage/presence", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const reply = await stagePresence(c.env, body);
  return c.json(reply.body, reply.status);
});

app.post("/stage/rename", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const reply = await stageRename(c.env, body, c.get("userId"));
  return c.json(reply.body, reply.status);
});

/** Who is signed in, their plan, and which workspaces they can open. */
app.get("/me", async (c) => {
  const userId = c.get("userId");
  const db = c.get("db");
  const [profile, members] = await Promise.all([
    db.from("user_profiles").select("full_name,email,plan_tier,orcid_id,onboarding_completed").eq("clerk_id", userId).maybeSingle(),
    db.from("conference_members").select("role").eq("user_id", userId).eq("status", "active"),
  ]);
  if (profile.error) return c.json({ error: profile.error.message }, 502);
  const roles = new Set((members.data ?? []).map((m) => m.role as string));
  return c.json({
    userId,
    name: profile.data?.full_name ?? null,
    email: profile.data?.email ?? null,
    plan: profile.data?.plan_tier ?? null,
    orcid: profile.data?.orcid_id ?? null,
    onboarded: Boolean(profile.data?.onboarding_completed),
    hasProfile: Boolean(profile.data),
    workspaces: { researcher: true, reviewer: roles.has("reviewer"), organizer: ORGANIZER_ROLES.some((r) => roles.has(r)) },
  });
});

/* ── researcher workspace ─────────────────────────────────── */

type Stage = "draft" | "submitted" | "review" | "revision" | "accepted" | "certificate" | "declined" | "withdrawn";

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
  const userId = c.get("userId");
  const db = c.get("db");
  const ed = "edition:conference_editions(name,short_name,year)";
  const [profile, subs, creds, regs, docs] = await Promise.all([
    db.from("user_profiles").select("plan_tier").eq("clerk_id", userId).maybeSingle(),
    db.from("conference_submissions").select(`id,title,submission_number,conference_edition_id,submission_status,screening_status,review_status,decision_status,updated_at,${ed}`).eq("owner_user_id", userId).order("updated_at", { ascending: false }),
    db.from("conference_credentials").select(`id,credential_number,credential_type,title,status,issued_at,conference_edition_id,${ed}`).eq("user_id", userId).order("created_at", { ascending: false }),
    db.from("conference_registrations").select("id", { count: "exact", head: true }).eq("user_id", userId),
    db.from("vault_documents").select("name,size_bytes,updated_at").eq("user_id", userId).order("updated_at", { ascending: false }),
  ]);
  const failed = [subs, creds, regs, docs].find((r) => r.error);
  if (failed?.error) return c.json({ error: failed.error.message }, 502);

  const issued = (creds.data ?? []).filter((x) => x.status === "issued");
  const presentedAt = new Set(issued.filter((x) => x.credential_type === "presentation" || x.credential_type === "speaker").map((x) => x.conference_edition_id as string));

  const submissions = (subs.data ?? []).map((s) => {
    let stage = stageOf(s);
    if (stage === "accepted" && presentedAt.has(s.conference_edition_id as string)) stage = "certificate";
    return { id: s.id as string, title: (s.title as string) || "Untitled paper", number: (s.submission_number as string | null) ?? null, conference: editionLabel(s.edition as unknown as EditionJoin), stage, updatedAt: s.updated_at as string };
  });

  const rows = docs.data ?? [];
  return c.json({
    submissions,
    credentials: issued.map((x) => ({ id: x.id as string, number: x.credential_number as string, type: x.credential_type as string, title: (x.title as string | null) ?? null, conference: editionLabel(x.edition as unknown as EditionJoin), issuedAt: (x.issued_at as string | null) ?? null })),
    registrations: regs.count ?? 0,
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
app.get("/research/openalex", async (c) => {
  const profile = await c.get("db").from("user_profiles").select("orcid_id").eq("clerk_id", c.get("userId")).maybeSingle();
  const orcid = String(profile.data?.orcid_id ?? "").trim().replace(/^https?:\/\/orcid\.org\//, "");
  if (!/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(orcid)) return c.json({ status: "no-orcid" as const });

  const res = await fetch(`https://api.openalex.org/authors/orcid:${orcid}?select=id,display_name,works_count,cited_by_count,summary_stats&mailto=support@scholarvault.org`, {
    headers: { Accept: "application/json" },
    cf: { cacheTtl: 3600, cacheEverything: true },
  }).catch(() => null);
  if (!res) return c.json({ status: "unavailable" as const });
  if (res.status === 404) return c.json({ status: "not-found" as const, orcid });
  if (!res.ok) return c.json({ status: "unavailable" as const });

  const a = (await res.json()) as { id: string; display_name: string; works_count: number; cited_by_count: number; summary_stats?: { h_index?: number; i10_index?: number } };
  return c.json({
    status: "ok" as const,
    orcid,
    author: a.id.replace("https://openalex.org/", ""),
    works: a.works_count,
    citations: a.cited_by_count,
    h: a.summary_stats?.h_index ?? null,
    i10: a.summary_stats?.i10_index ?? null,
  });
});

export default app;
