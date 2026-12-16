// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
/* eslint-disable @typescript-eslint/no-explicit-any -- Shared server helpers normalize dynamic Supabase projections. */

import { createHash, randomBytes } from "crypto";
import { auth, currentUser } from "../../../shim/clerk";
import { supabaseAdmin } from "../../../shim/supabase-admin";
import type { PortalAccess, PortalRole } from "../portal/types";

export function createReference(prefix: string, acronym?: string | null) {
  const normalized = String(acronym || "CONF").replace(/[^A-Za-z0-9]/g, "").slice(0, 10).toUpperCase() || "CONF";
  const date = new Date().toISOString().slice(2, 10).replace(/-/g, "");
  const random = randomBytes(3).toString("hex").toUpperCase();
  return `${prefix}-${normalized}-${date}-${random}`;
}

export function checksum(buffer: Buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

export function databaseNeedsConferenceMigration(error: { code?: string; message?: string } | null | undefined) {
  return Boolean(error && (error.code === "42P01" || error.message?.includes("does not exist") || error.message?.includes("schema cache")));
}

export async function getEditionBySlug(slug: string) {
  return supabaseAdmin
    .from("conference_editions")
    .select("*, series:conference_series(id,name,acronym,slug), organization:conference_organizations(id,name,slug)")
    .eq("slug", slug)
    .maybeSingle();
}

/**
 * The live stage reads the edition row on every poll, and that row carries two
 * joins. It changes rarely (name, dates, host), so a short in-process TTL cache
 * removes one heavy query per request. Fluid reuses the instance between
 * requests, so the cache survives across polls.
 *
 * 30 s is short enough that a host renaming an edition sees it on the next
 * refresh, and long enough to collapse a room full of attendees into one query.
 */
const EDITION_CACHE_TTL_MS = 30_000;
const EDITION_CACHE_MAX = 50;
const editionCache = new Map<
  string,
  { at: number; value: Awaited<ReturnType<typeof getEditionBySlug>> }
>();

export async function getEditionBySlugCached(slug: string) {
  const hit = editionCache.get(slug);
  if (hit && Date.now() - hit.at < EDITION_CACHE_TTL_MS) return hit.value;

  const value = await getEditionBySlug(slug);
  if (value?.data) {
    if (editionCache.size >= EDITION_CACHE_MAX) {
      const oldest = editionCache.keys().next().value;
      if (oldest !== undefined) editionCache.delete(oldest);
    }
    editionCache.set(slug, { at: Date.now(), value });
  }
  return value;
}

/**
 * `userCanManageConference` reaches Clerk through `isPlatformAdminUser`, which
 * is a network call. The live stage asked it on every poll, so one signed-in
 * attendee cost a Clerk round trip every four seconds. The answer only changes
 * when a membership row changes, so it is memoised briefly per user + edition.
 */
const MANAGE_CACHE_TTL_MS = 60_000;
const MANAGE_CACHE_MAX = 500;
const manageCache = new Map<string, { at: number; value: boolean }>();

export async function userCanManageConferenceCached(userId: string, editionId: string) {
  const key = `${userId}:${editionId}`;
  const hit = manageCache.get(key);
  if (hit && Date.now() - hit.at < MANAGE_CACHE_TTL_MS) return hit.value;

  const value = await userCanManageConference(userId, editionId);
  if (manageCache.size >= MANAGE_CACHE_MAX) manageCache.clear();
  manageCache.set(key, { at: Date.now(), value });
  return value;
}

export async function userCanManageConference(userId: string, editionId: string) {
  if (await isPlatformAdminUser(userId)) return true;
  const { data } = await supabaseAdmin
    .from("conference_members")
    .select("role,status")
    .eq("conference_edition_id", editionId)
    .eq("user_id", userId)
    .eq("status", "active");
  return Boolean(data?.some((membership: any) => ["chair", "organizer", "finance", "certificate_manager"].includes(membership.role)));
}

/**
 * Credential-recipient identity is intentionally narrower than general
 * conference management. Finance members can manage payments, but cannot
 * create people, assign certificate-bearing roles, or issue claim links.
 */
export async function userCanManageConferenceRecipients(userId: string, editionId: string) {
  if (await isPlatformAdminUser(userId)) return true;
  const { data } = await supabaseAdmin
    .from("conference_members")
    .select("role,status")
    .eq("conference_edition_id", editionId)
    .eq("user_id", userId)
    .eq("status", "active");
  return Boolean(data?.some((membership: any) => ["chair", "organizer", "certificate_manager"].includes(membership.role)));
}

async function userHasOrganizerMembership(userId: string) {
  const { data } = await supabaseAdmin
    .from("conference_members")
    .select("id")
    .eq("user_id", userId)
    .eq("status", "active")
    .in("role", ["chair", "organizer", "finance", "certificate_manager"])
    .limit(1);
  return Boolean(data?.length);
}

/**
 * `platformAdmin` is optional so a caller that already resolved the admin flag
 * does not trigger a second Clerk `currentUser()` round-trip in the same request.
 */
export async function userHasOrganizerAccess(userId: string, platformAdmin?: boolean) {
  if (platformAdmin ?? (await isPlatformAdminUser(userId))) return true;
  return userHasOrganizerMembership(userId);
}

export async function userHasReviewAccess(userId: string) {
  const { data } = await supabaseAdmin
    .from("conference_review_assignments")
    .select("id")
    .eq("reviewer_user_id", userId)
    .in("status", ["assigned", "accepted", "in_progress", "completed"])
    .limit(1);
  return Boolean(data?.length);
}

type ClerkUser = Awaited<ReturnType<typeof currentUser>>;

/**
 * `preloadedUser` lets a caller that already fetched the Clerk user reuse it
 * instead of paying for a second `currentUser()` call in the same request.
 */
export async function isPlatformAdminUser(userId: string, preloadedUser?: ClerkUser) {
  const configuredIds = (process.env.SCHOLARVAULT_PLATFORM_ADMIN_IDS || "").split(",").map((value) => value.trim()).filter(Boolean);
  if (configuredIds.includes(userId)) return true;
  const user = preloadedUser ?? (await currentUser());
  const configuredEmails = (process.env.SCHOLARVAULT_PLATFORM_ADMIN_EMAILS || "").split(",").map((value) => value.trim().toLowerCase()).filter(Boolean);
  const email = user?.primaryEmailAddress?.emailAddress?.toLowerCase() || "";
  const metadata = user?.publicMetadata as Record<string, unknown> | undefined;
  return configuredEmails.includes(email) || metadata?.platform_role === "admin" || metadata?.scholarvault_role === "admin";
}

export function appendCors(response: Response, origin: string | null, allowedOrigins: string[] = []) {
  const normalizedOrigin = origin?.replace(/\/+$/, "") || null;
  const normalizedAllowed = (allowedOrigins || []).map((o) => o?.replace(/\/+$/, "")).filter(Boolean);

  const isAllowed =
    Boolean(normalizedOrigin) &&
    (normalizedAllowed.includes(normalizedOrigin!) ||
      normalizedAllowed.includes("*") ||
      /^https?:\/\/([a-zA-Z0-9-]+\.)*(scholarvault\.in|vercel\.app)(:\d+)?$/.test(normalizedOrigin!) ||
      (process.env.NODE_ENV !== "production" &&
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalizedOrigin!)));

  if (isAllowed && normalizedOrigin) {
    response.headers.set("Access-Control-Allow-Origin", normalizedOrigin);
    response.headers.set("Vary", "Origin");
  } else if (!normalizedOrigin && normalizedAllowed.includes("*")) {
    response.headers.set("Access-Control-Allow-Origin", "*");
  }
  response.headers.set("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  response.headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Requested-With, Accept");
  response.headers.set("Access-Control-Max-Age", "86400");
  return response;
}

export function toSlug(value: string) {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100);
}

export async function requirePlatformAdmin() {
  const { userId } = await auth();
  if (!userId) return { allowed: false as const, status: 401, error: "Unauthorized" };
  const user = await currentUser();
  const allowed = await isPlatformAdminUser(userId, user);
  if (!allowed) return { allowed: false as const, status: 403, error: "Platform administrator permission required" };
  return { allowed: true as const, userId, user };
}

export async function getPortalAccess(userId: string): Promise<PortalAccess> {
  // Resolve the admin flag once; the previous shape ran `currentUser()` twice per request.
  const platformAdmin = await isPlatformAdminUser(userId);
  const [reviewer, organizer] = await Promise.all([
    userHasReviewAccess(userId),
    platformAdmin ? Promise.resolve(true) : userHasOrganizerMembership(userId),
  ]);
  const roles: PortalRole[] = ["researcher"];
  const availablePortals: PortalRole[] = ["researcher"];
  if (reviewer) {
    roles.push("reviewer");
    availablePortals.push("reviewer");
  }
  if (organizer || platformAdmin) {
    roles.push("organizer");
    availablePortals.push("organizer");
  }
  if (platformAdmin) roles.push("platform_admin");
  return {
    roles,
    defaultPortal: "researcher",
    availablePortals,
    demoAllowed: process.env.NODE_ENV === "development",
  };
}
