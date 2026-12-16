// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
import crypto from "crypto";
import { cookies } from "../../../shim/next-headers";
import { supabaseAdmin } from "../../../shim/supabase-admin";

export function createGuestSecret(): string {
  return crypto.randomBytes(32).toString("hex");
}

export function hashSecret(secret: string): string {
  return crypto.createHash("sha256").update(secret).digest("hex");
}

export function guestIntakeEnabled(edition?: any): boolean {
  if (!edition) return false;
  return true;
}

export function guestSessionCookie(submissionId: string): string {
  return `sv_guest_session_${submissionId}`;
}

export const guestSessionOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: 60 * 60 * 24 * 7,
};

/**
 * Resolve the guest author session for a submission.
 *
 * The magic-link confirm route writes `sv_guest_session_<submissionId>` and a
 * matching row in `conference_guest_sessions`. This reads that cookie back and
 * validates the hash, expiry and revocation state. Returns null for anyone
 * without a live session, so callers can fall through to the public record.
 */
export async function getGuestSession(request?: any, submissionId?: any): Promise<any | null> {
  if (!submissionId) return null;
  const cookieName = guestSessionCookie(String(submissionId));

  let secret: string | undefined;
  try {
    const store = await cookies();
    secret = store.get(cookieName)?.value;
  } catch {
    // cookies() is unavailable outside a request scope; fall back to the request.
  }
  if (!secret && request?.cookies?.get) {
    secret = request.cookies.get(cookieName)?.value;
  }
  if (!secret) return null;

  const { data, error } = await supabaseAdmin
    .from("conference_guest_sessions")
    .select("id,submission_id,expires_at,revoked_at")
    .eq("session_hash", hashSecret(secret))
    .eq("submission_id", String(submissionId))
    .is("revoked_at", null)
    .maybeSingle();

  if (error || !data) return null;
  if (new Date(data.expires_at) <= new Date()) return null;
  return data;
}
